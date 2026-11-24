import {
  Body,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  ForbiddenException,
} from "@nestjs/common";
import { Type, Transform } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsDefined,
  Matches,
  ValidateIf,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { AuthRequest, Director, Authenticated } from "./security";
import { SecurityCore, SecurityError, SecurityTx } from "./security-core";
import { SecurityGrantBody, SecurityVersion } from "./security-dto";
import {
  ceiling,
  employeeModules,
  grantScopes,
  securityActions,
  securityRoles,
} from "./security-catalog";
import {
  effectiveGrant,
  roleGrants,
  PersonalRow,
} from "./employee-permission-policy";
import { canonical, digest } from "./crypto";
import { dateOnly, schoolToday } from "./student-rules";
class RecipientsQuery {
  @IsOptional() @IsUUID() roleId?: string;
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
class SelectionBody {
  @IsBoolean() all = false;
  @IsOptional() @IsUUID() roleId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsArray()
  @ArrayMaxSize(2000)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  staffIds: string[] = [];
}
class PreviewBody extends SelectionBody {
  @IsUUID() requestKey!: string;
  @IsIn(["ADD", "REVOKE"]) mode!: "ADD" | "REVOKE";
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SecurityGrantBody)
  grants!: SecurityGrantBody[];
}
class MatrixCell {
  @IsIn(employeeModules) module!: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() read?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() create?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() update?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() archive?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() approve?: boolean;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() export?: boolean;
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(["ALL", "FINANCE"])
  scope?: string;
  @ValidateIf((_, value) => value !== undefined) @IsIn([true]) reset?: true;
}
class MatrixPreview extends SelectionBody {
  @IsUUID() requestKey!: string;
  @IsDefined() @Matches(/^[a-f0-9]{64}$/) snapshot!: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(employeeModules.length)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => MatrixCell)
  changes!: MatrixCell[];
}
type Target = {
  id: string;
  userId: string | null;
  securityVersion: number;
  roleId: string | null;
  roleVersion: number;
  roleBase?: string;
  roleSystem?: boolean;
};
@Injectable()
export class SecurityDelegations {
  constructor(readonly core: SecurityCore) {}
  async candidates(
    tx: SecurityTx,
    r: AuthRequest,
    q: { roleId?: string; q?: string },
  ) {
    await this.core.ensure(tx, r);
    const roles = await tx.securityRole.findMany({
        where: { schoolId: r.actor.schoolId },
      }),
      assignments = await tx.securityAssignment.findMany({
        where: {
          schoolId: r.actor.schoolId,
          revokedAt: null,
          from: { lte: new Date() },
          OR: [{ until: null }, { until: { gt: new Date() } }],
        },
        select: { userId: true, roleId: true },
        take: 10001,
      });
    if (q.roleId && !roles.some((x) => x.id === q.roleId))
      throw new NotFoundException();
    const people = await tx.staffProfile.findMany({
      where: {
        schoolId: r.actor.schoolId,
        active: true,
        employmentStatus: { in: ["ACTIVE", "PROBATION"] },
        startDate: { lte: dateOnly(schoolToday()) },
        AND: [
          {
            OR: [
              { endDate: null },
              { endDate: { gte: dateOnly(schoolToday()) } },
            ],
          },
          {
            OR: [
              { userId: null },
              {
                user: {
                  active: true,
                  role: { notIn: ["DIRECTOR", "PARENT", "STUDENT"] },
                },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        employeeNo: true,
        firstName: true,
        lastName: true,
        middleName: true,
        kind: true,
        staffType: true,
        position: true,
        version: true,
        user: { select: { id: true, role: true, securityVersion: true } },
        homeroomClasses: {
          where: { active: true },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      take: 10001,
    });
    if (people.length > 10000 || assignments.length > 10000)
      throw new SecurityError("Xodimlar qamrovi katta.", 413);
    const byUser = new Map<string, typeof assignments>();
    for (const a of assignments)
      byUser.set(a.userId, [...(byUser.get(a.userId) ?? []), a]);
    return people
      .map((p) => {
        const linked = (p.user ? (byUser.get(p.user.id) ?? []) : [])
            .map((x) => roles.find((y) => y.id === x.roleId))
            .filter((x) => !!x)
            .sort((a, b) => a.id.localeCompare(b.id)),
          base =
            p.user?.role === "ACCOUNTANT" ||
            (!p.user && p.staffType === "ACCOUNTANT")
              ? "ACCOUNTANT"
              : p.kind === "TEACHER"
                ? p.homeroomClasses.length
                  ? "HOMEROOM"
                  : "TEACHER"
                : ["OIBDO", "MMIBDO"].includes(p.staffType)
                  ? "DEPUTY"
                  : p.staffType === "CASHIER"
                    ? "CASHIER"
                    : "LIMITED",
          special = linked.find((x) => ["ADMIN", "AUDITOR"].includes(x.base)),
          role =
            special ??
            linked.find((x) => x.base === base) ??
            roles.find((x) => x.key === base);
        return {
          id: p.id,
          userId: p.user?.id ?? null,
          name: [p.lastName, p.firstName, p.middleName]
            .filter(Boolean)
            .join(" "),
          code: p.employeeNo,
          profileVersion: p.version,
          roleId: role?.id ?? null,
          roleName:
            role?.name ??
            securityRoles[base as keyof typeof securityRoles]?.[0] ??
            base,
          position: p.position,
          roleBase: role?.base ?? base,
          roleSystem: role?.system ?? true,
          securityVersion: p.user?.securityVersion ?? 0,
          roleVersion: role?.version ?? 0,
        };
      })
      .filter(
        (p) =>
          (!q.roleId || p.roleId === q.roleId) &&
          (!q.q ||
            [p.name, p.code].some((v) =>
              v.toLocaleLowerCase().includes(q.q!.trim().toLocaleLowerCase()),
            )),
      );
  }
  review(r: AuthRequest, q: RecipientsQuery) {
    return this.core.run(
      r,
      async (tx, a) => {
        if (!a.deputy) throw new ForbiddenException();
        const rows = await tx.securityChange.findMany({
          where: {
            schoolId: r.actor.schoolId,
            state: "PENDING",
            expiresAt: { gt: new Date() },
            kind: {
              in: [
                "GRANTS",
                "USER_GRANTS",
                "ROLE_ASSIGN",
                "EXPORT",
                "LEGACY_EXPORT",
              ],
            },
            ownerId: { not: r.actor.id },
          },
          orderBy: { createdAt: "desc" },
          take: 501,
        });
        if (rows.length > 500)
          throw new SecurityError(
            "So‘rovlar ko‘p. Eski qarorlarni yakunlang.",
            413,
          );
        const owners = await tx.user.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: rows.map((x) => x.ownerId) },
              active: true,
            },
            select: { id: true, name: true, role: true, securityVersion: true },
          }),
          batches = await tx.securityGrantBatch.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: {
                in: rows
                  .filter((x) => x.kind === "USER_GRANTS")
                  .map((x) => x.targetId),
              },
            },
            select: { id: true, targets: true },
          }),
          roles = await tx.securityRole.findMany({
            where: { schoolId: r.actor.schoolId },
            select: { id: true, base: true },
          });
        const visible = rows.flatMap((x) => {
          const owner = owners.find((o) => o.id === x.ownerId);
          if (
            !owner ||
            owner.securityVersion !== x.ownerVersion ||
            !(
              owner.role === "DIRECTOR" ||
              (x.firstApproverId && x.firstApproverId !== r.actor.id)
            )
          )
            return [];
          const self =
            (x.kind === "USER_GRANTS" &&
              (
                (batches.find((b) => b.id === x.targetId)?.targets as any[]) ??
                []
              ).some((t) => t.userId === r.actor.id)) ||
            (x.kind === "ROLE_ASSIGN" && x.targetId === r.actor.id) ||
            (x.kind === "GRANTS" &&
              roles.find((role) => role.id === x.targetId)?.base === a.key &&
              ((x.payload as any).grants ?? []).some(
                (g: any) =>
                  g.export || g.approve || (g.module === "finance" && g.read),
              ));
          return [
            {
              id: x.id,
              kind: x.kind,
              name: owner.name,
              ownerId: x.ownerId,
              reason: x.reason,
              version: x.version,
              expiresAt: x.expiresAt,
              canDecide: !self,
              note: self
                ? "O‘z huquqingiz oshirilishini tasdiqlay olmaysiz. Boshqa mustaqil tasdiqlovchi kerak."
                : null,
            },
          ];
        });
        return {
          items: visible.slice((q.page - 1) * 25, q.page * 25),
          total: visible.length,
          page: q.page,
          hasNext: q.page * 25 < visible.length,
        };
      },
      "review",
    );
  }
  list(r: AuthRequest, q: RecipientsQuery) {
    return this.core.run(
      r,
      async (tx) => {
        const all = await this.candidates(tx, r, q),
          items = all.slice((q.page - 1) * 25, q.page * 25),
          extras = await tx.securityEmployeeGrant.findMany({
            where: {
              schoolId: r.actor.schoolId,
              staffId: { in: items.map((x) => x.id) },
              revokedAt: null,
            },
            select: {
              staffId: true,
              module: true,
              read: true,
              create: true,
              update: true,
              archive: true,
              approve: true,
              export: true,
              scope: true,
              version: true,
            },
          });
        return {
          items: items.map(
            ({
              securityVersion,
              roleVersion,
              profileVersion,
              roleBase,
              roleSystem,
              userId,
              ...x
            }) => ({
              ...x,
              hasAccount: !!userId,
              extras: extras
                .filter((g) => g.staffId === x.id)
                .map(({ staffId, ...g }) => g),
            }),
          ),
          total: all.length,
          page: q.page,
          hasNext: q.page * 25 < all.length,
        };
      },
      "director",
    );
  }
  validate(grants: SecurityGrantBody[]) {
    const max = ceiling("TEACHER");
    if (new Set(grants.map((g) => g.module)).size !== grants.length)
      throw new SecurityError("Modul takrorlanmasin.");
    for (const g of grants) {
      const m = max.find((x) => x.module === g.module);
      if (
        !employeeModules.includes(g.module as any) ||
        !m ||
        !g.read ||
        !(
          g.scope === "ALL" ||
          (g.module === "finance" && g.scope === "FINANCE")
        ) ||
        securityActions.some((k) => g[k] && !m[k])
      )
        throw new SecurityError("Modul, amal yoki qamrovni tekshiring.");
    }
  }
  async fingerprint(tx: SecurityTx, r: AuthRequest, targets: Target[]) {
    const extras = await tx.securityEmployeeGrant.findMany({
      where: {
        schoolId: r.actor.schoolId,
        staffId: { in: targets.map((x) => x.id) },
      },
      select: { staffId: true, module: true, version: true },
      orderBy: [{ staffId: "asc" }, { module: "asc" }],
    });
    return digest(
      canonical({
        targets: [...targets].sort((a, b) => a.id.localeCompare(b.id)),
        extras,
      }),
    );
  }
  view(row: {
    id: string;
    targets: unknown;
    grants: unknown;
    mode: string;
    status: string;
    version: number;
    expiresAt: Date;
  }) {
    const targets = row.targets as any[];
    return {
      id: row.id,
      count: targets.length,
      sample: targets
        .slice(0, 10)
        .map((x) => ({ id: x.id, name: x.name, roleName: x.roleName })),
      grants: row.grants,
      mode: row.mode,
      status: row.status,
      version: row.version,
      expiresAt: row.expiresAt,
    };
  }
  async selection(tx: SecurityTx, r: AuthRequest, b: SelectionBody) {
    if (b.all === !!b.staffIds.length)
      throw new SecurityError("Xodimlarni yoki filtrdagi barchani tanlang.");
    const candidates = await this.candidates(tx, r, b);
    const wanted = new Set(b.staffIds);
    const selected = b.all
      ? candidates
      : candidates.filter((x) => wanted.has(x.id));
    if (!selected.length || (!b.all && selected.length !== wanted.size))
      throw new SecurityError("Faol xodimlar ro‘yxati yangilangan.", 409);
    if (selected.length > 2000)
      throw new SecurityError(
        "Bitta amal uchun 2000 xodimgacha. Rol filtrini tanlang.",
        413,
      );
    return selected;
  }

  async matrixState(tx: SecurityTx, r: AuthRequest, targets: Target[]) {
    const [roleRows, personalRows] = await Promise.all([
      tx.securityGrant.findMany({
        where: {
          schoolId: r.actor.schoolId,
          roleId: { in: targets.flatMap((t) => (t.roleId ? [t.roleId] : [])) },
        },
      }),
      tx.securityEmployeeGrant.findMany({
        where: {
          schoolId: r.actor.schoolId,
          staffId: { in: targets.map((t) => t.id) },
          revokedAt: null,
        },
      }),
    ]);
    const personal = new Map(
      personalRows.map((row) => [row.staffId + ":" + row.module, row]),
    );
    const roles = new Map<string, ReturnType<typeof roleGrants>>();
    return targets.map((target) => {
      const key = target.roleId ?? target.roleBase!;
      let base = roles.get(key);
      if (!base) {
        base = roleGrants(
          target.roleBase!,
          { system: target.roleSystem ?? true },
          roleRows.filter((row) => row.roleId === target.roleId),
        );
        roles.set(key, base);
      }
      const maximum = ceiling(target.roleBase!);
      return {
        target,
        modules: base.flatMap((grant, i) => {
          if (!employeeModules.some((module) => module === grant.module))
            return [];
          const extra = personal.get(target.id + ":" + grant.module);
          return [
            {
              base: grant,
              maximum: maximum[i],
              extra,
              current: effectiveGrant(grant, maximum[i], extra),
            },
          ];
        }),
      };
    });
  }

  matrix(r: AuthRequest, b: SelectionBody) {
    return this.core.run(
      r,
      async (tx) => {
        const targets = await this.selection(tx, r, b);
        const states = await this.matrixState(tx, r, targets);
        const aggregate = <T>(values: T[]) =>
          values.every((value) => value === values[0]) ? values[0] : null;
        const rows = states[0].modules.map(({ base }, i) => {
          const cells = states.map((state) => state.modules[i]);
          return {
            module: base.module,
            actions: Object.fromEntries(
              securityActions.map((action) => [
                action,
                aggregate(cells.map((cell) => cell.current[action])),
              ]),
            ),
            allowed: Object.fromEntries(
              securityActions.map((action) => [
                action,
                cells.every(
                  (cell) => cell.maximum[action] || cell.base[action],
                ),
              ]),
            ),
            scope: aggregate(cells.map((cell) => cell.current.scope)),
            canReset: cells.some((cell) => !!cell.extra),
          };
        });
        return {
          count: targets.length,
          name: targets.length === 1 ? targets[0].name : null,
          rows,
          snapshot: await this.fingerprint(tx, r, targets),
        };
      },
      "director",
    );
  }

  patched(
    cell: Awaited<
      ReturnType<SecurityDelegations["matrixState"]>
    >[number]["modules"][number],
    patch: MatrixCell,
  ): PersonalRow {
    if (
      !cell.current.read &&
      patch.read !== true &&
      !patch.scope &&
      securityActions.some(
        (action) => action !== "read" && patch[action] === true,
      )
    )
      throw new SecurityError("Avval ushbu modulni ko‘rish huquqini yoqing.");
    const extra = patch.reset ? undefined : cell.extra;
    const denied = new Set(extra?.deniedActions ?? []);
    const flags = Object.fromEntries(
      securityActions.map((action) => [action, !!extra?.[action]]),
    ) as Pick<PersonalRow, (typeof securityActions)[number]>;
    for (const action of securityActions) {
      if (patch[action] === false) {
        denied.add(action);
        flags[action] = false;
      }
      if (patch[action] === true) {
        denied.delete(action);
        if (!cell.base[action]) {
          if (!cell.maximum[action])
            throw new SecurityError("Bu amalni xodimga berib bo‘lmaydi.");
          flags[action] = true;
        }
      }
    }
    if (patch.scope) {
      flags.read = true;
      denied.delete("read");
    }
    if (securityActions.some((action) => action !== "read" && flags[action])) {
      flags.read = true;
    }
    if (!cell.base.read && !flags.read) {
      for (const action of securityActions) flags[action] = false;
    }
    return {
      module: patch.module,
      ...flags,
      deniedActions: [...denied].sort(),
      scope: flags.read
        ? (patch.scope ?? (extra?.read ? extra.scope : "ALL"))
        : "NONE",
    };
  }

  async matrixChanges(
    tx: SecurityTx,
    r: AuthRequest,
    targets: Target[],
    changes: MatrixCell[],
  ) {
    if (new Set(changes.map((g) => g.module)).size !== changes.length)
      throw new SecurityError("Modul takrorlanmasin.");
    for (const change of changes) {
      const actions = securityActions.filter(
        (action) => change[action] !== undefined,
      );
      if (
        !employeeModules.some((module) => module === change.module) ||
        (change.reset && (actions.length || change.scope)) ||
        (!change.reset && !actions.length && !change.scope) ||
        (change.scope === "FINANCE" && change.module !== "finance") ||
        (change.scope && change.read === false)
      )
        throw new SecurityError("Modul, amal yoki qamrovni tekshiring.");
    }
    const states = await this.matrixState(tx, r, targets);
    const values = states.flatMap(({ target, modules }) =>
      changes.map((change) => {
        const cell = modules.find((row) => row.base.module === change.module)!;
        const next = this.patched(cell, change);
        const after = effectiveGrant(cell.base, cell.maximum, next);
        const before = cell.current;
        const financeIncrease =
          change.module === "finance" &&
          after.read &&
          (securityActions.some(
            (action) =>
              (after[action] && !before[action]) ||
              (after.delegatedActions?.includes(action) &&
                !before.delegatedActions?.includes(action)),
          ) ||
            (after.scope === "ALL" && before.scope !== "ALL"));
        const exportIncrease =
          after.export &&
          (!before.export ||
            (!!after.delegatedActions?.includes("export") &&
              !before.delegatedActions?.includes("export")));
        return {
          target,
          next,
          before,
          after,
          risky: financeIncrease || exportIncrease,
        };
      }),
    );
    return values;
  }

  matrixPreview(r: AuthRequest, b: MatrixPreview) {
    return this.core.run(
      r,
      async (tx) => {
        const selected = await this.selection(tx, r, b);
        const fingerprint = await this.fingerprint(tx, r, selected);
        if (fingerprint !== b.snapshot)
          throw new SecurityError(
            "Tanlov yoki ruxsatlar o‘zgargan. Matritsani yangilang.",
            409,
          );
        const changes = b.changes.map((change) =>
          Object.fromEntries(
            Object.entries(change).filter(([, value]) => value !== undefined),
          ),
        ) as unknown as MatrixCell[];
        await this.matrixChanges(tx, r, selected, changes);
        return this.savePreview(
          tx,
          r,
          b.requestKey,
          "PATCH",
          selected,
          fingerprint,
          changes,
        );
      },
      "director",
    );
  }

  preview(r: AuthRequest, b: PreviewBody) {
    return this.core.run(
      r,
      async (tx) => {
        this.validate(b.grants);
        const selected = await this.selection(tx, r, b);
        const fingerprint = await this.fingerprint(tx, r, selected);
        return this.savePreview(
          tx,
          r,
          b.requestKey,
          b.mode,
          selected,
          fingerprint,
          b.grants,
        );
      },
      "director",
    );
  }

  async savePreview(
    tx: SecurityTx,
    r: AuthRequest,
    key: string,
    mode: string,
    selected: Target[],
    fingerprint: string,
    grants: MatrixCell[] | SecurityGrantBody[],
  ) {
    const previous = await tx.securityGrantBatch.findUnique({
      where: {
        schoolId_ownerId_requestKey: {
          schoolId: r.actor.schoolId,
          ownerId: r.actor.id,
          requestKey: key,
        },
      },
    });
    if (previous) {
      if (
        previous.sessionId !== r.sessionId ||
        previous.fingerprint !== fingerprint ||
        canonical(previous.grants) !== canonical(grants) ||
        previous.mode !== mode
      )
        throw new SecurityError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
      return this.view(previous);
    }
    const row = await tx.securityGrantBatch.create({
      data: {
        schoolId: r.actor.schoolId,
        ownerId: r.actor.id,
        sessionId: r.sessionId,
        requestKey: key,
        fingerprint,
        mode: mode,
        targets: selected as unknown as Prisma.InputJsonValue,
        grants: grants as unknown as Prisma.InputJsonValue,
        expiresAt: new Date(Date.now() + 10 * 60000),
      },
    });
    await this.core.record(tx, r, "USER_GRANTS_PREVIEWED", row.id, {
      count: selected.length,
      mode: mode,
      modules: grants.map((x) => x.module),
    });
    return this.view(row);
  }
  confirm(r: AuthRequest, id: string, b: SecurityVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const row = await tx.securityGrantBatch.findFirst({
          where: {
            id,
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            sessionId: r.sessionId,
          },
        });
        if (!row) throw new NotFoundException();
        if (row.status === "APPLIED")
          return {
            ok: true,
            status: row.status,
            count: (row.targets as any[]).length,
          };
        if (row.status === "PENDING") {
          const pending = await tx.securityChange.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              kind: "USER_GRANTS",
              targetId: id,
              state: "PENDING",
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
          });
          if (!pending)
            throw new SecurityError(
              "So‘rov yakunlangan yoki muddati tugagan. Yangi oldindan ko‘rish kerak.",
              409,
            );
          return {
            ok: true,
            id: pending.id,
            status: "PENDING",
            message: "Ikkinchi shaxs tasdig‘i kutilmoqda.",
          };
        }
        if (row.version !== b.version || row.expiresAt <= new Date())
          throw new SecurityError(
            "Oldindan ko‘rish eskirgan. Qayta tekshiring.",
            409,
          );
        await this.fresh(tx, r, row);
        const grants = row.grants as unknown as SecurityGrantBody[];
        const risky =
          row.mode === "PATCH"
            ? (
                await this.matrixChanges(
                  tx,
                  r,
                  row.targets as unknown as Target[],
                  grants,
                )
              ).some((change) => change.risky)
            : row.mode === "ADD" &&
              grants.some((g) => g.export || g.module === "finance");
        if (risky) {
          const change = await this.core.change(
            tx,
            r,
            "USER_GRANTS",
            id,
            { batchId: id },
            b.reason,
          );
          await tx.securityChange.update({
            where: { id: change.id },
            data: { expiresAt: new Date(Date.now() + 86400000) },
          });
          await tx.securityGrantBatch.update({
            where: { id, version: b.version },
            data: {
              status: "PENDING",
              reason: b.reason,
              version: { increment: 1 },
              expiresAt: new Date(Date.now() + 86400000),
            },
          });
          await this.core.record(
            tx,
            r,
            "USER_GRANTS_PENDING",
            id,
            { count: (row.targets as any[]).length },
            b.reason,
          );
          return { ...change, status: "PENDING" };
        }
        await tx.securityGrantBatch.update({
          where: { id },
          data: { reason: b.reason },
        });
        return this.applyIn(tx, r, id, b.reason);
      },
      "director",
    );
  }
  async fresh(
    tx: SecurityTx,
    r: AuthRequest,
    row: { targets: unknown; fingerprint: string },
  ) {
    const targets = row.targets as Target[],
      now = await this.candidates(tx, r, {}),
      current = now.filter((x) => targets.some((y) => y.id === x.id));
    if (
      current.length !== targets.length ||
      (await this.fingerprint(tx, r, current)) !== row.fingerprint
    )
      throw new SecurityError(
        "Xodim yoki huquqlar o‘zgargan. Yangi oldindan ko‘rish kerak.",
        409,
      );
  }
  async applyIn(tx: SecurityTx, r: AuthRequest, id: string, reason: string) {
    const row = await tx.securityGrantBatch.findFirst({
      where: { id, schoolId: r.actor.schoolId },
    });
    if (!row) throw new NotFoundException();
    if (row.status === "APPLIED") return { ok: true, status: "APPLIED" };
    if (row.expiresAt <= new Date())
      throw new SecurityError("Tasdiq muddati tugagan.", 409);
    const targets = row.targets as unknown as Target[],
      grants = row.grants as unknown as SecurityGrantBody[];
    if (row.mode !== "PATCH") this.validate(grants);
    await this.fresh(tx, r, row);
    if (targets.some((t) => t.userId === r.actor.id))
      throw new ForbiddenException("O‘ziga qo‘shimcha huquq tasdiqlanmaydi.");
    const previous = await tx.securityEmployeeGrant.findMany({
        where: {
          schoolId: r.actor.schoolId,
          staffId: { in: targets.map((t) => t.id) },
          module: { in: grants.map((g) => g.module) },
        },
      }),
      previousByTarget = new Map(
        previous.map((p) => [p.staffId + ":" + p.module, p]),
      ),
      patched =
        row.mode === "PATCH"
          ? await this.matrixChanges(tx, r, targets, grants)
          : null,
      values = patched
        ? patched.map(({ target, next }) => {
            const previous = previousByTarget.get(
              target.id + ":" + next.module,
            );
            return {
              id: previous?.id ?? randomUUID(),
              schoolId: r.actor.schoolId,
              staffId: target.id,
              ...next,
              batchId: id,
              revokedAt:
                next.read || next.deniedActions.length
                  ? null
                  : new Date().toISOString(),
              version: previous ? previous.version + 1 : 0,
            };
          })
        : targets.flatMap((t) =>
            grants.map((g) => {
              const p = previousByTarget.get(t.id + ":" + g.module),
                actions = Object.fromEntries(
                  securityActions.map((k) => [
                    k,
                    row.mode === "ADD" ? !!p?.[k] || g[k] : !!p?.[k] && !g[k],
                  ]),
                );
              if (!actions.read)
                for (const k of securityActions) actions[k] = false;
              return {
                id: p?.id ?? randomUUID(),
                schoolId: r.actor.schoolId,
                staffId: t.id,
                module: g.module,
                ...actions,
                scope: actions.read
                  ? row.mode === "ADD"
                    ? p?.read && p.scope === "ALL"
                      ? "ALL"
                      : g.scope
                    : p!.scope
                  : "NONE",
                batchId: id,
                deniedActions: p?.deniedActions ?? [],
                revokedAt:
                  actions.read || p?.deniedActions.length
                    ? null
                    : new Date().toISOString(),
                version: p ? p.version + 1 : 0,
              };
            }),
          );
    await tx.$executeRaw`INSERT INTO "SecurityEmployeeGrant"(id,"schoolId","staffId",module,read,"create","update",archive,approve,export,scope,"batchId","revokedAt",version,"deniedActions")
   SELECT x.id,x."schoolId",x."staffId",x.module,x.read,x."create",x."update",x.archive,x.approve,x.export,x.scope,x."batchId",x."revokedAt",x.version,x."deniedActions" FROM jsonb_to_recordset(${JSON.stringify(values)}::jsonb) AS x(id uuid,"schoolId" text,"staffId" uuid,module text,read boolean,"create" boolean,"update" boolean,archive boolean,approve boolean,export boolean,scope text,"batchId" uuid,"revokedAt" timestamptz,version integer,"deniedActions" text[])
   ON CONFLICT("staffId",module) DO UPDATE SET read=EXCLUDED.read,"create"=EXCLUDED."create","update"=EXCLUDED."update",archive=EXCLUDED.archive,approve=EXCLUDED.approve,export=EXCLUDED.export,scope=EXCLUDED.scope,"batchId"=EXCLUDED."batchId","revokedAt"=EXCLUDED."revokedAt",version=EXCLUDED.version,"deniedActions"=EXCLUDED."deniedActions"`;
    await tx.securityGrantBatch.update({
      where: { id },
      data: { status: "APPLIED", reason, version: { increment: 1 } },
    });
    await this.core.record(
      tx,
      r,
      "USER_GRANTS_APPLIED",
      id,
      {
        mode: row.mode,
        staffIds: targets.map((x) => x.id),
        userIds: targets.flatMap((x) => (x.userId ? [x.userId] : [])),
        grants,
        ...(patched
          ? {
              cells: patched.map(({ target, after }) => ({
                staffId: target.id,
                module: after.module,
                scope: after.scope,
                actions: securityActions.filter((action) => after[action]),
                deniedActions: after.deniedActions,
              })),
            }
          : {}),
      },
      reason,
      patched
        ? patched.map(({ target, before }) => ({
            staffId: target.id,
            module: before.module,
            scope: before.scope,
            actions: securityActions.filter((action) => before[action]),
            deniedActions: before.deniedActions,
          }))
        : undefined,
    );
    await tx.session.deleteMany({
      where: {
        userId: { in: targets.flatMap((x) => (x.userId ? [x.userId] : [])) },
      },
    });
    return { ok: true, status: "APPLIED", count: targets.length };
  }
}
@Controller("security-studio/delegations")
@Director()
export class SecurityDelegationsController {
  constructor(readonly service: SecurityDelegations) {}
  @Get("review") @Authenticated() review(
    @Req() r: AuthRequest,
    @Query() q: RecipientsQuery,
  ) {
    return this.service.review(r, q);
  }
  @Get("recipients") recipients(
    @Req() r: AuthRequest,
    @Query() q: RecipientsQuery,
  ) {
    return this.service.list(r, q);
  }
  @Post("matrix") matrix(@Req() r: AuthRequest, @Body() b: SelectionBody) {
    return this.service.matrix(r, b);
  }
  @Post("matrix/preview") matrixPreview(
    @Req() r: AuthRequest,
    @Body() b: MatrixPreview,
  ) {
    return this.service.matrixPreview(r, b);
  }
  @Post("preview") preview(@Req() r: AuthRequest, @Body() b: PreviewBody) {
    return this.service.preview(r, b);
  }
  @Post(":id/confirm") confirm(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: SecurityVersion,
  ) {
    return this.service.confirm(r, id, b);
  }
}
