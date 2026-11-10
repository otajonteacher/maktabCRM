import {sessionIdleMs} from './security-policy';
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import * as argon2 from "argon2";
import { StaffOfficeCore, OfficeTx } from "./staff-office-core";
import { AuthRequest } from "./security";
import { UsersService } from "./users";
import {
  StaffHubService,
  staffTemporaryPassword,
  cabinetNames,
} from "./staff-hub";
import { SettingsError } from "./settings-rules";
import {
  StaffAccountsQuery,
  StaffAccountReport,
  StaffBulkAction,
} from "./staff-office-dto";
import { canonical } from "./crypto";
import { schoolToday, dateOnly } from "./student-rules";
import { workbookParts, worksheet } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
const person = {
  id: true,
  firstName: true,
  lastName: true,
  middleName: true,
  employeeNo: true,
  phone: true,
  active: true,
  employmentStatus: true,
  staffType: true,
  userId: true,
  startDate: true,
  user: {
    select: {
      id: true,
      name: true,
      login: true,
      role: true,
      active: true,
      mustChangePassword: true,
      securityVersion: true,
    },
  },
} as const;
export const staffRole = (type: string) =>
  type === "TEACHER"
    ? "TEACHER"
    : ["OIBDO", "MMIBDO"].includes(type)
      ? "DEPUTY"
      : type === "ACCOUNTANT"
        ? "ACCOUNTANT"
        : type === "CASHIER"
          ? "CASHIER"
          : "LIMITED";
const stateNames: Record<string, string> = {
  ACTIVE: "Faol",
  PENDING: "Kutilmoqda",
  EXPIRED: "Muddati tugagan",
  BLOCKED: "Bloklangan",
  NONE: "Yo‘q",
  LOCKED: "15 daqiqaga bloklangan",
};
@Injectable()
export class StaffAccountsService {
  constructor(
    readonly core: StaffOfficeCore,
    private users: UsersService,
    private hub: StaffHubService,
  ) {}
  async snapshot(tx: OfficeTx, r: AuthRequest) {
    const people = await tx.staffProfile.findMany({
      where: { schoolId: r.actor.schoolId },
      select: person,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      take: 10001,
    });
    if (people.length > 10000)
      throw new SettingsError("Ro‘yxat hajmi chegaradan oshdi.", 413);
    const ids = people.flatMap((p) => (p.userId ? [p.userId] : [])),
      now = new Date(),
      since = new Date(now.getTime() - 30 * 86400000),
      [security, extra, sessions, failed, grants] = await Promise.all([
        tx.staffAccountSecurity.findMany({
          where: { schoolId: r.actor.schoolId, userId: { in: ids } },
        }),
        tx.staffProfileDetails.findMany({
          where: {
            schoolId: r.actor.schoolId,
            staffId: { in: people.map((p) => p.id) },
          },
          select: { staffId: true, cabinetRole: true },
        }),
        tx.session.groupBy({
          by: ["userId", "securityVersion"],
          where: {
            userId: { in: ids },
            expiresAt: { gt: now },
            lastSeenAt: { gt: new Date(now.getTime() - await sessionIdleMs(tx,r.actor)) },
          },
          _count: true,
        }),
        tx.auditEvent.groupBy({
          by: ["actorId"],
          where: {
            actorId: { in: ids },
            action: "LOGIN_DENIED",
            createdAt: { gte: since },
          },
          _count: true,
        }),
        tx.staffAccessPermission.findMany({
          where: { schoolId: r.actor.schoolId, userId: { in: ids } },
          select: { userId: true, canManage: true },
        }),
      ]);
    const rows = people.map((p) => {
      const u = p.user,
        s = security.find((s) => s.userId === u?.id),
        e = extra.find((e) => e.staffId === p.id),
        expired =
          !!u?.mustChangePassword &&
          !!s?.temporaryExpiresAt &&
          s.temporaryExpiresAt <= now,
        locked = !!s?.lockedUntil && s.lockedUntil > now,
        role = !u
          ? null
          : u.role === "DIRECTOR"
            ? "ADMIN"
            : u.role === "ASSISTANT" &&
                grants.some((g) => g.userId === u.id && g.canManage)
              ? "ADMIN"
              : e?.cabinetRole || staffRole(p.staffType),
        state = !u
          ? "NONE"
          : !u.active
            ? "BLOCKED"
            : locked
              ? "LOCKED"
              : expired
                ? "EXPIRED"
                : u.mustChangePassword
                  ? "PENDING"
                  : "ACTIVE";
      return {
        id: p.id,
        name: [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" "),
        firstName: p.firstName,
        lastName: p.lastName,
        employeeNo: p.employeeNo,
        staffType: p.staffType,
        employmentStatus: p.employmentStatus,
        active: p.active,
        hasPhone: !!p.phone,
        canCreate:
          !u &&
          p.active &&
          p.employmentStatus !== "LEFT" &&
          p.startDate <= dateOnly(schoolToday()),
        account: u
          ? {
              id: u.id,
              login: u.login,
              role: u.role,
              version: u.securityVersion,
              active: u.active,
              mustChangePassword: u.mustChangePassword,
            }
          : null,
        role,
        roleName:
          role === "ADMIN" ? "Admin" : role ? cabinetNames[role] || role : "—",
        state,
        passwordChangedAt: s?.passwordChangedAt || null,
        temporaryIssuedAt: s?.temporaryIssuedAt || null,
        temporaryExpiresAt: s?.temporaryExpiresAt || null,
        temporaryDays: s?.temporaryExpiresAt
          ? Math.max(
              0,
              Math.ceil(
                (s.temporaryExpiresAt.getTime() - now.getTime()) / 86400000,
              ),
            )
          : null,
        lastLoginAt: s?.lastLoginAt || null,
        sessions: u?.active
          ? sessions
              .filter(
                (v) =>
                  v.userId === u.id && v.securityVersion === u.securityVersion,
              )
              .reduce((n, v) => n + v._count, 0)
          : 0,
        failures: failed.find((v) => v.actorId === u?.id)?._count || 0,
        lockedUntil: locked ? s?.lockedUntil : null,
      };
    });
    return rows;
  }
  filtered<
    T extends Awaited<ReturnType<StaffAccountsService["snapshot"]>>[number],
  >(rows: T[], q: StaffAccountsQuery) {
    return rows.filter((p) => {
      if (
        q.q &&
        !(p.name + " " + p.employeeNo + " " + (p.account?.login || ""))
          .toLowerCase()
          .includes(q.q.toLowerCase())
      )
        return false;
      if (
        (q.staffType && p.staffType !== q.staffType) ||
        (q.employmentStatus && p.employmentStatus !== q.employmentStatus) ||
        (q.cabinetRole && p.role !== q.cabinetRole)
      )
        return false;
      if (q.state && q.state !== "ALL") {
        const states =
          q.state === "PENDING"
            ? ["PENDING", "EXPIRED"]
            : q.state === "BLOCKED"
              ? ["BLOCKED", "LOCKED"]
              : [q.state];
        if (!states.includes(p.state)) return false;
      }
      if (q.lastLogin === "NEVER" && (!p.account || p.lastLoginAt))
        return false;
      if (
        q.lastLogin === "STALE" &&
        (!p.lastLoginAt ||
          p.lastLoginAt.getTime() >= Date.now() - 30 * 86400000)
      )
        return false;
      return true;
    });
  }
  list(r: AuthRequest, q: StaffAccountsQuery) {
    return this.core.run(r, async (tx) => {
      const rows = await this.snapshot(tx, r),
        filtered = this.filtered(rows, q),
        a = await this.core.access(tx, r),
        roles = [
          "TEACHER",
          "DEPUTY",
          "ACCOUNTANT",
          "CASHIER",
          "ADMIN",
          "LIMITED",
        ].map((role) => ({
          role,
          name: role === "ADMIN" ? "Admin" : cabinetNames[role],
          count: rows.filter((p) => p.account && p.role === role).length,
        })),
        pending = rows.filter((p) => ["PENDING", "EXPIRED"].includes(p.state)),
        stale = rows.filter(
          (p) =>
            p.account &&
            p.lastLoginAt &&
            p.lastLoginAt.getTime() < Date.now() - 30 * 86400000,
        );
      return {
        items: filtered.slice((q.page - 1) * q.limit, q.page * q.limit),
        total: filtered.length,
        allTotal: rows.length,
        page: q.page,
        pages: Math.max(1, Math.ceil(filtered.length / q.limit)),
        roles,
        access: a,
        serverNow: new Date().toISOString(),
        pendingIds: pending.slice(0, 100).map((p) => p.id),
        summary: {
          accounts: rows.filter((p) => p.account).length,
          missing: rows.filter((p) => !p.account).length,
          pending: pending.length,
          expired: pending.filter((p) => p.state === "EXPIRED").length,
          blocked: rows.filter((p) => ["BLOCKED", "LOCKED"].includes(p.state))
            .length,
          stale: stale.length,
          suspicious: rows.filter((p) => p.failures >= 2).length,
          never: rows.filter((p) => p.account && !p.lastLoginAt).length,
        },
        alerts: rows
          .filter((p) => p.failures >= 2 || p.state === "EXPIRED")
          .slice(0, 5)
          .map((p) => ({
            id: p.id,
            name: p.name,
            state: p.state,
            failures: p.failures,
          })),
      };
    });
  }
  async report(r: AuthRequest, b: StaffAccountReport) {
    const rows = await this.core.run(
      r,
      async (tx) => {
        const items = this.filtered(await this.snapshot(tx, r), b);
        await this.core.record(
          tx,
          r,
          "STAFF_ACCOUNTS_REPORT_DOWNLOADED",
          r.actor.schoolId,
          { count: items.length, format: b.format },
        );
        return items;
      },
      "export",
    );
    if (b.format === "PDF") {
      if (rows.length > 500)
        throw new SettingsError(
          "PDF uchun 500 tagacha xodim filtrlang. Barchasi Excelga chiqadi.",
          413,
        );
      return receiptPdf(
        [
          "XODIMLAR · HISOBLAR HOLATI",
          "Shaxsiy va vaqtinchalik parollarsiz hisobot",
          ...rows.flatMap((p) => [
            p.name + " · " + p.employeeNo,
            (p.account?.login || "Hisob yo‘q") +
              " | " +
              p.roleName +
              " | " +
              stateNames[p.state] +
              " | Sessiya: " +
              p.sessions +
              " | Urinish: " +
              p.failures,
          ]),
        ],
        {
          footer: "Maktab · Hisoblar holati",
          maxLines: 1200,
          maxWrapped: 12000,
        },
      );
    }
    return zipParts(
      workbookParts([
        {
          name: "Hisoblar",
          xml: worksheet(
            [
              [
                "Xodim",
                "Kod",
                "Login",
                "Rol",
                "Holat",
                "Parol almashtirilgan",
                "Vaqtinchalik parol muddati",
                "Oxirgi kirish",
                "Sessiya",
                "Noto‘g‘ri urinish (30 kun)",
              ],
              ...rows.map((p) => [
                p.name,
                p.employeeNo,
                p.account?.login || "",
                p.roleName,
                stateNames[p.state],
                p.passwordChangedAt?.toISOString() || "",
                p.temporaryExpiresAt?.toISOString() || "",
                p.lastLoginAt?.toISOString() || "",
                String(p.sessions),
                String(p.failures),
              ]),
            ],
            [38, 18, 25, 18, 24, 26, 28, 28, 12, 24],
          ),
        },
      ]),
    );
  }
  async bulk(r: AuthRequest, b: StaffBulkAction) {
    if (b.action === "REMIND")
      throw new SettingsError("Eslatma navbati orqali yuboring.");
    const fingerprint = canonical({ ids: [...b.ids].sort(), action: b.action });
    const before = await this.core.run(
      r,
      async (tx) => {
        const old = await tx.staffOfficeOperation.findUnique({
          where: {
            schoolId_ownerId_requestKey: {
              schoolId: r.actor.schoolId,
              ownerId: r.actor.id,
              requestKey: b.requestKey,
            },
          },
        });
        if (old) {
          if (old.fingerprint !== fingerprint)
            throw new SettingsError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
          return { old: old.result, rows: [] };
        }
        const rows = await tx.staffProfile.findMany({
          where: { schoolId: r.actor.schoolId, id: { in: b.ids } },
          select: person,
        });
        if (rows.length !== b.ids.length) throw new NotFoundException();
        if (
          rows.some(
            (p) =>
              !p.user || p.user.id === r.actor.id || p.user.role === "DIRECTOR",
          )
        )
          throw new ForbiddenException();
        if (
          ["RESET", "UNBLOCK"].includes(b.action) &&
          rows.some((p) => !p.active || p.employmentStatus === "LEFT")
        )
          throw new SettingsError(
            "Ketgan yoki faol bo‘lmagan xodimni tanlamang.",
          );
        if (b.action === "RESET" && rows.some((p) => !p.user?.active))
          throw new SettingsError("Avval hisobni blokdan chiqaring.");
        return { old: null, rows };
      },
      "manage",
    );
    if (before.old) return before.old;
    return this.users.hashWork(r, async () => {
      const prepared = new Map<string, { password: string; hash: string }>();
      let proof: Awaited<ReturnType<UsersService["proof"]>> | undefined;
      if (b.action === "RESET") {
        if (!b.currentPassword || !b.code)
          throw new SettingsError("Parol va autentifikator kodi kerak.");
        proof = await this.users.proof(r, b.currentPassword);
        for (const p of before.rows) {
          const password = staffTemporaryPassword();
          prepared.set(p.id, {
            password,
            hash: await argon2.hash(password, {
              type: argon2.argon2id,
              memoryCost: 65536,
              timeCost: 3,
            }),
          });
        }
      }
      return this.core.run(
        r,
        async (tx) => {
          const old = await tx.staffOfficeOperation.findUnique({
            where: {
              schoolId_ownerId_requestKey: {
                schoolId: r.actor.schoolId,
                ownerId: r.actor.id,
                requestKey: b.requestKey,
              },
            },
          });
          if (old) {
            if (old.fingerprint !== fingerprint)
              throw new SettingsError("So‘rov mazmuni o‘zgargan.", 409);
            return old.result;
          }
          if (proof) await this.users.otp(tx, r, proof, b.code);
          const cards = [];
          let skipped = 0;
          for (const previous of before.rows) {
            const p = await tx.staffProfile.findFirst({
              where: { id: previous.id, schoolId: r.actor.schoolId },
              select: person,
            });
            if (
              !p?.user ||
              p.user.id !== previous.userId ||
              p.user.securityVersion !== previous.user?.securityVersion
            )
              throw new SettingsError(
                "Hisoblar o‘zgargan. Ro‘yxatni yangilang.",
                409,
              );
            if (
              (b.action === "BLOCK" && !p.user.active) ||
              (b.action === "UNBLOCK" && p.user.active)
            ) {
              skipped++;
              continue;
            }
            const mode =
                b.action === "RESET"
                  ? "RESET_PASSWORD"
                  : b.action === "REVOKE"
                    ? "REVOKE_ALL"
                    : b.action,
              secret = prepared.get(p.id);
            const [changed] = await tx.$queryRaw<
              { version: number }[]
            >`SELECT staff_change_account_scoped(${r.actor.id}::uuid,${r.sessionId}::uuid,${p.user.id}::uuid,${p.user.securityVersion},${mode},${secret?.hash || null}) AS version`;
            await this.core.record(
              tx,
              r,
              "USER_SECURITY_CHANGED",
              p.user.id,
              { operation: mode, version: changed.version },
              b.reason,
            );
            if (secret) {
              const detail = await tx.staffProfileDetails.findUnique({
                where: { staffId: p.id },
                select: { cabinetRole: true },
              });
              cards.push({
                id: p.user.id,
                profileId: p.id,
                name: [p.lastName, p.firstName, p.middleName]
                  .filter(Boolean)
                  .join(" "),
                employeeNo: p.employeeNo,
                phone: p.phone,
                login: p.user.login,
                role: p.user.role,
                cabinetRole: detail?.cabinetRole || staffRole(p.staffType),
                version: changed.version,
                password: secret.password,
              });
            }
          }
          let packageId: string | undefined;
          if (cards.length)
            packageId = (
              await this.hub.package(tx, r, b.requestKey, {
                fingerprint,
                cards,
                skipped,
              })
            ).id;
          const result = {
              count: before.rows.length - skipped,
              skipped,
              ...(packageId ? { packageId } : {}),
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
            "STAFF_BULK_ACCOUNT_CHANGED",
            op.id,
            { action: b.action, count: result.count, skipped },
            b.reason,
          );
          return result;
        },
        "manage",
        before.rows.flatMap((p) => (p.userId ? [p.userId] : [])),
      );
    });
  }
}
