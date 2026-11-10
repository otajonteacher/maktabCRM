import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { BulletinCore } from "./bulletin-core";
import { BulletinPosts } from "./bulletin-posts";
import { BulletinDelivery } from "./bulletin-delivery";
import { BulletinSelector, BulletinWrite } from "./bulletin-dto";
import { bulletinAccess } from "./bulletin-access";
import { BulletinTx, rules, templateBodies } from "./bulletin-types";
import { bulletinSources, Source } from "./bulletin-sources";
import { AuthRequest } from "./security";
@Injectable()
export class BulletinWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopped = false;
  private cursor = "";
  constructor(
    readonly core: BulletinCore,
    readonly posts: BulletinPosts,
    readonly delivery: BulletinDelivery,
  ) {}
  onModuleInit() {
    if (process.env.NODE_ENV === "test") return;
    this.timer = setInterval(() => {
      if (!this.busy && !this.stopped) {
        this.busy = true;
        this.once()
          .catch(() => {})
          .finally(() => (this.busy = false));
      }
    }, 10000);
    this.timer.unref();
  }
  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }
  async once() {
    const schools = await this.core.db.school.findMany({
      where: { id: { gt: this.cursor } },
      select: { id: true },
      orderBy: { id: "asc" },
      take: 5,
    });
    if (!schools.length) {
      this.cursor = "";
      return;
    }
    for (const school of schools) {
      this.cursor = school.id;
      const owner = await this.core.db.user.findFirst({
        where: { schoolId: school.id, active: true, role: "DIRECTOR" },
        select: { id: true },
      });
      if (!owner) continue;
      await this.core.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM "User" WHERE id=${owner.id}::uuid FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "School" WHERE id=${school.id} FOR UPDATE`;
          const u = await tx.user.findFirst({
            where: {
              id: owner.id,
              schoolId: school.id,
              active: true,
              role: "DIRECTOR",
            },
          });
          if (!u) return;
          const r = {
            actor: {
              id: u.id,
              name: u.name,
              login: u.login,
              role: u.role,
              schoolId: u.schoolId,
              securityVersion: u.securityVersion,
            },
          } as AuthRequest;
          if (!(await this.delivery.workerContext(tx, school.id))) return;
          const abandoned = await tx.bulletinAttachment.findMany({
            where: {
              schoolId: school.id,
              expiresAt: { lt: new Date() },
              encrypted: { not: "" },
            },
            select: { id: true },
            take: 20,
          });
          for (const file of abandoned) {
            if (
              await tx.bulletinPost.count({
                where: { schoolId: school.id, attachmentId: file.id },
              })
            )
              continue;
            await tx.bulletinAttachment.update({
              where: { id: file.id },
              data: { encrypted: "" },
            });
            await this.core.record(tx, r, "ATTACHMENT_EXPIRED", file.id, {
              payloadPurged: true,
            });
          }
          const enabled = await tx.bulletinRule.findMany({
              where: { schoolId: school.id, enabled: true },
              orderBy: { key: "asc" },
            }),
            a = await bulletinAccess(tx, r);
          let processed = 0;
          for (const rule of enabled) {
            const sources = await bulletinSources(
              tx,
              school.id,
              rule.key,
              rule.cursorAt ?? new Date(),
            );
            for (const source of sources) {
              if (processed >= 30) break;
              const existing = await tx.bulletinEvent.findUnique({
                where: {
                  schoolId_key: { schoolId: school.id, key: source.key },
                },
              });
              if (existing) continue;
              const outcome = await this.emit(tx, r, a, rule, source);
              await tx.bulletinEvent.create({
                data: {
                  schoolId: school.id,
                  key: source.key,
                  postId: outcome.id,
                  outcome: outcome.state,
                },
              });
              await this.core.record(
                tx,
                r,
                "SOURCE_PROCESSED",
                school.id + ":" + source.key,
                { rule: rule.key, outcome: outcome.state, postId: outcome.id },
              );
              processed++;
            }
          }
        },
        { maxWait: 5000, timeout: 60000 },
      );
    }
  }
  async emit(
    tx: BulletinTx,
    r: AuthRequest,
    a: Awaited<ReturnType<typeof bulletinAccess>>,
    rule: {
      key: string;
      sms: boolean;
      quiet: boolean;
      dailyLimit: number;
      templateId: string | null;
    },
    source: Source,
  ) {
    const spec = rules.find((x) => x[0] === rule.key)!;
    let ids = source.ids;
    if (source.studentId && source.profileKind === "GUARDIAN" && !ids.length) {
      const now = new Date();
      ids = (
        await tx.studentGuardian.findMany({
          where: {
            schoolId: r.actor.schoolId,
            studentId: source.studentId,
            notifications: true, cabinetAccess: true,
            ...(spec[2] === "FINANCE" ? { financialAccess: true } : {}),
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
            guardian: { active: true, deletedAt: null, mergedIntoId: null },
          },
          select: { guardianId: true },
          take: 101,
        })
      ).map((p) => p.guardianId);
      if (!ids.length) return { id: null, state: "NO_RECIPIENT" };
    }
    const selector = Object.assign(new BulletinSelector(), {
        profileKind: source.profileKind,
        ids,
        classIds: source.classIds ?? [],
        ...(source.studentId ? { sourceStudentIds: [source.studentId] } : {}),
      }),
      now = new Date(),
      template = rule.templateId
        ? await tx.bulletinTemplate.findFirst({
            where: {
              id: rule.templateId,
              schoolId: r.actor.schoolId,
              active: true,
              system: true,
              key: rule.key,
            },
          })
        : null;
    const input = Object.assign(new BulletinWrite(), {
      key: randomUUID(),
      kind: "MESSAGE",
      category: spec[2],
      title: source.title ?? spec[1],
      body:
        (template?.body ?? templateBodies[rule.key]) +
        (source.body ? "\n" + source.body : ""),
      selector,
      sms:
        rule.sms &&
        this.core.sms.ready() &&
        (await this.core.settings(tx, r.actor.schoolId)).version > 0,
      publishAt: (source.at ?? now).toISOString(),
    });
    // Exact source child is server-owned metadata, never an input permission.
    let prepared: Awaited<ReturnType<BulletinPosts["prepare"]>>;
    try {
      prepared = await this.posts.prepare(
        tx,
        r,
        a,
        input,
        undefined,
        undefined,
        source.studentId ? [source.studentId] : undefined,
        source.mandatory,
        source.date,
      );
    } catch (e) {
      const status = (e as { getStatus?: () => number }).getStatus?.();
      if (status === 404 || status === 403)
        return { id: null, state: "INELIGIBLE" };
      if ((e as { message?: string }).message?.includes("qabul qiluvchi"))
        return { id: null, state: "NO_RECIPIENT" };
      throw e;
    }
    if (source.mandatory) {
      prepared.mandatory = true;
      for (const row of prepared.rows)
        if (row.suppressedReason === "PREFERENCE") row.suppressedReason = null;
    }

    // The shared daily cap applies too. A rule's smaller cap is enforced below.
    const ruleCounts = await tx.$queryRaw<
      { key: string; day: string; n: number }[]
    >(
      Prisma.sql`SELECT p."recipientKey" AS key,(p."availableAt" AT TIME ZONE 'Asia/Tashkent')::date::text AS day,count(*)::int AS n FROM "CommunicationRecipient" p JOIN "BulletinPost" b ON b."currentId"=p."communicationId" AND b."schoolId"=p."schoolId" WHERE p."schoolId"=${r.actor.schoolId} AND p."recipientKey" IN (${Prisma.join(prepared.rows.map((p) => p.key))}) AND b."sourceKey" LIKE ${"SOURCE:" + rule.key + ":%"} AND NOT b.mandatory AND p."suppressedReason" IS NULL AND p."availableAt">=${new Date(Math.min(...prepared.rows.map((p) => p.availableAt.getTime())) - 86400000)} AND p."availableAt"<=${new Date(Math.max(...prepared.rows.map((p) => p.availableAt.getTime())) + 86400000)} AND b.state='PUBLISHED' GROUP BY p."recipientKey",(p."availableAt" AT TIME ZONE 'Asia/Tashkent')::date`,
    );
    for (const row of prepared.rows)
      if (
        (ruleCounts.find(
          (p) =>
            p.key === row.key &&
            p.day ===
              new Intl.DateTimeFormat("sv-SE", {
                timeZone: "Asia/Tashkent",
              }).format(row.availableAt),
        )?.n ?? 0) >= rule.dailyLimit &&
        !prepared.mandatory
      ) {
        row.suppressedReason = "RULE_LIMIT";
        row.segmentUnits = 0;
      }
    // A configured SMS budget is checked atomically by publishEnvelope. If it
    // cannot fit, retain the cabinet message and record the explicit fallback.
    if (input.sms) {
      const months = new Map<string, number>();
      for (const row of prepared.rows) {
        const month = new Intl.DateTimeFormat("sv-SE", {
          timeZone: "Asia/Tashkent",
        })
          .format(row.availableAt)
          .slice(0, 7);
        months.set(month, (months.get(month) ?? 0) + row.segmentUnits);
      }
      for (const [month, units] of months) {
        const budget = await tx.smsBudget.findUnique({
          where: { schoolId_month: { schoolId: r.actor.schoolId, month } },
        });
        if (!budget || budget.reserved + units > budget.limit) {
          input.sms = false;
          for (const row of prepared.rows) row.segmentUnits = 0;
          break;
        }
      }
    }
    const c = await this.posts.createContent(tx, r, input, prepared),
      id = randomUUID();
    await tx.bulletinPost.create({
      data: {
        id,
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        currentId: c.id,
        kind: "MESSAGE",
        category: spec[2],
        state: "PUBLISHED",
        selector: JSON.parse(JSON.stringify(selector)),
        mandatory: prepared.mandatory,
        sourceKey: source.key,
        templateId: template?.id,
      },
    });
    await tx.bulletinRevision.create({
      data: {
        schoolId: r.actor.schoolId,
        postId: id,
        communicationId: c.id,
        smsUnitPrice: prepared.settings.version
          ? prepared.settings.smsUnitPrice
          : null,
        revision: 1,
        reason: "Avtomatik: " + spec[1],
      },
    });
    await this.posts.publishEnvelope(
      tx,
      r,
      c.id,
      "Direktor yoqqan avtomatik qoida: " + spec[1],
    );
    await this.core.record(tx, r, "AUTOMATIC_PUBLISHED", id, {
      rule: rule.key,
      source: source.key,
      recipients: prepared.rows.length,
      sms: input.sms,
    });
    return {
      id,
      state: rule.sms && !input.sms ? "CABINET_SMS_UNAVAILABLE" : "PUBLISHED",
    };
  }
}
