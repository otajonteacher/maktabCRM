import { allowedOperationalPage, bulletinKindPage } from "./operational-page-permissions";
import { BulletinLegacy } from "./bulletin-legacy";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, BulletinPost, Communication } from "@prisma/client";
import { BulletinCore } from "./bulletin-core";
import { BulletinPosts } from "./bulletin-posts";
import { AuthRequest } from "./security";
import { BulletinAccess, BulletinTx, categoryLabels } from "./bulletin-types";
import { BulletinQuery } from "./bulletin-dto";
import { requireSender } from "./bulletin-access";
import { scopedIds, cap } from "./bulletin-policy";
import { schoolClock } from "./school-clock";
const pct = (n: number, d: number) =>
  d ? Math.round((n / d) * 1000) / 10 : null;
@Injectable()
export class BulletinRead {
  constructor(
    readonly core: BulletinCore,
    readonly posts: BulletinPosts,
    readonly legacy: BulletinLegacy,
  ) {}
  async all(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    q: BulletinQuery,
  ) {
    requireSender(a, q.category);
    const sid = r.actor.schoolId;
    const from =
        q.month && ["sent", "delivery", "archive", "calendar"].includes(q.tab)
          ? new Date(q.month + "-01T00:00:00+05:00")
          : null,
      to = from
        ? new Date(
            Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 1) -
              5 * 3600000,
          )
        : null;
    const rows = await tx.$queryRaw<Record<string, any>[]>(
      Prisma.sql`SELECT b.id,b."ownerId",b.kind,b.category,b.state,b.selector,b.version,b."sourceKey",b.banner,b."requireAck",b."eventAt",b."attachmentId",b."templateId",b."createdAt",b."updatedAt",c.id AS "communicationId",c.title,c.body,c.channel,c."publishAt",c."expiresAt",c.pinned,c."smsStartedAt",u.name AS author FROM "BulletinPost" b JOIN "Communication" c ON c.id=b."currentId" AND c."schoolId"=b."schoolId" JOIN "User" u ON u.id=b."ownerId" AND u."schoolId"=b."schoolId" WHERE b."schoolId"=${sid} AND b.kind=${q.kind} ${from && to ? Prisma.sql`AND ${q.tab === "calendar" ? Prisma.sql`COALESCE(b."eventAt",c."publishAt")` : q.tab === "archive" ? Prisma.sql`CASE WHEN b.state='CANCELLED' THEN b."updatedAt" ELSE COALESCE(c."expiresAt",b."updatedAt") END` : Prisma.sql`c."publishAt"`}>=${from} AND ${q.tab === "calendar" ? Prisma.sql`COALESCE(b."eventAt",c."publishAt")` : q.tab === "archive" ? Prisma.sql`CASE WHEN b.state='CANCELLED' THEN b."updatedAt" ELSE COALESCE(c."expiresAt",b."updatedAt") END` : Prisma.sql`c."publishAt"`}<${to}` : Prisma.empty} ${a.mode === "TEACHER" || (a.mode === "DEPUTY" && !a.approve) ? Prisma.sql`AND b."ownerId"=${r.actor.id}::uuid` : Prisma.empty} ${!a.finance ? Prisma.sql`AND b.category<>'FINANCE'` : Prisma.empty} ${a.mode === "ACCOUNTANT" ? Prisma.sql`AND b.category='FINANCE'` : Prisma.empty} ${q.category ? Prisma.sql`AND b.category=${q.category}` : Prisma.empty} ${q.channel === "SMS" ? Prisma.sql`AND c.channel='BOTH'` : Prisma.empty} ${q.search ? Prisma.sql`AND (c.title ILIKE ${"%" + q.search + "%"} OR c.body ILIKE ${"%" + q.search + "%"})` : Prisma.empty} ${a.mode === "TEACHER" ? Prisma.sql`AND NOT EXISTS(SELECT 1 FROM "CommunicationRecipient" p WHERE p."communicationId"=c.id AND p."schoolId"=${sid} AND NOT p."studentIds" <@ ARRAY[${scopedIds(a.studentIds)}]::uuid[])` : Prisma.empty} ORDER BY c.pinned DESC,c."publishAt" DESC,b.id LIMIT 10001`,
    );
    rows.push(...(await this.legacy.list(tx, r, a, q)));
    rows.sort(
      (x, y) =>
        Number(y.pinned) - Number(x.pinned) ||
        y.publishAt.getTime() - x.publishAt.getTime() ||
        x.id.localeCompare(y.id),
    );
    cap(rows);
    const versions = await tx.bulletinRevision.findMany({
      where: {
        schoolId: sid,
        postId: { in: rows.filter((p) => !p.legacy).map((p) => p.id) },
      },
      select: { postId: true, communicationId: true, smsUnitPrice: true },
    });
    const attempts = await tx.communicationRecipient.findMany({
      where: {
        schoolId: sid,
        communicationId: { in: versions.map((v) => v.communicationId) },
        smsState: {
          in: ["QUEUED", "SENDING", "ACCEPTED", "DELIVERED", "UNKNOWN"],
        },
      },
      select: {
        communicationId: true,
        segmentUnits: true,
        smsState: true,
        recipientKey: true,
      },
      take: 200001,
    });
    cap(attempts, 200000);
    const month = q.month,
      now = new Date();
    const receipts = await tx.communicationRecipient.findMany({
      where: {
        schoolId: sid,
        communicationId: { in: rows.map((p) => p.communicationId) },
      },
      select: {
        id: true,
        communicationId: true,
        userId: true,
        platformHidden: true,
        profileId: true,
        profileKind: true,
        recipientKey: true,
        readAt: true,
        seenAt: true,
        acknowledgedAt: true,
        smsState: true,
        segmentUnits: true,
        availableAt: true,
        suppressedReason: true,
        phoneHash: true,
      },
      take: 200001,
    });
    receipts.push(...(await this.legacy.notices(tx, r.actor.schoolId, rows)));
    cap(receipts, 200000);
    for (const row of rows) {
      const rs = receipts.filter(
          (p) => p.communicationId === row.communicationId,
        ),
        active = rs.filter(
          (p) => !p.suppressedReason && (p.availableAt ?? row.publishAt) <= now,
        ),
        visible = active.filter((p) => p.userId && !p.platformHidden),
        delivered = active.filter(
          (p) => (p.userId && !p.platformHidden) || p.smsState === "DELIVERED",
        ),
        read = rs.filter((p) => p.readAt),
        seen = rs.filter((p) => p.seenAt || p.readAt),
        ack = rs.filter((p) => p.acknowledgedAt);
      const revisionIds = versions.filter((v) => v.postId === row.id),
        sentAttempts = attempts.filter((p) =>
          revisionIds.some((v) => v.communicationId === p.communicationId),
        );
      row.smsCost =
        r.technicalAdmin ? null : row.legacy &&
        rs.some((p) =>
          ["QUEUED", "SENDING", "ACCEPTED", "DELIVERED", "UNKNOWN"].includes(
            p.smsState,
          ),
        )
          ? null
          : sentAttempts.some(
                (p) =>
                  revisionIds.find(
                    (v) => v.communicationId === p.communicationId,
                  )?.smsUnitPrice == null,
              )
            ? null
            : sentAttempts
                .reduce(
                  (n, p) =>
                    n.add(
                      revisionIds
                        .find((v) => v.communicationId === p.communicationId)!
                        .smsUnitPrice!.mul(p.segmentUnits),
                    ),
                  new Prisma.Decimal(0),
                )
                .toFixed(2);
      Object.assign(row, {
        categoryLabel: categoryLabels[row.category],
        recipients: rs.length,
        platform: visible.length,
        delivered: delivered.length,
        read: read.length,
        seen: seen.length,
        acknowledged: ack.length,
        deliveryRate: pct(delivered.length, rs.length),
        readRate: pct(read.length, rs.length),
        seenRate: pct(seen.length, rs.length),
        ackRate: pct(ack.length, rs.length),
        smsSegments: (row.legacy ? rs : sentAttempts)
          .filter((p) =>
            ["QUEUED", "SENDING", "ACCEPTED", "DELIVERED", "UNKNOWN"].includes(
              p.smsState,
            ),
          )
          .reduce((n, p) => n + p.segmentUnits, 0),
        smsAccepted: rs.filter((p) =>
          ["ACCEPTED", "DELIVERED"].includes(p.smsState),
        ).length,
        smsDelivered: rs.filter((p) => p.smsState === "DELIVERED").length,
        failed: rs.filter(
          (p) =>
            ["FAILED", "SKIPPED"].includes(p.smsState) ||
            (!p.userId && !p.phoneHash) ||
            p.suppressedReason,
        ).length,
        status:
          row.state === "PUBLISHED"
            ? row.expiresAt && row.expiresAt <= now
              ? "EXPIRED"
              : row.publishAt > now
                ? "SCHEDULED"
                : rs.some((p) => ["QUEUED", "SENDING"].includes(p.smsState))
                  ? "SENDING"
                  : delivered.length === rs.length
                    ? "DELIVERED"
                    : delivered.length
                      ? "PARTIAL"
                      : "FAILED"
            : row.state,
      });
    }
    const inMonth = (row: Record<string, any>) =>
      !month ||
      !["sent", "delivery", "archive", "calendar"].includes(q.tab) ||
      schoolClock(
        q.tab === "calendar"
          ? (row.eventAt ?? row.publishAt)
          : q.tab === "archive"
            ? row.state === "CANCELLED"
              ? (row.updatedAt ?? row.publishAt)
              : (row.expiresAt ?? row.publishAt)
            : row.publishAt,
      ).date.startsWith(month);
    const byTab = (row: Record<string, any>) =>
      q.tab === "sent"
        ? row.state === "PUBLISHED" && row.publishAt <= now
        : q.tab === "scheduled"
          ? (q.kind === "MESSAGE" && row.state === "PENDING") ||
            (row.state === "PUBLISHED" && row.publishAt > now)
          : q.tab === "active"
            ? row.state === "PUBLISHED" &&
              row.publishAt <= now &&
              (!row.expiresAt || row.expiresAt > now)
            : q.tab === "draft"
              ? ["DRAFT", "PENDING", "REJECTED"].includes(row.state)
              : q.tab === "archive"
                ? row.state === "CANCELLED" ||
                  (row.state === "PUBLISHED" &&
                    row.expiresAt &&
                    row.expiresAt <= now)
                : q.tab === "calendar"
                  ? row.eventAt || row.expiresAt
                  : true;
    const selected = rows.filter(
      (row) =>
        byTab(row) && inMonth(row) && (!q.status || row.status === q.status),
    );
    return { rows, selected, receipts };
  }
  data(r: AuthRequest, q: BulletinQuery) {
    return this.core.run(r, async (tx, a) => {
      const { rows, selected, receipts } = await this.all(tx, r, a, q),
        settings = await this.core.settings(tx, r.actor.schoolId),
        now = new Date(),
        month = q.month ?? schoolClock().date.slice(0, 7),
        period = rows.filter(
          (p) =>
            schoolClock(p.publishAt).date.startsWith(month) &&
            p.state === "PUBLISHED" &&
            p.publishAt <= now,
        ),
        total = period.reduce((n, p) => n + p.recipients, 0),
        units = period.reduce((n, p) => n + p.smsSegments, 0);
      const metrics =
        q.kind === "MESSAGE"
          ? [
              { id: "sent", label: "Shu oy yuborilgan", value: period.length },
              {
                id: "delivered",
                label: "Yetdi",
                value: pct(
                  period.reduce((n, p) => n + p.delivered, 0),
                  total,
                ),
                kind: "percent",
              },
              {
                id: "read",
                label: "O‘qildi",
                value: pct(
                  period.reduce((n, p) => n + p.read, 0),
                  total,
                ),
                kind: "percent",
              },
              {
                id: "cost",
                label: "SMS taxminiy xarajati",
                value: period.some((p) => p.smsCost === null)
                  ? null
                  : period
                      .reduce(
                        (n, p) => n.add(p.smsCost ?? 0),
                        new Prisma.Decimal(0),
                      )
                      .toFixed(2),
                kind: "money",
                note: units + " ta segment",
              },
            ]
          : [
              {
                id: "active",
                label: "Faol e’lonlar",
                value: rows.filter(
                  (p) =>
                    p.state === "PUBLISHED" &&
                    p.publishAt <= now &&
                    (!p.expiresAt || p.expiresAt > now),
                ).length,
              },
              {
                id: "seen",
                label: "Ko‘rdi",
                value: pct(
                  period.reduce((n, p) => n + p.seen, 0),
                  total,
                ),
                kind: "percent",
              },
              {
                id: "ack",
                label: "“O‘qidim” kutilmoqda",
                value: rows
                  .filter((p) => p.requireAck && p.state === "PUBLISHED")
                  .reduce((n, p) => n + p.recipients - p.acknowledged, 0),
              },
              {
                id: "ending",
                label: "Muddati tugayotgan",
                value: rows.filter(
                  (p) =>
                    p.state === "PUBLISHED" &&
                    p.expiresAt &&
                    p.expiresAt > now &&
                    p.expiresAt.getTime() - now.getTime() < 3 * 86400000,
                ).length,
              },
            ];
      const dates = Array.from(
          { length: 14 },
          (_, i) =>
            schoolClock(new Date(now.getTime() - (13 - i) * 86400000)).date,
        ),
        daily = dates.map((date) => {
          const rs = rows.filter(
            (p) =>
              p.state === "PUBLISHED" && schoolClock(p.publishAt).date === date,
          );
          return {
            name: date.slice(8) + "." + date.slice(5, 7),
            sent: rs.length,
            delivered: rs.filter((p) => p.delivered > 0).length,
          };
        });
      const categories = [...new Set(period.map((p) => p.category))].map(
        (category) => {
          const ps = period.filter((p) => p.category === category),
            count = ps.reduce((n, p) => n + p.recipients, 0);
          return {
            category,
            label: categoryLabels[category],
            sent: ps.length,
            delivered: pct(
              ps.reduce((n, p) => n + p.delivered, 0),
              count,
            ),
            read: pct(
              ps.reduce((n, p) => n + p.read, 0),
              count,
            ),
          };
        },
      );
      return {
        kind: q.kind,
        tab: q.tab,
        metrics: r.technicalAdmin ? metrics.filter(metric => metric.id !== "cost") : metrics,
        items: selected.slice((q.page - 1) * 25, q.page * 25).map(publicRow),
        total: selected.length,
        page: q.page,
        hasNext: q.page * 25 < selected.length,
        counts: {
          sent: rows.filter(
            (p) => p.state === "PUBLISHED" && p.publishAt <= now,
          ).length,
          scheduled: rows.filter(
            (p) =>
              (q.kind === "MESSAGE" && p.state === "PENDING") ||
              (p.state === "PUBLISHED" && p.publishAt > now),
          ).length,
          active: rows.filter(
            (p) =>
              p.state === "PUBLISHED" &&
              p.publishAt <= now &&
              (!p.expiresAt || p.expiresAt > now),
          ).length,
          draft: rows.filter((p) =>
            ["DRAFT", "PENDING", "REJECTED"].includes(p.state),
          ).length,
          archive: rows.filter(
            (p) =>
              p.state === "CANCELLED" || (p.expiresAt && p.expiresAt <= now),
          ).length,
        },
        charts: {
          daily,
          categories,
          channels: [
            {
              name: "Kabinet",
              value: period.reduce((n, p) => n + p.platform, 0),
            },
            {
              name: "SMS",
              value: period.reduce((n, p) => n + p.smsAccepted, 0),
            },
          ],
          failures: [
            {
              name: "Telefon yo‘q",
              value: receipts.filter((p) => !p.phoneHash).length,
            },
            {
              name: "Yuborilmadi",
              value: receipts.filter((p) => p.smsState === "SKIPPED").length,
            },
            {
              name: "Provayder rad etdi",
              value: receipts.filter((p) => p.smsState === "FAILED").length,
            },
            {
              name: "Natija noaniq",
              value: receipts.filter((p) =>
                ["UNKNOWN", "SENDING"].includes(p.smsState),
              ).length,
            },
          ],
        },
        calendar: rows
          .filter(
            (p) =>
              p.kind === "ANNOUNCEMENT" &&
              (p.eventAt ?? p.publishAt) &&
              schoolClock(p.eventAt ?? p.publishAt).date.startsWith(month) &&
              ["PUBLISHED", "PENDING"].includes(p.state),
          )
          .map((p) => ({
            id: p.id,
            title: p.title,
            category: p.category,
            at: p.eventAt ?? p.publishAt,
          })),
        banner: publicBanner(
          rows.find(
            (p) =>
              p.state === "PUBLISHED" &&
              p.banner &&
              p.pinned &&
              p.publishAt <= now &&
              (!p.expiresAt || p.expiresAt > now),
          ) ?? null,
        ),
      };
    });
  }
  async names(
    tx: BulletinTx,
    r: AuthRequest,
    receipts: {
      profileId: string;
      profileKind: string;
      studentIds: string[];
    }[],
    at = new Date(),
  ) {
    const ids = receipts.map((p) => p.profileId),
      sid = r.actor.schoolId,
      [guardians, staff, pupils] = await Promise.all([
        tx.guardian.findMany({
          where: { schoolId: sid, id: { in: ids } },
          select: { id: true, lastName: true, firstName: true },
        }),
        tx.staffProfile.findMany({
          where: { schoolId: sid, id: { in: ids } },
          select: { id: true, lastName: true, firstName: true },
        }),
        tx.student.findMany({
          where: {
            schoolId: sid,
            id: {
              in: [
                ...new Set([...ids, ...receipts.flatMap((p) => p.studentIds)]),
              ],
            },
          },
          select: {
            id: true,
            lastName: true,
            firstName: true,
            studentNo: true,
          },
        }),
      ]);
    const classes = await tx.classEnrollment.findMany({
      where: {
        schoolId: sid,
        studentId: { in: pupils.map((p) => p.id) },
        startDate: { lte: new Date(schoolClock(at).date) },
        endDate: { gt: new Date(schoolClock(at).date) },
      },
      select: { studentId: true, schoolClass: { select: { code: true } } },
    });
    return { people: [...guardians, ...staff, ...pupils], pupils, classes };
  }
  detail(r: AuthRequest, id: string) {
    return this.core.run(r, (tx, a) => this.detailIn(tx, r, a, id));
  }
  async detailIn(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    id: string,
  ) {
    requireSender(a);
    const managed = await tx.bulletinPost.count({
      where: { schoolId: r.actor.schoolId, id },
    });
    const legacy = managed ? null : await this.legacy.detail(tx, r, a, id);
    const target: Awaited<ReturnType<BulletinPosts["target"]>> = managed
      ? await this.posts.target(tx, r, a, id)
      : {
          p: {
            id: legacy!.id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            currentId: legacy!.id,
            kind: legacy!.kind,
            category: legacy!.category,
            state: legacy!.state,
            selector: {
              profileKind: "GUARDIAN",
              classIds: [],
              groupIds: [],
              ids: [],
            },
            templateId: null,
            mandatory: false,
            banner: false,
            requireAck: false,
            eventAt: null,
            attachmentId: null,
            sourceKey: null,
            version: legacy!.version,
            createdAt: legacy!.createdAt,
            updatedAt: legacy!.createdAt,
          },
          c: {
            id: legacy!.id,
            schoolId: r.actor.schoolId,
            kind: legacy!.kind,
            channel: legacy!.channel,
            title: legacy!.title,
            body: legacy!.body,
            status: legacy!.state === "PUBLISHED" ? "PUBLISHED" : "DRAFT",
            publishAt: legacy!.publishAt,
            expiresAt: legacy!.expiresAt,
            pinned: legacy!.pinned,
            version: legacy!.version,
            createdAt: legacy!.createdAt,
            createdById: r.actor.id,
            requestKey: legacy!.id,
            audience: {},
            smsStartedAt: null,
            smsStartedById: null,
            smsSecurityVersion: null,
          },
        };
    const { p, c } = target;
    if (!allowedOperationalPage(r, "bulletin", bulletinKindPage(p.kind))) throw new NotFoundException();
    const rs = await tx.communicationRecipient.findMany({
        where: { schoolId: r.actor.schoolId, communicationId: c.id },
        select: {
          id: true,
          profileKind: true,
          profileId: true,
          studentIds: true,
          userId: true,
          platformHidden: true,
          recipientKey: true,
          readAt: true,
          seenAt: true,
          acknowledgedAt: true,
          smsState: true,
          availableAt: true,
          suppressedReason: true,
          renderedBody: true,
          phoneHash: true,
          attemptedAt: true,
        },
        orderBy: { recipientKey: "asc" },
        take: 10001,
      });
    if (managed) {
      const revisions = await tx.bulletinRevision.findMany({
          where: { schoolId: r.actor.schoolId, postId: id },
          select: { communicationId: true },
          orderBy: { revision: "desc" },
        }),
        published = await tx.communication.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: revisions.map((v) => v.communicationId) },
            status: "PUBLISHED",
          },
          select: { id: true },
        }),
        attempts = await tx.communicationRecipient.findMany({
          where: {
            schoolId: r.actor.schoolId,
            communicationId: { in: published.map((v) => v.id) },
          },
          select: {
            recipientKey: true,
            communicationId: true,
            smsState: true,
            phoneHash: true,
            attemptedAt: true,
          },
          take: 100001,
        });
      cap(attempts, 100000);
      attempts.sort(
        (a, b) =>
          revisions.findIndex((v) => v.communicationId === a.communicationId) -
          revisions.findIndex((v) => v.communicationId === b.communicationId),
      );
      for (const row of rs) {
        const latest = attempts.find(
          (a) => a.recipientKey === row.recipientKey,
        );
        if (latest)
          Object.assign(row, {
            smsState: latest.smsState,
            phoneHash: latest.phoneHash,
            attemptedAt: latest.attemptedAt,
          });
      }
    }
    if (legacy?.legacyType)
      rs.push(...(await this.legacy.notices(tx, r.actor.schoolId, [legacy])));
    cap(rs);
    const names = await this.names(tx, r, rs, c.publishAt),
      now = new Date();
    return {
      post: {
        legacy: !!legacy,
        kind: p.kind,
        category: p.category,
        state: p.state,
        title: c.title,
        body: c.body,
        channel: c.channel,
        publishAt: c.publishAt,
        expiresAt: c.expiresAt,
        pinned: c.pinned,
        banner: p.banner,
        requireAck: p.requireAck,
        eventAt: p.eventAt,
        attachmentId: p.attachmentId,
        id: p.id,
        version: p.version,
        communicationId: c.id,
        selector: p.selector,
      },
      input: managed ? this.posts.input(p, c) : null,
      recipients: rs.map((row) => ({
        id: row.id,
        key: row.recipientKey,
        classes: [
          ...new Set(
            names.classes
              .filter((c) => row.studentIds.includes(c.studentId))
              .map((c) => c.schoolClass.code),
          ),
        ],
        name: names.people.find((p) => p.id === row.profileId)
          ? [
              names.people.find((p) => p.id === row.profileId)!.lastName,
              names.people.find((p) => p.id === row.profileId)!.firstName,
            ].join(" ")
          : "Profil",
        students: row.studentIds
          .map((id) => {
            const p = names.pupils.find((p) => p.id === id);
            return p ? p.lastName + " " + p.firstName : "—";
          })
          .join(", "),
        body: row.renderedBody ?? c.body,
        delivered:
          (!row.suppressedReason &&
            (row.availableAt ?? c.publishAt) <= now &&
            !!row.userId) ||
          row.smsState === "DELIVERED",
        readAt: row.readAt,
        seenAt: row.seenAt,
        acknowledgedAt: row.acknowledgedAt,
        smsState: row.smsState,
        availableAt: row.availableAt ?? c.publishAt,
        reason:
          row.suppressedReason ??
          (!row.phoneHash && c.channel !== "PLATFORM" ? "NO_PHONE" : null),
        retryable:
          ["FAILED", "SKIPPED"].includes(row.smsState) &&
          row.suppressedReason !== "PREFERENCE",
      })),
      history: await tx.bulletinRevision.findMany({
        where: { schoolId: r.actor.schoolId, postId: id },
        select: { revision: true, reason: true, createdAt: true },
        orderBy: { revision: "desc" },
        take: 100,
      }),
    };
  }
  contacts(
    r: AuthRequest,
    selector: DSelector,
    category: string,
    search: string,
    page: number,
  ) {
    return this.core.run(r, async (tx, a) => {
      const rows = await this.core.resolve(tx, r, a, selector, category),
        filtered = rows.filter(
          (p) =>
            !search ||
            p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
        );
      return {
        items: filtered.slice((page - 1) * 25, page * 25).map((p) => ({
          id: p.profileId,
          name: p.name,
          students: p.studentNames.join(", "),
          withoutPhone: !p.phone,
        })),
        total: filtered.length,
        page,
        hasNext: page * 25 < filtered.length,
      };
    });
  }
}
type DSelector = import("./bulletin-dto").BulletinSelector;
function publicRow(p: Record<string, any>) {
  return {
    id: p.id,
    kind: p.kind,
    category: p.category,
    state: p.state,
    status: p.status,
    title: p.title,
    body: p.body,
    channel: p.channel,
    publishAt: p.publishAt,
    expiresAt: p.expiresAt,
    pinned: p.pinned,
    version: p.version,
    createdAt: p.createdAt,
    author: p.author,
    banner: p.banner,
    requireAck: p.requireAck,
    eventAt: p.eventAt ?? null,
    attachmentId: p.attachmentId ?? null,
    selector: p.selector ?? null,
    recipients: p.recipients,
    delivered: p.delivered,
    read: p.read,
    seen: p.seen,
    acknowledged: p.acknowledged,
    deliveryRate: p.deliveryRate,
    readRate: p.readRate,
    seenRate: p.seenRate,
    ackRate: p.ackRate,
    failed: p.failed,
    legacy: !!p.legacy,
  };
}

function publicBanner(p: Record<string, any> | null) {
  return p ? publicRow(p) : null;
}
