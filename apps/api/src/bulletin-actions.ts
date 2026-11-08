import { ForbiddenException, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { BulletinCore } from "./bulletin-core";
import { BulletinPosts } from "./bulletin-posts";
import { BulletinAccess, BulletinTx } from "./bulletin-types";
import { BulletinDecision, BulletinSelector } from "./bulletin-dto";
import { AuthRequest } from "./security";
import { digest, equal } from "./crypto";
import { smsSegments } from "./bulletin-policy";
@Injectable()
export class BulletinActions {
  constructor(
    readonly core: BulletinCore,
    readonly posts: BulletinPosts,
  ) {}
  async plan(
    tx: BulletinTx,
    r: AuthRequest,
    a: BulletinAccess,
    id: string,
    op: "retry" | "remind",
  ) {
    const { p, c } = await this.posts.target(tx, r, a, id);
    if (
      p.state !== "PUBLISHED" ||
      c.publishAt > new Date() ||
      (c.expiresAt && c.expiresAt <= new Date())
    )
      this.core.error(
        "Faqat faol va yuborilgan yozuv bilan ishlash mumkin.",
        409,
      );
    if (op === "retry" && c.channel === "PLATFORM")
      this.core.error("Bu xabarda SMS kanali yo‘q.");
    if (op === "remind" && p.kind !== "ANNOUNCEMENT")
      this.core.error("Faqat e’lon uchun eslatma.");
    const revisions = await tx.bulletinRevision.findMany({
      where: { schoolId: r.actor.schoolId, postId: id },
      select: { communicationId: true },
      orderBy: { revision: "desc" },
    });
    const published = await tx.communication.findMany({
      where: {
        schoolId: r.actor.schoolId,
        id: { in: revisions.map((x) => x.communicationId) },
        status: "PUBLISHED",
      },
      select: { id: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    const receipts = await tx.communicationRecipient.findMany({
      where: {
        schoolId: r.actor.schoolId,
        communicationId: { in: published.map((x) => x.id) },
      },
      take: 100001,
    });
    receipts.sort(
      (a, b) =>
        revisions.findIndex((x) => x.communicationId === a.communicationId) -
        revisions.findIndex((x) => x.communicationId === b.communicationId),
    );
    if (receipts.length > 100000)
      this.core.error("Tarix katta. Qamrovni toraytiring.", 413);
    const latest = new Map<string, (typeof receipts)[number]>();
    for (const row of receipts)
      if (!latest.has(row.recipientKey)) latest.set(row.recipientKey, row);
    const original = receipts.filter((x) => x.communicationId === c.id);
    const eligible =
      op === "retry"
        ? [...latest.values()].filter(
            (x) =>
              ["FAILED", "SKIPPED"].includes(x.smsState) && !x.suppressedReason,
          )
        : original.filter((x) => !x.seenAt && !x.readAt && !x.suppressedReason);
    const input = {
      ...this.posts.input(p, c),
      key: p.id,
      kind: "MESSAGE",
      publishAt: new Date(Math.floor(Date.now() / 60000) * 60000).toISOString(),
      expiresAt: undefined,
      pinned: false,
      banner: false,
      requireAck: false,
      eventAt: undefined,
      attachmentId: undefined,
      sms: op === "retry",
      ...(op === "remind"
        ? {
            category: "GENERAL",
            title: ("Eslatma: " + c.title).slice(0, 200),
            body:
              "“" +
              c.title +
              "” e’lonini shaxsiy kabinetda ko‘ring. Muhim e’lon uchun “O‘qidim” tasdig‘ini bosing.",
            templateId: undefined,
          }
        : {}),
    };
    const prepared = await this.posts.prepare(
      tx,
      r,
      a,
      input,
      c.id,
      await this.posts.author(tx, r, p),
    );
    prepared.rows = prepared.rows.filter((row) => {
      const old = eligible.find((x) => x.recipientKey === row.key);
      return (
        old &&
        old.studentIds.every((id) => row.studentIds.includes(id)) &&
        old.userId === row.userId
      );
    });
    for (const row of prepared.rows) {
      const old = eligible.find((x) => x.recipientKey === row.key)!;
      if (op === "retry") {
        row.renderedBody = old.renderedBody ?? c.body;
        if (row.suppressedReason === "DUPLICATE") row.suppressedReason = null;
        row.segmentUnits =
          row.phone && !row.suppressedReason
            ? smsSegments(input.title + "\n" + row.renderedBody)
            : 0;
      }
    }
    if (op === "retry")
      prepared.rows = prepared.rows.filter((x) => x.segmentUnits > 0);
    else
      prepared.rows = prepared.rows.filter(
        (x) => x.userId && !x.suppressedReason,
      );
    if (!prepared.rows.length)
      this.core.error(
        op === "retry"
          ? "Aniq yetmagan va joriy raqami tasdiqlangan SMS yo‘q."
          : "Ruxsatli, ko‘rmagan qabul qiluvchi yo‘q.",
      );
    prepared.requiresApproval =
      prepared.rows.length > prepared.settings.approvalThreshold;
    const units = prepared.rows.reduce((n, x) => n + x.segmentUnits, 0);
    prepared.summary = {
      ...prepared.summary,
      recipients: prepared.rows.length,
      platform: op === "retry" ? 0 : prepared.rows.length,
      sms: prepared.rows.filter((x) => x.segmentUnits).length,
      segments: units,
      missingPhone: prepared.rows.filter((x) => !x.phone).length,
      requiresApproval: prepared.requiresApproval,
      estimatedCost: prepared.settings.version
        ? prepared.settings.smsUnitPrice.mul(units).toFixed(2)
        : null,
    };
    const fingerprint = this.core.signature({
      op,
      id,
      version: p.version,
      scope: prepared.fingerprint,
      rows: prepared.rows,
      states: eligible.map((x) => ({
        id: x.id,
        key: x.recipientKey,
        state: x.smsState,
        seen: x.seenAt,
        read: x.readAt,
      })),
    });
    return { p, c, input, prepared, fingerprint };
  }
  preview(r: AuthRequest, id: string, op: "retry" | "remind") {
    return this.core.run(r, async (tx, a) => {
      const x = await this.plan(tx, r, a, id, op);
      return {
        fingerprint: x.fingerprint,
        summary: x.prepared.summary,
        preview: x.prepared.rows.slice(0, 50).map((p) => ({
          name: p.name,
          body: p.renderedBody,
          phone: p.phone
            ? "+" + p.phone.slice(0, 5) + " ••• •• " + p.phone.slice(-2)
            : "—",
          availableAt: p.availableAt,
          suppressed: p.suppressedReason,
        })),
        missing: [],
      };
    });
  }
  execute(
    r: AuthRequest,
    id: string,
    op: "retry" | "remind",
    b: BulletinDecision,
  ) {
    return this.core.run(
      r,
      async (tx, a) => {
        await this.posts.target(tx, r, a, id);
        const old = await tx.bulletinEvent.findUnique({
          where: {
            schoolId_key: {
              schoolId: r.actor.schoolId,
              key: "ACTION:" + b.key,
            },
          },
        });
        if (old) {
          if (old.postId !== id || old.outcome !== op)
            this.core.error(
              "So‘rov kaliti boshqa amal uchun ishlatilgan.",
              409,
            );
          return { id, replayed: true };
        }
        const x = await this.plan(tx, r, a, id, op);
        if (
          x.p.version !== b.version ||
          !b.fingerprint ||
          !equal(x.fingerprint, b.fingerprint)
        )
          this.core.error(
            "Auditoriya yoki holat o‘zgardi. Qayta oldindan ko‘ring.",
            409,
          );
        if (op === "retry") {
          if (x.prepared.requiresApproval && !a.approve)
            throw new ForbiddenException(
              "Ko‘p qabul qiluvchiga qayta yuborish uchun zavuch yoki direktor kerak.",
            );
          const c = await this.posts.createContent(
            tx,
            r,
            { ...x.input, key: b.key },
            x.prepared,
            x.p.ownerId,
            true,
          );
          await this.posts.publishEnvelope(tx, r, c.id, b.reason);
          await tx.bulletinRevision.create({
            data: {
              schoolId: r.actor.schoolId,
              postId: id,
              communicationId: c.id,
              smsUnitPrice: x.prepared.settings.version
                ? x.prepared.settings.smsUnitPrice
                : null,
              revision:
                (await tx.bulletinRevision.count({ where: { postId: id } })) +
                1,
              reason: "SMS qayta yuborish: " + b.reason,
            },
          });
          await this.core.record(
            tx,
            r,
            "SMS_RETRY",
            id,
            { attempt: c.id, recipients: x.prepared.rows.length },
            b.reason,
          );
        } else {
          for (const profileKind of ["GUARDIAN", "STUDENT", "STAFF"]) {
            const rows = x.prepared.rows.filter(
              (p) => p.profileKind === profileKind,
            );
            if (!rows.length) continue;
            const selector = Object.assign(
                new BulletinSelector(),
                x.p.selector,
                { profileKind, ids: rows.map((p) => p.profileId) },
              ),
              input = { ...x.input, key: randomUUID(), selector };
            const prepared = { ...x.prepared, rows },
              c = await this.posts.createContent(tx, r, input, prepared),
              postId = randomUUID(),
              pending = x.prepared.requiresApproval && !a.approve;
            await tx.bulletinPost.create({
              data: {
                id: postId,
                schoolId: r.actor.schoolId,
                ownerId: r.actor.id,
                currentId: c.id,
                kind: "MESSAGE",
                category: "GENERAL",
                state: pending ? "PENDING" : "PUBLISHED",
                selector: JSON.parse(JSON.stringify(selector)),
                sourceKey: "REMINDER:" + b.key + ":" + profileKind,
              },
            });
            await tx.bulletinRevision.create({
              data: {
                schoolId: r.actor.schoolId,
                postId,
                communicationId: c.id,
                revision: 1,
                reason: "E’lonni ko‘rmaganlarga eslatma",
              },
            });
            if (!pending)
              await this.posts.publishEnvelope(tx, r, c.id, b.reason);
            await this.core.record(
              tx,
              r,
              "REMINDER_CREATED",
              postId,
              {
                original: id,
                recipients: rows.length,
                state: pending ? "PENDING" : "PUBLISHED",
              },
              b.reason,
            );
          }
        }
        await tx.bulletinEvent.create({
          data: {
            schoolId: r.actor.schoolId,
            key: "ACTION:" + b.key,
            postId: id,
            outcome: op,
          },
        });
        await this.core.record(
          tx,
          r,
          "ACTION",
          r.actor.schoolId + ":ACTION:" + b.key,
          { op, postId: id },
          b.reason,
        );
        return {
          id,
          replayed: false,
          pending: op === "remind" && x.prepared.requiresApproval && !a.approve,
        };
      },
      true,
    );
  }
  async refresh(
    r: AuthRequest,
    id: string,
    b: { page: number; date?: string },
  ) {
    const day = await this.core.run(r, async (tx, a) => {
      await this.posts.target(tx, r, a, id);
      const versions = await tx.bulletinRevision.findMany({
          where: { schoolId: r.actor.schoolId, postId: id },
          select: { communicationId: true },
        }),
        p = await tx.communicationRecipient.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            communicationId: { in: versions.map((v) => v.communicationId) },
            smsState: "ACCEPTED",
            attemptedAt: { not: null },
          },
          orderBy: { attemptedAt: "asc" },
          select: { attemptedAt: true },
        });
      return (
        b.date ??
        new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tashkent" }).format(
          p?.attemptedAt ?? new Date(),
        )
      );
    });
    if (!this.core.sms.ready())
      this.core.error("SMS provayderi ulanmagan.", 503);
    let statuses: Awaited<ReturnType<typeof this.core.sms.statuses>>;
    try {
      statuses = await this.core.sms.statuses(day, b.page);
    } catch {
      this.core.error("Provayderdan holat olinmadi. Keyin tekshiring.", 503);
    }
    return this.core.run(
      r,
      async (tx, a) => {
        await this.posts.target(tx, r, a, id);
        const versions = await tx.bulletinRevision.findMany({
            where: { schoolId: r.actor.schoolId, postId: id },
            select: { communicationId: true },
          }),
          rows = await tx.communicationRecipient.findMany({
            where: {
              schoolId: r.actor.schoolId,
              communicationId: { in: versions.map((v) => v.communicationId) },
              smsState: "ACCEPTED",
              providerId: { in: statuses.map((s) => s.id) },
            },
            take: 101,
          });
        let updated = 0;
        for (const row of rows) {
          const status = statuses.find(
            (s) =>
              s.id === row.providerId &&
              digest("sms-phone:" + s.phone) === row.phoneHash,
          );
          if (!status || status.state === "ACCEPTED") continue;
          await tx.communicationRecipient.update({
            where: { id: row.id },
            data: { smsState: status.state },
          });
          await this.posts.communityAudit(
            tx,
            r,
            "COMMUNICATION_SMS_RESULT",
            row.communicationId,
            { recipientId: row.id, state: status.state },
          );
          updated++;
        }
        await this.core.record(tx, r, "SMS_STATUS_REFRESHED", id, {
          updated,
          date: day,
          page: b.page,
        });
        return { updated, page: b.page, hasNext: statuses.length === 100 };
      },
      true,
    );
  }
}
