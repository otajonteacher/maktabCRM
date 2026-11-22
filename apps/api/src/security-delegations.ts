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
} from "./security-catalog";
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
class PreviewBody {
  @IsUUID() requestKey!: string;
  @IsIn(["ADD", "REVOKE"]) mode!: "ADD" | "REVOKE";
  @IsBoolean() all = false;
  @IsOptional() @IsUUID() roleId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsArray()
  @ArrayMaxSize(2000)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  staffIds: string[] = [];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => SecurityGrantBody)
  grants!: SecurityGrantBody[];
}
type Target = {
  id: string;
  userId: string | null;
  securityVersion: number;
  roleId: string | null;
  roleVersion: number;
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
            .filter((x) => !!x).sort((a,b)=>a.id.localeCompare(b.id)),
          base =
            p.user?.role === "ACCOUNTANT" || p.staffType === "ACCOUNTANT"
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
          roleName: role?.name ?? base,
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
                (g: any) => g.export || g.approve || (g.module==="finance"&&g.read),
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
  preview(r: AuthRequest, b: PreviewBody) {
    return this.core.run(
      r,
      async (tx) => {
        this.validate(b.grants);
        if ((b.all && b.staffIds.length) || (!b.all && !b.staffIds.length))
          throw new SecurityError(
            "Xodimlarni yoki filtrdagi barchani tanlang.",
          );
        const candidates = await this.candidates(tx, r, b),
          selected = b.all
            ? candidates
            : candidates.filter((x) => b.staffIds.includes(x.id));
        if (
          !selected.length ||
          (!b.all && selected.length !== b.staffIds.length)
        )
          throw new SecurityError("Faol xodimlar ro‘yxati yangilangan.", 409);
        if (selected.length > 2000)
          throw new SecurityError(
            "Bitta amal uchun 2000 xodimgacha. Rol filtrini tanlang.",
            413,
          );
        const fingerprint = await this.fingerprint(tx, r, selected),
          previous = await tx.securityGrantBatch.findUnique({
            where: {
              schoolId_ownerId_requestKey: {
                schoolId: r.actor.schoolId,
                ownerId: r.actor.id,
                requestKey: b.requestKey,
              },
            },
          });
        if (previous) {
          if (
            previous.sessionId !== r.sessionId ||
            previous.fingerprint !== fingerprint ||
            canonical(previous.grants) !== canonical(b.grants) ||
            previous.mode !== b.mode
          )
            throw new SecurityError("Takroriy so‘rov mazmuni o‘zgargan.", 409);
          return this.view(previous);
        }
        const row = await tx.securityGrantBatch.create({
          data: {
            schoolId: r.actor.schoolId,
            ownerId: r.actor.id,
            sessionId: r.sessionId,
            requestKey: b.requestKey,
            fingerprint,
            mode: b.mode,
            targets: selected,
            grants: b.grants as any,
            expiresAt: new Date(Date.now() + 10 * 60000),
          },
        });
        await this.core.record(tx, r, "USER_GRANTS_PREVIEWED", row.id, {
          count: selected.length,
          mode: b.mode,
          modules: b.grants.map((x) => x.module),
        });
        return this.view(row);
      },
      "director",
    );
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
          const pending=await tx.securityChange.findFirst({where:{schoolId:r.actor.schoolId,kind:"USER_GRANTS",targetId:id,state:"PENDING",expiresAt:{gt:new Date()}},select:{id:true}});
          if(!pending)throw new SecurityError("So‘rov yakunlangan yoki muddati tugagan. Yangi oldindan ko‘rish kerak.",409);
          return {ok:true,id:pending.id,status:"PENDING",message:"Ikkinchi shaxs tasdig‘i kutilmoqda."};
        }
        if (row.version !== b.version || row.expiresAt <= new Date())
          throw new SecurityError(
            "Oldindan ko‘rish eskirgan. Qayta tekshiring.",
            409,
          );
        await this.fresh(tx, r, row);
        const grants = row.grants as unknown as SecurityGrantBody[];
        if (
          row.mode === "ADD" &&
          grants.some((g) => g.export || g.module === "finance")
        ) {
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
    this.validate(grants);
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
      values = targets.flatMap((t) =>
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
            revokedAt: actions.read ? null : new Date().toISOString(),
            version: p ? p.version + 1 : 0,
          };
        }),
      );
    await tx.$executeRaw`INSERT INTO "SecurityEmployeeGrant"(id,"schoolId","staffId",module,read,"create","update",archive,approve,export,scope,"batchId","revokedAt",version)
   SELECT x.id,x."schoolId",x."staffId",x.module,x.read,x."create",x."update",x.archive,x.approve,x.export,x.scope,x."batchId",x."revokedAt",x.version FROM jsonb_to_recordset(${JSON.stringify(values)}::jsonb) AS x(id uuid,"schoolId" text,"staffId" uuid,module text,read boolean,"create" boolean,"update" boolean,archive boolean,approve boolean,export boolean,scope text,"batchId" uuid,"revokedAt" timestamptz,version integer)
   ON CONFLICT("staffId",module) DO UPDATE SET read=EXCLUDED.read,"create"=EXCLUDED."create","update"=EXCLUDED."update",archive=EXCLUDED.archive,approve=EXCLUDED.approve,export=EXCLUDED.export,scope=EXCLUDED.scope,"batchId"=EXCLUDED."batchId","revokedAt"=EXCLUDED."revokedAt",version=EXCLUDED.version`;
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
      },
      reason,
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
