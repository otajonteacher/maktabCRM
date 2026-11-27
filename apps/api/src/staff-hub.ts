import { SecurityCore } from "./security-core";
import { staffCabinetRole } from "./staff-appointment";
import { operationalGrant } from "./operational-page-permissions";
import {sessionIdleMs} from './security-policy';
import {restoreMaskedPhone} from './masked-input';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  OnModuleInit,
  OnModuleDestroy,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomInt, randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import QRCode from "qrcode";
import { StaffOfficeCore } from "./staff-office-core";
import { Database } from "./database";
import { UsersService } from "./users";
import { StaffDirectoryService, staffTypes } from "./staff-directory";
import { AuthRequest } from "./security";
import { SettingsError } from "./settings-rules";
import { teacherLoginStem } from "./staff-credentials";
import { schoolClock } from "./school-clock";
import { schoolToday, dateOnly } from "./student-rules";
import { encrypt, decrypt, canonical } from "./crypto";
import { config } from "./config";
import { SmsProvider } from "./sms-provider";
import { TeachingAssignmentService } from "./teaching-assignments";
import { sanitizeExcuseDocument } from "./excuse-document";
import { brandImage } from "./branding";
import {
  staffPrintPdf,
  staffIdCardBounds,
  StaffPrintCard,
} from "./staff-print";
import { workbookParts, worksheet } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import * as D from "./staff-hub-dto";
type Tx = Prisma.TransactionClient;
export type StaffLoginCard = {
  id: string;
  profileId: string;
  name: string;
  employeeNo: string;
  phone: string;
  login: string;
  role: string;
  cabinetRole: string;
  version: number;
  password: string;
  position?: string;
};
type Card = StaffLoginCard;
type Payload = {
  purpose?: "PASSWORD_RESET" | "STAFF_LOGIN";
  sessionId?: string;
  fingerprint: string;
  cards: Card[];
  skipped: number;
  message?: string;
  formats?: { pdf: boolean; excel: boolean };
};
export const cabinetNames: Record<string, string> = {
  TEACHER: "Ustoz",
  DEPUTY: "Zavuch",
  ACCOUNTANT: "Buxgalter",
  CASHIER: "Kassir",
  LIMITED: "Cheklangan",
  HOMEROOM: "Sinf rahbari",
  RECEPTION: "Qabul mas’uli",
  ADMIN: "Texnik administrator",
  AUDITOR: "Auditor",
};
const roleFor = staffCabinetRole;
const accountSelect = {
  id: true,
  login: true,
  role: true,
  active: true,
  mustChangePassword: true,
  securityVersion: true,
} as const;
export const personSelect = {
  id: true,
  employeeNo: true,
  firstName: true,
  lastName: true,
  middleName: true,
  middleNameMissing: true,
  phone: true,
  staffType: true,
  kind: true,
  employmentStatus: true,
  startDate: true,
  endDate: true,
  active: true,
  version: true,
  position: true,
  userId: true,
  user: { select: accountSelect },
  subjects: {
    where: { active: true },
    select: {
      subject: { select: { id: true, name: true, code: true, active: true } },
    },
  },
} as const;
const nameOf = (p: {
  lastName: string;
  firstName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const birthday = (date: Date | null | undefined) => {
  if (!date) return null;
  const now = dateOnly(schoolToday()),
    next = new Date(
      Date.UTC(now.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    );
  if (next < now) next.setUTCFullYear(next.getUTCFullYear() + 1);
  return Math.round((next.getTime() - now.getTime()) / 86400000);
};
export const staffTemporaryPassword = () => {
  const upper = "ABCDEFGHJKMNPQRSTUVWXYZ",
    lower = "abcdefghjkmnpqrstuvwxyz",
    digits = "23456789",
    all = upper + lower + digits,
    chars = [
      upper[randomInt(upper.length)],
      lower[randomInt(lower.length)],
      digits[randomInt(digits.length)],
    ];
  while (chars.length < 8) chars.push(all[randomInt(all.length)]);
  for (let i = 7; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.slice(0, 4).join("") + "-" + chars.slice(4).join("");
};
const password = staffTemporaryPassword;
const loginPart = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036fʻ‘’ʼ'`]/g, "")
    .replace(/[^a-z0-9]/g, "");
@Injectable()
export class StaffHubService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  constructor(
    private db: Database,
    private users: UsersService,
    private directory: StaffDirectoryService,
    private teaching: TeachingAssignmentService,
    private sms: SmsProvider,
    private office: StaffOfficeCore,
    private security: SecurityCore,
  ) {}
  transaction<T>(
    r: AuthRequest,
    work: (tx: Tx) => Promise<T>,
    target?: string | string[],
    read = false,
  ) {
    return this.office.run(
      r,
      async (tx) => {
        if (!read && !(await this.office.access(tx, r)).manage)
          throw new ForbiddenException();
        return work(tx);
      },
      read ? "read" : "manage",
      target,
    );
  }
  onModuleInit() {
    this.timer = setInterval(() => {
      void this.db.staffCredentialPackage
        .deleteMany({ where: { expiresAt: { lte: new Date() } } })
        .catch(() => {});
    }, 60000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  record(
    tx: Tx,
    r: AuthRequest,
    action: string,
    id: string,
    data: unknown,
    reason?: string,
  ) {
    return this.users.record(tx, r, action, id, data, undefined, reason);
  }
  async person(tx: Tx, r: AuthRequest, id: string) {
    const p = await tx.staffProfile.findFirst({
      where: { id, schoolId: r.actor.schoolId },
      select: personSelect,
    });
    if (!p) throw new NotFoundException();
    return p;
  }
  list(r: AuthRequest, q: D.StaffHubQuery) {
    return this.transaction(
      r,
      async (tx) => {
        const base = this.directory.where(r.actor.schoolId, q),
          where: Prisma.StaffProfileWhereInput = {
            ...base,
            ...(q.subjectId
              ? { subjects: { some: { active: true, subjectId: q.subjectId } } }
              : {}),
            ...(q.accountState === "NONE"
              ? { userId: null }
              : q.accountState
                ? {
                    user: {
                      is:
                        q.accountState === "BLOCKED"
                          ? { active: false }
                          : {
                              active: true,
                              mustChangePassword: q.accountState === "PENDING",
                            },
                    },
                  }
                : {}),
          };
        if (q.tab === "birthdays") {
          const extras = await tx.staffProfileDetails.findMany({
            where: { schoolId: r.actor.schoolId, birthDate: { not: null } },
            select: { staffId: true, birthDate: true },
            take: 10001,
          });
          if (extras.length > 10000)
            throw new SettingsError(
              "Tug‘ilgan kunlar ro‘yxati chegaradan oshdi.",
              413,
            );
          where.id = {
            in: extras
              .filter((e) => (birthday(e.birthDate) ?? 999) <= 30)
              .map((e) => e.staffId),
          };
        }
        const [
          total,
          allTotal,
          items,
          accountTotal,
          missing,
          pending,
          blocked,
          subjects,
        ] = await Promise.all([
          tx.staffProfile.count({ where }),
          tx.staffProfile.count({ where: { schoolId: r.actor.schoolId } }),
          tx.staffProfile.findMany({
            where,
            take: q.limit,
            skip: (q.page - 1) * q.limit,
            select: personSelect,
            orderBy: [
              { employeeSequence: { sort: "asc", nulls: "last" } },
              { employeeNo: "asc" },
              { id: "asc" },
            ],
          }),
          tx.staffProfile.count({
            where: { schoolId: r.actor.schoolId, userId: { not: null } },
          }),
          tx.staffProfile.count({
            where: {
              schoolId: r.actor.schoolId,
              userId: null,
              active: true,
              employmentStatus: { not: "LEFT" },
              startDate: { lte: dateOnly(schoolToday()) },
            },
          }),
          tx.staffProfile.count({
            where: {
              schoolId: r.actor.schoolId,
              user: { is: { active: true, mustChangePassword: true } },
            },
          }),
          tx.staffProfile.count({
            where: {
              schoolId: r.actor.schoolId,
              user: { is: { active: false } },
            },
          }),
          tx.subject.findMany({
            where: { schoolId: r.actor.schoolId, active: true },
            select: { id: true, name: true },
            take: 2000,
            orderBy: { name: "asc" },
          }),
        ]);
        const extras = await tx.staffProfileDetails.findMany({
          where: {
            schoolId: r.actor.schoolId,
            staffId: { in: items.map((p) => p.id) },
          },
          select: {
            staffId: true,
            birthDate: true,
            cabinetRole: true,
            attestationDate: true,
          },
        });
        return {
          items: items.map(({ user, ...p }) => {
            const extra = extras.find((e) => e.staffId === p.id);
            return {
              ...p,
              birthDate: extra?.birthDate || null,
              birthdayIn: birthday(extra?.birthDate),
              attestationDate: extra?.attestationDate || null,
              cabinetRole: extra?.cabinetRole || roleFor(p.staffType),
              account: user
                ? {
                    id: user.id,
                    login: user.login,
                    role: user.role,
                    active: user.active,
                    mustChangePassword: user.mustChangePassword,
                    version: user.securityVersion,
                  }
                : null,
              accountState: !user
                ? "NONE"
                : !user.active
                  ? "BLOCKED"
                  : user.mustChangePassword
                    ? "PENDING"
                    : "ACTIVE",
            };
          }),
          total,
          allTotal,
          pages: Math.max(1, Math.ceil(total / q.limit)),
          page: q.page,
          limit: q.limit,
          summary: {
            total: allTotal,
            accounts: accountTotal,
            missing,
            pending,
            blocked,
          },
          subjects,
          smsReady: this.sms.ready(),
        };
      },
      undefined,
      true,
    );
  }
  async targets(tx: Tx, r: AuthRequest, b: D.StaffHubTargets) {
    if (
      (b.scope !== "MISSING" && !b.ids.length) ||
      (b.scope === "ONE" && b.ids.length !== 1)
    )
      throw new SettingsError("Xodimlarni tanlang.");
    const rows = await tx.staffProfile.findMany({
      where: {
        schoolId: r.actor.schoolId,
        ...(b.scope === "MISSING"
          ? {
              userId: null,
              active: true,
              employmentStatus: { not: "LEFT" },
              startDate: { lte: dateOnly(schoolToday()) },
            }
          : { id: { in: b.ids } }),
      },
      select: personSelect,
      take: 501,
      orderBy: { id: "asc" },
    });
    if (rows.length > 500)
      throw new SettingsError("Bir urinishda 500 tagacha xodim tanlang.", 413);
    if (b.scope !== "MISSING" && rows.length !== b.ids.length)
      throw new NotFoundException();
    return {
      rows: rows.filter(
        (p) =>
          !p.userId &&
          p.active &&
          p.employmentStatus !== "LEFT" &&
          p.startDate <= dateOnly(schoolToday()),
      ),
      skipped: rows.filter(
        (p) =>
          p.userId ||
          !p.active ||
          p.employmentStatus === "LEFT" ||
          p.startDate > dateOnly(schoolToday()),
      ).length,
    };
  }
  stem(
    p: Awaited<ReturnType<StaffHubService["targets"]>>["rows"][number],
    mode: string,
  ) {
    const serial = p.employeeNo.match(/(\d+)$/)?.[1];
    return (
      (mode === "NAME"
        ? teacherLoginStem(p.firstName).replace(/teacher$/, "") +
          "." +
          teacherLoginStem(p.lastName).replace(/teacher$/, "")
        : serial
          ? "ustoz" + serial.padStart(4, "0")
          : loginPart(p.employeeNo)
      ).slice(0, 55) || "xodim"
    );
  }
  async logins(
    tx: Tx,
    rows: Awaited<ReturnType<StaffHubService["targets"]>>["rows"],
    mode: string,
  ) {
    const reserved = new Set<string>();
    const result = [];
    for (const p of rows) {
      const stem = this.stem(p, mode);
      const used = await tx.user.findMany({
        where: { login: { startsWith: stem } },
        select: { login: true },
        take: 10001,
      });
      for (const u of used) reserved.add(u.login);
      let login = stem,
        n = 1;
      while (reserved.has(login) && n <= 10000) login = stem + n++;
      if (reserved.has(login))
        throw new SettingsError("Login band. Boshqa qoida tanlang.", 409);
      reserved.add(login);
      result.push({ ...p, login, cabinetRole: roleFor(p.staffType) });
    }
    return result;
  }
  preview(r: AuthRequest, b: D.StaffIssue) {
    return this.transaction(
      r,
      async (tx) => {
        const { rows, skipped } = await this.targets(tx, r, b),
          planned = await this.logins(tx, rows, b.loginMode);
        return {
          items: planned.map((p) => ({
            id: p.id,
            name: nameOf(p),
            employeeNo: p.employeeNo,
            login: p.login,
            role: cabinetNames[p.cabinetRole],
          })),
          count: rows.length,
          skipped,
          phones: rows.filter((p) => p.phone).length,
          smsReady: this.sms.ready(),
        };
      },
      undefined,
      true,
    );
  }
  async issue(r: AuthRequest, b: D.StaffIssue) {
    return this.users.hashWork(r, async () => {
      const fingerprint = canonical({
        scope: b.scope,
        ids: [...b.ids].sort(),
        loginMode: b.loginMode,
        pdf: b.pdf,
        excel: b.excel,
      });
      const existing = await this.transaction(
        r,
        (tx) =>
          tx.staffCredentialPackage.findUnique({
            where: {
              schoolId_ownerId_requestKey: {
                schoolId: r.actor.schoolId,
                ownerId: r.actor.id,
                requestKey: b.requestKey,
              },
            },
          }),
        undefined,
        true,
      );
      if (existing) {
        if (
          existing.expiresAt <= new Date() ||
          existing.ownerVersion !== r.actor.securityVersion
        )
          throw new SettingsError("Paket muddati tugagan.", 410);
        if (
          (JSON.parse(decrypt(existing.encrypted)) as Payload).fingerprint !==
          fingerprint
        )
          throw new SettingsError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
        return { id: existing.id, count: existing.count };
      }
      const first = await this.transaction(
        r,
        (tx) => this.targets(tx, r, b),
        undefined,
        true,
      );
      if (!first.rows.length)
        throw new SettingsError("Yaratiladigan yangi hisob yo‘q.");
      const prepared = new Map<string, { password: string; hash: string }>();
      for (const p of first.rows) {
        const secret = password();
        prepared.set(p.id, {
          password: secret,
          hash: await argon2.hash(secret, {
            type: argon2.argon2id,
            memoryCost: 65536,
            timeCost: 3,
          }),
        });
      }
      return this.transaction(r, async (tx) => {
        const repeated = await tx.staffCredentialPackage.findUnique({
          where: {
            schoolId_ownerId_requestKey: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              requestKey: b.requestKey,
            },
          },
        });
        if (repeated) {
          if (
            repeated.expiresAt <= new Date() ||
            repeated.ownerVersion !== r.actor.securityVersion ||
            (JSON.parse(decrypt(repeated.encrypted)) as Payload).fingerprint !==
              fingerprint
          )
            throw new SettingsError("So‘rov qayta ko‘rib chiqilsin.", 409);
          return { id: repeated.id, count: repeated.count };
        }
        const current = await this.targets(tx, r, {
            ...b,
            scope: "SELECTED",
            ids: first.rows.map((p) => p.id),
          }),
          planned = await this.logins(tx, current.rows, b.loginMode),
          cards: Card[] = [];
        for (const p of planned) {
          const secret = prepared.get(p.id)!;
          const id = randomUUID();
          await tx.$queryRaw`SELECT staff_create_cabinet(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${p.id}::uuid,${p.login},${secret.hash})`;
          const role =
            p.kind === "TEACHER"
              ? "TEACHER"
              : p.staffType === "ACCOUNTANT"
                ? "ACCOUNTANT"
                : "ASSISTANT";
          await this.record(
            tx,
            r,
            "USER_CREATED",
            id,
            { profileId: p.id, role, login: p.login, mustChangePassword: true },
            b.reason,
          );
          if (role === "ACCOUNTANT")
            await this.record(
              tx,
              r,
              "FINANCE_ACCOUNT_CREATED",
              id,
              { profileId: p.id, role },
              b.reason,
            );
          await tx.staffProfileDetails.upsert({
            where: { staffId: p.id },
            create: {
              staffId: p.id,
              schoolId: r.actor.schoolId,
              cabinetRole: p.cabinetRole,
            },
            update: { cabinetRole: p.cabinetRole, version: { increment: 1 } },
          });
          await this.record(
            tx,
            r,
            "STAFF_CABINET_CREATED",
            p.id,
            { userId: id, cabinetRole: p.cabinetRole },
            b.reason,
          );
          if (r.actor.role === "DIRECTOR") {
            await this.assignInitialRole(tx, r, id, p.cabinetRole, b.reason);
            await this.permissions(tx, r, id, p.cabinetRole, b.reason);
          }
          cards.push({
            id,
            profileId: p.id,
            name: nameOf(p),
            employeeNo: p.employeeNo,
            phone: p.phone,
            login: p.login,
            role,
            cabinetRole: p.cabinetRole,
            version: 0,
            password: secret.password,
          });
        }
        if (!cards.length)
          throw new SettingsError(
            "Hisoblar boshqa so‘rovda yaratilgan. Ro‘yxatni yangilang.",
            409,
          );
        const row = await this.package(tx, r, b.requestKey, {
          fingerprint,
          formats: { pdf: b.pdf, excel: b.excel },
          cards,
          skipped: first.skipped + current.skipped,
        });
        return { id: row.id, count: cards.length };
      });
    });
  }
  async package(
    tx: Tx,
    r: AuthRequest,
    key: string,
    payload: Payload,
    kind = "CREDENTIALS",
  ) {
    const createdAt = new Date(),
      row = await tx.staffCredentialPackage.create({
        data: {
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          ownerVersion: r.actor.securityVersion,
          requestKey: key,
          kind,
          encrypted: encrypt(JSON.stringify(payload)),
          count: payload.cards.length,
          createdAt,
          expiresAt: new Date(
            createdAt.getTime() + (payload.purpose ? 600000 : 86400000),
          ),
        },
      });
    await this.record(tx, r, "STAFF_PACKAGE_CREATED", row.id, {
      count: row.count,
      kind,
      expiresAt: row.expiresAt.toISOString(),
    });
    return row;
  }
  async readPackage(tx: Tx, r: AuthRequest, id: string, resetOnly = false) {
    const row = await tx.staffCredentialPackage.findFirst({
      where: { id, schoolId: r.actor.schoolId, ownerId: r.actor.id },
    });
    if (!row) throw new NotFoundException();
    if (
      row.expiresAt <= new Date() ||
      row.ownerVersion !== r.actor.securityVersion
    )
      throw new SettingsError(
        "Paket muddati tugagan. Zarur bo‘lsa parolni tiklang.",
        410,
      );
    const data = JSON.parse(decrypt(row.encrypted)) as Payload;
    if (
      resetOnly &&
      (row.kind !== "CREDENTIALS" || data.purpose !== "PASSWORD_RESET")
    )
      throw new NotFoundException();
    if (row.kind === "CREDENTIALS") {
      const users = await tx.user.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: data.cards.map((c) => c.id) },
          active: true,
          mustChangePassword: true,
        },
        select: { id: true, securityVersion: true },
      });
      data.cards = data.cards.filter((c) =>
        users.some((u) => u.id === c.id && u.securityVersion === c.version),
      );
    }
    return { row, data };
  }
  async accountReport(r: AuthRequest, ids?: string[]) {
    const rows = await this.transaction(r, async (tx) => {
      if (!(await this.office.access(tx, r)).export)
        throw new ForbiddenException();
      const rows = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          ...(ids ? { id: { in: ids } } : {}),
        },
        select: personSelect,
        take: 10001,
        orderBy: { employeeNo: "asc" },
      });
      if (rows.length > 10000)
        throw new SettingsError("Eksport hajmi katta.", 413);
      if (ids && rows.length !== ids.length) throw new NotFoundException();
      await this.record(
        tx,
        r,
        "STAFF_ACCOUNT_REPORT_EXPORTED",
        r.actor.schoolId,
        { count: rows.length },
      );
      return rows;
    });
    return zipParts(
      workbookParts([
        {
          name: "Hisoblar holati",
          xml: worksheet(
            [
              [
                "Kod",
                "Xodim",
                "Telefon",
                "Turi",
                "Login",
                "Kabinet",
                "Ish holati",
              ],
              ...rows.map((p) => [
                p.employeeNo,
                nameOf(p),
                p.phone,
                p.staffType,
                p.user?.login || "",
                !p.user
                  ? "Yo‘q"
                  : !p.user.active
                    ? "Bloklangan"
                    : p.user.mustChangePassword
                      ? "Kutilmoqda"
                      : "Faol",
                p.employmentStatus,
              ]),
            ],
            [18, 40, 22, 20, 25, 20, 20],
          ),
        },
      ]),
    );
  }
  packages(r: AuthRequest) {
    return this.transaction(
      r,
      (tx) =>
        tx.staffCredentialPackage.findMany({
          where: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            ownerVersion: r.actor.securityVersion,
            kind: "CREDENTIALS",
            expiresAt: { gt: new Date() },
          },
          select: { id: true, count: true, createdAt: true, expiresAt: true },
          orderBy: { createdAt: "desc" },
          take: 30,
        }),
      undefined,
      true,
    );
  }
  getPackage(r: AuthRequest, id: string) {
    return this.transaction(r, async (tx) => {
      const { row, data } = await this.readPackage(tx, r, id);
      await this.record(tx, r, "STAFF_PACKAGE_VIEWED", id, {
        count: data.cards.length,
      });
      return {
        id,
        count: row.count,
        cards: await Promise.all(
          data.cards.map(async (c) => ({
            ...c,
            qrImage: await QRCode.toDataURL(config.origin + "/login", {
              width: 120,
              margin: 4,
            }),
          })),
        ),
        skipped: data.skipped,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        smsState: row.smsState,
        smsReady: this.sms.ready(),
        formats: data.formats || { pdf: true, excel: true },
        school: await this.school(tx, r),
      };
    });
  }
  async school(tx: Tx, r: AuthRequest) {
    const school = await tx.school.findUniqueOrThrow({
        where: { id: r.actor.schoolId },
        select: {
          name: true,
          shortName: true,
          menuBackground: true,
          buttonColor: true,
          logoSquare: true,
        },
      }),
      org = await tx.staffOrganisation.findUnique({
        where: { schoolId: r.actor.schoolId },
      });
    return {
      name: school.name,
      shortName: school.shortName,
      color: school.menuBackground,
      accent: school.buttonColor,
      logo: school.logoSquare
        ? "data:image/png;base64," +
          Buffer.from(school.logoSquare).toString("base64")
        : null,
      address: org?.address || "",
      phone: org?.phone || "",
      version: org?.version || 0,
      website: config.origin,
    };
  }
  async packageFile(r: AuthRequest, id: string, format: string, resetOnly = false) {
    const result = await this.transaction(r, async (tx) => {
      const { data } = await this.readPackage(tx, r, id, resetOnly);
      if (!data.cards.length)
        throw new SettingsError(
          "Bu paketdagi parollar almashtirilgan yoki hisoblar bloklangan.",
          410,
        );
      await this.record(tx, r, "STAFF_PACKAGE_DOWNLOADED", id, {
        format,
        count: data.cards.length,
      });
      return { cards: data.cards, school: await this.school(tx, r) };
    });
    if (format === "XLSX")
      return zipParts(
        workbookParts([
          {
            name: "Login varaqlari",
            xml: worksheet(
              [
                ["Kod", "Xodim", "Rol", "Login", "Vaqtinchalik parol"],
                ...result.cards.map((c) => [
                  c.employeeNo,
                  c.name,
                  cabinetNames[c.cabinetRole],
                  c.login,
                  c.password,
                ]),
              ],
              [18, 38, 20, 25, 24],
            ),
          },
        ]),
      );
    return staffPrintPdf(
      result.cards.map((c) => ({
        ...c,
        role: cabinetNames[c.cabinetRole],
        initials: c.name
          .split(" ")
          .slice(0, 2)
          .map((s) => s[0])
          .join(""),
        year: "",
        qr: config.origin + "/login",
      })),
      {
        mode: "LOGIN",
        format: "A4",
        back: false,
        schoolName: result.school.name,
        address: result.school.address,
        phone: result.school.phone,
        website: result.school.website,
      },
      {
        logo: result.school.logo
          ? Buffer.from(result.school.logo.split(",")[1], "base64")
          : null,
        color: result.school.color,
      },
    );
  }
  async reset(r: AuthRequest, profileId: string, b: D.StaffProof) {
    if (r.actor.role !== "DIRECTOR") throw new ForbiddenException();
    return this.users.hashWork(r, async () => {
      const current = await this.transaction(
        r,
        async (tx) => {
          const p = await this.person(tx, r, profileId);
          if (
            !p.user ||
            !p.active ||
            p.employmentStatus === "LEFT" ||
            !p.user.active ||
            p.user.securityVersion !== b.version
          )
            throw new SettingsError("Hisob holati o‘zgargan.", 409);
          return p;
        },
        undefined,
        true,
      );
      const proof = await this.users.proof(r, b.currentPassword),
        secret = password(),
        hash = await argon2.hash(secret, {
          type: argon2.argon2id,
          memoryCost: 65536,
          timeCost: 3,
        });
      return this.transaction(
        r,
        async (tx) => {
          const p = await this.person(tx, r, profileId);
          if (
            !p.user ||
            p.user.id !== current.userId ||
            p.user.securityVersion !== b.version ||
            !p.active ||
            p.employmentStatus === "LEFT"
          )
            throw new SettingsError("Hisob o‘zgargan.", 409);
          await this.users.otp(tx, r, proof, b.code);
          const [updated] = await tx.$queryRaw<
            { version: number }[]
          >`SELECT staff_change_account_scoped(${r.actor.id}::uuid,${r.sessionId}::uuid,${p.user.id}::uuid,${b.version},'RESET_PASSWORD',${hash}) AS version`;
          await this.record(
            tx,
            r,
            "USER_SECURITY_CHANGED",
            p.user.id,
            {
              operation: "RESET_PASSWORD",
              version: updated.version,
              mustChangePassword: true,
            },
            b.reason,
          );
          const extra = await tx.staffProfileDetails.findUnique({
              where: { staffId: profileId },
            }),
            row = await this.package(tx, r, b.requestKey, {
              purpose: "PASSWORD_RESET",
              fingerprint: canonical({ profileId, version: b.version }),
              skipped: 0,
              cards: [
                {
                  id: p.user.id,
                  profileId,
                  name: nameOf(p),
                  employeeNo: p.employeeNo,
                  phone: p.phone,
                  login: p.user.login,
                  role: p.user.role,
                  cabinetRole: extra?.cabinetRole || roleFor(p.staffType),
                  version: updated.version,
                  password: secret,
                },
              ],
            });
          return {
            id: row.id,
            login: p.user.login,
            password: secret,
            expiresAt: row.expiresAt,
            smsReady: this.sms.ready() && !!p.phone,
          };
        },
        current.userId!,
      );
    });
  }
  async profile(r: AuthRequest, id: string) {
    const result = await this.transaction(
      r,
      async (tx) => {
        const p = await this.person(tx, r, id),
          extra = await tx.staffProfileDetails.findFirst({
            where: { staffId: id, schoolId: r.actor.schoolId },
          }),
          { photoEncrypted, ...fields } = extra || { photoEncrypted: null },
          today = schoolToday(),
          month = today.slice(0, 7),
          first = dateOnly(month + "-01"),
          last = dateOnly(today);
        const [
          year,
          points,
          kpis,
          absences,
          substitutions,
          docs,
          home,
          lessons,
          completion,
          sources,
        ] = await Promise.all([
          tx.academicYear.findFirst({
            where: { schoolId: r.actor.schoolId, status: "ACTIVE" },
            select: { id: true, name: true },
            orderBy: { startDate: "desc" },
          }),
          tx.staffPointEvent.findMany({
            where: { schoolId: r.actor.schoolId, staffId: id },
            select: {
              id: true,
              date: true,
              kind: true,
              points: true,
              note: true,
            },
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            take: 100,
          }),
          tx.kpiResult.findMany({
            where: { schoolId: r.actor.schoolId, staffId: id },
            select: {
              id: true,
              month: true,
              status: true,
              snapshot: true,
              reason: true,
              revision: true,
            },
            orderBy: [{ month: "desc" }, { revision: "desc" }],
            take: 30,
          }),
          tx.teacherAbsence.findMany({
            where: { schoolId: r.actor.schoolId, teacherId: id },
            select: {
              id: true,
              startDate: true,
              endDate: true,
              reason: true,
              status: true,
              note: true,
            },
            orderBy: { startDate: "desc" },
            take: 50,
          }),
          tx.lessonSubstitution.findMany({
            where: {
              schoolId: r.actor.schoolId,
              OR: [{ teacherId: id }, { originalTeacherId: id }],
            },
            select: {
              id: true,
              date: true,
              targetDate: true,
              teacherId: true,
              originalTeacherId: true,
              scopeName: true,
              subjectName: true,
              teacherName: true,
              originalTeacherName: true,
              status: true,
              startMinute: true,
              endMinute: true,
            },
            orderBy: { date: "desc" },
            take: 100,
          }),
          tx.staffPrivateDocument.findMany({
            where: { schoolId: r.actor.schoolId, staffId: id },
            select: { id: true, title: true, mime: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 50,
          }),
          tx.schoolClass.findMany({
            where: {
              schoolId: r.actor.schoolId,
              homeroomTeacherId: id,
              academicYear: { status: "ACTIVE" },
            },
            select: { id: true, code: true },
          }),
          tx.journalLesson.findMany({
            where: {
              schoolId: r.actor.schoolId,
              teacherId: id,
              cancelled: false,
              date: { gte: first, lt: last },
            },
            select: { id: true, date: true },
            take: 5000,
          }),
          tx.journalCompletion.findMany({
            where: {
              schoolId: r.actor.schoolId,
              teacherId: id,
              completedAt: { gte: first },
            },
            select: { lessonId: true, completedAt: true },
            take: 5000,
          }),
          tx.scheduleLesson.findMany({
            where: {
              schoolId: r.actor.schoolId,
              teacherId: id,
              startDate: { lte: last },
              endDate: { gt: last },
              term: { academicYear: { status: "ACTIVE" } },
            },
            include: {
              slot: true,
              plan: { include: { subject: true, schoolClass: true } },
              group: { include: { scheme: { include: { subject: true } } } },
            },
            take: 501,
          }),
        ]);
        if (sources.length > 500)
          throw new SettingsError("Jadval hajmi katta.", 413);
        const timely = lessons.filter((l) =>
          completion.some(
            (c) =>
              c.lessonId === l.id &&
              c.completedAt.getTime() < l.date.getTime() + 15 * 3600000,
          ),
        ).length;
        const { user, ...person } = p;
        const mayReadQuarterKpi =
          r.actor.role === "DIRECTOR" ||
          (r.actor.role === "ASSISTANT" &&
            !!(await tx.communityPermission.count({
              where: {
                schoolId: r.actor.schoolId,
                userId: r.actor.id,
                canKpiRead: true,
              },
            })));
        const quarterlyKpis = mayReadQuarterKpi
          ? await tx.kpiFinal.findMany({
              where: {
                schoolId: r.actor.schoolId,
                staffId: id,
                voidedAt: null,
                publishedAt: { not: null },
              },
              select: {
                id: true,
                score: true,
                createdAt: true,
                revision: true,
              },
              orderBy: { createdAt: "desc" },
              take: 30,
            })
          : [];
        return {
          quarterlyKpis: quarterlyKpis.map((v) => ({
            ...v,
            score: v.score === null ? null : Number(v.score),
          })),
          person,
          account: user
            ? {
                id: user.id,
                login: user.login,
                role: user.role,
                active: user.active,
                mustChangePassword: user.mustChangePassword,
                version: user.securityVersion,
              }
            : null,
          extra: {
            ...fields,
            version: extra?.version || 0,
            hasPhoto: !!photoEncrypted,
            cabinetRole: extra?.cabinetRole || roleFor(p.staffType),
          },
          birthdays: birthday(extra?.birthDate),
          year,
          points,
          kpis,
          absences,
          substitutions,
          documents: docs,
          homeroom: home,
          stats: {
            timely: lessons.length
              ? Math.round((timely / lessons.length) * 100)
              : null,
            received: await tx.lessonSubstitution.count({
              where: {
                schoolId: r.actor.schoolId,
                teacherId: id,
                date: { gte: first, lte: last },
                status: "COMPLETED",
              },
            }),
            given: await tx.lessonSubstitution.count({
              where: {
                schoolId: r.actor.schoolId,
                originalTeacherId: id,
                date: { gte: first, lte: last },
                status: "COMPLETED",
              },
            }),
          },
          schedule: sources.map((s) => ({
            id: s.id,
            weekday: s.slot.weekday,
            ordinal: s.slot.ordinal,
            startMinute: s.slot.startMinute,
            endMinute: s.slot.endMinute,
            scope: s.plan?.schoolClass.code || s.group?.name || "",
            subject: s.plan?.subject.name || s.group?.scheme.subject.name || "",
          })),
          school: await this.school(tx, r),
        };
      },
      undefined,
      true,
    );
    const teaching =
      r.actor.role === "DIRECTOR" &&
      result.person.kind === "TEACHER" &&
      result.person.active &&
      result.year
        ? await this.teaching
            .staff(r, { yearId: result.year.id, teacherId: id })
            .catch((e) => {
              if (e instanceof NotFoundException) return null;
              throw e;
            })
        : null;
    return { ...result, teaching };
  }
  point(r: AuthRequest, id: string, b: D.StaffPointBody) {
    return this.transaction(r, async (tx) => {
      const p = await this.person(tx, r, id);
      if (!p.active || p.employmentStatus === "LEFT")
        throw new SettingsError("Faol xodim tanlang.");
      if (b.date > schoolToday() || b.date < "2000-01-01")
        throw new SettingsError("Sanani tekshiring.");
      const old = await tx.staffPointEvent.findUnique({
        where: {
          schoolId_requestKey: {
            schoolId: r.actor.schoolId,
            requestKey: b.requestKey,
          },
        },
      });
      if (old) {
        if (
          old.staffId !== id ||
          old.kind !== b.kind ||
          old.points !== b.points ||
          old.note !== b.note ||
          old.date.toISOString().slice(0, 10) !== b.date
        )
          throw new SettingsError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
        return { id: old.id };
      }
      const row = await tx.staffPointEvent.create({
        data: {
          schoolId: r.actor.schoolId,
          staffId: id,
          ...b,
          date: dateOnly(b.date),
        },
      });
      await this.record(
        tx,
        r,
        "STAFF_POINT_RECORDED",
        row.id,
        { staffId: id, kind: b.kind, points: b.points, date: b.date },
        b.note,
      );
      return { id: row.id };
    });
  }
  update(r: AuthRequest, id: string, b: D.StaffProfileUpdate) {
    return this.transaction(r, async (tx) => {
      await this.person(tx, r, id);
      const old = await tx.staffProfileDetails.findFirst({
        where: { staffId: id, schoolId: r.actor.schoolId },
      });
      if ((old?.version || 0) !== b.version)
        throw new SettingsError("Profil yangilangan.", 409);
      if (
        b.birthDate &&
        (b.birthDate > schoolToday() || b.birthDate < "1900-01-01")
      )
        throw new SettingsError("Tug‘ilgan sanani tekshiring.");
      if (b.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))
        throw new SettingsError("Email manzilini tekshiring.");
      b.secondaryPhone=restoreMaskedPhone(b.secondaryPhone,old?.secondaryPhone??'');b.emergencyPhone=restoreMaskedPhone(b.emergencyPhone,old?.emergencyPhone??'');
      const { version, birthDate, attestationDate, ...rest } = b,
        data = {
          ...rest,
          birthDate: birthDate ? dateOnly(birthDate) : null,
          attestationDate: attestationDate ? dateOnly(attestationDate) : null,
        };
      const row = await tx.staffProfileDetails.upsert({
        where: { staffId: id },
        create: {
          staffId: id,
          schoolId: r.actor.schoolId,
          ...data,
          version: 1,
        },
        update: { ...data, version: { increment: 1 } },
      });
      await this.record(tx, r, "STAFF_PROFILE_DETAILS_UPDATED", id, {
        version: row.version,
        fields: Object.keys(data),
      });
      return { version: row.version };
    });
  }
  access(r: AuthRequest, id: string) {
    return this.transaction(
      r,
      async (tx) => {
        const p = await this.person(tx, r, id);
        if (!p.user) return { account: null, sessions: [], history: [] };
        const now = new Date(),
          sessions = await tx.session.findMany({
            where: {
              userId: p.user.id,
              securityVersion: p.user.securityVersion,
              expiresAt: { gt: now },
              lastSeenAt: { gt: new Date(now.getTime() - await sessionIdleMs(tx,r.actor)) },
            },
            select: {
              id: true,
              createdAt: true,
              lastSeenAt: true,
              expiresAt: true,
              device: true,
            },
            orderBy: { lastSeenAt: "desc" },
            take: 100,
          }),
          history = await tx.auditEvent.findMany({
            where: {
              actorId: p.user.id,
              action: {
                in: ["LOGIN", "LOGIN_DENIED", "MFA_ENABLED", "RECOVERY_LOGIN"],
              },
              createdAt: { gte: new Date(now.getTime() - 30 * 86400000) },
            },
            select: { id: true, createdAt: true, action: true, after: true },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          changed = await tx.auditEvent.findFirst({
            where: {
              entityId: p.user.id,
              action: {
                in: ["USER_PASSWORD_CHANGED", "USER_SECURITY_CHANGED"],
              },
            },
            select: { createdAt: true },
            orderBy: { createdAt: "desc" },
          });
        return {
          account: {
            id: p.user.id,
            login: p.user.login,
            role: p.user.role,
            active: p.user.active,
            mustChangePassword: p.user.mustChangePassword,
            version: p.user.securityVersion,
          },
          sessions: sessions.map((s) => ({
            ...s,
            current: s.id === r.sessionId,
          })),
          history: history.map((h) => ({
            id: h.id,
            createdAt: h.createdAt,
            success: h.action !== "LOGIN_DENIED",
            device:
              typeof (h.after as any)?.device === "string"
                ? (h.after as any).device
                : "Qurilma qayd etilmagan",
          })),
          passwordUpdatedAt: changed?.createdAt || null,
        };
      },
      undefined,
      true,
    );
  }
  async assignInitialRole(tx: Tx, r: AuthRequest, userId: string, key: string, reason: string) {
    if (!["ADMIN", "AUDITOR", "RECEPTION"].includes(key)) return;
    if (r.actor.role !== "DIRECTOR" || r.actor.id === userId) throw new ForbiddenException();
    await this.security.context(tx, r);
    const where = { schoolId_key: { schoolId: r.actor.schoolId, key } };
    let role = await tx.securityRole.findUnique({ where });
    if (!role) {
      await this.security.ensure(tx, r);
      role = await tx.securityRole.findUnique({ where });
    }
    if (!role?.system || role.base !== key) throw new ForbiddenException();
    const id = randomUUID();
    await tx.$executeRaw`
      INSERT INTO "SecurityAssignment" (id,"schoolId","userId","roleId","createdById","from","classIds","groupIds")
      VALUES (${id}::uuid,${r.actor.schoolId},${userId}::uuid,${role.id}::uuid,${r.actor.id}::uuid,
        CURRENT_TIMESTAMP AT TIME ZONE 'UTC',ARRAY[]::uuid[],ARRAY[]::uuid[])
    `;
    await this.security.record(tx, r, "ASSIGNMENT_CREATED", id, { userId, roleId: role.id, source: "STAFF_APPOINTMENT" }, reason);
  }
  async permissions(
    tx: Tx,
    r: AuthRequest,
    id: string,
    role: string,
    reason: string,
  ) {
    const oldJ = await tx.journalPermission.findUnique({
        where: { userId: id },
      }),
      oldF = await tx.financePermission.findUnique({ where: { userId: id } }),
      j = {
        canRead: role === "DEPUTY",
        canCorrect: role === "DEPUTY",
        canExport: role === "DEPUTY",
        canReopen: false,
      },
      f = {
        canRead: role === "CASHIER",
        canWrite: role === "CASHIER",
        canExport: false,
      };
    if (oldJ || role === "DEPUTY") {
      await tx.journalPermission.upsert({
        where: { userId: id },
        create: { userId: id, schoolId: r.actor.schoolId, ...j },
        update: { ...j, version: { increment: 1 } },
      });
      await this.record(tx, r, "JOURNAL_PERMISSION_CHANGED", id, j, reason);
    }
    if (oldF || role === "CASHIER") {
      await tx.$queryRaw`SELECT set_config('app.finance_actor',${r.actor.id},true),set_config('app.finance_session',${r.sessionId},true)`;
      await tx.financePermission.upsert({
        where: { userId: id },
        create: { userId: id, schoolId: r.actor.schoolId, ...f },
        update: { ...f, version: { increment: 1 } },
      });
      await this.record(tx, r, "FINANCE_PERMISSION_CHANGED", id, f, reason);
    }
  }
  async changeRole(r: AuthRequest, id: string, b: D.StaffRoleChange) {
    this.users.admin(r);
    const p = await this.transaction(
      r,
      (tx) => this.person(tx, r, id),
      undefined,
      true,
    );
    if (!p.user) throw new NotFoundException();
    const proof = await this.users.proof(r, b.currentPassword),
      role =
        b.cabinetRole === "TEACHER"
          ? "TEACHER"
          : b.cabinetRole === "ACCOUNTANT"
            ? "ACCOUNTANT"
            : "ASSISTANT";
    if (role === "TEACHER" && p.kind !== "TEACHER")
      throw new SettingsError(
        "Ustoz roli uchun avval xodim turini o‘qituvchi qiling.",
      );
    return this.transaction(
      r,
      async (tx) => {
        await this.users.otp(tx, r, proof, b.code);
        const [row] = await tx.$queryRaw<
          { version: number }[]
        >`SELECT staff_change_cabinet_role(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.version},${role}) AS version`;
        await this.record(
          tx,
          r,
          "USER_SECURITY_CHANGED",
          p.user!.id,
          { operation: "ROLE_CHANGED", role, version: row.version },
          b.reason,
        );
        await tx.staffProfileDetails.upsert({
          where: { staffId: id },
          create: {
            staffId: id,
            schoolId: r.actor.schoolId,
            cabinetRole: b.cabinetRole,
          },
          update: { cabinetRole: b.cabinetRole, version: { increment: 1 } },
        });
        await this.record(
          tx,
          r,
          "STAFF_CABINET_ROLE_CHANGED",
          id,
          { role: b.cabinetRole },
          b.reason,
        );
        await this.permissions(tx, r, p.user!.id, b.cabinetRole, b.reason);
        return row;
      },
      p.user.id,
    );
  }
  async state(
    r: AuthRequest,
    id: string,
    b: { version: number; reason: string; active: boolean },
  ) {
    const p = await this.transaction(
      r,
      (tx) => this.person(tx, r, id),
      undefined,
      true,
    );
    if (!p.user) throw new NotFoundException();
    if (r.actor.role === "DIRECTOR") return this.users.state(r, p.user.id, b);
    return this.scopedState(
      r,
      p.user.id,
      b.version,
      b.active ? "UNBLOCK" : "BLOCK",
      b.reason,
    );
  }
  async revoke(
    r: AuthRequest,
    id: string,
    b: { version: number; reason: string },
    sessionId?: string,
  ) {
    const p = await this.transaction(
      r,
      (tx) => this.person(tx, r, id),
      undefined,
      true,
    );
    if (!p.user) throw new NotFoundException();
    if (p.user.role === "DIRECTOR") throw new ForbiddenException();
    if (r.actor.role !== "DIRECTOR") {
      if (!sessionId)
        return this.scopedState(
          r,
          p.user.id,
          b.version,
          "REVOKE_ALL",
          b.reason,
        );
      return this.transaction(
        r,
        async (tx) => {
          const current = await this.person(tx, r, id);
          if (
            !current.user ||
            current.user.id !== p.user!.id ||
            current.user.id === r.actor.id
          )
            throw new ForbiddenException();
          if (current.user.securityVersion !== b.version)
            throw new SettingsError("Hisob yangilangan.", 409);
          const result = await tx.session.deleteMany({
            where: {
              id: sessionId,
              userId: current.user.id,
              securityVersion: b.version,
            },
          });
          if (result.count !== 1) throw new NotFoundException();
          await this.record(
            tx,
            r,
            "USER_SESSION_REVOKED",
            current.user.id,
            { sessionId },
            b.reason,
          );
          return { ok: true, current: false };
        },
        p.user.id,
      );
    }
    if (sessionId) {
      const own = await this.db.session.count({
        where: { id: sessionId, userId: p.user.id },
      });
      if (!own) throw new NotFoundException();
      return this.users.revokeOne(r, sessionId, b);
    }
    return this.users.revokeAll(r, p.user.id, b);
  }
  scopedState(
    r: AuthRequest,
    id: string,
    version: number,
    mode: string,
    reason: string,
  ) {
    return this.transaction(
      r,
      async (tx) => {
        if (id === r.actor.id) throw new ForbiddenException();
        const [row] = await tx.$queryRaw<
          { version: number }[]
        >`SELECT staff_change_account_scoped(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${version},${mode},NULL) AS version`;
        await this.record(
          tx,
          r,
          "USER_SECURITY_CHANGED",
          id,
          { operation: mode, version: row.version },
          reason,
        );
        return row;
      },
      id,
    );
  }
  async organisation(r: AuthRequest, b: D.StaffOrganisationBody) {
    this.users.admin(r);
    return this.transaction(r, async (tx) => {
      const old = await tx.staffOrganisation.findUnique({
        where: { schoolId: r.actor.schoolId },
      });
      if ((old?.version || 0) !== b.version)
        throw new SettingsError("Sozlamalar yangilangan.", 409);
      const row = await tx.staffOrganisation.upsert({
        where: { schoolId: r.actor.schoolId },
        create: {
          schoolId: r.actor.schoolId,
          address: b.address,
          phone: b.phone,
          version: 1,
        },
        update: {
          address: b.address,
          phone: b.phone,
          version: { increment: 1 },
        },
      });
      await this.record(
        tx,
        r,
        "STAFF_CARD_ORGANISATION_UPDATED",
        r.actor.schoolId,
        { version: row.version },
      );
      return row;
    });
  }
  async idCards(r: AuthRequest, b: D.StaffIdPrint, preview = false) {
    const result = await this.transaction(r, async (tx) => {
      if (!b.all && !b.ids.length) throw new SettingsError("Xodim tanlang.");
      const rows = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          ...(b.all
            ? { active: true, employmentStatus: { not: "LEFT" } }
            : { id: { in: b.ids } }),
        },
        select: personSelect,
        take: 501,
        orderBy: { employeeNo: "asc" },
      });
      if (rows.length > 500)
        throw new SettingsError("500 tagacha xodim tanlang.", 413);
      if (!rows.length || (!b.all && rows.length !== b.ids.length))
        throw new NotFoundException();
      const year = await tx.academicYear.findFirst({
          where: { schoolId: r.actor.schoolId, status: "ACTIVE" },
          select: { name: true },
          orderBy: { startDate: "desc" },
        }),
        extras = await tx.staffProfileDetails.findMany({
          where: {
            schoolId: r.actor.schoolId,
            staffId: { in: rows.map((p) => p.id) },
          },
          select: { staffId: true, photoEncrypted: true },
        });
      await this.record(
        tx,
        r,
        preview ? "STAFF_ID_CARDS_PREVIEWED" : "STAFF_ID_CARDS_EXPORTED",
        r.actor.schoolId,
        { count: rows.length, format: b.format, back: b.back },
        b.reason,
      );
      return {
        school: await this.school(tx, r),
        cards: rows.map((p) => ({
          profileId: p.id,
          name: nameOf(p),
          employeeNo: p.employeeNo,
          role: p.position,
          typeLabel: staffTypes[p.staffType as keyof typeof staffTypes],
          initials: [p.lastName[0], p.firstName[0]].join(""),
          year: year?.name || String(new Date().getFullYear()),
          qr: config.origin + "/dashboard/staff?profile=" + p.id,
          photo: extras.find((e) => e.staffId === p.id)?.photoEncrypted || null,
        })),
      };
    });
    if (preview)
      return {
        ...result,
        cards: await Promise.all(
          result.cards.slice(0, 6).map(async ({ photo, ...c }) => ({
            ...c,
            photo: photo ? "data:image/png;base64," + decrypt(photo) : null,
            qrImage: await QRCode.toDataURL(c.qr, {
              errorCorrectionLevel: "M",
              margin: 4,
              width: 160,
            }),
          })),
        ),
        total: result.cards.length,
      };
    let pdf = await staffPrintPdf(
      result.cards,
      {
        mode: "ID",
        format: b.format as "A4" | "CR80",
        back: b.back,
        schoolName: result.school.name,
        address: result.school.address,
        phone: result.school.phone,
        website: result.school.website,
      },
      {
        logo: result.school.logo
          ? Buffer.from(result.school.logo.split(",")[1], "base64")
          : null,
        color: result.school.color,
      },
    );
    if (result.cards.some((c) => c.photo)) {
      const { PDFDocument } = await import("pdf-lib"),
        doc = await PDFDocument.load(pdf);
      for (let i = 0; i < result.cards.length; i++) {
        const c = result.cards[i];
        if (!c.photo) continue;
        const perPage = b.format === "CR80" ? 1 : 6,
          page = doc.getPage(Math.floor(i / perPage) * (b.back ? 2 : 1)),
          slot = i % perPage,
          bounds = staffIdCardBounds(b.format, slot),
          size = bounds.avatar.size;
        const sharp = (await import("sharp")).default,
          raw = Buffer.from(decrypt(c.photo), "base64");
        let circular: Buffer | undefined;
        try {
          circular = await sharp(raw, { limitInputPixels: 300000 })
            .resize(256, 256, { fit: "cover" })
            .composite([
              {
                input: Buffer.from(
                  '<svg width="256" height="256"><circle cx="128" cy="128" r="128" fill="white"/></svg>',
                ),
                blend: "dest-in",
              },
            ])
            .png()
            .toBuffer();
          const image = await doc.embedPng(circular);
          page.drawImage(image, {
            x: bounds.avatar.x,
            y: bounds.avatar.y,
            width: size,
            height: size,
          });
        } finally {
          raw.fill(0);
          circular?.fill(0);
        }
      }
      pdf = Buffer.from(await doc.save());
    }
    return pdf;
  }
  async photo(r: AuthRequest, id: string) {
    return this.transaction(
      r,
      async (tx) => {
        await this.person(tx, r, id);
        const p = await tx.staffProfileDetails.findUnique({
          where: { staffId: id },
        });
        if (!p?.photoEncrypted) throw new NotFoundException();
        return Buffer.from(decrypt(p.photoEncrypted), "base64");
      },
      undefined,
      true,
    );
  }
  async uploadPhoto(
    r: AuthRequest,
    id: string,
    version: number,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    if (
      !file ||
      file.size > 1048576 ||
      !/\.(png|jpe?g|webp)$/i.test(file.originalname)
    )
      throw new SettingsError("PNG, JPEG yoki WebP, 1 MiBgacha.");
    await this.transaction(r, (tx) => this.person(tx, r, id), undefined, true);
    const b = file.buffer;
    if (
      !(
        b
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        (b[0] === 255 && b[1] === 216) ||
        (b.toString("ascii", 0, 4) === "RIFF" &&
          b.toString("ascii", 8, 12) === "WEBP")
      )
    )
      throw new SettingsError("Rasm mazmuni noto‘g‘ri.");
    const image = await brandImage(b, "square");
    try {
      return await this.transaction(r, async (tx) => {
        await this.person(tx, r, id);
        const old = await tx.staffProfileDetails.findUnique({
          where: { staffId: id },
        });
        if ((old?.version || 0) !== version)
          throw new SettingsError("Profil yangilangan.", 409);
        const data = {
            photoEncrypted: encrypt(image.bytes.toString("base64")),
          },
          row = await tx.staffProfileDetails.upsert({
            where: { staffId: id },
            create: {
              staffId: id,
              schoolId: r.actor.schoolId,
              ...data,
              version: 1,
            },
            update: { ...data, version: { increment: 1 } },
          });
        await this.record(tx, r, "STAFF_PHOTO_UPDATED", id, {
          hasPhoto: true,
          version: row.version,
        });
        return { version: row.version };
      });
    } finally {
      image.bytes.fill(0);
      image.icon?.fill(0);
    }
  }
  async uploadDocument(
    r: AuthRequest,
    id: string,
    title: string,
    file?: { buffer: Buffer; size: number; originalname: string },
  ) {
    await this.transaction(r, (tx) => this.person(tx, r, id), undefined, true);
    const safe = await sanitizeExcuseDocument(r.actor.id, file);
    try {
      return await this.transaction(r, async (tx) => {
        await this.person(tx, r, id);
        if (
          (await tx.staffPrivateDocument.count({
            where: { schoolId: r.actor.schoolId, staffId: id },
          })) >= 50
        )
          throw new SettingsError("Ko‘pi bilan 50 ta hujjat.");
        const doc = await tx.staffPrivateDocument.create({
          data: {
            schoolId: r.actor.schoolId,
            staffId: id,
            title,
            mime: safe.mime,
            encrypted: encrypt(safe.bytes.toString("base64")),
          },
          select: { id: true, title: true, mime: true, createdAt: true },
        });
        await this.record(tx, r, "STAFF_DOCUMENT_SAVED", doc.id, {
          staffId: id,
          mime: safe.mime,
        });
        return doc;
      });
    } finally {
      safe.bytes.fill(0);
    }
  }
  document(r: AuthRequest, id: string, documentId: string, remove = false) {
    const privacy=r.permissions?.find(g=>g.module==='staff');if(privacy?.delegated&&privacy.fields.document!=='VISIBLE')throw new ForbiddenException('Hujjat maydoni uchun ruxsat yo‘q.');
    return this.transaction(r, async (tx) => {
      await this.person(tx, r, id);
      const doc = await tx.staffPrivateDocument.findFirst({
        where: { id: documentId, schoolId: r.actor.schoolId, staffId: id },
      });
      if (!doc) throw new NotFoundException();
      if (remove)
        await tx.staffPrivateDocument.delete({ where: { id: documentId } });
      await this.record(
        tx,
        r,
        remove ? "STAFF_DOCUMENT_REMOVED" : "STAFF_DOCUMENT_DOWNLOADED",
        documentId,
        { staffId: id },
      );
      return remove
        ? { ok: true }
        : {
            bytes: Buffer.from(decrypt(doc.encrypted), "base64"),
            mime: doc.mime,
          };
    });
  }
  async message(r: AuthRequest, b: D.StaffMessage) {
    if (!this.sms.ready())
      throw new SettingsError("SMS provayderi sozlanmagan.", 409);
    const fingerprint = canonical({
      ids: [...b.ids].sort(),
      all: b.all,
      text: b.text,
    });
    const row = await this.transaction(r, async (tx) => {
      const old = await tx.staffCredentialPackage.findUnique({
        where: {
          schoolId_ownerId_requestKey: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            requestKey: b.requestKey,
          },
        },
      });
      if (old) {
        if (
          old.kind !== "MESSAGE" ||
          (JSON.parse(decrypt(old.encrypted)) as Payload).fingerprint !==
            fingerprint
        )
          throw new SettingsError("So‘rov mazmuni o‘zgargan.", 409);
        return old;
      }
      const people = await tx.staffProfile.findMany({
        where: {
          schoolId: r.actor.schoolId,
          ...(!b.all ? { id: { in: b.ids } } : {}),
        },
        select: personSelect,
        take: 501,
      });
      if (
        !people.length ||
        people.length > 500 ||
        (!b.all && people.length !== b.ids.length)
      )
        throw new SettingsError("Xodimlar ro‘yxatini tekshiring.");
      return this.package(
        tx,
        r,
        b.requestKey,
        {
          fingerprint,
          message: b.text,
          skipped: 0,
          cards: people
            .filter((p) => p.active && p.employmentStatus !== "LEFT")
            .map((p) => ({
              id: p.userId || p.id,
              profileId: p.id,
              name: nameOf(p),
              employeeNo: p.employeeNo,
              phone: p.phone,
              login: "",
              role: "",
              cabinetRole: "",
              version: 0,
              password: "",
            })),
        },
        "MESSAGE",
      );
    });
    return this.sendSms(r, row.id);
  }
  async sendSms(r: AuthRequest, id: string, resetOnly = false) {
    if (!this.sms.ready())
      throw new SettingsError("SMS provayderi sozlanmagan.", 409);
    const claimed = await this.transaction(r, async (tx) => {
      const { row, data } = await this.readPackage(tx, r, id, resetOnly),
        previous = row.smsState as Record<string, string>;
      if (Object.keys(previous).length) return { done: true, row, data };
      const states = Object.fromEntries(
        data.cards.map((c) => [c.profileId, c.phone ? "SENDING" : "NO_PHONE"]),
      );
      const text = (c: Card) =>
        data.message ||
        "Login: " +
          c.login +
          "\nVaqtinchalik parol: " +
          c.password +
          "\n" +
          config.origin +
          "/login\nBirinchi kirishda parolni almashtiring.";
      const units = data.cards
          .filter((c) => c.phone)
          .reduce(
            (n, c) =>
              n + (text(c).length <= 70 ? 1 : Math.ceil(text(c).length / 67)),
            0,
          ),
        month = schoolClock().date.slice(0, 7);
      if (units) {
        const key = { schoolId: r.actor.schoolId, month },
          budget = await tx.smsBudget.findUnique({
            where: { schoolId_month: key },
          });
        if (!budget || budget.reserved + units > budget.limit)
          throw new SettingsError(
            "Shu oy uchun SMS segmentlari limiti yetarli emas.",
          );
        await tx.smsBudget.update({
          where: { schoolId_month: key },
          data: { reserved: { increment: units }, version: { increment: 1 } },
        });
        await this.record(
          tx,
          r,
          "SMS_BUDGET_CHANGED",
          r.actor.schoolId + ":" + month,
          { reserved: budget.reserved + units, limit: budget.limit },
        );
      }
      await tx.staffCredentialPackage.update({
        where: { id },
        data: { smsState: states },
      });
      await this.record(tx, r, "STAFF_SMS_STARTED", id, {
        count: data.cards.length,
      });
      return { done: false, row, data };
    });
    if (claimed.done) return { states: claimed.row.smsState };
    const states: Record<string, string> = {};
    for (const c of claimed.data.cards) {
      if (!c.phone) {
        states[c.profileId] = "NO_PHONE";
        continue;
      }
      const live = await this.users
        .transaction(
          r,
          async (tx) => {
            const { data } = await this.readPackage(tx, r, id, resetOnly);
            const p = await tx.staffProfile.findFirst({
              where: {
                schoolId: r.actor.schoolId,
                id: c.profileId,
                active: true,
                employmentStatus: { not: "LEFT" },
              },
              select: { phone: true },
            });
            return (
              data.cards.some((x) => x.profileId === c.profileId) &&
              p?.phone === c.phone
            );
          },
          undefined,
          true,
        )
        .catch(() => false);
      if (!live) {
        states[c.profileId] = "SKIPPED";
        continue;
      }
      states[c.profileId] = (
        await this.sms.send(
          c.phone.replace(/^\+/, ""),
          claimed.data.message ||
            "Login: " +
              c.login +
              "\nVaqtinchalik parol: " +
              c.password +
              "\n" +
              config.origin +
              "/login\nBirinchi kirishda parolni almashtiring.",
        )
      ).state;
    }
    await this.transaction(r, async (tx) => {
      const { row } = await this.readPackage(tx, r, id, resetOnly);
      await tx.staffCredentialPackage.update({
        where: { id: row.id },
        data: { smsState: states },
      });
      await this.record(tx, r, "STAFF_SMS_FINISHED", id, {
        accepted: Object.values(states).filter((s) => s === "ACCEPTED").length,
        failed: Object.values(states).filter((s) => s === "FAILED").length,
        unknown: Object.values(states).filter((s) => s === "UNKNOWN").length,
      });
    });
    return { states };
  }
}
