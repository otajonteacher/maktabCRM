import { revokeUserSessions } from "./user-revocation";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  HttpException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { BulletinCore } from "./bulletin-core";
import { AuthRequest } from "./security";
import {
  BulletinAccess,
  BulletinTx,
  rules,
  templateBodies,
} from "./bulletin-types";
import * as D from "./bulletin-dto";
import { requireSender } from "./bulletin-access";
import { cap, templateValid } from "./bulletin-policy";
import {
  BulletinInitializationError,
  BulletinInitializationStage,
} from "./bulletin-initialization-error";
const ru: Record<string, string> = {
  ATTENDANCE:
    "Уважаемые родители, {o‘quvchi}: отсутствие или опоздание на урок {sana}.",
  LOW_GRADE:
    "{o‘quvchi}: зафиксирован низкий результат. Подробности в личном кабинете.",
  TERM_RESULT: "{sinf}: результаты четверти доступны в личном кабинете.",
  POINT:
    "{o‘quvchi}: добавлена запись о дисциплине. Подробности в личном кабинете.",
  APPEAL: "Ваше обращение рассмотрено. Результат в личном кабинете.",
  THRESHOLD:
    "{sinf}: требуется мера по дисциплине. Проверьте список в кабинете.",
  PAYMENT_DUE: "{o‘quvchi}: срок оплаты {sana}. Подробности в личном счёте.",
  DEBT: "{o‘quvchi}: задолженность {qarz} сум. Подробности в личном счёте.",
  RECEIPT: "Оплата за {o‘quvchi} принята. Квитанция в личном кабинете.",
  SCHEDULE:
    "{sinf}: напоминание об уроке или экзамене. Дата: {sana}. Подробности в кабинете.",
  BIRTHDAY: "{o‘quvchi}, поздравляем с днём рождения!",
};
@Injectable()
export class BulletinConfig {
  constructor(readonly core: BulletinCore) {}
  async ensureTemplates(tx: BulletinTx, r: AuthRequest) {
    const existing = await tx.bulletinTemplate.findMany({
      where: { schoolId: r.actor.schoolId, system: true },
      select: { key: true, language: true },
    });
    for (const rule of rules)
      for (const language of ["uz", "ru"])
        if (
          !existing.some((t) => t.key === rule[0] && t.language === language)
        ) {
          const id = randomUUID(),
            body = language === "uz" ? templateBodies[rule[0]] : ru[rule[0]];
          await tx.bulletinTemplate.create({
            data: {
              id,
              schoolId: r.actor.schoolId,
              key: rule[0],
              name: rule[1],
              category: rule[2],
              language,
              body,
              system: true,
            },
          });
          await tx.bulletinTemplateVersion.create({
            data: {
              schoolId: r.actor.schoolId,
              templateId: id,
              version: 0,
              body,
              name: rule[1],
              actorId: r.actor.id,
            },
          });
          await this.core.record(tx, r, "TEMPLATE_CREATED", id, {
            system: true,
            key: rule[0],
            language,
            version: 0,
          });
        }
  }
  templateWhere(
    r: AuthRequest,
    a: BulletinAccess,
  ): Prisma.BulletinTemplateWhereInput {
    return {
      schoolId: r.actor.schoolId,
      active: true,
      ...(a.mode === "ACCOUNTANT"
        ? { category: "FINANCE" }
        : !a.finance
          ? { category: { not: "FINANCE" } }
          : {}),
      ...(a.mode === "DIRECTOR" || (a.mode === "DEPUTY" && a.approve)
        ? {}
        : { OR: [{ ownerId: null }, { ownerId: r.actor.id }] }),
    };
  }
  async catalog(r: AuthRequest) {
    let stage: BulletinInitializationStage = "SESSION";
    try {
      return await this.core.run(
        r,
        async (tx, a) => {
          requireSender(a);
          stage = "INITIALIZE";
          await this.ensureTemplates(tx, r);
          stage = "CHOICES";
          const choices = await this.core.choices(tx, r, a);
          stage = "TEMPLATES";
          const templates = await tx.bulletinTemplate.findMany({
            where: this.templateWhere(r, a),
            orderBy: [{ system: "desc" }, { name: "asc" }, { language: "asc" }],
            take: 501,
          });
          if (templates.length > 500)
            this.core.error("Shablonlar soni katta.", 413);
          stage = "SETTINGS";
          const settings = await this.core.settings(tx, r.actor.schoolId);
          stage = "BUDGET";
          const budget = await tx.smsBudget.findUnique({
            where: {
              schoolId_month: {
                schoolId: r.actor.schoolId,
                month: new Intl.DateTimeFormat("sv-SE", {
                  timeZone: "Asia/Tashkent",
                })
                  .format(new Date())
                  .slice(0, 7),
              },
            },
          });
          const result = {
            access: a,
            ...choices,
            templates: templates.map((t) => ({
              id: t.id,
              key: t.key,
              name: t.name,
              category: t.category,
              body: t.body,
              language: t.language,
              system: t.system,
              version: t.version,
              editable:
                t.ownerId === r.actor.id ||
                a.mode === "DIRECTOR" ||
                (a.mode === "DEPUTY" && a.approve),
            })),
            settings: {
              ...settings,
              smsUnitPrice: settings.smsUnitPrice.toFixed(2),
            },
            smsReady: this.core.sms.ready(),
            telegramReady: false,
            budget:
              a.settings && budget
                ? {
                    month: budget.month,
                    limit: budget.limit,
                    reserved: budget.reserved,
                    version: budget.version,
                  }
                : null,
          };
          stage = "COMMIT";
          return result;
        },
        true,
      );
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      throw new BulletinInitializationError(stage, error);
    }
  }
  budget(r: AuthRequest, month: string) {
    return this.core.run(r, async (tx, a) => {
      if (!a.settings) throw new ForbiddenException();
      const b = await tx.smsBudget.findUnique({
        where: { schoolId_month: { schoolId: r.actor.schoolId, month } },
      });
      return {
        month,
        limit: b?.limit ?? 0,
        reserved: b?.reserved ?? 0,
        version: b?.version ?? 0,
      };
    });
  }
  settings(r: AuthRequest, b?: D.BulletinSettingsBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.settings) throw new ForbiddenException();
        const old = await this.core.settings(tx, r.actor.schoolId);
        if (!b)
          return {
            ...old,
            smsUnitPrice: old.smsUnitPrice.toFixed(2),
            smsReady: this.core.sms.ready(),
            telegramReady: false,
          };
        if (old.version !== b.version)
          this.core.error("Sozlamalar o‘zgargan. Qayta oching.", 409);
        const data = {
          quietStart: b.quietStart,
          quietEnd: b.quietEnd,
          dailyLimit: b.dailyLimit,
          approvalThreshold: b.approvalThreshold,
          dedupeMinutes: b.dedupeMinutes,
          smsUnitPrice: new Prisma.Decimal(b.smsUnitPrice),
        };
        const row = await tx.bulletinSettings.upsert({
          where: { schoolId: r.actor.schoolId },
          create: { schoolId: r.actor.schoolId, ...data, version: 1 },
          update: { ...data, version: { increment: 1 } },
        });
        await this.core.record(
          tx,
          r,
          "SETTINGS_CHANGED",
          r.actor.schoolId,
          {
            ...data,
            smsUnitPrice: row.smsUnitPrice.toFixed(2),
            version: row.version,
          },
          b.reason,
        );
        return { ...row, smsUnitPrice: row.smsUnitPrice.toFixed(2) };
      },
      !!b,
    );
  }
  templates(r: AuthRequest, q: D.BulletinQuery) {
    return this.core.run(
      r,
      async (tx, a) => {
        requireSender(a, q.category);
        await this.ensureTemplates(tx, r);
        const where = {
          ...this.templateWhere(r, a),
          ...(q.category ? { category: q.category } : {}),
          ...(q.language ? { language: q.language } : {}),
          ...(q.search
            ? { name: { contains: q.search, mode: "insensitive" as const } }
            : {}),
        };
        const [items, total] = await Promise.all([
          tx.bulletinTemplate.findMany({
            where,
            orderBy: [{ system: "desc" }, { name: "asc" }],
            take: 25,
            skip: (q.page - 1) * 25,
          }),
          tx.bulletinTemplate.count({ where }),
        ]);
        return { items, total, page: q.page, hasNext: q.page * 25 < total };
      },
      true,
    );
  }
  template(r: AuthRequest, b: D.BulletinTemplateBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        requireSender(a, b.category);
        if (!templateValid(b.body))
          this.core.error("Shablonda noma’lum o‘zgaruvchi bor.");
        const old = b.id
          ? await tx.bulletinTemplate.findFirst({
              where: { ...this.templateWhere(r, a), id: b.id },
            })
          : null;
        if (b.id && !old) throw new NotFoundException();
        if (
          old &&
          old.ownerId !== r.actor.id &&
          !(a.mode === "DIRECTOR" || (a.mode === "DEPUTY" && a.approve))
        )
          throw new ForbiddenException();
        if ((old?.version ?? 0) !== b.version)
          this.core.error("Shablon yangilangan.", 409);
        if (old?.system && old.category !== b.category)
          this.core.error("Tizim shabloni toifasi o‘zgarmaydi.");
        if (
          !old &&
          (await tx.bulletinTemplate.count({
            where: { schoolId: r.actor.schoolId },
          })) >= 500
        )
          this.core.error("Shablonlar chegarasiga yetildi.", 413);
        const data = {
            name: b.name,
            body: b.body,
            category: b.category,
            language: b.language,
          },
          id = old?.id ?? randomUUID(),
          version = old ? old.version + 1 : 0;
        if (old)
          await tx.bulletinTemplate.update({
            where: { id },
            data: { ...data, version },
          });
        else
          await tx.bulletinTemplate.create({
            data: {
              id,
              schoolId: r.actor.schoolId,
              ownerId:
                a.mode === "DIRECTOR" || (a.mode === "DEPUTY" && a.approve)
                  ? null
                  : r.actor.id,
              key: "CUSTOM_" + id,
              ...data,
            },
          });
        await tx.bulletinTemplateVersion.create({
          data: {
            schoolId: r.actor.schoolId,
            templateId: id,
            version,
            body: b.body,
            name: b.name,
            actorId: r.actor.id,
          },
        });
        await this.core.record(
          tx,
          r,
          "TEMPLATE_CHANGED",
          id,
          { version, category: b.category, language: b.language },
          b.reason,
        );
        return { id, version };
      },
      true,
    );
  }
  history(r: AuthRequest, id: string) {
    return this.core.run(r, async (tx, a) => {
      requireSender(a);
      if (
        !(await tx.bulletinTemplate.count({
          where: { ...this.templateWhere(r, a), id },
        }))
      )
        throw new NotFoundException();
      return tx.bulletinTemplateVersion.findMany({
        where: { schoolId: r.actor.schoolId, templateId: id },
        select: { version: true, name: true, body: true, createdAt: true },
        orderBy: { version: "desc" },
        take: 100,
      });
    });
  }
  rules(r: AuthRequest, b?: D.BulletinRuleBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        requireSender(a);
        if (b) {
          if (
            !b.quiet &&
            !["THRESHOLD", "DEBT", "PAYMENT_DUE", "RECEIPT"].includes(b.key)
          )
            this.core.error("Oddiy xabar tinch soatlarda yuborilmaydi.");
          if (!a.settings) throw new ForbiddenException();
          const key = { schoolId: r.actor.schoolId, key: b.key },
            old = await tx.bulletinRule.findUnique({
              where: { schoolId_key: key },
            });
          if ((old?.version ?? 0) !== b.version)
            this.core.error("Avtomatik qoida yangilangan.", 409);
          if (
            b.templateId &&
            !(await tx.bulletinTemplate.count({
              where: {
                schoolId: r.actor.schoolId,
                id: b.templateId,
                system: true,
                key: b.key,
              },
            }))
          )
            throw new NotFoundException();
          const data = {
            enabled: b.enabled,
            sms: b.sms,
            quiet: b.quiet,
            dailyLimit: b.dailyLimit,
            templateId: b.templateId ?? null,
          };
          await tx.bulletinRule.upsert({
            where: { schoolId_key: key },
            create: { ...key, ...data, cursorAt: new Date(), version: 1 },
            update: { ...data, version: { increment: 1 } },
          });
          await this.core.record(
            tx,
            r,
            "RULE_CHANGED",
            key.schoolId + ":" + key.key,
            { ...data, version: b.version + 1 },
            b.reason,
          );
        }
        const saved = await tx.bulletinRule.findMany({
          where: { schoolId: r.actor.schoolId },
        });
        const automatic = await tx.bulletinPost.findMany({
          where: {
            schoolId: r.actor.schoolId,
            sourceKey: { startsWith: "SOURCE:" },
            createdAt: {
              gte: new Date(
                new Intl.DateTimeFormat("sv-SE", {
                  timeZone: "Asia/Tashkent",
                }).format(new Date()) + "T00:00:00+05:00",
              ),
            },
          },
          select: { sourceKey: true, category: true, currentId: true },
          take: 10001,
        });
        cap(automatic);
        let accessible = automatic.filter((p) =>
          a.mode === "ACCOUNTANT"
            ? p.category === "FINANCE"
            : a.finance || p.category !== "FINANCE",
        );
        if (a.mode === "TEACHER") {
          const receipts = await tx.communicationRecipient.findMany({
            where: {
              schoolId: r.actor.schoolId,
              communicationId: { in: accessible.map((p) => p.currentId) },
            },
            select: { communicationId: true, studentIds: true },
            take: 100001,
          });
          cap(receipts, 100000);
          accessible = accessible.filter((p) =>
            receipts
              .filter((x) => x.communicationId === p.currentId)
              .every(
                (x) =>
                  x.studentIds.length > 0 &&
                  x.studentIds.every((id) => a.studentIds.includes(id)),
              ),
          );
        }
        return {
          items: rules.map((rule) => ({
            key: rule[0],
            name: rule[1],
            category: rule[2],
            audience: rule[3],
            today: accessible.filter((p) =>
              p.sourceKey?.startsWith("SOURCE:" + rule[0] + ":"),
            ).length,
            enabled: [
              "ATTENDANCE",
              "LOW_GRADE",
              "POINT",
              "THRESHOLD",
              "SCHEDULE",
            ].includes(rule[0]),
            sms: false,
            quiet: true,
            dailyLimit: 1,
            version: 0,
            ...(saved.find((s) => s.key === rule[0])
              ? (() => {
                  const s = saved.find((s) => s.key === rule[0])!;
                  return {
                    enabled: s.enabled,
                    sms: s.sms,
                    quiet: s.quiet,
                    dailyLimit: s.dailyLimit,
                    version: s.version,
                    templateId:
                      !a.finance && rule[2] === "FINANCE"
                        ? undefined
                        : s.templateId,
                  };
                })()
              : {}),
          })),
          editable: a.settings,
        };
      },
      !!b,
    );
  }
  preferences(r: AuthRequest, b?: D.BulletinPreferenceBody) {
    return this.core.run(
      r,
      async (tx) => {
        const key = { schoolId: r.actor.schoolId, userId: r.actor.id },
          old = await tx.bulletinPreference.findUnique({
            where: { schoolId_userId: key },
          }),
          fallback = {
            ...key,
            attendance: true,
            grades: true,
            discipline: true,
            announcements: true,
            cabinet: true,
            sms: true,
            version: 0,
          };
        if (!b) return old ?? fallback;
        if ((old?.version ?? 0) !== b.version)
          this.core.error("Xabar sozlamalari yangilangan.", 409);
        const { version, ...data } = b;
        const row = await tx.bulletinPreference.upsert({
          where: { schoolId_userId: key },
          create: { ...key, ...data, version: 1 },
          update: { ...data, version: { increment: 1 } },
        });
        await this.core.record(tx, r, "PREFERENCE_CHANGED", r.actor.id, {
          ...data,
          version: row.version,
        });
        return row;
      },
      !!b,
    );
  }
  permission(r: AuthRequest, id: string, b?: D.BulletinPermissionBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.settings) throw new ForbiddenException();
        if (
          !(await tx.user.count({
            where: {
              id,
              schoolId: r.actor.schoolId,
              role: "ASSISTANT",
              active: true,
            },
          }))
        )
          throw new NotFoundException();
        const key = { schoolId: r.actor.schoolId, userId: id },
          old = await tx.bulletinPermission.findUnique({
            where: { schoolId_userId: key },
          });
        if (!b)
          return (
            old ?? {
              ...key,
              canSend: false,
              canApprove: false,
              canExport: false,
              version: 0,
            }
          );
        if ((old?.version ?? 0) !== b.version)
          this.core.error("Vakolat yangilangan.", 409);
        if ((b.canApprove || b.canExport) && !b.canSend)
          this.core.error("Tasdiqlash/eksport uchun yuborish huquqi kerak.");
        const { version, reason, ...data } = b;
        const row = await tx.bulletinPermission.upsert({
          where: { schoolId_userId: key },
          create: { ...key, ...data, version: 1 },
          update: { ...data, version: { increment: 1 } },
        });
        await this.core.record(tx, r, "PERMISSION_CHANGED", id, data, reason);
        await revokeUserSessions(tx, r, id, reason);
        return row;
      },
      !!b,
      [id],
    );
  }
}
