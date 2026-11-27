import { allowedOperationalPage, bulletinKindPage, operationalAction } from "./operational-page-permissions";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, BulletinPost, Communication } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { BulletinCore } from "./bulletin-core";
import { AuthRequest } from "./security";
import * as D from "./bulletin-dto";
import { BulletinAccess, BulletinTx } from "./bulletin-types";
import { bulletinAccess, managePost, requireSender } from "./bulletin-access";
import {
  nextOpen,
  optionalPreference,
  smsSegments,
  templateValid,
  variables,
  scopedIds,
} from "./bulletin-policy";
import { canonical, encrypt, digest, equal } from "./crypto";
import { schoolClock } from "./school-clock";
@Injectable()
export class BulletinPosts {
  constructor(readonly core: BulletinCore) {}
  async target(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    id: string,
    approve = false,
  ) {
    const p = await tx.bulletinPost.findFirst({
      where: { id, schoolId: r.actor.schoolId },
    });
    if (!p || !allowedOperationalPage(r, "bulletin", bulletinKindPage(p.kind), operationalAction(r)))
      throw new NotFoundException();
    managePost(a, r, p, approve);
    if (a.mode === "TEACHER") {
      const recipients = await tx.communicationRecipient.findMany({
        where: { schoolId: r.actor.schoolId, communicationId: p.currentId },
        select: { studentIds: true },
        take: 10001,
      });
      if (
        recipients.length > 10000 ||
        recipients.some((row) =>
          row.studentIds.some((id) => !a.studentIds.includes(id)),
        )
      )
        throw new NotFoundException();
    }
    const c = await tx.communication.findUniqueOrThrow({
      where: { id: p.currentId },
    });
    return { p, c };
  }
  async prepare(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    b: D.BulletinWrite,
    existing?: string,
    scope?: { r: AuthRequest; a: BulletinAccess },
    onlyStudents?: string[],
    forceMandatory = false,
    sourceDate?: string,
  ) {
    const author = scope?.r ?? r,
      actor = scope?.a ?? a;
    requireSender(a, b.category);
    if (
      b.kind === "ANNOUNCEMENT" &&
      ![
        "GENERAL",
        "HOLIDAY",
        "EVENT",
        "PARENTS_MEETING",
        "EXAM",
        "URGENT",
      ].includes(b.category)
    )
      this.core.error("E’lon toifasini tekshiring.");
    if (b.telegram)
      this.core.error(
        "Telegram bot hali ulanmagan. Kabinet yoki SMS kanalini tanlang.",
      );
    if (!templateValid(b.body))
      this.core.error("Matnda noma’lum o‘zgaruvchi bor.");
    if (b.body.includes("{qarz}") && b.category !== "FINANCE")
      throw new ForbiddenException();
    if (
      b.kind === "MESSAGE" &&
      (b.banner || b.pinned || b.requireAck || b.expiresAt || b.eventAt)
    )
      this.core.error("Bu maydonlar faqat e’lon uchun.");
    if (b.kind === "ANNOUNCEMENT" && b.sms)
      this.core.error(
        "E’lon uchun kabinet yoki banner tanlanadi. SMS uchun yangi xabar yarating.",
      );
    if (
      b.kind === "ANNOUNCEMENT" &&
      (!b.expiresAt || new Date(b.expiresAt) <= new Date(b.publishAt))
    )
      this.core.error("E’lonning boshlanish va tugash sanalarini tekshiring.");
    if (
      b.kind === "ANNOUNCEMENT" &&
      actor.mode === "TEACHER" &&
      (!actor.homeIds.length ||
        !b.selector.classIds.length ||
        b.selector.classIds.some((id) => !actor.homeIds.includes(id)))
    )
      throw new ForbiddenException();
    if (
      b.attachmentId &&
      !(await tx.bulletinAttachment.count({
        where: {
          id: b.attachmentId,
          schoolId: r.actor.schoolId,
          ownerId: author.actor.id,
          OR: [
            { expiresAt: { gt: new Date() } },
            {
              id: {
                in: (
                  await tx.bulletinPost.findMany({
                    where: {
                      schoolId: r.actor.schoolId,
                      ownerId: author.actor.id,
                      attachmentId: b.attachmentId,
                    },
                    select: { attachmentId: true },
                  })
                ).flatMap((p) => (p.attachmentId ? [p.attachmentId] : [])),
              },
            },
          ],
        },
      }))
    )
      throw new NotFoundException();
    if (
      b.templateId &&
      !(await tx.bulletinTemplate.count({
        where: {
          id: b.templateId,
          schoolId: r.actor.schoolId,
          active: true,
          category: b.category,
          OR: [
            { ownerId: null },
            { ownerId: author.actor.id },
            ...(["DIRECTOR", "DEPUTY"].includes(actor.mode) ? [{}] : []),
          ],
        },
      }))
    )
      throw new NotFoundException();
    const settings = await this.core.settings(tx, r.actor.schoolId),
      mandatory =
        forceMandatory || b.category === "URGENT" || b.category === "FINANCE",
      requested = new Date(
        Math.max(
          Math.floor(Date.now() / 60000) * 60000,
          new Date(b.publishAt).getTime(),
        ),
      ),
      at = nextOpen(requested, settings, mandatory),
      rows = await this.core.resolve(
        tx,
        author,
        actor,
        b.selector,
        b.category,
        onlyStudents,
      );
    if (b.sms && !settings.version)
      this.core.error(
        "SMS segment narxini direktor Sozlamalar tabida tasdiqlasin.",
      );
    if (!rows.length) this.core.error("Ruxsatli qabul qiluvchi topilmadi.");
    const preferences = await tx.bulletinPreference.findMany({
      where: {
        schoolId: r.actor.schoolId,
        userId: { in: rows.flatMap((p) => (p.userId ? [p.userId] : [])) },
      },
    });
    const phoneOwners = new Map<string, Set<string>>();
    for (const p of rows)
      if (p.phone) {
        const set = phoneOwners.get(p.phone) ?? new Set();
        set.add(p.userId ?? p.key);
        phoneOwners.set(p.phone, set);
      }
    for (const p of rows) {
      p.renderedBody = variables(b.body, {
        "o‘quvchi": p.studentNames.join(", ") || p.name,
        sinf: p.classes.join(", "),
        sana: sourceDate ?? schoolClock(at).date,
        qarz: p.debt,
        dars: "",
        fan: "",
        vaqt: schoolClock(at).time,
        ball: "",
        mezon: "",
      });
      if (/\{[^{}]+\}/.test(p.renderedBody))
        this.core.error("Matndagi o‘zgaruvchi uchun manba yetarli emas.");
      if (p.renderedBody.length > 8000)
        this.core.error(
          "Shaxsiylashtirilgan matn katta. Tanlovni toraytiring.",
          413,
        );
      if (b.sms && (b.title + "\n" + p.renderedBody).length > 1000)
        this.core.error("SMS matni uzun. 1 000 belgigacha qisqartiring.");
      if (p.phone && (phoneOwners.get(p.phone)?.size ?? 0) > 1) p.phone = "";
      const pref = preferences.find((f) => f.userId === p.userId);
      p.availableAt = at;
      if (!mandatory && pref && !pref[optionalPreference(b.category)])
        p.suppressedReason = "PREFERENCE";
      p.platformHidden = !mandatory && !!pref && !pref.cabinet;
      if (b.sms && (mandatory || !pref || pref.sms) && p.phone)
        p.segmentUnits = smsSegments(b.title + "\n" + p.renderedBody);
      if (b.expiresAt && p.availableAt >= new Date(b.expiresAt))
        p.suppressedReason = "EXPIRED";
      if (p.suppressedReason) p.segmentUnits = 0;
    }
    const allocations = await tx.$queryRaw<
      { key: string; day: string; count: number }[]
    >(
      Prisma.sql`SELECT p."recipientKey" AS key,(p."availableAt" AT TIME ZONE 'Asia/Tashkent')::date::text AS day,count(*)::int AS count FROM "CommunicationRecipient" p JOIN "Communication" c ON c.id=p."communicationId" AND c."schoolId"=p."schoolId" JOIN "BulletinPost" b ON b."currentId"=c.id AND b."schoolId"=c."schoolId" WHERE p."schoolId"=${r.actor.schoolId} AND p."recipientKey" IN (${Prisma.join(rows.map((p) => Prisma.sql`${p.key}`))}) AND p."suppressedReason" IS NULL AND NOT b.mandatory AND c.status='PUBLISHED' AND p."availableAt">=${new Date(at.getTime() - 86400000)} AND p."availableAt"<${new Date(at.getTime() + 32 * 86400000)} ${existing ? Prisma.sql`AND c.id<>${existing}::uuid` : Prisma.empty} GROUP BY p."recipientKey",(p."availableAt" AT TIME ZONE 'Asia/Tashkent')::date`,
    );
    const hashes = rows.map((p) =>
      digest("bulletin-content:" + b.title + "\n" + p.renderedBody),
    );
    const duplicates = await tx.$queryRaw<{ key: string; hash: string }[]>(
      Prisma.sql`SELECT DISTINCT p."recipientKey" AS key,p."contentHash" AS hash FROM "CommunicationRecipient" p JOIN "Communication" c ON c.id=p."communicationId" AND c."schoolId"=p."schoolId" WHERE p."schoolId"=${r.actor.schoolId} AND c.status='PUBLISHED' AND p."recipientKey" IN (${Prisma.join(rows.map((p) => Prisma.sql`${p.key}`))}) AND p."contentHash" IN (${Prisma.join(hashes)}) AND p."availableAt" BETWEEN ${new Date(at.getTime() - settings.dedupeMinutes * 60000)} AND ${new Date(at.getTime() + settings.dedupeMinutes * 60000)} ${existing ? Prisma.sql`AND c.id<>${existing}::uuid` : Prisma.empty}`,
    );
    for (const p of rows) {
      if (
        !p.suppressedReason &&
        duplicates.some(
          (d) =>
            d.key === p.key &&
            d.hash ===
              digest("bulletin-content:" + b.title + "\n" + p.renderedBody),
        )
      )
        p.suppressedReason = "DUPLICATE";
      if (!mandatory && !p.suppressedReason)
        for (let n = 0; n < 31; n++) {
          const date = schoolClock(p.availableAt).date;
          if (
            (allocations.find((d) => d.key === p.key && d.day === date)
              ?.count ?? 0) < settings.dailyLimit
          )
            break;
          p.availableAt = nextOpen(
            new Date(new Date(date + "T00:00:00+05:00").getTime() + 86400000),
            settings,
          );
          if (n === 30) this.core.error("Kunlik limit band.", 429);
        }
      if (b.expiresAt && p.availableAt >= new Date(b.expiresAt))
        p.suppressedReason = "EXPIRED";
      if (p.suppressedReason) p.segmentUnits = 0;
    }
    // A phone has one budget reservation. One guardian's children are rendered together.
    const seenPhones = new Set<string>();
    for (const p of rows) {
      if (p.segmentUnits) {
        if (seenPhones.has(p.phone)) p.segmentUnits = 0;
        else seenPhones.add(p.phone);
      }
    }
    const requiresApproval =
        rows.filter((p) => !p.suppressedReason).length >
          settings.approvalThreshold ||
        b.category === "URGENT" ||
        (b.kind === "ANNOUNCEMENT" &&
          (b.selector.profileKind === "ALL" || b.banner)),
      units = rows.reduce((s, p) => s + p.segmentUnits, 0);
    const fingerprint = this.core.signature({
      actor: r.actor.id,
      securityVersion: r.actor.securityVersion,
      input: { ...b, fingerprint: undefined },
      settings: { ...settings, smsUnitPrice: settings.smsUnitPrice.toFixed(2) },
      rows: rows.map((p) => ({
        ...p,
        availableAt: p.availableAt.toISOString(),
      })),
    });
    return {
      rows,
      at,
      settings,
      mandatory,
      requiresApproval,
      fingerprint,
      summary: {
        recipients: rows.length,
        platform: rows.filter(
          (p) => p.userId && !p.platformHidden && !p.suppressedReason,
        ).length,
        sms: rows.filter((p) => p.segmentUnits > 0).length,
        segments: units,
        missingPhone: rows.filter((p) => !p.phone).length,
        withoutAccount: rows.filter((p) => !p.userId).length,
        suppressed: rows.filter((p) => p.suppressedReason).length,
        deferred: rows.filter((p) => p.availableAt > at).length,
        requiresApproval,
        estimatedCost:
          settings.version > 0
            ? settings.smsUnitPrice.mul(units).toFixed(2)
            : null,
        firstAt: at.toISOString(),
        lastAt: new Date(
          Math.max(...rows.map((p) => p.availableAt.getTime())),
        ).toISOString(),
      },
      preview: rows.slice(0, 50).map((p) => ({
        name: p.name,
        body: p.renderedBody,
        phone: p.phone
          ? "+" + p.phone.slice(0, 5) + " ••• •• " + p.phone.slice(-2)
          : "—",
        availableAt: p.availableAt.toISOString(),
        suppressed: p.suppressedReason,
      })),
      missing: rows
        .filter((p) => !p.phone)
        .slice(0, 100)
        .map((p) => ({ name: p.name, students: p.studentNames.join(", ") })),
    };
  }
  preview(r: AuthRequest, b: D.BulletinWrite) {
    return this.core.run(r, async (tx, a) => {
      const p = await this.prepare(tx, r, a, b);
      return {
        fingerprint: p.fingerprint,
        summary: p.summary,
        preview: p.preview,
        missing: p.missing,
      };
    });
  }
  editPreview(r: AuthRequest, id: string, b: D.BulletinWrite) {
    return this.core.run(r, async (tx, a) => {
      const { p, c } = await this.target(tx, r, a, id),
        prepared = await this.prepare(
          tx,
          r,
          a,
          b,
          c.id,
          await this.author(tx, r, p),
        );
      return {
        fingerprint: prepared.fingerprint,
        summary: prepared.summary,
        preview: prepared.preview,
        missing: prepared.missing,
      };
    });
  }
  async createContent(
    tx: BulletinTx,
    r: AuthRequest,
    b: D.BulletinWrite,
    prepared: Awaited<ReturnType<BulletinPosts["prepare"]>>,
    ownerId = r.actor.id,
    smsOnly = false,
  ) {
    const id = randomUUID(),
      c = await tx.communication.create({
        data: {
          id,
          schoolId: r.actor.schoolId,
          requestKey: b.key,
          kind: b.kind,
          channel: smsOnly ? "SMS" : b.sms ? "BOTH" : "PLATFORM",
          title: b.title,
          body: b.body,
          audience: {
            type: "SELECTED",
            profileKind: b.selector.profileKind,
            ids: [],
            purpose: b.category === "FINANCE" ? "FINANCE" : "BULLETIN",
            bulletinCategory: b.category,
            bulletinMandatory: prepared.mandatory,
            bulletinInputHash: digest(
              "bulletin-request:" +
                canonical(
                  JSON.parse(JSON.stringify({ ...b, fingerprint: undefined })),
                ),
            ),
          },
          publishAt: prepared.at,
          expiresAt: b.expiresAt ? new Date(b.expiresAt) : null,
          pinned: b.pinned,
          createdById: ownerId,
        },
      });
    await tx.communicationRecipient.createMany({
      data: prepared.rows.map((p) => ({
        schoolId: r.actor.schoolId,
        communicationId: id,
        recipientKey: p.key,
        profileKind: p.profileKind,
        profileId: p.profileId,
        userId: p.userId,
        studentIds: p.studentIds,
        platformHidden: p.platformHidden,
        renderedBody: p.renderedBody,
        availableAt: p.availableAt,
        suppressedReason: p.suppressedReason,
        segmentUnits: p.segmentUnits,
        phoneEncrypted: p.phone ? encrypt(p.phone) : null,
        phoneHash: p.phone ? digest("sms-phone:" + p.phone) : null,
        contentHash: digest(
          "bulletin-content:" + b.title + "\n" + p.renderedBody,
        ),
      })),
    });
    await this.communityAudit(tx, r, "COMMUNICATION_CREATED", id, {
      kind: b.kind,
      recipients: prepared.rows.length,
    });
    return c;
  }
  communityAudit(
    tx: BulletinTx,
    r: AuthRequest,
    action: string,
    id: string,
    data: unknown,
    reason?: string,
  ) {
    return this.core.journal.record(tx, r, action, id, data, undefined, reason);
  }
  save(r: AuthRequest, b: D.BulletinWrite, id?: string) {
    return this.core.run(
      r,
      async (tx, a) => {
        requireSender(a, b.category);
        const prior = id ? await this.target(tx, r, a, id) : null;
        if (
          prior &&
          !["DRAFT", "PENDING", "REJECTED"].includes(prior.p.state) &&
          !(
            prior.p.state === "PUBLISHED" &&
            (prior.c.publishAt > new Date() ||
              (prior.p.kind === "ANNOUNCEMENT" &&
                (!prior.c.expiresAt || prior.c.expiresAt > new Date()))) &&
            !(await tx.communicationRecipient.count({
              where: {
                communicationId: prior.c.id,
                schoolId: r.actor.schoolId,
                smsState: {
                  in: ["SENDING", "ACCEPTED", "DELIVERED", "UNKNOWN"],
                },
              },
            }))
          )
        )
          this.core.error("Yuborilgan xabar tahrirlanmaydi.", 409);

        const duplicate = await tx.communication.findUnique({
          where: {
            schoolId_requestKey: {
              schoolId: r.actor.schoolId,
              requestKey: b.key,
            },
          },
        });
        if (duplicate) {
          const saved = await tx.bulletinPost.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              currentId: duplicate.id,
              ...(id ? {} : { ownerId: r.actor.id }),
              ...(id ? { id } : {}),
            },
          });
          if (
            saved &&
            (duplicate.audience as { bulletinInputHash?: string })
              .bulletinInputHash ===
              digest(
                "bulletin-request:" +
                  canonical(
                    JSON.parse(
                      JSON.stringify({ ...b, fingerprint: undefined }),
                    ),
                  ),
              )
          )
            return { id: saved.id, version: saved.version, replayed: true };
          this.core.error(
            "So‘rov kaliti boshqa mazmun bilan ishlatilgan.",
            409,
          );
        }
        if (prior && prior.p.version !== b.version)
          this.core.error("Xabar yangilangan.", 409);
        const prepared = await this.prepare(
          tx,
          r,
          a,
          b,
          prior?.c.id,
          prior ? await this.author(tx, r, prior.p) : undefined,
        );
        if (!b.fingerprint || !equal(b.fingerprint, prepared.fingerprint))
          this.core.error(
            "Matn, qabul qiluvchi yoki manba o‘zgargan. Qayta oldindan ko‘ring.",
            409,
          );
        if (prior) {
          await tx.communication.update({
            where: { id: prior.c.id },
            data: { status: "WITHDRAWN", version: { increment: 1 } },
          });
          await tx.communicationRecipient.updateMany({
            where: {
              communicationId: prior.c.id,
              schoolId: r.actor.schoolId,
              smsState: "QUEUED",
            },
            data: { smsState: "SKIPPED" },
          });
          await this.communityAudit(
            tx,
            r,
            "COMMUNICATION_WITHDRAWN",
            prior.c.id,
            { status: "WITHDRAWN" },
            "Axborotnoma: yangi tahrir bilan almashtirildi.",
          );
        }
        const c = await this.createContent(
            tx,
            r,
            b,
            prepared,
            prior?.p.ownerId ?? r.actor.id,
          ),
          postId = prior?.p.id ?? randomUUID(),
          data = {
            currentId: c.id,
            kind: b.kind,
            category: b.category,
            state: "DRAFT",
            selector: JSON.parse(JSON.stringify(b.selector)),
            templateId: b.templateId ?? null,
            mandatory: prepared.mandatory,
            banner: b.banner,
            requireAck: b.requireAck,
            eventAt: b.eventAt ? new Date(b.eventAt) : null,
            attachmentId: b.attachmentId ?? null,
            updatedAt: new Date(),
          };
        const post = prior
          ? await tx.bulletinPost.update({
              where: { id: postId },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx.bulletinPost.create({
              data: {
                id: postId,
                schoolId: r.actor.schoolId,
                ownerId: r.actor.id,
                ...data,
              },
            });
        const revision =
          (await tx.bulletinRevision.count({ where: { postId } })) + 1;
        await tx.bulletinRevision.create({
          data: {
            schoolId: r.actor.schoolId,
            postId,
            communicationId: c.id,
            revision,
            reason: prior ? "Yangi qoralama tahriri" : "Birinchi qoralama",
          },
        });
        await this.core.record(
          tx,
          r,
          prior ? "POST_EDITED" : "POST_CREATED",
          postId,
          {
            kind: b.kind,
            category: b.category,
            revision,
            recipients: prepared.rows.length,
          },
        );
        return { id: post.id, version: post.version };
      },
      true,
    );
  }
  async publishEnvelope(
    tx: BulletinTx,
    r: AuthRequest,
    id: string,
    reason: string,
  ) {
    const c = await tx.communication.findUniqueOrThrow({ where: { id } });
    const allocation = await tx.communicationRecipient.findMany({
      where: { schoolId: r.actor.schoolId, communicationId: id },
      orderBy: { recipientKey: "asc" },
    });
    const queue = allocation.filter(
        (x) => x.segmentUnits > 0 && !x.suppressedReason,
      ),
      months = new Map<string, number>();
    for (const x of queue) {
      const month = schoolClock(x.availableAt ?? c.publishAt).date.slice(0, 7);
      months.set(month, (months.get(month) ?? 0) + x.segmentUnits);
    }
    if (queue.length && !this.core.sms.ready())
      this.core.error("SMS hali sozlanmagan. Kabinet kanalini tanlang.", 503);
    for (const [month, units] of months) {
      const budget = await tx.smsBudget.findUnique({
        where: {
          schoolId_month: { schoolId: r.actor.schoolId, month },
        },
      });
      if (!budget || budget.reserved + units > budget.limit)
        this.core.error(month + " uchun SMS segment limiti yetarli emas.");
      await tx.smsBudget.update({
        where: {
          schoolId_month: { schoolId: r.actor.schoolId, month },
        },
        data: {
          reserved: { increment: units },
          version: { increment: 1 },
        },
      });
      await this.communityAudit(
        tx,
        r,
        "SMS_BUDGET_CHANGED",
        r.actor.schoolId + ":" + month,
        { reserved: budget.reserved + units, limit: budget.limit },
      );
    }
    await tx.communicationRecipient.updateMany({
      where: {
        communicationId: id,
        id: { in: queue.map((x) => x.id) },
      },
      data: { smsState: "QUEUED" },
    });
    await tx.communication.update({
      where: { id: id },
      data: { status: "PUBLISHED", version: { increment: 1 } },
    });
    await this.communityAudit(
      tx,
      r,
      "COMMUNICATION_PUBLISHED",
      id,
      {
        recipients: allocation.length,
        reservedSegments: queue.reduce((s, p) => s + p.segmentUnits, 0),
      },
      reason,
    );
    if (queue.length) {
      await tx.communication.update({
        where: { id: id },
        data: {
          smsStartedAt: new Date(),
          smsStartedById: r.actor.id,
          smsSecurityVersion: r.actor.securityVersion,
          version: { increment: 1 },
        },
      });
      await this.communityAudit(tx, r, "COMMUNICATION_SMS_STARTED", id, {
        scheduledAt: c.publishAt,
      });
    }
  }
  input(p: BulletinPost, c: Communication): D.BulletinWrite {
    return Object.assign(new D.BulletinWrite(), {
      key: c.requestKey,
      kind: p.kind,
      category: p.category,
      title: c.title,
      body: c.body,
      selector: p.selector,
      sms: c.channel !== "PLATFORM",
      telegram: false,
      publishAt: c.publishAt.toISOString(),
      expiresAt: c.expiresAt?.toISOString(),
      pinned: c.pinned,
      banner: p.banner,
      requireAck: p.requireAck,
      eventAt: p.eventAt?.toISOString(),
      attachmentId: p.attachmentId ?? undefined,
      templateId: p.templateId ?? undefined,
      version: p.version,
    });
  }
  async author(tx: BulletinTx, r: AuthRequest, p: BulletinPost) {
    const owner = await tx.user.findFirst({
      where: { id: p.ownerId, schoolId: r.actor.schoolId, active: true },
      select: {
        id: true,
        name: true,
        login: true,
        role: true,
        schoolId: true,
        securityVersion: true,
      },
    });
    if (!owner) throw new ForbiddenException();
    const ownerRequest = { ...r, actor: owner, permissions: undefined } as AuthRequest;
    const access = await bulletinAccess(tx, ownerRequest, "create");
    if (!access.send) throw new ForbiddenException();
    requireSender(access, p.category);
    return { r: ownerRequest, a: access };
  }
  ready(r: AuthRequest, id: string) {
    return this.core.run(r, async (tx, a) => {
      const { p, c } = await this.target(tx, r, a, id),
        b = this.input(p, c),
        prepared = await this.prepare(
          tx,
          r,
          a,
          b,
          c.id,
          await this.author(tx, r, p),
        );
      return {
        fingerprint: prepared.fingerprint,
        summary: prepared.summary,
        preview: prepared.preview,
        missing: prepared.missing,
      };
    });
  }
  async decision(
    r: AuthRequest,
    id: string,
    action: "SUBMIT" | "APPROVE" | "REJECT" | "CANCEL",
    b: D.BulletinDecision,
  ) {
    const ownerId = await this.core.run(
      r,
      async (tx, a) => (await this.target(tx, r, a, id)).p.ownerId,
    );
    return this.core.run(
      r,
      async (tx, a) => {
        const { p, c } = await this.target(
          tx,
          r,
          a,
          id,
          action === "APPROVE" || action === "REJECT",
        );
        const old = await tx.auditEvent.findFirst({
          where: {
            actorId: r.actor.id,
            action: "BULLETIN_DECISION",
            entityId: b.key,
          },
          select: { after: true },
        });
        if (old) {
          const after = old.after as { postId: string; action: string };
          if (after.postId !== id || after.action !== action)
            this.core.error(
              "So‘rov kaliti boshqa qaror bilan ishlatilgan.",
              409,
            );
          return { id, replayed: true };
        }
        if (p.version !== b.version)
          this.core.error("Yozuv yangilangan. Qayta oching.", 409);
        if (action === "CANCEL" || action === "REJECT") {
          if (
            action === "CANCEL" &&
            ((p.kind === "MESSAGE" &&
              c.publishAt <= new Date() &&
              c.status === "PUBLISHED") ||
              (p.kind === "MESSAGE" &&
                (await tx.communicationRecipient.count({
                  where: {
                    communicationId: c.id,
                    schoolId: r.actor.schoolId,
                    smsState: {
                      in: ["SENDING", "ACCEPTED", "DELIVERED", "UNKNOWN"],
                    },
                  },
                }))))
          )
            this.core.error(
              "Yuborilgan yoki yuborilishi boshlangan xabar bekor qilinmaydi.",
              409,
            );
          if (action === "REJECT" && p.state !== "PENDING")
            this.core.error("Tasdiq kutilmayapti.", 409);
          await tx.communication.update({
            where: { id: c.id },
            data: { status: "WITHDRAWN", version: { increment: 1 } },
          });
          await tx.communicationRecipient.updateMany({
            where: {
              schoolId: r.actor.schoolId,
              communicationId: c.id,
              smsState: "QUEUED",
            },
            data: { smsState: "SKIPPED" },
          });
          await this.communityAudit(
            tx,
            r,
            "COMMUNICATION_WITHDRAWN",
            c.id,
            { status: "WITHDRAWN" },
            b.reason,
          );
          await tx.bulletinPost.update({
            where: { id },
            data: {
              state: action === "CANCEL" ? "CANCELLED" : "REJECTED",
              version: { increment: 1 },
              updatedAt: new Date(),
            },
          });
        } else {
          if (!["DRAFT", "PENDING", "REJECTED"].includes(p.state))
            this.core.error("Xabar yuborish holatida emas.", 409);
          const input = this.input(p, c),
            prepared = await this.prepare(
              tx,
              r,
              a,
              input,
              c.id,
              await this.author(tx, r, p),
            );
          if (!b.fingerprint || !equal(b.fingerprint, prepared.fingerprint))
            this.core.error(
              "Qabul qiluvchilar yoki sozlamalar o‘zgargan. Qayta oldindan ko‘ring.",
              409,
            );
          const stored = await tx.communicationRecipient.findMany({
            where: { schoolId: r.actor.schoolId, communicationId: c.id },
            orderBy: { recipientKey: "asc" },
          });
          const projection = (x: {
            key: string;
            userId: string | null;
            renderedBody: string;
            studentIds: string[];
            phone: string;
          }) => ({
            key: x.key,
            userId: x.userId,
            body: x.renderedBody,
            students: [...x.studentIds].sort(),
            phone: x.phone ? digest("sms-phone:" + x.phone) : null,
          });
          if (
            canonical(prepared.rows.map(projection)) !==
            canonical(
              stored.map((x) => ({
                key: x.recipientKey,
                userId: x.userId,
                body: x.renderedBody,
                students: [...x.studentIds].sort(),
                phone: x.phoneHash,
              })),
            )
          )
            this.core.error(
              "Auditoriya yoki shaxsiy matn o‘zgargan. Yangi tahrir tayyorlang.",
              409,
            );
          if (action === "SUBMIT" && prepared.requiresApproval && !a.approve) {
            await tx.bulletinPost.update({
              where: { id },
              data: {
                state: "PENDING",
                version: { increment: 1 },
                updatedAt: new Date(),
              },
            });
          } else {
            if (prepared.requiresApproval && !a.approve)
              throw new ForbiddenException();
            // Publication creates a new immutable envelope with the freshly reviewed
            // quiet-hour, consent and daily-limit allocation. The reviewed draft stays.
            await tx.communication.update({
              where: { id: c.id },
              data: { status: "WITHDRAWN", version: { increment: 1 } },
            });
            await this.communityAudit(
              tx,
              r,
              "COMMUNICATION_WITHDRAWN",
              c.id,
              { status: "WITHDRAWN" },
              "Tasdiqlangan yuborish nusxasi yaratildi.",
            );
            const final = await this.createContent(
              tx,
              r,
              { ...input, key: randomUUID() },
              prepared,
              p.ownerId,
            );
            await this.publishEnvelope(tx, r, final.id, b.reason);
            await tx.bulletinRevision.create({
              data: {
                schoolId: r.actor.schoolId,
                postId: id,
                communicationId: final.id,
                smsUnitPrice: prepared.settings.version
                  ? prepared.settings.smsUnitPrice
                  : null,
                revision:
                  (await tx.bulletinRevision.count({ where: { postId: id } })) +
                  1,
                reason: b.reason,
              },
            });
            await tx.bulletinPost.update({
              where: { id },
              data: {
                state: "PUBLISHED",
                currentId: final.id,
                version: { increment: 1 },
                updatedAt: new Date(),
              },
            });
          }
        }
        await this.core.record(
          tx,
          r,
          "POST_CHANGED",
          id,
          { action, version: p.version + 1 },
          b.reason,
        );
        await this.core.record(
          tx,
          r,
          "DECISION",
          b.key,
          { postId: id, action },
          b.reason,
        );
        return { id, replayed: false };
      },
      true,
      [ownerId],
    );
  }
}
