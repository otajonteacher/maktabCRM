import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Database } from "./database";
import { StaffOfficeCore, OfficeTx } from "./staff-office-core";
import { SmsProvider } from "./sms-provider";
import { StaffTelegramProvider } from "./staff-telegram";
import { AuthRequest } from "./security";
import { SettingsError } from "./settings-rules";
import {
  BirthdayQuery,
  BirthdayExport,
  StaffGreeting,
  BirthdayPolicyBody,
  StaffBulkAction,
} from "./staff-office-dto";
import {
  birthdayInfo,
  birthdayOccurrence,
  greetingTemplates,
  validateGreeting,
  renderGreeting,
  greetingSchedule,
} from "./staff-birthday-rules";
import { encrypt, canonical, digest } from "./crypto";
import { schoolToday, dateOnly } from "./student-rules";
import { schoolClock } from "./school-clock";
import { staffTypes } from "./staff-directory";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
export const birthdayDefaults = {
  enabled: false,
  channel: "SMS",
  minute: 480,
  scope: "ALL",
  staffTypes: [] as string[],
  template: greetingTemplates.SIMPLE,
  jubileeEnabled: true,
  jubileeTemplate: greetingTemplates.JUBILEE,
  skipHidden: true,
  retirementEnabled: false,
  retirementAge: null as number | null,
  blockOnLeave: false,
  passwordReminder: true,
  version: 0,
};
const profile = {
  id: true,
  employeeNo: true,
  firstName: true,
  lastName: true,
  middleName: true,
  staffType: true,
  employmentStatus: true,
  active: true,
  phone: true,
  userId: true,
  startDate: true,
} as const;
@Injectable()
export class StaffBirthdaysService {
  constructor(
    readonly core: StaffOfficeCore,
    readonly db: Database,
    readonly sms: SmsProvider,
    readonly telegram: StaffTelegramProvider,
  ) {}
  async people(tx: OfficeTx, r: AuthRequest) {
    if (!(await this.core.access(tx, r)).manage) throw new ForbiddenException();
    const [people, details, prefs] = await Promise.all([
      tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          active: true,
          employmentStatus: { not: "LEFT" },
          startDate: { lte: dateOnly(schoolToday()) },
        },
        select: profile,
        take: 10001,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      }),
      tx.staffProfileDetails.findMany({
        where: { schoolId: r.actor.schoolId },
        select: { staffId: true, birthDate: true, birthdayHidden: true },
      }),
      tx.staffSelfPreference.findMany({
        where: { schoolId: r.actor.schoolId },
        select: {
          staffId: true,
          birthdayHidden: true,
          telegramChatEncrypted: true,
        },
      }),
    ]);
    if (people.length > 10000 || details.length > 10000)
      throw new SettingsError("Xodimlar hajmi katta.", 413);
    return people.map((p) => {
      const e = details.find((e) => e.staffId === p.id),
        pref = prefs.find((e) => e.staffId === p.id);
      return {
        id: p.id,
        name: [p.lastName, p.firstName].join(" "),
        firstName: p.firstName,
        lastName: p.lastName,
        employeeNo: p.employeeNo,
        staffType: p.staffType,
        typeName: staffTypes[p.staffType as keyof typeof staffTypes],
        phone: p.phone,
        hasTelegram: !!pref?.telegramChatEncrypted,
        hidden: !!e?.birthdayHidden || !!pref?.birthdayHidden,
        birthDate: e?.birthDate || null,
        birthday: e?.birthDate ? birthdayInfo(e.birthDate) : null,
      };
    });
  }
  list(r: AuthRequest, q: BirthdayQuery) {
    return this.core.run(r, async (tx) => {
      const a = await this.core.access(tx, r),
        all = await this.people(tx, r),
        visible = all.filter((p) => !p.hidden),
        known = visible.filter((p) => p.birthday),
        missing = visible.filter((p) => !p.birthDate),
        today = schoolToday(),
        month = q.month || today.slice(0, 7),
        monthNumber = Number(month.slice(5)),
        year = Number(month.slice(0, 4)),
        upcoming = known
          .filter((p) => p.birthday!.days <= 30)
          .sort(
            (a, b) =>
              a.birthday!.days - b.birthday!.days ||
              a.name.localeCompare(b.name),
          ),
        search = (p: (typeof all)[number]) =>
          !q.q ||
          (p.name + " " + p.employeeNo)
            .toLowerCase()
            .includes(q.q.toLowerCase()),
        policy = await tx.staffBirthdayPolicy.findUnique({
          where: { schoolId: r.actor.schoolId },
        });
      const weekEnd = 7;
      const week = upcoming.filter(
          (p) => p.birthday!.days > 0 && p.birthday!.days < weekEnd,
        ),
        todayPeople = upcoming.filter((p) => p.birthday!.days === 0);
      let rows =
        q.view === "MISSING"
          ? missing
          : q.view === "MONTH"
            ? known.filter((p) => p.birthday!.month === monthNumber)
            : q.view === "YEAR"
              ? known
              : q.view === "JUBILEE"
                ? known.filter((p) => p.birthday!.jubilee)
                : upcoming;
      rows = rows
        .filter(search)
        .filter(
          (p) =>
            !q.day ||
            (p.birthday &&
              birthdayOccurrence(p.birthDate!, year).getUTCDate() === q.day),
        );
      if (q.view === "MONTH" || q.view === "YEAR")
        rows.sort(
          (a, b) =>
            a.birthday!.month - b.birthday!.month ||
            a.birthday!.day - b.birthday!.day ||
            a.name.localeCompare(b.name),
        );
      const clean = (p: (typeof all)[number]) => ({
        id: p.id,
        name: p.name,
        firstName: p.firstName,
        lastName: p.lastName,
        employeeNo: p.employeeNo,
        staffType: p.staffType,
        typeName: p.typeName,
        phone: p.phone,
        hasTelegram: p.hasTelegram,
        ...(p.birthday ? { birthday: p.birthday } : { birthday: null }),
      });
      return {
        today,
        month,
        access: a,
        summary: {
          today: todayPeople.length,
          week: week.length,
          upcoming: upcoming.length,
          missing: missing.length,
          hidden: all.filter((p) => p.hidden).length,
        },
        todayItems: todayPeople.map(clean),
        weekItems: week.map(clean),
        upcomingItems: upcoming
          .filter((p) => p.birthday!.days >= weekEnd && p.birthday!.days > 0)
          .map(clean),
        items: rows.slice((q.page - 1) * 25, q.page * 25).map(clean),
        total: rows.length,
        page: q.page,
        pages: Math.max(1, Math.ceil(rows.length / 25)),
        calendar: known
          .filter((p) => p.birthday!.month === monthNumber)
          .map((p) => ({
            id: p.id,
            name: p.name,
            day: birthdayOccurrence(p.birthDate!, year).getUTCDate(),
          })),
        missingItems: missing.slice(0, 25).map(clean),
        retirement:
          a.director && policy?.retirementEnabled && policy.retirementAge
            ? known
                .filter(
                  (p) =>
                    p.birthday!.turningAge >= policy.retirementAge! - 1 &&
                    p.birthday!.age < policy.retirementAge!,
                )
                .map(clean)
            : [],
        smsReady: this.sms.ready(),
        telegramReady: this.telegram.ready(),
        templates: greetingTemplates,
      };
    });
  }
  settings(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => {
        const policy = await tx.staffBirthdayPolicy.findUnique({
            where: { schoolId: r.actor.schoolId },
          }),
          history = await this.historyRows(tx, r),
          a = await this.core.access(tx, r);
        return {
          ...(policy || birthdayDefaults),
          smsReady: this.sms.ready(),
          telegramReady: this.telegram.ready(),
          access: a,
          history,
          templates: greetingTemplates,
        };
      },
      "manage",
    );
  }
  async historyRows(tx: OfficeTx, r: AuthRequest) {
    const rows = await tx.staffNotification.findMany({
        where: {
          schoolId: r.actor.schoolId,
          kind: { in: ["BIRTHDAY", "BIRTHDAY_AUTO"] },
        },
        select: {
          id: true,
          staffId: true,
          channel: true,
          state: true,
          createdAt: true,
          scheduledAt: true,
          finishedAt: true,
          kind: true,
          batchId: true,
        },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      people = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: rows.map((p) => p.staffId) },
        },
        select: { id: true, firstName: true, lastName: true },
      });
    return rows.map((row) => ({
      ...row,
      name: people.find((p) => p.id === row.staffId)
        ? [
            people.find((p) => p.id === row.staffId)!.lastName,
            people.find((p) => p.id === row.staffId)!.firstName,
          ].join(" ")
        : "Xodim",
    }));
  }
  saveSettings(r: AuthRequest, b: BirthdayPolicyBody) {
    validateGreeting(b.template);
    validateGreeting(b.jubileeTemplate);
    if (!b.skipHidden)
      throw new SettingsError(
        "Kunini yashirgan xodimga avtomatik tabrik yuborilmaydi.",
      );
    if (b.retirementEnabled && !b.retirementAge)
      throw new SettingsError("Yosh chegarasini kiriting.");
    if (b.scope === "TYPES" && !b.staffTypes.length)
      throw new SettingsError("Xodim turini tanlang.");
    if (
      b.enabled &&
      ((b.channel !== "TELEGRAM" && !this.sms.ready()) ||
        (b.channel !== "SMS" && !this.telegram.ready()))
    )
      throw new SettingsError("Tanlangan kanal provayderi sozlanmagan.", 409);
    return this.core.run(
      r,
      async (tx) => {
        const old = await tx.staffBirthdayPolicy.findUnique({
          where: { schoolId: r.actor.schoolId },
        });
        if ((old?.version || 0) !== b.version)
          throw new SettingsError("Sozlama yangilangan.", 409);
        const { version, ...data } = b,
          row = await tx.staffBirthdayPolicy.upsert({
            where: { schoolId: r.actor.schoolId },
            create: {
              schoolId: r.actor.schoolId,
              ...data,
              retirementAge: b.retirementAge || null,
              createdById: r.actor.id,
              version: 1,
            },
            update: {
              ...data,
              retirementAge: b.retirementAge || null,
              createdById: r.actor.id,
              version: { increment: 1 },
            },
          });
        await this.core.record(
          tx,
          r,
          "STAFF_BIRTHDAY_POLICY_CHANGED",
          r.actor.schoolId,
          {
            enabled: b.enabled,
            channel: b.channel,
            minute: b.minute,
            scope: b.scope,
            version: row.version,
            retirementEnabled: b.retirementEnabled,
          },
          "Tug‘ilgan kun va kirish eslatmalari sozlamasi",
        );
        return { version: row.version };
      },
      "director",
    );
  }
  async queue(
    tx: OfficeTx,
    r: AuthRequest,
    b: StaffGreeting,
    kind = "BIRTHDAY",
  ) {
    validateGreeting(b.template);
    const all = await this.people(tx, r),
      chosen = all.filter((p) => b.ids.includes(p.id));
    if (chosen.length !== b.ids.length) throw new NotFoundException();
    if (kind !== "PASSWORD_REMINDER" && chosen.some((p) => p.hidden))
      throw new SettingsError(
        "Kunini yashirgan xodim tabrik ro‘yxatiga kirmaydi.",
      );
    const scheduledAt = greetingSchedule(b.scheduledLocal),
      school = await tx.school.findUniqueOrThrow({
        where: { id: r.actor.schoolId },
        select: { name: true },
      }),
      channels = b.channel === "BOTH" ? ["SMS", "TELEGRAM"] : [b.channel];
    const old = await tx.staffOfficeOperation.findUnique({
        where: {
          schoolId_ownerId_requestKey: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            requestKey: b.requestKey,
          },
        },
      }),
      fingerprint = canonical({
        ids: [...b.ids].sort(),
        channel: b.channel,
        template: b.template,
        scheduledLocal: b.scheduledLocal || "",
        kind,
      });
    if (old) {
      if (old.fingerprint !== fingerprint)
        throw new SettingsError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
      return old.result;
    }
    if (
      (channels.includes("SMS") && !this.sms.ready()) ||
      (channels.includes("TELEGRAM") && !this.telegram.ready())
    )
      throw new SettingsError("Tanlangan kanal hali sozlanmagan.", 409);
    const batchId = randomUUID();
    for (const p of chosen)
      for (const channel of channels) {
        const text = renderGreeting(b.template, p.firstName, school.name),
          row = await tx.staffNotification.create({
            data: {
              schoolId: r.actor.schoolId,
              batchId,
              staffId: p.id,
              ownerId: r.actor.id,
              ownerVersion: r.actor.securityVersion,
              requestKey: b.requestKey,
              kind,
              channel,
              contentEncrypted: encrypt(text),
              scheduledAt,
            },
          });
        await this.core.record(
          tx,
          r,
          "STAFF_NOTIFICATION_QUEUED",
          row.id,
          {
            staffId: p.id,
            channel,
            kind,
            scheduledAt: scheduledAt.toISOString(),
          },
          b.reason,
        );
      }
    const result = {
        batchId,
        count: chosen.length,
        scheduledAt: scheduledAt.toISOString(),
      },
      op = await tx.staffOfficeOperation.create({
        data: {
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          requestKey: b.requestKey,
          fingerprint,
          result,
        },
      });
    await this.core.record(
      tx,
      r,
      "STAFF_GREETING_QUEUED",
      op.id,
      { batchId, count: chosen.length, channel: b.channel },
      b.reason,
    );
    return result;
  }
  greet(r: AuthRequest, b: StaffGreeting) {
    return this.core.run(r, (tx) => this.queue(tx, r, b), "manage");
  }
  reminder(r: AuthRequest, b: StaffBulkAction) {
    return this.core.run(
      r,
      async (tx) => {
        const all = await this.people(tx, r),
          people = all.filter((p) => b.ids.includes(p.id));
        if (people.length !== b.ids.length) throw new NotFoundException();
        const profiles = await tx.staffProfile.findMany({
          where: { schoolId: r.actor.schoolId, id: { in: b.ids } },
          select: {
            id: true,
            user: { select: { mustChangePassword: true, active: true } },
          },
        });
        const ids = profiles
          .filter((p) => p.user?.active && p.user.mustChangePassword)
          .map((p) => p.id);
        if (!ids.length)
          throw new SettingsError(
            "Vaqtinchalik paroli bor faol hisob tanlanmagan.",
          );
        return this.queue(
          tx,
          r,
          {
            ids,
            requestKey: b.requestKey,
            reason: b.reason,
            channel: "SMS",
            template:
              "Hurmatli {ism}! Tizimdagi vaqtinchalik parolingizni almashtiring. Muddati tugagan bo‘lsa, administratordan yangisini so‘rang. {maktab}",
          },
          "PASSWORD_REMINDER",
        );
      },
      "manage",
    );
  }
  async export(r: AuthRequest, q: BirthdayExport) {
    return this.core.run(
      r,
      async (tx) => {
        const all = (await this.people(tx, r)).filter(
          (p) =>
            p.birthday &&
            !p.hidden &&
            (!q.month || p.birthday!.month === Number(q.month.slice(5))),
        );
        await this.core.record(
          tx,
          r,
          "STAFF_BIRTHDAYS_EXPORTED",
          r.actor.schoolId,
          { count: all.length, format: q.format, month: q.month || "YEAR" },
        );
        if (q.format === "ICS") {
          const fold = (line: string) => {
            let out = "",
              bytes = 0;
            for (const ch of line) {
              const n = Buffer.byteLength(ch);
              if (bytes + n > 75) {
                out += "\r\n ";
                bytes = 1;
              }
              out += ch;
              bytes += n;
            }
            return out;
          };
          const esc = (v: string) =>
              v
                .replace(/\\/g, "\\\\")
                .replace(/[,;]/g, (v) => "\\" + v)
                .replace(/\r?\n/g, "\\n"),
            year = q.month
              ? Number(q.month.slice(0, 4))
              : new Date(schoolToday()).getUTCFullYear();
          return Buffer.from(
            [
              "BEGIN:VCALENDAR",
              "VERSION:2.0",
              "PRODID:-//MaktabCRM//Staff birthdays//UZ",
              "CALSCALE:GREGORIAN",
              ...all.flatMap((p) => {
                const start = birthdayOccurrence(p.birthDate!, year)
                  .toISOString()
                  .slice(0, 10)
                  .replace(/-/g, "");
                return [
                  "BEGIN:VEVENT",
                  "UID:" +
                    digest("staff-birthday:" + r.actor.schoolId + ":" + p.id) +
                    "@maktabcrm",
                  "DTSTAMP:" +
                    new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) +
                    "Z",
                  "DTSTART;VALUE=DATE:" + start,
                  "RRULE:FREQ=YEARLY",
                  "SUMMARY:" + esc(p.name + " — tug‘ilgan kun"),
                  "END:VEVENT",
                ];
              }),
              "END:VCALENDAR",
              "",
            ]
              .map(fold)
              .join("\r\n"),
            "utf8",
          );
        }
        return zipParts(
          workbookParts([
            {
              name: "Tug‘ilgan kunlar",
              xml: worksheet(
                [
                  [
                    "Xodim",
                    "Kod",
                    "Turi",
                    "Kun",
                    "Oy",
                    "Yosh (faqat vakolatli kadrlar uchun)",
                  ],
                  ...all.map((p) => [
                    p.name,
                    p.employeeNo,
                    p.typeName,
                    String(p.birthday!.day),
                    String(p.birthday!.month),
                    String(p.birthday!.age),
                  ]),
                ],
                [38, 18, 25, 10, 10, 38],
              ),
            },
          ]),
        );
      },
      "export",
    );
  }
}
