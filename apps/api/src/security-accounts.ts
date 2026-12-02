import { dateOnly, schoolToday } from "./student-rules";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { technicalAdminAccountTarget } from "./technical-admin-account";
import { Prisma } from "@prisma/client";
import { randomUUID, randomBytes } from "node:crypto";
import * as argon2 from "argon2";
import {
  SecurityCore,
  SecurityTx,
  SecurityError,
  securityAccess,
} from "./security-core";
import { UsersService } from "./users";
import { StaffHubService } from "./staff-hub";
import { AuthService } from "./auth";
import { audit } from "./audit";
import { digest, token } from "./crypto";
import { config } from "./config";
import { maskedPhone, securityRoles } from "./security-catalog";
import type { AuthRequest } from "./security";
import * as D from "./security-dto";
const full = (p: any) =>
  [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const phone = (v: string) => v.replace(/\D/g, "");
export const securityUserSelect = {
  id: true,
  name: true,
  login: true,
  role: true,
  active: true,
  securityVersion: true,
  mustChangePassword: true,
  createdAt: true,
  staff: {
    select: {
      id: true,
      phone: true,
      staffType: true,
      kind: true,
      employmentStatus: true,
      active: true,
      startDate: true,
      endDate: true,
      position: true,
      homeroomClasses: {
        where: { active: true },
        select: { id: true },
        take: 1,
      },
    },
  },
  guardian: {
    select: { id: true, phone: true, active: true, cabinetBlocked: true },
  },
  student: { select: { id: true, studentNo: true, status: true } },
} as const;
@Injectable()
export class SecurityAccounts {
  constructor(
    readonly core: SecurityCore,
    readonly users: UsersService,
    readonly hub: StaffHubService,
    readonly auth: AuthService,
  ) {}
  async rows(tx: SecurityTx, r: AuthRequest) {
    const users = await tx.user.findMany({
      where: { schoolId: r.actor.schoolId },
      select: securityUserSelect,
      take: 10001,
      orderBy: { name: "asc" },
    });
    if (users.length > 10000)
      throw new SecurityError("Hisoblar soni katta. Filtrni toraytiring.", 413);
    const now = new Date(),
      ids = users.map((u) => u.id),
      [mfa, sessions, logins, invites, security] = await Promise.all([
        tx.$queryRaw<{ id: string; enabled: boolean }[]>(
          Prisma.sql`SELECT id,("totpEncrypted" IS NOT NULL) AS enabled FROM "User" WHERE "schoolId"=${r.actor.schoolId}`,
        ),
        tx.session.findMany({
          where: { userId: { in: ids }, expiresAt: { gt: now } },
          select: {
            userId: true,
            securityVersion: true,
            lastSeenAt: true,
            createdAt: true,
          },
        }),
        tx.auditEvent.groupBy({
          by: ["actorId"],
          where: {
            actorId: { in: ids },
            action: { in: ["LOGIN", "MFA_ENABLED", "RECOVERY_LOGIN"] },
          },
          _max: { createdAt: true },
        }),
        tx.securityInvite.findMany({
          where: { schoolId: r.actor.schoolId, state: "PENDING" },
          orderBy: { createdAt: "desc" },
        }),
        tx.staffAccountSecurity.findMany({
          where: { schoolId: r.actor.schoolId, userId: { in: ids } },
        }),
      ]);
    const parentIds = users.flatMap((u) => (u.guardian ? [u.guardian.id] : [])),
      links = await tx.studentGuardian.findMany({
        where: {
          schoolId: r.actor.schoolId,
          guardianId: { in: parentIds },
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }],
          student: { status: { notIn: ["WITHDRAWN", "GRADUATED"] } },
        },
        select: {
          guardianId: true,
          student: {
            select: {
              id: true,
              lastName: true,
              firstName: true,
              middleName: true,
              enrollments: {
                where: { endDate: { gt: now } },
                select: { schoolClass: { select: { code: true } } },
                take: 2,
              },
            },
          },
        },
        take: 20001,
      });
    if (links.length > 20000)
      throw new SecurityError("Bog‘lanishlar soni katta.", 413);
    const blocked = await tx.auditEvent.findMany({
      where: {
        entityId: { in: ids },
        action: {
          in: ["USER_SECURITY_CHANGED", "SECURITY_ACCOUNT_STATE_CHANGED"],
        },
      },
      select: {
        entityId: true,
        reason: true,
        createdAt: true,
        actorName: true,
      },
      orderBy: { sequence: "desc" },
      take: 20000,
    });
    const [assignments, roles] = await Promise.all([
      tx.securityAssignment.findMany({
        where: {
          schoolId: r.actor.schoolId,
          revokedAt: null,
          from: { lte: now },
          OR: [{ until: null }, { until: { gt: now } }],
        },
        take: 10001,
      }),
      tx.securityRole.findMany({
        where: { schoolId: r.actor.schoolId },
        take: 101,
      }),
    ]);
    if (assignments.length > 10000 || roles.length > 100)
      throw new SecurityError("Huquqlar soni katta.", 413);
    const rows = [];
    for (const u of users) {
      const base =
          u.role === "DIRECTOR"
            ? "DIRECTOR"
            : u.role === "ACCOUNTANT"
              ? "ACCOUNTANT"
              : u.role === "PARENT"
                ? "PARENT"
                : u.role === "STUDENT"
                  ? "STUDENT"
                  : u.staff?.kind === "TEACHER"
                    ? u.staff.homeroomClasses.length
                      ? "HOMEROOM"
                      : "TEACHER"
                    : ["MMIBDO", "OIBDO"].includes(u.staff?.staffType ?? "")
                      ? "DEPUTY"
                      : u.staff?.staffType === "CASHIER"
                        ? "CASHIER"
                        : "LIMITED",
        assigned = assignments.find((a) => a.userId === u.id),
        chosen = roles.find((x) => x.id === assigned?.roleId),
        key =
          chosen && ["ADMIN", "AUDITOR", "RECEPTION", base].includes(chosen.base)
            ? chosen.base
            : base,
        access = {
          key,
          name:
            chosen?.name ??
            securityRoles[key as keyof typeof securityRoles]?.[0] ??
            key,
          mfa: [
            "DIRECTOR",
            "DEPUTY",
            "ACCOUNTANT",
            "CASHIER",
            "ADMIN",
            "AUDITOR",
          ].includes(key),
        },
        m = security.find((s) => s.userId === u.id),
        invite = invites.find((i) => i.userId === u.id && i.userVersion === u.securityVersion && (u.staff && u.mustChangePassword || i.expiresAt > now)),
        s = sessions.filter(
          (s) =>
            s.userId === u.id &&
            s.securityVersion === u.securityVersion &&
            s.lastSeenAt >
              new Date(
                now.getTime() -
                  (["ACCOUNTANT", "CASHIER"].includes(access.key) ? 15 : 90) *
                    60000,
              ),
        ),
        login = logins.find((l) => l.actorId === u.id)?._max.createdAt;
      rows.push({
        id: u.id,
        name: u.name,
        login: /^\+?\d{9,15}$/.test(u.login) ? maskedPhone(u.login) : u.login,
        type: u.guardian ? "PARENT" : u.student ? "STUDENT" : "STAFF",
        role: access.key,
        roleName: access.name,
        position: u.staff?.position ?? "—",
        phone: maskedPhone(u.staff?.phone ?? u.guardian?.phone ?? ""),
        mfa: mfa.find((v) => v.id === u.id)?.enabled ?? false,
        mfaRequired: access.mfa,
        active: u.active,
        version: u.securityVersion,
        lastLogin: login ?? null,
        sessions: s.length,
        state: !u.active ? "BLOCKED" : (invite || u.staff && u.mustChangePassword) ? "PENDING" : "ACTIVE",
        inviteId: invite?.id ?? null,
        inviteVersion: invite?.version ?? 0,
        inviteUntil: invite?.expiresAt ?? null,
        temporaryUntil: u.staff && u.mustChangePassword ? m?.temporaryExpiresAt ?? null : null,
        createdAt: u.createdAt,
        profileId: u.staff?.id ?? u.guardian?.id ?? u.student?.id ?? null,
        employment: u.staff?.employmentStatus ?? null,
        employmentBlocked: m?.employmentBlocked ?? false,
        reason: !u.active
          ? (blocked.find((b) => b.entityId === u.id)?.reason ??
            (m?.employmentBlocked
              ? "Ish holati bo‘yicha avtomatik blok"
              : "Sabab qayd etilmagan"))
          : null,
        blockedBy: !u.active
          ? (blocked.find((b) => b.entityId === u.id)?.actorName ?? "Tizim")
          : null,
        children: links
          .filter((l) => l.guardianId === u.guardian?.id)
          .map((l) => ({
            id: l.student.id,
            name: full(l.student),
            className: l.student.enrollments
              .map((e) => e.schoolClass.code)
              .join(", "),
          })),
      });
    }
    return rows;
  }
  async usersList(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage) throw new ForbiddenException();
      await this.core.ensure(tx, r);
      const all = await this.rows(tx, r);
      const counts = {
        all: all.length,
        staff: all.filter((u) => u.type === "STAFF").length,
        parents: all.filter((u) => u.type === "PARENT").length,
        students: all.filter((u) => u.type === "STUDENT").length,
        blocked: all.filter((u) => !u.active).length,
        pending: all.filter((u) => u.state === "PENDING").length,
      };
      let rows = all.filter(
        (u) =>
          !q.tab ||
          q.tab === "all" ||
          (q.tab === "staff" && u.type === "STAFF") ||
          (q.tab === "parents" && u.type === "PARENT") ||
          (q.tab === "students" && u.type === "STUDENT") ||
          (q.tab === "blocked" && !u.active) ||
          (q.tab === "pending" && u.state === "PENDING"),
      );
      if (q.mfa) rows = rows.filter((u) => (q.mfa === "on" ? u.mfa : !u.mfa));
      if (q.role) rows = rows.filter((u) => u.role === q.role);
      if (q.state) rows = rows.filter((u) => u.state === q.state);
      if (q.search)
        rows = rows.filter((u) =>
          (u.name + " " + u.login)
            .toLowerCase()
            .includes(q.search!.toLowerCase()),
        );
      const total = rows.length;
      return {
        items: rows.slice((q.page - 1) * 25, q.page * 25),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        counts,
        metrics: [
          { label: "Jami hisob", value: rows.length },
          {
            label: "So‘nggi 30 kunda kirgan",
            value: rows.filter(
              (u) =>
                u.lastLogin &&
                u.lastLogin > new Date(Date.now() - 30 * 86400000),
            ).length,
          },
          {
            label: "2FA (majburiy rollar)",
            value:
              rows.filter((u) => u.mfaRequired && u.mfa).length +
              " / " +
              rows.filter((u) => u.mfaRequired).length,
            tone: "green",
          },
          {
            label: "Bloklangan",
            value: rows.filter((u) => !u.active).length,
            tone: "red",
          },
        ],
      };
    });
  }
  async profile(r: AuthRequest, id: string) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.manage && id !== r.actor.id) throw new ForbiddenException();
        const u = await this.core.target(tx, r, id),
          access = await securityAccess(tx, {
            ...u,
            schoolId: r.actor.schoolId,
          });
        const [sessions, history, devices] = await Promise.all([
          tx.session.findMany({
            where: { userId: id },
            select: {
              id: true,
              device: true,
              createdAt: true,
              lastSeenAt: true,
              expiresAt: true,
              ipMasked: true,
            },
            take: 20,
            orderBy: { lastSeenAt: "desc" },
          }),
          tx.auditEvent.findMany({
            where: { actorId: id },
            select: { id: true, action: true, createdAt: true, entityId: true },
            orderBy: { sequence: "desc" },
            take: 50,
          }),
          tx.securityDevice.findMany({
            where: { schoolId: r.actor.schoolId, userId: id, revokedAt: null },
            select: {
              id: true,
              label: true,
              createdAt: true,
              lastUsedAt: true,
              expiresAt: true,
            },
            take: 50,
          }),
        ]);
        await this.core.record(tx, r, "PROFILE_VIEWED", id, {
          fields: "SAFE_EFFECTIVE_ACCESS",
        });
        return {
          technicalAdmin: a.admin,
          canManageState: a.director || a.admin && await technicalAdminAccountTarget(tx, r, id),
          user: {
            id: u.id,
            name: u.name,
            login: /^\d{9,15}$/.test(u.login) ? maskedPhone(u.login) : u.login,
            role: access.key,
            roleName: access.name,
            active: u.active,
            version: u.securityVersion,
            phone: maskedPhone(u.staff?.phone ?? u.guardian?.phone ?? ""),
            profileId: u.staff?.id ?? u.guardian?.id ?? u.student?.id ?? null,
            profileType: u.guardian
              ? "GUARDIAN"
              : u.student
                ? "STUDENT"
                : "STAFF",
          },
          access,
          sessions,
          history,
          devices,
        };
      },
      "personal",
    );
  }
  async staffList(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage) throw new ForbiddenException();
      const people = await tx.staffProfile.findMany({
        where: { schoolId: r.actor.schoolId },
        select: {
          id: true,
          lastName: true,
          firstName: true,
          middleName: true,
          phone: true,
          kind: true,
          staffType: true,
          position: true,
          employmentStatus: true,
          active: true,
          startDate: true,
          endDate: true,
          userId: true,
        },
        take: 10001,
        orderBy: { lastName: "asc" },
      });
      if (people.length > 10000)
        throw new SecurityError("Xodimlar soni katta.", 413);
      const users = await this.rows(tx, r),
        rows = people.map((p) => {
          const u = users.find((u) => u.id === p.userId),
            left = !p.active || p.employmentStatus === "LEFT";
          return {
            ...p,
            phone: maskedPhone(p.phone),
            name: full(p),
            role:
              u?.role ??
              (p.kind === "TEACHER"
                ? "TEACHER"
                : ["MMIBDO", "OIBDO"].includes(p.staffType)
                  ? "DEPUTY"
                  : p.staffType === "ACCOUNTANT"
                    ? "ACCOUNTANT"
                    : p.staffType === "CASHIER"
                      ? "CASHIER"
                      : "LIMITED"),
            roleName: u?.roleName ?? "Hisob yaratilmagan",
            account: u,
            state: left
              ? "left"
              : p.employmentStatus === "ON_LEAVE"
                ? "leave"
                : !u
                  ? "none"
                  : u.state === "PENDING"
                    ? "pending"
                    : "active",
            orphan: false,
          };
        });
      const orphans = users
        .filter(
          (u) =>
            u.type === "STAFF" &&
            u.role !== "DIRECTOR" &&
            u.active &&
            (!u.profileId || u.employment === "LEFT"),
        )
        .map((u) => ({
          id: u.profileId ?? u.id,
          userId: u.id,
          name: u.name,
          phone: u.phone,
          position: u.position,
          role: u.role,
          roleName: u.roleName,
          account: u,
          state: "orphan",
          orphan: true,
          employmentStatus: u.employment ?? "MISSING",
        }));
      const counts = Object.fromEntries(
        ["none", "pending", "active", "leave", "left"].map((k) => [
          k,
          rows.filter((p) => p.state === k).length,
        ]),
      );
      counts.orphan = orphans.length;
      let chosen: any[] =
        q.tab === "orphan"
          ? orphans
          : rows.filter((p) => !q.tab || p.state === (q.tab ?? "none"));
      if (q.search)
        chosen = chosen.filter((p) =>
          p.name.toLowerCase().includes(q.search!.toLowerCase()),
        );
      if (q.role) chosen = chosen.filter((p) => p.role === q.role);
      const total = chosen.length;
      return {
        items: chosen.slice((q.page - 1) * 25, q.page * 25),
        total,
        page: q.page,
        hasNext: q.page * 25 < total,
        counts,
        metrics: [
          {
            label: "Faol xodimlar",
            value: people.filter(
              (p) => p.active && p.employmentStatus !== "LEFT",
            ).length,
          },
          {
            label: "Hisobi bor",
            value: people.filter((p) => p.userId).length,
            tone: "green",
          },
          { label: "Hisobi yo‘q", value: counts.none, tone: "amber" },
          { label: "Yetim hisoblar", value: counts.orphan, tone: "red" },
        ],
      };
    });
  }
  async createInvite(r: AuthRequest, b: D.SecurityInviteBody) {
    if(b.type === "STAFF")throw new SecurityError("Xodimlar uchun avtomatik login/parol va PDF kartalaridan foydalaning.",410);
    const randomHash = await argon2.hash(randomBytes(32), {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
    });
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.grants.find((g) => g.module === "accounts")?.create)
          throw new ForbiddenException();
        if (!a.director && !a.admin)
          return this.core.change(
            tx,
            r,
            "INVITE",
            b.profileId,
            { type: b.type },
            b.reason,
          );
        return this.inviteInTx(tx, r, b, randomHash);
      },
      "manage",
    );
  }
  async inviteInTx(
    tx: SecurityTx,
    r: AuthRequest,
    b: D.SecurityInviteBody,
    randomHash: string,
  ) {
    if(b.type === "STAFF")throw new SecurityError("Xodimlar uchun login/parol kartalaridan foydalaning.",410);
    let u: any, source: any;
    if (b.type === "STAFF")
      source = await tx.staffProfile.findFirst({
        where: {
          id: b.profileId,
          schoolId: r.actor.schoolId,
          active: true,
          employmentStatus: { in: ["ACTIVE", "PROBATION"] },
        },
        select: {
          id: true,
          userId: true,
          phone: true,
          staffType: true,
          kind: true,
        },
      });
    else if (b.type === "GUARDIAN")
      source = await tx.guardian.findFirst({
        where: {
          id: b.profileId,
          schoolId: r.actor.schoolId,
          active: true,
          cabinetBlocked: false,
          deletedAt: null,
          mergedIntoId: null,
        },
        select: { id: true, userId: true, phone: true },
      });
    else
      source = await tx.student.findFirst({
        where: {
          id: b.profileId,
          schoolId: r.actor.schoolId,
          status: { in: ["ACTIVE", "PROBATION"] },
        },
        select: { id: true, userId: true },
      });
    if (!source) throw new NotFoundException();
    if (b.type === "STUDENT" && source.userId)
      throw new SecurityError("O‘quvchining parolini Kirish hisoblari tabida tiklang.", 410);
    if (
      b.type === "GUARDIAN" &&
      !(await tx.studentGuardian.count({
        where: {
          schoolId: r.actor.schoolId,
          guardianId: source.id,
          cabinetAccess: true,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
          student: { status: { notIn: ["WITHDRAWN", "GRADUATED"] } },
        },
      }))
    )
      throw new SecurityError(
        "Maktab farzand bilan yashaydigan vasiyga kabinet kirishini alohida tasdiqlashi kerak.",
      );
    if (source.userId) {
      u = await this.core.target(tx, r, source.userId);
      if (u.role === "DIRECTOR" || r.technicalAdmin && !(await technicalAdminAccountTarget(tx, r, u.id))) throw new ForbiddenException();
      if (!u.active)
        throw new SecurityError("Bloklangan hisobga taklif berilmaydi.", 409);
      const [changed] = await tx.$queryRaw<
        { version: number }[]
      >`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${u.id}::uuid,${u.securityVersion},'RESET_PASSWORD',${randomHash}) AS version`;
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "USER_SECURITY_CHANGED",
        entityId: u.id,
        after: { operation: "RESET_PASSWORD", version: changed.version },
        reason: b.reason,
      });
      u = { ...u, securityVersion: changed.version };
    } else {
      const login =
        b.type === "STUDENT"
          ? "pupil_" + source.id.replace(/-/g, "").slice(0, 20)
          : phone(source.phone ?? "");
      if (b.type !== "STUDENT" && !/^998\d{9}$/.test(login))
        throw new SecurityError(
          "Asosiy bazada to‘g‘ri telefon bo‘lishi kerak.",
        );
      if (await tx.user.findUnique({ where: { login } }))
        throw new SecurityError(
          "Bu telefon yoki login boshqa hisobda band.",
          409,
        );
      const id = randomUUID();
      if (b.type === "STAFF") {
        await tx.$queryRaw`SELECT staff_create_cabinet(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${source.id}::uuid,${login},${randomHash})`;
        const role =
          source.kind === "TEACHER"
            ? "TEACHER"
            : ["MMIBDO", "OIBDO"].includes(source.staffType)
              ? "DEPUTY"
              : source.staffType === "ACCOUNTANT"
                ? "ACCOUNTANT"
                : source.staffType === "CASHIER"
                  ? "CASHIER"
                  : "LIMITED";
        await tx.staffProfileDetails.upsert({
          where: { staffId: source.id },
          create: {
            staffId: source.id,
            schoolId: r.actor.schoolId,
            cabinetRole: role,
          },
          update: { cabinetRole: role, version: { increment: 1 } },
        });
        await audit(tx, {
          actorId: r.actor.id,
          actorName: r.actor.name,
          actorRole: r.actor.role,
          action: "STAFF_ACCOUNT_ROLE_CREATED",
          entityId: source.id,
          after: { role },
          reason: b.reason,
        });
        await this.hub.permissions(tx, r, id, role, b.reason);
      } else
        await tx.$queryRaw`SELECT create_managed_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${id}::uuid,${b.type === "GUARDIAN" ? "PARENT" : "STUDENT"},${source.id}::uuid,${login},'',${randomHash})`;
      await audit(tx, {
        actorId: r.actor.id,
        actorName: r.actor.name,
        actorRole: r.actor.role,
        action: "USER_CREATED",
        entityId: id,
        after: { profileId: source.id, method: "ONE_TIME_INVITE" },
        reason: b.reason,
      });
      if (source.staffType === "ACCOUNTANT")
        await audit(tx, {
          actorId: r.actor.id,
          actorName: r.actor.name,
          actorRole: r.actor.role,
          action: "FINANCE_ACCOUNT_CREATED",
          entityId: id,
          after: { profileId: source.id },
          reason: b.reason,
        });
      u = await this.core.target(tx, r, id);
    }
    if (!u.active)
      throw new SecurityError("Bloklangan hisobga taklif berilmaydi.", 409);
    for (const old of await tx.securityInvite.findMany({
      where: { schoolId: r.actor.schoolId, userId: u.id, state: "PENDING" },
    })) {
      await tx.securityInvite.update({
        where: { id: old.id },
        data: { state: "CANCELLED", version: { increment: 1 } },
      });
      await this.core.record(
        tx,
        r,
        "INVITE_CANCELLED",
        old.id,
        { replaced: true },
        b.reason,
      );
    }
    const raw = token(),
      row = await tx.securityInvite.create({
        data: {
          schoolId: r.actor.schoolId,
          userId: u.id,
          ownerId: r.actor.id,
          userVersion: u.securityVersion,
          tokenHash: digest("security-invite:" + raw),
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
    await this.core.record(
      tx,
      r,
      "INVITE_CREATED",
      row.id,
      { userId: u.id, expiresAt: row.expiresAt, delivery: "PRIVATE_LINK" },
      b.reason,
    );
    return {
      id: row.id,
      url: config.origin + "/invite#" + raw,
      login: u.login,
      expiresAt: row.expiresAt,
      message:
        "Bir martalik havola. SMS yuborilmadi. Havolani xavfsiz shaxsiy usulda bering.",
    };
  }

  async cancelInvite(r: AuthRequest, id: string, b: D.SecurityVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const row = await tx.securityInvite.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            state: "PENDING",
            version: b.version,
          },
        });
        if (!row) throw new SecurityError("Taklif holati o‘zgargan.", 409);
        await tx.securityInvite.update({
          where: { id },
          data: { state: "CANCELLED", version: { increment: 1 } },
        });
        await this.core.record(tx, r, "INVITE_CANCELLED", id, {}, b.reason);
        return { ok: true };
      },
      "manage",
    );
  }
  async accept(b: D.SecurityAcceptBody, req: any) {
    await this.auth.limit("invite-ip:" + req.socket.remoteAddress, 20);
    await this.auth.limit("invite:" + digest(b.token), 5);
    const hash = await argon2.hash(b.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
    });
    return this.core.db.$transaction(async (tx) => {
      const [u] = await tx.$queryRaw<
        any[]
      >`SELECT * FROM security_redeem_invite(${digest("security-invite:" + b.token)},${hash})`;
      if (!u)
        throw new SecurityError("Taklif yaroqsiz yoki muddati tugagan.", 400);
      await audit(tx, {
        actorId: u.id,
        actorName: u.name,
        actorRole: u.role,
        action: "USER_PASSWORD_CHANGED",
        entityId: u.id,
        after: { method: "ONE_TIME_INVITE", version: u.version },
      });
      await audit(tx, {
        actorId: u.id,
        actorName: u.name,
        actorRole: u.role,
        action: "SECURITY_INVITE_ACCEPTED",
        entityId: u.inviteId,
        after: { method: "ONE_TIME_INVITE" },
      });
      return {
        ok: true,
        login: u.login,
        message: "Parol o‘rnatildi. Endi odatiy kirishdan foydalaning.",
      };
    });
  }
  async close(r: AuthRequest, id: string, b: D.SecurityReason) {
    return this.core.run(
      r,
      async (tx) => {
        const p = await tx.staffProfile.findFirst({
          where: { id, schoolId: r.actor.schoolId },
          select: { id: true, userId: true },
        });
        if (!p?.userId) throw new NotFoundException();
        const now = dateOnly(schoolToday()),
          [classes, groups, wallets, plans] = await Promise.all([
            tx.schoolClass.count({
              where: {
                schoolId: r.actor.schoolId,
                homeroomTeacherId: id,
                active: true,
                academicYear: { status: "ACTIVE" },
              },
            }),
            tx.groupTeacherAssignment.count({
              where: {
                schoolId: r.actor.schoolId,
                teacherId: id,
                endDate: { gt: now },
              },
            }),
            tx.financeWalletGrant.count({
              where: {
                schoolId: r.actor.schoolId,
                userId: p.userId,
                active: true,
              },
            }),
            tx.classTeachingPlan.count({
              where: {
                schoolId: r.actor.schoolId,
                teacherId: id,
                endDate: { gt: now },
              },
            }),
          ]);
        if (classes || groups || wallets || plans)
          throw new SecurityError(
            "Ochiq mas’uliyatlarni avval tegishli bo‘limda topshiring.",
            409,
          );
        const u = await this.core.target(tx, r, p.userId);
        if (u.id === r.actor.id || u.role === "DIRECTOR")
          throw new ForbiddenException();
        if (!u.active) return { ok: true };
        const [result] = await tx.$queryRaw<
          { version: number }[]
        >`SELECT users_change_account(${r.actor.id}::uuid,${r.sessionId}::uuid,${u.id}::uuid,${u.securityVersion},'BLOCK',NULL) AS version`;
        await audit(tx, {
          actorId: r.actor.id,
          actorName: r.actor.name,
          actorRole: r.actor.role,
          action: "USER_SECURITY_CHANGED",
          entityId: u.id,
          after: { operation: "BLOCK", version: result.version },
          reason: b.reason,
        });
        await this.core.record(
          tx,
          r,
          "HANDOVER_CLOSED",
          id,
          { userId: u.id },
          b.reason,
        );
        return { ok: true };
      },
      "director",
    );
  }
  async handover(r: AuthRequest, id: string) {
    return this.core.run(
      r,
      async (tx, a) => {
        const p = await tx.staffProfile.findFirst({
          where: { schoolId: r.actor.schoolId, id },
          select: {
            id: true,
            userId: true,
            lastName: true,
            firstName: true,
            middleName: true,
          },
        });
        if (!p) throw new NotFoundException();
        const now = dateOnly(schoolToday()),
          [classes, groups, cashes] = await Promise.all([
            tx.schoolClass.findMany({
              where: {
                schoolId: r.actor.schoolId,
                homeroomTeacherId: id,
                active: true,
                academicYear: { status: "ACTIVE" },
              },
              select: { id: true, code: true },
            }),
            tx.groupTeacherAssignment.findMany({
              where: {
                schoolId: r.actor.schoolId,
                teacherId: id,
                endDate: { gt: now },
              },
              select: { id: true, group: { select: { id: true, name: true } } },
              take: 100,
            }),
            tx.financeWalletGrant.findMany({
              where: {
                schoolId: r.actor.schoolId,
                userId: p.userId ?? "00000000-0000-4000-8000-000000000000",
                active: true,
              },
              take: 50,
            }),
          ]);
        const [groupCount, cashCount, planCount] = await Promise.all([
          tx.groupTeacherAssignment.count({
            where: {
              schoolId: r.actor.schoolId,
              teacherId: id,
              endDate: { gt: now },
            },
          }),
          tx.financeWalletGrant.count({
            where: {
              schoolId: r.actor.schoolId,
              userId: p.userId ?? "00000000-0000-4000-8000-000000000000",
              active: true,
            },
          }),
          tx.classTeachingPlan.count({
            where: {
              schoolId: r.actor.schoolId,
              teacherId: id,
              endDate: { gt: now },
            },
          }),
        ]);
        return {
          id,
          name: full(p),
          userId: p.userId,
          items: [
            {
              key: "classes",
              label: "Sinf rahbarligi",
              count: classes.length,
              complete: !classes.length,
              details: classes.map((x) => x.code).join(", "),
            },
            {
              key: "groups",
              label: "Guruhlar",
              count: groupCount,
              complete: !groupCount,
              details: groups.map((x) => x.group.name).join(", "),
            },
            {
              key: "plans",
              label: "Dars biriktirishlari",
              count: planCount,
              complete: !planCount,
              details:
                "O‘quv yuklamasi bo‘limida boshqa o‘qituvchiga topshiring",
            },
            {
              key: "cash",
              label: "Kassa va mas’uliyat",
              count: cashCount,
              complete: !cashCount,
              details: "Moliya bo‘limida amaldagi biriktirishni yoping",
            },
          ],
          canClose:
            a.director &&
            !classes.length &&
            !groupCount &&
            !cashCount &&
            !planCount,
        };
      },
      "manage",
    );
  }
}
