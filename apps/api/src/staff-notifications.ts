import { Injectable, OnModuleInit, OnModuleDestroy } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Prisma, StaffNotification } from "@prisma/client";
import { Database } from "./database";
import { SmsProvider } from "./sms-provider";
import { StaffTelegramProvider } from "./staff-telegram";
import { birthdayDefaults } from "./staff-birthdays";
import { birthdayInfo, renderGreeting } from "./staff-birthday-rules";
import { schoolClock } from "./school-clock";
import { schoolToday, dateOnly } from "./student-rules";
import { encrypt, decrypt, digest } from "./crypto";
import { audit } from "./audit";
type Tx = Prisma.TransactionClient;
@Injectable()
export class StaffNotificationWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  constructor(
    private db: Database,
    private sms: SmsProvider,
    private telegram: StaffTelegramProvider,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.tick().catch(() => {}), 30000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  record(tx: Tx, action: string, id: string, data: Record<string, unknown>) {
    return audit(tx, {
      actorId: null,
      actorName: "Xodimlar eslatma xizmati",
      actorRole: "SYSTEM",
      action,
      entityId: id,
      after: JSON.parse(JSON.stringify(data)),
    });
  }
  async ownerAllowed(
    tx: Tx,
    n: Pick<StaffNotification, "ownerId" | "ownerVersion" | "schoolId">,
  ) {
    const u = await tx.user.findFirst({
      where: {
        id: n.ownerId,
        schoolId: n.schoolId,
        active: true,
        mustChangePassword: false,
        securityVersion: n.ownerVersion,
      },
      select: { id: true, role: true, name: true },
    });
    if (!u) return null;
    if (u.role === "DIRECTOR") return u;
    if (
      u.role !== "ASSISTANT" ||
      !(await tx.staffAccessPermission.count({
        where: {
          schoolId: n.schoolId,
          userId: u.id,
          canRead: true,
          canManage: true,
        },
      })) ||
      !(await tx.staffProfile.count({
        where: {
          schoolId: n.schoolId,
          userId: u.id,
          active: true,
          employmentStatus: { not: "LEFT" },
        },
      }))
    )
      return null;
    return u;
  }
  async plan() {
    const schools = await this.db.school.findMany({
      select: { id: true, name: true },
      take: 100,
    });
    const clock = schoolClock();
    for (const school of schools) {
      const policy = await this.db.staffBirthdayPolicy.findUnique({
          where: { schoolId: school.id },
        }),
        settings = policy || birthdayDefaults,
        owner = await this.db.user.findFirst({
          where: {
            schoolId: school.id,
            active: true,
            role: "DIRECTOR",
            mustChangePassword: false,
            ...(policy?.createdById ? { id: policy.createdById } : {}),
          },
          select: { id: true, securityVersion: true },
        });
      if (!owner) continue;
      const people = await this.db.staffProfile.findMany({
        where: {
          schoolId: school.id,
          active: true,
          employmentStatus: { not: "LEFT" },
          startDate: { lte: dateOnly(clock.date) },
        },
        select: {
          id: true,
          firstName: true,
          staffType: true,
          userId: true,
          user: { select: { active: true, mustChangePassword: true } },
        },
        take: 10001,
      });
      if (people.length > 10000) continue;
      const [details, prefs, security] = await Promise.all([
        this.db.staffProfileDetails.findMany({
          where: { schoolId: school.id },
          select: { staffId: true, birthDate: true, birthdayHidden: true },
        }),
        this.db.staffSelfPreference.findMany({
          where: { schoolId: school.id },
          select: { staffId: true, birthdayHidden: true },
        }),
        this.db.staffAccountSecurity.findMany({
          where: { schoolId: school.id, temporaryExpiresAt: { not: null } },
          select: { userId: true, temporaryIssuedAt: true },
        }),
      ]);
      for (const p of people) {
        const d = details.find((d) => d.staffId === p.id),
          hidden =
            !!d?.birthdayHidden ||
            prefs.some((e) => e.staffId === p.id && e.birthdayHidden),
          info = d?.birthDate ? birthdayInfo(d.birthDate) : null;
        const jobs: {
          kind: string;
          channel: string;
          key: string;
          text: string;
          policyVersion: number | null;
        }[] = [];
        if (
          settings.enabled &&
          clock.minute >= settings.minute &&
          info?.days === 0 &&
          !hidden &&
          (settings.scope === "ALL" ||
            (settings.scope === "TEACHERS" && p.staffType === "TEACHER") ||
            (settings.scope === "TYPES" &&
              (settings.staffTypes as string[]).includes(p.staffType)))
        ) {
          const template =
            settings.jubileeEnabled && info.jubilee
              ? settings.jubileeTemplate
              : settings.template;
          for (const channel of settings.channel === "BOTH"
            ? ["SMS", "TELEGRAM"]
            : [settings.channel])
            if (channel === "SMS" ? this.sms.ready() : this.telegram.ready())
              jobs.push({
                kind: "BIRTHDAY_AUTO",
                channel,
                key: "BIRTHDAY_AUTO:" + clock.date,
                text: renderGreeting(template, p.firstName, school.name),
                policyVersion: policy?.version || 0,
              });
        }
        const meta = security.find((s) => s.userId === p.userId),
          age = meta?.temporaryIssuedAt
            ? Math.floor(
                (Date.now() - meta.temporaryIssuedAt.getTime()) / 86400000,
              )
            : 0;
        if (
          settings.passwordReminder &&
          clock.minute >= 480 &&
          p.user?.active &&
          p.user.mustChangePassword &&
          [1, 3, 6, 7].includes(age) &&
          this.sms.ready()
        )
          jobs.push({
            kind: "PASSWORD_REMINDER",
            channel: "SMS",
            key: "PASSWORD_REMINDER:" + clock.date,
            text: renderGreeting(
              age >= 7
                ? "Hurmatli {ism}! Vaqtinchalik parol muddati tugagan. Administratordan yangisini so‘rang. {maktab}"
                : "Hurmatli {ism}! Vaqtinchalik parolingizni almashtirishni unutmang. {maktab}",
              p.firstName,
              school.name,
            ),
            policyVersion: null,
          });
        for (const job of jobs)
          await this.db.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "School" WHERE id=${school.id} FOR UPDATE`;
            if (
              await tx.staffNotification.count({
                where: {
                  schoolId: school.id,
                  staffId: p.id,
                  requestKey: job.key,
                  channel: job.channel,
                },
              })
            )
              return;
            const row = await tx.staffNotification.create({
              data: {
                schoolId: school.id,
                staffId: p.id,
                batchId: randomUUID(),
                ownerId: owner.id,
                ownerVersion: owner.securityVersion,
                kind: job.kind,
                channel: job.channel,
                requestKey: job.key,
                contentEncrypted: encrypt(job.text),
                scheduledAt: new Date(),
                policyVersion: job.policyVersion,
              },
            });
            await this.record(tx, "STAFF_NOTIFICATION_PLANNED", row.id, {
              staffId: p.id,
              kind: job.kind,
              channel: job.channel,
            });
          });
      }
    }
  }
  async claim(id: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.staffNotification.findUnique({ where: { id } });
      if (!initial) return null;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${initial.ownerId}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "School" WHERE id=${initial.schoolId} FOR UPDATE`;
      const n = await tx.staffNotification.findUnique({ where: { id } });
      if (!n || n.state !== "PENDING" || n.scheduledAt > new Date())
        return null;
      const owner = await this.ownerAllowed(tx, n),
        p = await tx.staffProfile.findFirst({
          where: {
            id: n.staffId,
            schoolId: n.schoolId,
            active: true,
            employmentStatus: { not: "LEFT" },
            startDate: { lte: dateOnly(schoolToday()) },
          },
          select: {
            id: true,
            phone: true,
            user: { select: { active: true, mustChangePassword: true } },
            staffType: true,
          },
        }),
        d = await tx.staffProfileDetails.findUnique({
          where: { staffId: n.staffId },
          select: { birthDate: true, birthdayHidden: true },
        }),
        pref = await tx.staffSelfPreference.findUnique({
          where: { staffId: n.staffId },
          select: { birthdayHidden: true, telegramChatEncrypted: true },
        }),
        policy = await tx.staffBirthdayPolicy.findUnique({
          where: { schoolId: n.schoolId },
        });
      let state: string | undefined;
      if (
        !owner ||
        !p ||
        (n.kind.startsWith("BIRTHDAY") &&
          (d?.birthdayHidden || pref?.birthdayHidden)) ||
        (n.kind === "PASSWORD_REMINDER" &&
          (!p?.user?.active || !p?.user?.mustChangePassword))
      )
        state = "SKIPPED";
      if (
        n.kind === "BIRTHDAY_AUTO" &&
        (!policy?.enabled ||
          policy.version !== n.policyVersion ||
          !d?.birthDate ||
          birthdayInfo(d.birthDate).days !== 0)
      )
        state = "SKIPPED";
      const text = decrypt(n.contentEncrypted),
        phone = p?.phone.replace(/^\+/, "") || "",
        chat = pref?.telegramChatEncrypted
          ? decrypt(pref.telegramChatEncrypted)
          : "";
      if (!state && n.channel === "SMS" && !/^\d{8,15}$/.test(phone))
        state = "NO_PHONE";
      if (!state && n.channel === "TELEGRAM" && !/^\d{1,18}$/.test(chat))
        state = "NO_TELEGRAM";
      if (
        !state &&
        !(n.channel === "SMS" ? this.sms.ready() : this.telegram.ready())
      )
        state = "PROVIDER_OFFLINE";
      if (!state && n.channel === "SMS") {
        const key = {
            schoolId: n.schoolId,
            month: schoolClock().date.slice(0, 7),
          },
          units = text.length <= 70 ? 1 : Math.ceil(text.length / 67),
          budget = await tx.smsBudget.findUnique({
            where: { schoolId_month: key },
          });
        if (!budget || budget.reserved + units > budget.limit)
          state = "NO_BUDGET";
        else {
          await tx.smsBudget.update({
            where: { schoolId_month: key },
            data: { reserved: { increment: units }, version: { increment: 1 } },
          });
          await audit(tx, {
            actorId: owner!.id,
            actorName: owner!.name,
            actorRole: owner!.role,
            action: "SMS_BUDGET_CHANGED",
            entityId: key.schoolId + ":" + key.month,
            after: {
              reserved: budget.reserved + units,
              limit: budget.limit,
              source: "STAFF_NOTIFICATION",
              notificationId: n.id,
            },
          });
        }
      }
      await tx.staffNotification.update({
        where: { id },
        data: {
          state: state || "SENDING",
          ...(state ? { finishedAt: new Date() } : {}),
        },
      });
      await this.record(
        tx,
        state ? "STAFF_NOTIFICATION_SKIPPED" : "STAFF_NOTIFICATION_STARTED",
        id,
        { state: state || "SENDING", kind: n.kind, channel: n.channel },
      );
      return state ? null : { n, text, phone, chat };
    });
  }
  async dispatch(id: string) {
    const claimed = await this.claim(id);
    if (!claimed) return;
    const { n, text, phone, chat } = claimed;
    const live = await this.db
      .$transaction(async (tx) => {
        const owner = await this.ownerAllowed(tx, n),
          p = await tx.staffProfile.findFirst({
            where: {
              id: n.staffId,
              schoolId: n.schoolId,
              active: true,
              employmentStatus: { not: "LEFT" },
            },
            select: {
              phone: true,
              user: { select: { active: true, mustChangePassword: true } },
            },
          }),
          pref = await tx.staffSelfPreference.findUnique({
            where: { staffId: n.staffId },
          }),
          extra = await tx.staffProfileDetails.findUnique({
            where: { staffId: n.staffId },
            select: { birthdayHidden: true },
          });
        return (
          !!owner &&
          !!p &&
          (n.kind === "PASSWORD_REMINDER"
            ? !!p.user?.active && p.user.mustChangePassword
            : !pref?.birthdayHidden && !extra?.birthdayHidden) &&
          (n.channel === "SMS"
            ? p.phone.replace(/^\+/, "") === phone
            : !!pref?.telegramChatEncrypted &&
              decrypt(pref.telegramChatEncrypted) === chat)
        );
      })
      .catch(() => false);
    const state = !live
      ? "SKIPPED"
      : n.channel === "SMS"
        ? (await this.sms.send(phone, text)).state
        : await this.telegram.send(chat, text);
    await this.db.$transaction(async (tx) => {
      await tx.staffNotification.updateMany({
        where: { id, state: "SENDING" },
        data: { state, finishedAt: new Date() },
      });
      await this.record(tx, "STAFF_NOTIFICATION_FINISHED", id, {
        state,
        channel: n.channel,
      });
    });
  }
  async bindTelegram() {
    if (!this.telegram.ready()) return;
    const key = this.telegram.botName()!,
      cursor = await this.db.staffBotCursor.findUnique({ where: { id: key } }),
      offset = Number(cursor?.offset || 0n);
    if (!Number.isSafeInteger(offset)) return;
    const updates = await this.telegram.updates(offset);
    for (const update of updates) {
      if (!Number.isSafeInteger(update.update_id) || update.update_id < offset)
        continue;
      const message = update.message,
        match = /^\/start(?:@[A-Za-z0-9_]+)? staff_([a-f0-9]{48})$/.exec(
          message?.text || "",
        );
      if (
        match &&
        message?.chat?.type === "private" &&
        message.from?.id === message.chat.id &&
        !message.from.is_bot &&
        Number.isSafeInteger(message.chat.id) &&
        message.chat.id > 0
      )
        await this.db.$transaction(async (tx) => {
          const hash = digest("staff-telegram:" + match[1]),
            chat = String(message.chat!.id),
            [result] = await tx.$queryRaw<
              { id: string | null }[]
            >`SELECT staff_bind_telegram(${hash},${digest("staff-telegram-chat:" + chat)},${encrypt(chat)}) AS id`;
          if (result.id)
            await this.record(tx, "STAFF_TELEGRAM_LINKED", result.id, {
              linked: true,
            });
        });
      await this.db.staffBotCursor.upsert({
        where: { id: key },
        create: { id: key, offset: BigInt(update.update_id + 1) },
        update: { offset: BigInt(update.update_id + 1) },
      });
    }
  }
  async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.bindTelegram().catch(() => {});
      await this.plan();
      const rows = await this.db.staffNotification.findMany({
        where: { state: "PENDING", scheduledAt: { lte: new Date() } },
        select: { id: true },
        orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
        take: 25,
      });
      for (const row of rows) await this.dispatch(row.id).catch(() => {});
      const uncertain = await this.db.staffNotification.findMany({
        where: {
          state: "SENDING",
          scheduledAt: { lt: new Date(Date.now() - 600000) },
        },
        select: { id: true },
        take: 100,
      });
      for (const n of uncertain)
        await this.db.$transaction(async (tx) => {
          await tx.staffNotification.updateMany({
            where: { id: n.id, state: "SENDING" },
            data: { state: "UNKNOWN", finishedAt: new Date() },
          });
          await this.record(tx, "STAFF_NOTIFICATION_UNCERTAIN", n.id, {
            state: "UNKNOWN",
          });
        });
    } finally {
      this.busy = false;
    }
  }
}
