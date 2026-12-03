import { validPagePermissions } from "./operational-page-permissions";
import { financePermissionSetValid } from "./finance-page-permissions";
import {SecurityDelegations} from "./security-delegations";
import {
  Injectable,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { SecurityCore, SecurityError, securityAccess } from "./security-core";
import {
  baseline,
  ceiling,
  employeeModules,securityActions,
  securityModules,
  securityFields,
  securityRoles,
  GrantShape,
  grantScopes,
} from "./security-catalog";
import { UsersService } from "./users";
import { SecurityAccounts } from "./security-accounts";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import type { AuthRequest } from "./security";
import * as D from "./security-dto";
@Injectable()
export class SecurityRights {
  constructor(
    readonly delegations: SecurityDelegations,
    readonly core: SecurityCore,
    readonly users: UsersService,
    readonly accounts: SecurityAccounts,
  ) {}
  roles(r: AuthRequest) {
    return this.core.run(r, async (tx, a) => {
      if (!a.manage && !a.deputy) throw new ForbiddenException();
      await this.core.ensure(tx, r);
      const roles = await tx.securityRole.findMany({
        where: {
          schoolId: r.actor.schoolId,
          base: { notIn: ["PARENT", "STUDENT"] },
        },
        take: 101,
        orderBy: { system: "desc" },
      });
      if (roles.length > 100)
        throw new SecurityError("Rollar soni chegaradan oshdi.", 413);
      const assigned = await tx.securityAssignment.findMany({
          where: {
            schoolId: r.actor.schoolId,
            revokedAt: null,
            from: { lte: new Date() },
            OR: [{ until: null }, { until: { gt: new Date() } }],
          },
          take: 10001,
        }),
        users = await tx.user.findMany({
          where: { schoolId: r.actor.schoolId, active: true },
          select: {
            id: true,
            role: true,
            staff: {
              select: {
                kind: true,
                staffType: true,
                homeroomClasses: {
                  where: { active: true },
                  select: { id: true },
                  take: 1,
                },
              },
            },
          },
          take: 10001,
        });
      if (users.length > 10000 || assigned.length > 10000)
        throw new SecurityError("Hisoblar soni katta.", 413);
      const grants = await tx.securityGrant.findMany({
          where: {
            schoolId: r.actor.schoolId,
            roleId: { in: roles.map((x) => x.id) },
          },
        }),
        items = roles.map((role) => {
          const rows = grants.filter((g) => g.roleId === role.id);
          return {
            ...role,
            ...(role.system && role.base==="ADMIN"?{name:securityRoles.ADMIN[0]}:{}),
            ceiling: ceiling(role.base),
            defaultScopes: Object.fromEntries(baseline(role.base).map(g=>[g.module,g.scope])),
            count: users.filter(
              (u) =>
                assigned.some(
                  (x) => x.userId === u.id && x.roleId === role.id,
                ) ||
                (!assigned.some((x) => x.userId === u.id) &&
                  (u.role === "DIRECTOR"
                    ? role.key === "DIRECTOR"
                    : u.role === "ACCOUNTANT"
                      ? role.key === "ACCOUNTANT"
                      : u.staff?.kind === "TEACHER"
                        ? u.staff.homeroomClasses.length
                          ? role.key === "HOMEROOM"
                          : role.key === "TEACHER"
                        : u.staff &&
                            ["OIBDO", "MMIBDO"].includes(u.staff.staffType)
                          ? role.key === "DEPUTY"
                          : u.staff?.staffType === "CASHIER"
                            ? role.key === "CASHIER"
                            : false)),
            ).length,
            grants: baseline(role.base).map((b) => {
              const g = rows.find((g) => g.module === b.module);
              return g && role.base !== "ADMIN"
                ? { ...g, fields: g.fields }
                : role.system
                  ? b
                  : {
                      ...b,
                      read: false,
                      create: false,
                      update: false,
                      archive: false,
                      approve: false,
                      export: false,
                      scope: "NONE",
                    };
            }),
          };
        });
      return {
        items,
        modules: securityModules,
        fields: securityFields,
        access: { director: a.director, admin: a.admin, deputy: a.deputy },
        metrics: [
          { label: "Rollar", value: items.length },
          { label: "Standart", value: items.filter((x) => x.system).length },
          { label: "Maxsus", value: items.filter((x) => !x.system).length },
          {
            label: "Majburiy 2FA",
            value: items.filter((x) => x.mfa).length + " rol",
            tone: "green",
          },
        ],
      };
    });
  }
  createRole(r: AuthRequest, b: D.SecurityRoleBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.director) throw new ForbiddenException();
        if (
          (await tx.securityRole.count({
            where: { schoolId: r.actor.schoolId },
          })) >= 100
        )
          throw new SecurityError("Rol chegarasi.", 413);
        const source = b.copyId
          ? await tx.securityRole.findFirst({
              where: { id: b.copyId, schoolId: r.actor.schoolId },
            })
          : null;
        if (b.copyId && !source) throw new NotFoundException();
        if (source?.base === "DIRECTOR")
          throw new SecurityError("Direktor roli nusxalanmaydi.");
        const row = await tx.securityRole.create({
          data: {
            schoolId: r.actor.schoolId,
            key: "CUSTOM_" + crypto.randomUUID(),
            name: b.name,
            base: source?.base ?? "AUDITOR",
            readOnly: b.readOnly,
            mfa: source?.mfa || b.mfa,
          },
        });
        await this.core.record(
          tx,
          r,
          "ROLE_CREATED",
          row.id,
          {
            base: row.base,
            readOnly: row.readOnly,
            mfa: row.mfa,
            permissions: "NONE",
          },
          b.reason,
        );
        // A copied role supplies a ceiling and form choices, never an automatic grant.
        return row;
      },
      "director",
    );
  }
  validate(role: any, grants: D.SecurityGrantBody[]) {
    const maximum = ceiling(role.base);
    if (
      !grants.length || grants.length > Object.keys(securityModules).length ||
      new Set(grants.map((g) => g.module)).size !== grants.length
    )
      throw new SecurityError("Kamida bitta modul yuboring. Modullar takrorlanmasin.");
    for (const g of grants) {
      const m = maximum.find((x) => x.module === g.module);
      if (
        !m ||
        (g.pagePermissions !== undefined && (["DIRECTOR", "PARENT", "STUDENT"].includes(role.base) || !validPagePermissions(g.module, g.pagePermissions))) ||
        (g.financePermissions !== undefined && (g.module !== "finance" || !financePermissionSetValid(g.financePermissions))) ||
        securityActions.some((k) => g[k] && !m[k]) ||
        (g.read && (g.scope === "NONE" || ![m.scope, ...grantScopes(g.module), baseline(role.base).find(x=>x.module===g.module)?.scope].includes(g.scope))) ||
        (!g.read && securityActions.some((k) => k !== "read" && g[k])) ||
        (role.readOnly &&
          ["create", "update", "archive", "approve"].some((k) => (g as any)[k]))
      )
        throw new SecurityError(
          "Rol qamrovi yoki mavjud vakolatdan ortiq huquq berilmaydi.",
        );
    }
  }
  grants(r: AuthRequest, id: string, b: D.SecurityGrantsBody) {
    return this.core.run(
      r,
      async (tx, a) => {
        const role = await tx.securityRole.findFirst({
          where: { id, schoolId: r.actor.schoolId },
        });
        if (!role) throw new NotFoundException();
        if (role.base === "DIRECTOR" || role.version !== b.version)
          throw new SecurityError(
            "Direktor huquqi o‘zgartirilmaydi yoki rol yangilangan.",
            409,
          );
        if (!a.director && b.grants.some(grant => grant.pagePermissions !== undefined))
          throw new ForbiddenException();
        this.validate(role, b.grants);
        const old = await tx.securityGrant.findMany({
            where: { schoolId: r.actor.schoolId, roleId: id },
          }),
          increased = b.grants.some((g) => {
            const previous =
              old.find((o) => o.module === g.module) ??
              (role.system
                ? baseline(role.base).find((x) => x.module === g.module)
                : null);
            return securityActions.some((k) => g[k] && !(previous as any)?.[k]) ||
              (g.pagePermissions !== undefined && Array.isArray(previous?.pagePermissions) &&
                g.pagePermissions.some(key => !(previous.pagePermissions as string[]).includes(key))) ||
              (g.financePermissions !== undefined && Array.isArray((previous as any)?.financePermissions) &&
                g.financePermissions.some(key => !(previous as any).financePermissions.includes(key)));
          });
        if (
          !a.director ||
          (increased &&
            b.grants.some(
              (g) => g.export || (g.module === "finance" && g.read),
            ))
        )
          return this.core.change(
            tx,
            r,
            "GRANTS",
            id,
            { version: b.version, grants: b.grants },
            b.reason,
          );
        return this.applyGrants(tx, r, role, b.grants, b.reason);
      },
      "manage",
    );
  }
  async applyGrants(
    tx: any,
    r: AuthRequest,
    role: any,
    grants: D.SecurityGrantBody[],
    reason: string,
  ) {
    if (role.base === "DIRECTOR") throw new ForbiddenException();
    this.validate(role, grants);
    for (const g of grants) {
      const old = await tx.securityGrant.findUnique({
          where: { roleId_module: { roleId: role.id, module: g.module } },
        }),
        row = await tx.securityGrant.upsert({
          where: { roleId_module: { roleId: role.id, module: g.module } },
          create: {
            schoolId: r.actor.schoolId,
            roleId: role.id,
            ...g,
            operationalDelegation: employeeModules.includes(g.module as any),
            fields: baseline(role.base).find((x) => x.module === g.module)!
              .fields,
          },
          update: { ...g, operationalDelegation: employeeModules.includes(g.module as any), version: { increment: 1 } },
        });
      await this.core.record(
        tx,
        r,
        "GRANT_CHANGED",
        row.id,
        { roleId: role.id, ...g, operationalDelegation: employeeModules.includes(g.module as any) },
        reason,
        old ? { ...Object.fromEntries(securityActions.map(k=>[k,old[k]])), scope:old.scope, operationalDelegation:old.operationalDelegation, pagePermissions: old.pagePermissions } : undefined,
      );
    }
    await tx.securityRole.update({
      where: { id: role.id },
      data: { version: { increment: 1 } },
    });
    await this.core.record(
      tx,
      r,
      "ROLE_CHANGED",
      role.id,
      { version: role.version + 1 },
      reason,
    );
    // Fresh permissions are queried on every request. Deleting sessions also
    // prevents a role change being carried through an already-open browser.
    const assigned = await tx.securityAssignment.findMany({
      where: { roleId: role.id, schoolId: r.actor.schoolId, revokedAt: null },
      select: { userId: true },
    });
    const users = await tx.user.findMany({
      where: { schoolId: r.actor.schoolId, active: true },
      select: {
        id: true,
        role: true,
        staff: {
          select: {
            kind: true,
            staffType: true,
            homeroomClasses: {
              where: { active: true },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    const ids = users
      .filter(
        (u: any) =>
          assigned.some((a: any) => a.userId === u.id) ||
          (role.system &&
            (u.role === role.base ||
              (role.base === "DEPUTY" &&
                ["MMIBDO", "OIBDO"].includes(u.staff?.staffType)) ||
              (role.base === "CASHIER" && u.staff?.staffType === "CASHIER") ||
              (role.base === "HOMEROOM" && u.staff?.homeroomClasses.length))),
      )
      .map((u: any) => u.id)
      .filter((id: string) => id !== r.actor.id);
    if (ids.length)
      await tx.session.deleteMany({ where: { userId: { in: ids } } });
    return { ok: true, version: role.version + 1, sessionsRevoked: ids.length };
  }
  field(r: AuthRequest, id: string, b: D.SecurityFieldBody) {
    return this.core.run(
      r,
      async (tx) => {
        const role = await tx.securityRole.findFirst({
          where: { id, schoolId: r.actor.schoolId },
        });
        if (!role || role.version !== b.version)
          throw new SecurityError("Rol yangilangan.", 409);
        if (b.field === "guardianPhone" && b.state === "VISIBLE")
          throw new SecurityError(
            "Telefon faqat zavuchga, alohida sabab va vaqtli ko‘rsatish orqali ochiladi.",
          );
        const maximum = baseline(role.base)[0].fields[b.field] ?? "HIDDEN",
          rank = { HIDDEN: 0, MASKED: 1, VISIBLE: 2 };
        if (
          rank[b.state as keyof typeof rank] >
          rank[maximum as keyof typeof rank]
        )
          throw new SecurityError(
            "Rol uchun maydon chegarasidan oshib bo‘lmaydi.",
          );
        for (const row of baseline(role.base)) {
          const old = await tx.securityGrant.findUnique({
              where: { roleId_module: { roleId: id, module: row.module } },
            }),
            fields = {
              ...((old?.fields as object) ?? row.fields),
              [b.field]: b.state,
            },
            g = await tx.securityGrant.upsert({
              where: { roleId_module: { roleId: id, module: row.module } },
              create: {
                schoolId: r.actor.schoolId,
                roleId: id,
                ...row,
                financePermissions: row.financePermissions ?? undefined,
                pagePermissions: row.pagePermissions ?? undefined,
                ...(!role.system
                  ? {
                      read: false,
                      create: false,
                      update: false,
                      archive: false,
                      approve: false,
                      export: false,
                      scope: "NONE",
                    }
                  : {}),
                fields,
              },
              update: { fields, version: { increment: 1 } },
            });
          await this.core.record(
            tx,
            r,
            "FIELD_CHANGED",
            g.id,
            { field: b.field, state: b.state },
            b.reason,
          );
        }
        await tx.securityRole.update({
          where: { id },
          data: { version: { increment: 1 } },
        });
        await this.core.record(
          tx,
          r,
          "ROLE_CHANGED",
          id,
          { field: b.field, state: b.state },
          b.reason,
        );
        return { ok: true };
      },
      "director",
    );
  }
  assign(r: AuthRequest, b: D.SecurityAssignBody) {
    return this.core.run(
      r,
      async (tx) => {
        const target = await this.core.target(tx, r, b.userId),
          role = await tx.securityRole.findFirst({
            where: { id: b.roleId, schoolId: r.actor.schoolId },
          });
        if (!role || role.base === "DIRECTOR" || target.role === "DIRECTOR" || target.id === r.actor.id)
          throw new ForbiddenException();
        const from = b.from ? new Date(b.from) : new Date(),
          until = b.until ? new Date(b.until) : null;
        if (
          !Number.isFinite(from.getTime()) ||
          (until &&
            (!Number.isFinite(until.getTime()) ||
              until <= from ||
              until.getTime() - from.getTime() > 90 * 86400000))
        )
          throw new SecurityError("Vaqtinchalik muddat 90 kungacha.");
        const access = await securityAccess(tx, {
          ...target,
          schoolId: r.actor.schoolId,
        });
        if (
          role.base !== access.key &&
          !(
            ["ADMIN", "AUDITOR"].includes(role.base) &&
            target.role === "ASSISTANT"
          )
        )
          throw new SecurityError(
            "Asosiy rol yoki kadr biriktirishidan ortiq huquq berilmaydi.",
          );
        if (b.classIds.length || b.groupIds.length)
          throw new SecurityError(
            "Qamrov kadrlar va dars biriktirishidan olinadi; qo‘lda kengaytirilmaydi.",
          );
        return this.core.change(
          tx,
          r,
          "ROLE_ASSIGN",
          target.id,
          {
            roleId: role.id,
            roleVersion: role.version,
            targetVersion: target.securityVersion,
            from: from.toISOString(),
            until: until?.toISOString() ?? null,
          },
          b.reason,
        );
      },
      "director",
      [b.userId],
    );
  }
  changes(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(
      r,
      async (tx, a) => {
        const scope = {
            schoolId: r.actor.schoolId,
            ...(!a.director ? { kind: { not: "USER_GRANTS" } } : {}),
            ...(!a.director && !a.deputy ? { ownerId: r.actor.id } : {}),
          },
          where = {
            ...scope,
            ...(q.tab === "pending" ? { state: "PENDING" } : {}),
          },
          [rows, total] = await Promise.all([
            tx.securityChange.findMany({
              where,
              take: 25,
              skip: (q.page - 1) * 25,
              orderBy: { createdAt: "desc" },
            }),
            tx.securityChange.count({ where }),
          ]),
          ids = [
            ...new Set(
              rows.flatMap((x) => [
                x.ownerId,
                ...(x.reviewerId ? [x.reviewerId] : []),
              ]),
            ),
          ],
          users = await tx.user.findMany({
            where: { schoolId: r.actor.schoolId, id: { in: ids } },
            select: { id: true, name: true },
          });
        return {
          items: rows.map(({ payload, ownerVersion, ...row }) => ({
            ...row,
            name: users.find((u) => u.id === row.ownerId)?.name ?? "Hisob",
            reviewer: users.find((u) => u.id === row.reviewerId)?.name ?? null,
          })),
          total,
          page: q.page,
          hasNext: q.page * 25 < total,
          metrics: [
            {
              label: "Kutilmoqda",
              value: await tx.securityChange.count({
                where: { ...scope, state: "PENDING" },
              }),
            },
            {
              label: "Tasdiqlangan",
              value: await tx.securityChange.count({
                where: { ...scope, state: "APPROVED" },
              }),
              tone: "green",
            },
            {
              label: "Rad etilgan",
              value: await tx.securityChange.count({
                where: { ...scope, state: "REJECTED" },
              }),
              tone: "red",
            },
          ],
        };
      },
      "personal",
    );
  }
  decision(r: AuthRequest, id: string, b: D.SecurityDecision) {
    return this.core.run(
      r,
      async (tx, a) => {
        const row = await tx.securityChange.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            state: "PENDING",
            version: b.version,
            expiresAt: { gt: new Date() },
          },
        });
        if (!row)
          throw new SecurityError(
            "So‘rov o‘zgargan yoki muddati tugagan.",
            409,
          );
        const employeeChange = row.kind === "USER_GRANTS";
        if (employeeChange && (!a.director || row.ownerId !== r.actor.id))
          throw new ForbiddenException();
        if (!employeeChange && row.ownerId === r.actor.id)
          throw new SecurityError("So‘rovni ikkinchi shaxs tasdiqlaydi.", 403);
        const owner = await tx.user.findFirst({
          where: {
            id: row.ownerId,
            schoolId: r.actor.schoolId,
            active: true,
            securityVersion: row.ownerVersion,
          },
          select: { id: true, role: true },
        });
        if (!owner)
          throw new SecurityError(
            "So‘rovchi huquqi o‘zgargan. Yangi so‘rov kerak.",
            409,
          );
        if (!employeeChange && owner.role === "DIRECTOR" && !a.deputy)
          throw new ForbiddenException();
        if (
          owner.role !== "DIRECTOR" &&
          !a.director &&
          !(row.firstApproverId && a.deputy)
        )
          throw new ForbiddenException();
        let issuedInvite: unknown;
        const accountantReport = row.kind === "LEGACY_EXPORT" && owner.role === "ACCOUNTANT" &&
          (row.payload as Record<string, unknown>).accountantFinanceReport === true;
        if (accountantReport && !a.director) throw new ForbiddenException();
        const risky =
          (!accountantReport && ["EXPORT", "LEGACY_EXPORT"].includes(row.kind)) ||
          row.kind === "ROLE_ASSIGN" ||
          (row.kind === "GRANTS" &&
            ((row.payload as any).grants ?? []).some(
              (g: any) => g.export || (g.module === "finance" && g.read),
            ));
        if (
          b.action === "APPROVE" &&
          risky &&
          owner.role !== "DIRECTOR" &&
          !row.firstApproverId
        ) {
          if (!a.director) throw new ForbiddenException();
          await tx.securityChange.update({
            where: { id },
            data: {
              firstApproverId: r.actor.id,
              reviewedAt: new Date(),
              version: { increment: 1 },
            },
          });
          await this.core.record(
            tx,
            r,
            "CHANGE_FIRST_APPROVED",
            id,
            { kind: row.kind, secondApprover: "DEPUTY" },
            b.reason,
          );
          return {
            ok: true,
            state: "PENDING",
            message: "Direktor tasdiqladi. Endi zavuch tasdig‘i kerak.",
          };
        }
        if (
          b.action === "APPROVE" &&
          risky &&
          (owner.role === "DIRECTOR" || row.firstApproverId) &&
          !a.deputy
        )
          throw new ForbiddenException();
        if (b.action === "APPROVE") {
          const p = row.payload as any;
          if (employeeChange) {
            await this.delegations.applyIn(tx, r, row.targetId, b.reason, "PENDING");
          } else if (row.kind === "GRANTS") {
            const role = await tx.securityRole.findFirst({
              where: {
                id: row.targetId,
                schoolId: r.actor.schoolId,
                version: p.version,
              },
            });
            if (!role) throw new SecurityError("Rol o‘zgargan.", 409);
            if (
              role.base === a.key &&
              p.grants.some((g: any) => g.export || g.approve || g.module==="finance"&&g.read)
            )
              throw new SecurityError(
                "O‘z huquqini oshirishni tasdiqlash mumkin emas.",
                403,
              );
            await this.applyGrants(tx, r, role, p.grants, row.reason);
          } else if (row.kind === "ROLE_ASSIGN") {
            const target = await this.core.target(tx, r, row.targetId),
              role = await tx.securityRole.findFirst({
                where: { id: p.roleId, schoolId: r.actor.schoolId },
              });
            if (
              !role || role.base === "DIRECTOR" ||
              target.securityVersion !== p.targetVersion ||
              role.version !== p.roleVersion ||
              target.id === r.actor.id ||
              target.role === "DIRECTOR"
            )
              throw new ForbiddenException();
            const own = await securityAccess(tx, {
              ...target,
              schoolId: r.actor.schoolId,
            });
            if (
              role.base !== own.key &&
              !(
                ["ADMIN", "AUDITOR"].includes(role.base) &&
                target.role === "ASSISTANT"
              )
            )
              throw new SecurityError("Asosiy rol mos emas.", 409);
            if (
              await tx.securityAssignment.count({
                where: {
                  schoolId: r.actor.schoolId,
                  userId: target.id,
                  revokedAt: null,
                  from: {
                    lt: p.until ? new Date(p.until) : new Date("9999-01-01"),
                  },
                  OR: [{ until: null }, { until: { gt: new Date(p.from) } }],
                },
              })
            )
              throw new SecurityError(
                "Shu davrda boshqa rol tayinlangan. Avval uni bekor qiling.",
                409,
              );
            const grant = await tx.securityAssignment.create({
              data: {
                schoolId: r.actor.schoolId,
                userId: target.id,
                roleId: role.id,
                createdById: row.ownerId,
                from: new Date(p.from),
                until: p.until ? new Date(p.until) : null,
                classIds: [],
                groupIds: [],
              },
            });
            await this.core.record(
              tx,
              r,
              "ASSIGNMENT_CREATED",
              grant.id,
              { userId: target.id, roleId: role.id, until: grant.until },
              row.reason,
            );
            await tx.session.deleteMany({ where: { userId: target.id } });
          } else if (row.kind === "INVITE") {
            if (!a.director) throw new ForbiddenException();
            const hash = await argon2.hash(randomBytes(32), {
              type: argon2.argon2id,
              memoryCost: 65536,
              timeCost: 3,
            });
            issuedInvite = await this.accounts.inviteInTx(
              tx,
              r,
              { profileId: row.targetId, type: p.type, reason: row.reason },
              hash,
            );
          } else if (["EXPORT", "LEGACY_EXPORT"].includes(row.kind)) {
          } else
            throw new SecurityError(
              "Bu so‘rov uchun direktor tegishli amaldan foydalanishi kerak.",
            );
        }
        const state = b.action === "APPROVE" ? "APPROVED" : "REJECTED";
        await tx.securityChange.update({
          where: { id },
          data: {
            state,
            reviewerId: r.actor.id,
            reviewedAt: new Date(),
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "CHANGE_REVIEWED",
          id,
          { state, requesterId: row.ownerId, kind: row.kind },
          b.reason,
        );
        return {
          ok: true,
          state,
          ...(issuedInvite ? { invite: issuedInvite } : {}),
        };
      },
      "review",
    );
  }
  assignments(r: AuthRequest, q: D.SecurityQuery) {
    return this.core.run(
      r,
      async (tx) => {
        const rows = await tx.securityAssignment.findMany({
          where: { schoolId: r.actor.schoolId },
          take: 501,
          orderBy: { from: "desc" },
        });
        if (rows.length > 500)
          throw new SecurityError("Tayinlashlar soni katta.", 413);
        const users = await tx.user.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: rows.map((x) => x.userId) },
            },
            select: { id: true, name: true },
          }),
          roles = await tx.securityRole.findMany({
            where: { schoolId: r.actor.schoolId },
          });
        return {
          items: rows.map((x) => ({
            ...x,
            name: users.find((u) => u.id === x.userId)?.name ?? "Hisob",
            roleName: roles.find((y) => y.id === x.roleId)?.name ?? "Rol",
            state: x.revokedAt
              ? "Bekor qilingan"
              : x.until && x.until < new Date()
                ? "Muddati tugagan"
                : x.from > new Date()
                  ? "Rejalashtirilgan"
                  : "Faol",
          })),
          total: rows.length,
          page: 1,
          hasNext: false,
          metrics: [
            {
              label: "Faol vaqtinchalik huquqlar",
              value: rows.filter(
                (x) =>
                  !x.revokedAt &&
                  x.until &&
                  x.from <= new Date() &&
                  x.until > new Date(),
              ).length,
            },
            {
              label: "Avtomatik tugaydi",
              value: rows.filter((x) => x.until).length,
              tone: "green",
            },
          ],
        };
      },
      "review",
    );
  }
  revokeAssignment(r: AuthRequest, id: string, b: D.SecurityVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const row = await tx.securityAssignment.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            version: b.version,
            revokedAt: null,
          },
        });
        if (!row) throw new SecurityError("Tayinlash o‘zgargan.", 409);
        const target = await this.core.target(tx, r, row.userId);
        if (target.role === "DIRECTOR") throw new ForbiddenException();
        await tx.securityAssignment.update({
          where: { id },
          data: { revokedAt: new Date(), version: { increment: 1 } },
        });
        await tx.session.deleteMany({ where: { userId: row.userId } });
        await this.core.record(
          tx,
          r,
          "ASSIGNMENT_REVOKED",
          id,
          { userId: row.userId },
          b.reason,
        );
        return { ok: true };
      },
      "director",
    );
  }
  review(r: AuthRequest, id: string, b: D.SecurityVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const role = await tx.securityRole.findFirst({
          where: { id, schoolId: r.actor.schoolId, version: b.version },
        });
        if (!role) throw new SecurityError("Rol yangilangan.", 409);
        const d = new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Asia/Tashkent",
          }).format(new Date()),
          quarter = d.slice(0, 4) + "-Q" + Math.ceil(Number(d.slice(5, 7)) / 3);
        if (
          await tx.securityReview.findUnique({
            where: { roleId_quarter: { roleId: id, quarter } },
          })
        )
          throw new SecurityError("Shu chorak tekshiruvi saqlangan.", 409);
        const review = await tx.securityReview.create({
          data: {
            schoolId: r.actor.schoolId,
            roleId: id,
            ownerId: r.actor.id,
            roleVersion: b.version,
            quarter,
            reason: b.reason,
          },
        });
        await this.core.record(
          tx,
          r,
          "REVIEW_COMPLETED",
          review.id,
          { roleId: id, quarter, version: b.version },
          b.reason,
        );
        return { ok: true };
      },
      "director",
    );
  }
  async reviews(r: AuthRequest) {
    const roles = await this.roles(r);
    return this.core.run(
      r,
      async (tx) => {
        const d = new Intl.DateTimeFormat("sv-SE", {
            timeZone: "Asia/Tashkent",
          }).format(new Date()),
          quarter = d.slice(0, 4) + "-Q" + Math.ceil(Number(d.slice(5, 7)) / 3),
          reviews = await tx.securityReview.findMany({
            where: { schoolId: r.actor.schoolId, quarter },
          }),
          usage = await tx.securityUsage.findMany({
            where: { schoolId: r.actor.schoolId },
          }),
          created = await tx.auditEvent.findMany({
            where: {
              actorId: { not: null },
              action: {
                in: ["SECURITY_ROLE_CREATED", "SECURITY_ROLE_CHANGED"],
              },
              entityId: { in: roles.items.map((x) => x.id) },
            },
            select: { entityId: true, createdAt: true },
            orderBy: { sequence: "desc" },
          }),
          cutoff = new Date(Date.now() - 90 * 86400000),
          items = roles.items.map((role) => {
            const start = created.find(
                (x) => x.entityId === role.id,
              )?.createdAt,
              known = !!start && start <= cutoff,
              unused = known
                ? role.grants.flatMap((g) =>
                    securityActions
                      .filter(
                        (action) =>
                          g[action] &&
                          !usage.some(
                            (u) =>
                              [role.id, role.key].includes(u.roleKey) &&
                              u.module === g.module &&
                              u.action === action &&
                              u.lastUsedAt > cutoff,
                          ),
                      )
                      .map((action) => ({ module: g.module, action })),
                  )
                : null;
            return {
              ...role,
              reviewed: reviews.some(
                (x) => x.roleId === role.id && x.roleVersion === role.version,
              ),
              unusedKnown: known,
              unused,
              recommendation: known
                ? unused?.length
                  ? "Ishlatilmagan huquqlarni ko‘rib chiqing."
                  : "O‘zgarish tavsiyasi yo‘q."
                : "90 kunlik to‘liq kuzatuv yig‘ilmaguncha huquq ishlatilmagan deb hisoblanmaydi.",
            };
          });
        return {
          items,
          total: items.length,
          page: 1,
          hasNext: false,
          metrics: [
            {
              label: "Chorak tekshiruvi",
              value:
                items.filter((x) => x.reviewed).length + " / " + items.length,
            },
            { label: "Ishlatilmagan huquqlar", value: "Kuzatuv yig‘ilmoqda" },
            { label: "Chorak", value: quarter },
          ],
        };
      },
      "review",
    );
  }
  changeDetail(r: AuthRequest, id: string) {
    return this.core.run(
      r,
      async (tx, a) => {
        const row = await tx.securityChange.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            ...(!a.director ? { kind: { not: "USER_GRANTS" } } : {}),
            ...(!a.director && !a.deputy ? { ownerId: r.actor.id } : {}),
          },
        });
        if (!row) throw new NotFoundException();
        const owner = await tx.user.findFirst({
            where: { id: row.ownerId, schoolId: r.actor.schoolId },
            select: { name: true },
          }),
          p = row.payload as any;
        const employeeBatch=row.kind==='USER_GRANTS'?await tx.securityGrantBatch.findFirst({where:{id:p.batchId,schoolId:r.actor.schoolId},select:{targets:true,grants:true,mode:true}}):null;
        const decision = await tx.auditEvent.findFirst({
          where: { entityId: id, action: { in: ["SECURITY_CHANGE_REVIEWED", "SECURITY_CHANGE_FIRST_APPROVED"] } },
          select: { reason: true },
          orderBy: { sequence: "desc" },
        });
        return {
          id: row.id,
          ownerId: row.ownerId,
          kind: row.kind,
          name: owner?.name ?? "Hisob",
          reason: row.reason,
          decisionReason: decision?.reason ?? null,
          state: row.state,
          version: row.version,
          expiresAt: row.expiresAt,
          firstApproverId: row.firstApproverId,
          proposal: {
            summary:
              row.kind === "LEGACY_EXPORT"
                ? `${p.label}: ${p.rows ?? "hajmi aniqlanmagan"} qator`
                : row.kind === "EXPORT"
                  ? `${p.section}: ${p.rows} qator · ${p.format}`
                  : row.kind === "ROLE_ASSIGN"
                    ? `Rol ${p.roleId}, ${p.until ?? "doimiy"}`
                    : row.kind === "INVITE"
                      ? `${p.type} uchun kirish taklifi`
                      : row.kind === "USER_GRANTS" ? `Tanlangan ${(employeeBatch?.targets as any[]??[]).length} xodimga qo‘shimcha huquqlar` : "Rol ruxsatlari o‘zgarishi",
            ...(row.kind === "GRANTS" || employeeBatch
              ? {
                  ...(employeeBatch?{mode:employeeBatch.mode,recipients:(employeeBatch.targets as any[]).slice(0,10).map(x=>({name:x.name,roleName:x.roleName}))}:{}),
                  grants: (employeeBatch?employeeBatch.grants as any[]:p.grants).map((g: any) => ({
                    module: g.module,
                    read: g.read,
                    create: g.create,
                    update: g.update,
                    archive: g.archive,
                    approve: g.approve,
                    export: g.export,
                    scope: g.scope,
                    financePermissions: g.financePermissions,
                    pagePermissions: g.pagePermissions,
                    ...(employeeBatch?.mode==="PATCH" ? {reset:g.reset===true} : {}),
                  })),
                }
              : {}),
          },
        };
      },
      "personal",
    );
  }
}
