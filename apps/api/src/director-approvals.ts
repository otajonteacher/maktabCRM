import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { Req } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { Type, Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { AuthRequest, Director } from "./security";
import { SecurityCore, SecurityError, securityPolicy } from "./security-core";
import { SecurityRights } from "./security-rights";
import { securityModules } from "./security-catalog";
import { FinanceService } from "./finance";
import { FinanceDesk } from "./finance-desk";
import { DisciplineService } from "./discipline";
import { KpiStudioCore } from "./kpi-studio-core";
import { KpiStudioCompute } from "./kpi-studio-compute";
import { KpiStudioCycles } from "./kpi-studio-cycles";
import { KpiStudioResults } from "./kpi-studio-results";
import { schoolToday, dateOnly } from "./student-rules";
const kinds = [
  "SECURITY",
  "KPI",
  "AWARD",
  "COMMISSION",
  "FINANCE",
  "EXPENSE",
  "PAYROLL",
  "KPI_ADVICE",
] as const;
type Kind = (typeof kinds)[number];
type Category = "dual" | "kpi" | "awards" | "finance" | "other";
const moduleFor: Record<Kind, string> = {
  SECURITY: "accounts",
  KPI: "staff",
  AWARD: "points",
  COMMISSION: "points",
  FINANCE: "finance",
  EXPENSE: "finance",
  PAYROLL: "finance",
  KPI_ADVICE: "finance",
};
const categoryFor: Record<Kind, Category> = {
  SECURITY: "dual",
  KPI: "kpi",
  AWARD: "awards",
  COMMISSION: "other",
  FINANCE: "finance",
  EXPENSE: "finance",
  PAYROLL: "finance",
  KPI_ADVICE: "finance",
};
const labels: Record<Kind, string> = {
  SECURITY: "Ikki kishilik tasdiq",
  KPI: "KPI",
  AWARD: "Taqdirlash",
  COMMISSION: "Komissiya",
  FINANCE: "Moliya",
  EXPENSE: "Xarajat",
  PAYROLL: "Ish haqi",
  KPI_ADVICE: "KPI ustamasi",
};
const historyActions = [
  "SECURITY_CHANGE_REVIEWED",
  "SECURITY_CHANGE_FIRST_APPROVED",
  "KPI_STUDIO_PUBLISHED",
  "KPI_STUDIO_RETURNED",
  "KPI_STUDIO_REOPENED",
  "KPI_STUDIO_PAYROLL_DECIDED",
  "DISCIPLINE_TASK_CHANGED",
  "DISCIPLINE_TASK_RETURNED",
  "FINANCE_APPROVAL_DECIDED",
  "FINANCE_DESK_EXPENSE_APPROVE",
  "FINANCE_DESK_EXPENSE_RETURN",
  "FINANCE_DESK_PAYROLL_APPROVE",
  "FINANCE_DESK_PAYROLL_RETURN",
];
type Tx = Prisma.TransactionClient;
type Item = {
  id: string;
  kind: Kind;
  category: Category;
  label: string;
  title: string;
  description: string;
  requester: string;
  requesterId: string;
  date: string;
  version: number;
  canDecide: boolean;
  note?: string;
};
const full = (p: {
  lastName: string;
  firstName: string;
  middleName?: string;
}) => [p.lastName, p.firstName, p.middleName].filter(Boolean).join(" ");
const trim = () =>
  Transform(({ value }) => (typeof value === "string" ? value.trim() : value));
export class DirectorApprovalQuery {
  @IsOptional()
  @IsIn(["all", "dual", "kpi", "awards", "finance", "other"])
  category?: string;
  @IsOptional() @IsIn(kinds) kind?: Kind;
  @IsOptional() @IsUUID() requesterId?: string;
  @IsOptional() @IsIn(["true", "false"]) history?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
}
export class DirectorDecision {
  @IsIn(kinds) kind!: Kind;
  @IsInt() @Min(0) version!: number;
  @IsIn(["APPROVE", "REJECT"]) action!: "APPROVE" | "REJECT";
  @IsUUID() key!: string;
  @trim() @IsString() @MinLength(5) @MaxLength(300) reason!: string;
}
@Injectable()
export class DirectorApprovals {
  constructor(
    readonly core: SecurityCore,
    readonly rights: SecurityRights,
    readonly finance: FinanceService,
    readonly desk: FinanceDesk,
    readonly discipline: DisciplineService,
    readonly kpi: KpiStudioCore,
    readonly compute: KpiStudioCompute,
    readonly cycles: KpiStudioCycles,
    readonly results: KpiStudioResults,
  ) {}
  run<T>(r: AuthRequest, fn: (tx: Tx, a: any) => Promise<T>) {
    return this.core.run(
      r,
      async (tx, a) =>
        fn(tx, {
          ...a,
          financialBlocked: (await securityPolicy(tx, r.actor.schoolId))
            .emergency,
        }),
      "director",
    );
  }
  allowed(a: any, kind: Kind, write = false) {
    const p = a.grants.find((g: any) => g.module === moduleFor[kind]);
    return (
      !!p?.read &&
      !(moduleFor[kind] === "finance" && a.financialBlocked) &&
      (!["PAYROLL", "KPI_ADVICE"].includes(kind) ||
        p.fields?.salary === "VISIBLE") &&
      (!write || !!p.approve)
    );
  }
  async pending(tx: Tx, r: AuthRequest, a: any) {
    const sid = r.actor.schoolId,
      items: Item[] = [];
    const add = (
      kind: Kind,
      row: any,
      title: string,
      description: string,
      owner: string,
      date: Date,
      canDecide = true,
      note?: string,
    ) =>
      this.allowed(a, kind) &&
      items.push({
        id: row.id,
        kind,
        category: categoryFor[kind],
        label: labels[kind],
        title,
        description,
        requester: "",
        requesterId: owner,
        date: date.toISOString(),
        version: row.version,
        canDecide: canDecide && this.allowed(a, kind, true),
        note,
      });
    const bounded = (rows: unknown[]) => {
      if (rows.length > 1000)
        throw new SecurityError(
          "So‘rovlar ko‘p. Bo‘limdagi eski so‘rovlarni yakunlang.",
          413,
        );
    };
    if (this.allowed(a, "SECURITY")) {
      const rows = await tx.securityChange.findMany({
        where: {
          schoolId: sid,
          state: "PENDING",
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
        take: 1001,
        select: {
          id: true,
          kind: true,
          ownerId: true,
          ownerVersion: true,
          firstApproverId: true,
          createdAt: true,
          version: true,
          reason: true,
        },
      });
      bounded(rows);
      const owners = await tx.user.findMany({
        where: { schoolId: sid, id: { in: rows.map((x) => x.ownerId) } },
        select: { id: true, active: true, role: true, securityVersion: true },
      });
      for (const x of rows) {
        const o = owners.find((o) => o.id === x.ownerId);
        if (!o?.active || o.securityVersion !== x.ownerVersion) continue;
        add(
          "SECURITY",
          x,
          ["EXPORT", "LEGACY_EXPORT"].includes(x.kind)
            ? "Eksportni tasdiqlash"
            : x.kind === "ROLE_ASSIGN"
              ? "Rol biriktirish"
              : x.kind === "INVITE"
                ? "Kabinetga kirish so‘rovi"
                : "Huquqlarni o‘zgartirish",
          x.reason,
          x.ownerId,
          x.createdAt,
          x.ownerId !== r.actor.id &&
            o.role !== "DIRECTOR" &&
            x.firstApproverId !== r.actor.id,
          x.firstApproverId
            ? "Direktor tasdiqlagan. Ikkinchi vakolatli shaxs qarori kutilmoqda."
            : undefined,
        );
        if (["EXPORT", "LEGACY_EXPORT"].includes(x.kind))
          items[items.length - 1].category = "other";
      }
    }
    if (this.allowed(a, "KPI") && (await this.kpi.access(tx, r)).read) {
      const rows = await tx.kpiCycle.findMany({
        where: {
          schoolId: sid,
          OR: [{ stage: "REVIEW" }, { stage: "CLOSED", publishedAt: null }],
        },
        take: 1001,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          version: true,
          createdById: true,
          createdAt: true,
          stage: true,
        },
      });
      bounded(rows);
      const submissions = rows.length
        ? await tx.auditEvent.findMany({
            where: {
              entityId: { in: rows.map((x) => x.id) },
              action: "KPI_STUDIO_STAGE_CHANGED",
              after: { path: ["to"], equals: "REVIEW" },
            },
            select: { entityId: true, actorId: true, createdAt: true },
            orderBy: { sequence: "desc" },
            take: 1001,
          })
        : [];
      for (const x of rows) {
        const submitted = submissions.find((v) => v.entityId === x.id);
        add(
          "KPI",
          x,
          x.title,
          "Yakuniy natijalarni tasdiqlash va e’lon qilish",
          submitted?.actorId ?? x.createdById,
          submitted?.createdAt ?? x.createdAt,
        );
      }
    }
    if (this.allowed(a, "AWARD")) {
      const rows = await tx.disciplineTask.findMany({
        where: {
          schoolId: sid,
          OR: [
            { kind: "AWARD", status: "PROPOSED" },
            { kind: "ACTION", status: "OPEN" },
          ],
        },
        take: 1001,
        orderBy: { createdAt: "desc" },
      });
      bounded(rows);
      const pupils = await tx.student.findMany({
          where: { schoolId: sid, id: { in: rows.map((x) => x.studentId) } },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            middleName: true,
          },
        }),
        classes = await tx.schoolClass.findMany({
          where: { schoolId: sid, id: { in: rows.map((x) => x.classId) } },
          select: {
            id: true,
            code: true,
            homeroomTeacher: { select: { userId: true } },
          },
        });
      const audits = rows.length
        ? await tx.auditEvent.findMany({
            where: {
              entityId: { in: rows.map((x) => x.id) },
              action: "DISCIPLINE_TASK_CHANGED",
              after: { path: ["status"], equals: "PROPOSED" },
            },
            select: { entityId: true, actorId: true, createdAt: true },
            orderBy: { sequence: "desc" },
            take: 1001,
          })
        : [];
      const policies = new Map<
        string,
        Awaited<ReturnType<DisciplineService["config"]>>
      >();
      for (const x of rows) {
        if (x.kind === "ACTION") {
          let p = policies.get(x.termId);
          if (!p) {
            p = await this.discipline.config(tx, r, x.termId);
            policies.set(x.termId, p);
          }
          if (
            !p.actions.some(
              (step) => step.director && x.key === "ACTION:" + step.key,
            )
          )
            continue;
        }
        const pupil = pupils.find((p) => p.id === x.studentId),
          cl = classes.find((c) => c.id === x.classId),
          proposal = audits.find((e) => e.entityId === x.id);
        add(
          x.kind === "AWARD" ? "AWARD" : "COMMISSION",
          x,
          x.title,
          (pupil ? full(pupil) : "O‘quvchi") +
            " · " +
            (cl?.code ?? "—") +
            " · " +
            x.threshold +
            " ball",
          proposal?.actorId ?? cl?.homeroomTeacher?.userId ?? "",
          proposal?.createdAt ?? x.createdAt,
        );
      }
    }
    if (this.allowed(a, "FINANCE")) {
      const rows = await tx.financeApproval.findMany({
        where: { schoolId: sid, status: "PENDING" },
        take: 1001,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          kind: true,
          reason: true,
          createdById: true,
          createdAt: true,
          version: true,
        },
      });
      bounded(rows);
      for (const x of rows)
        add(
          "FINANCE",
          x,
          (
            {
              TARIFF: "Tarif",
              DISCOUNT: "Chegirma",
              CONTRACT: "Shartnoma",
              ADJUSTMENT: "Qayta hisoblash",
              REFUND: "Pulni qaytarish",
              REVERSE: "Operatsiyani bekor qilish",
              OPENING: "Boshlang‘ich qoldiq",
              CANCEL_INVOICE: "Hisobni bekor qilish",
            } as Record<string, string>
          )[x.kind] ?? "Moliyaviy so‘rov",
          x.reason,
          x.createdById,
          x.createdAt,
        );
      const accountantIds = await tx.user.findMany({
        where: { schoolId: sid, role: "ACCOUNTANT" }, select: { id: true },
      });
      const expenses = await tx.financeExpense.findMany({
        where: { schoolId: sid, status: "PENDING", OR: [
          { amount: { gt: "5000000" } }, { authorId: { notIn: accountantIds.map(user => user.id) } },
        ] },
        take: 1001,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          number: true,
          category: true,
          reason: true,
          authorId: true,
          createdAt: true,
          version: true,
        },
      });
      bounded(expenses);
      for (const x of expenses)
        add(
          "EXPENSE",
          x,
          "Xarajat · " + x.number,
          x.category + " · " + x.reason,
          x.authorId,
          x.createdAt,
        );
      if (this.allowed(a, "PAYROLL")) {
        const payroll = await tx.financePayroll.findMany({
          where: { schoolId: sid, status: "PENDING" },
          take: 1001,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            month: true,
            reason: true,
            authorId: true,
            createdAt: true,
            version: true,
          },
        });
        bounded(payroll);
        for (const x of payroll)
          add(
            "PAYROLL",
            x,
            "Ish haqi · " + x.month.toISOString().slice(0, 7),
            x.reason,
            x.authorId,
            x.createdAt,
          );
        const advice = await tx.kpiPayrollAdvice.findMany({
          where: { schoolId: sid, status: "PROPOSED" },
          take: 1001,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            reason: true,
            createdById: true,
            createdAt: true,
            version: true,
          },
        });
        bounded(advice);
        for (const x of advice)
          add(
            "KPI_ADVICE",
            x,
            "KPI bo‘yicha ustama tavsiyasi",
            x.reason,
            x.createdById,
            x.createdAt,
          );
      }
    }
    const owners = await tx.user.findMany({
      where: {
        schoolId: sid,
        id: {
          in: [...new Set(items.map((x) => x.requesterId).filter(Boolean))],
        },
      },
      select: { id: true, name: true },
    });
    for (const x of items)
      x.requester =
        owners.find((o) => o.id === x.requesterId)?.name ?? "Maktab";
    return items.sort(
      (x, y) =>
        y.date.localeCompare(x.date) ||
        x.kind.localeCompare(y.kind) ||
        x.id.localeCompare(y.id),
    );
  }
  async list(r: AuthRequest, q: DirectorApprovalQuery) {
    return this.run(r, async (tx, a) => {
      const all = await this.pending(tx, r, a);
      await this.core.record(
        tx,
        r,
        "DIRECTOR_APPROVALS_VIEWED",
        r.actor.schoolId,
        { count: all.length },
      );
      const counts = Object.fromEntries(
        ["all", "dual", "kpi", "awards", "finance", "other"].map((k) => [
          k,
          k === "all" ? all.length : all.filter((x) => x.category === k).length,
        ]),
      );
      const requesters = [
        ...new Map(
          all
            .filter((x) => x.requesterId)
            .map((x) => [
              x.requesterId,
              { id: x.requesterId, name: x.requester },
            ]),
        ).values(),
      ];
      const visibleActions = historyActions.filter((x) =>
        x.startsWith("SECURITY_")
          ? this.allowed(a, "SECURITY")
          : x.startsWith("KPI_STUDIO_PAYROLL") ||
              x.startsWith("FINANCE_DESK_PAYROLL")
            ? this.allowed(a, "PAYROLL")
            : x.startsWith("FINANCE_")
              ? this.allowed(a, "FINANCE")
              : x.startsWith("KPI_")
                ? this.allowed(a, "KPI")
                : this.allowed(a, "AWARD"),
      );
      const actions = visibleActions.length ? visibleActions : ["__NONE__"];
      const from = new Date(schoolToday() + "T00:00:00+05:00");
      const [{ count: today }] = await tx.$queryRaw<
        { count: number }[]
      >`SELECT count(*)::int AS count FROM "AuditEvent" e JOIN "User" u ON u.id=e."actorId" WHERE u."schoolId"=${r.actor.schoolId} AND e."actorRole"='DIRECTOR' AND e.action IN (${Prisma.join(actions)}) AND e."createdAt">=${from}`;
      if (q.history === "true") {
        if (!a.grants.find((g: any) => g.module === "audit")?.read)
          throw new ForbiddenException();
        const rows = await tx.$queryRaw<
          {
            id: string;
            action: string;
            reason: string | null;
            actorName: string;
            createdAt: Date;
            entityId: string;
            state: string | null;
          }[]
        >`SELECT e.id,e.action,e.reason,e."actorName",e."createdAt",e."entityId",COALESCE(e.after->>'state',e.after->>'status') AS state FROM "AuditEvent" e JOIN "User" u ON u.id=e."actorId" WHERE u."schoolId"=${r.actor.schoolId} AND e."actorRole"='DIRECTOR' AND e.action IN (${Prisma.join(actions)}) ORDER BY e.sequence DESC LIMIT 26 OFFSET ${(q.page - 1) * 25}`;
        return {
          items: [],
          history: rows.slice(0, 25).map((x) => ({
            id: x.id,
            action: x.action,
            reason: x.reason,
            actor: x.actorName,
            date: x.createdAt,
            entityId: x.entityId,
            state: [
              "APPROVED",
              "REJECTED",
              "ACCEPTED",
              "RETURNED",
              "OPEN",
              "DONE",
            ].includes(x.state ?? "")
              ? x.state
              : null,
          })),
          hasNext: rows.length > 25,
          counts,
          requesters,
          page: q.page,
          stats: {
            waiting: all.length,
            dual: counts.dual,
            finance: counts.finance,
            today,
          },
        };
      }
      const filtered = all.filter(
        (x) =>
          (!q.category || q.category === "all" || x.category === q.category) &&
          (!q.kind || x.kind === q.kind) &&
          (!q.requesterId || x.requesterId === q.requesterId),
      );
      return {
        items: filtered.slice((q.page - 1) * 25, q.page * 25),
        total: filtered.length,
        history: [],
        page: q.page,
        pages: Math.ceil(filtered.length / 25),
        hasNext: q.page * 25 < filtered.length,
        counts,
        requesters,
        stats: {
          waiting: all.length,
          dual: counts.dual,
          finance: counts.finance,
          today,
        },
        cycles: all
          .filter((x) => x.kind === "KPI")
          .map((x) => ({ id: x.id, title: x.title })),
      };
    });
  }
  async item(r: AuthRequest, kind: Kind, id: string) {
    return this.run(r, async (tx, a) => {
      const item = (await this.pending(tx, r, a)).find(
        (x) => x.id === id && x.kind === kind,
      );
      if (!item) throw new NotFoundException();
      let reason = "", attachmentId: string | null = null,
        facts: { label: string; value: string }[] = [];
      const money = (x: unknown) =>
        new Prisma.Decimal(String(x)).toFixed(2) + " so‘m";
      if (kind === "SECURITY") {
        const row = await tx.securityChange.findFirstOrThrow({
            where: { schoolId: r.actor.schoolId, id },
          }),
          p = row.payload as any;
        reason = row.reason;
        facts = [
          {
            label: "So‘rov turi",
            value:
              (
                {
                  GRANTS: "Rol ruxsatlari",
                  ROLE_ASSIGN: "Rol biriktirish",
                  LEGACY_EXPORT: "Katta eksport",
                  EXPORT: "Eksport",
                  INVITE: "Hisobga kirish taklifi",
                } as Record<string, string>
              )[row.kind] ?? "Xavfsizlik so‘rovi",
          },
          { label: "Muddati", value: row.expiresAt.toISOString() },
          {
            label: "Mazmuni",
            value: ["EXPORT", "LEGACY_EXPORT"].includes(row.kind)
              ? `${p.section ?? p.label ?? "Eksport"} · ${p.rows ?? "—"} qator`
              : "Huquq/kabinet sozlamalari alohida tasdiqlanadi",
          },
        ];
        if (row.kind === "GRANTS" && Array.isArray(p.grants)) {
          for (const g of p.grants.slice(0, 20)) {
            if (!g || typeof g.module !== "string") continue;
            const actions = [
              "read",
              "create",
              "update",
              "archive",
              "approve",
              "export",
            ].filter((k) => g[k] === true);
            const actionNames: Record<string, string> = {
              read: "ko‘rish",
              create: "qo‘shish",
              update: "tahrirlash",
              archive: "arxiv",
              approve: "tasdiq",
              export: "eksport",
            };
            facts.push({
              label:
                securityModules[g.module as keyof typeof securityModules] ??
                "Ruxsat",
              value:
                actions.map((k) => actionNames[k]).join(", ") || "Ruxsat yo‘q",
            });
          }
        }
        if (typeof p.roleId === "string") {
          const role = await tx.securityRole.findFirst({
            where: { schoolId: r.actor.schoolId, id: p.roleId },
            select: { name: true },
          });
          if (role) facts.push({ label: "Rol", value: role.name });
        }
      } else if (kind === "FINANCE") {
        const row = await tx.financeApproval.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id },
        });
        reason = row.reason;
        attachmentId = row.attachmentId;
        const p = row.payload as any;
        for (const key of [
          "amount",
          "value",
          "percentage",
          "fromMonth",
          "toMonth",
          "effectiveFrom",
          "dueDay",
          "startMonth",
          "endMonth",
          "debt",
          "advance",
          "date",
        ])
          if (["string", "number"].includes(typeof p[key]))
            facts.push({
              label: (
                {
                  amount: "Summa",
                  value: "Qiymat",
                  percentage: "Foiz",
                  fromMonth: "Boshlanish",
                  toMonth: "Tugash",
                  effectiveFrom: "Amal qilish",
                  dueDay: "To‘lov kuni",
                  startMonth: "Boshlanish",
                  endMonth: "Tugash",
                  debt: "Boshlang‘ich qarz",
                  advance: "Boshlang‘ich avans",
                  date: "Sana",
                } as any
              )[key],
              value:
                ["amount", "debt", "advance"].includes(key) ||
                (key === "value" && p.kind === "FIXED")
                  ? money(p[key])
                  : key === "value" && p.kind === "PERCENT"
                    ? String(p[key]) + " %"
                    : String(p[key]),
            });
        facts.push({ label: "Amal", value: item.title });
        if (Array.isArray(p.grades))
          facts.push({
            label: "Sinflar",
            value: p.grades
              .filter((x: unknown) => typeof x === "number")
              .slice(0, 11)
              .join(", "),
          });
        if (Array.isArray(p.billMonths))
          facts.push({
            label: "Hisoblanadigan oylar",
            value: p.billMonths
              .filter((x: unknown) => typeof x === "string")
              .slice(0, 24)
              .join(", "),
          });
        const serviceIds =
          typeof p.serviceId === "string"
            ? [p.serviceId]
            : Array.isArray(p.serviceIds)
              ? p.serviceIds
                  .filter((x: unknown) => typeof x === "string")
                  .slice(0, 10)
              : [];
        if (serviceIds.length) {
          const services = await tx.financeService.findMany({
            where: { schoolId: r.actor.schoolId, id: { in: serviceIds } },
            select: { name: true },
          });
          if (services.length)
            facts.push({
              label: "Xizmat",
              value: services.map((x) => x.name).join(", "),
            });
        }
        if (row.studentId) {
          const pupil = await tx.student.findFirst({
            where: { id: row.studentId, schoolId: r.actor.schoolId },
            select: { firstName: true, lastName: true, middleName: true },
          });
          if (pupil) facts.push({ label: "O‘quvchi", value: full(pupil) });
        }
      } else if (kind === "EXPENSE") {
        const row = await tx.financeExpense.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id },
        });
        reason = row.reason;
        facts = [
          { label: "Summa", value: money(row.amount) },
          { label: "Toifa", value: row.category },
          { label: "Oluvchi", value: row.recipient },
          { label: "Sana", value: row.date.toISOString().slice(0, 10) },
        ];
      } else if (kind === "PAYROLL") {
        const row = await tx.financePayroll.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id },
        });
        reason = row.reason;
        facts = [
          { label: "Jami", value: money(row.total) },
          { label: "Oy", value: row.month.toISOString().slice(0, 7) },
        ];
      } else if (kind === "KPI_ADVICE") {
        const row = await tx.kpiPayrollAdvice.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id },
        });
        reason = row.reason;
        const cycle = await tx.kpiCycle.findFirstOrThrow({
            where: { id: row.cycleId, schoolId: r.actor.schoolId },
            select: { title: true },
          }),
          entries = row.items as { amount?: string | null }[],
          priced = entries.filter(
            (x) => x.amount !== null && x.amount !== undefined,
          );
        facts = [
          { label: "Holat", value: "Tasdiq kutilmoqda" },
          { label: "KPI sikli", value: cycle.title },
          { label: "Xodimlar", value: String(entries.length) },
          {
            label: "Jami ustama",
            value:
              priced.length === entries.length
                ? money(
                    priced.reduce(
                      (n, x) => n.add(x.amount!),
                      new Prisma.Decimal(0),
                    ),
                  )
                : "Oylik stavkalar to‘liq kiritilmagan",
          },
        ];
      } else if (kind === "AWARD" || kind === "COMMISSION") {
        const row = await tx.disciplineTask.findFirstOrThrow({
          where: { schoolId: r.actor.schoolId, id },
        });
        reason = row.reason;
        facts = [
          { label: "Chegara", value: row.threshold + " ball" },
          { label: "Holat", value: row.status },
          { label: "Taklif", value: row.title },
        ];
      }
      await this.core.record(tx, r, "DIRECTOR_APPROVAL_DETAIL_VIEWED", id, {
        kind,
      });
      return { ...item, reason, facts, ...(attachmentId ? { attachmentId } : {}) };
    });
  }
  async decide(r: AuthRequest, id: string, b: DirectorDecision) {
    await this.run(r, async (tx, a) => {
      if (!this.allowed(a, b.kind, true)) throw new ForbiddenException();
      const x = (await this.pending(tx, r, a)).find(
        (x) => x.id === id && x.kind === b.kind,
      );
      if (!x) throw new NotFoundException();
      if (x.version !== b.version)
        throw new SecurityError("So‘rov yangilangan. Qayta oching.", 409);
      if (!x.canDecide) throw new ForbiddenException();
    });
    const common = { version: b.version, reason: b.reason },
      approved = b.action === "APPROVE";
    let result: unknown;
    switch (b.kind) {
      case "SECURITY":
        result = await this.rights.decision(r, id, {
          ...common,
          action: b.action,
        });
        break;
      case "KPI":
        result = await (approved
          ? this.cycles.finalize(r, id, common)
          : this.cycles.returnToEvaluation(r, id, common));
        break;
      case "AWARD":
      case "COMMISSION":
        result = await (approved
          ? this.discipline.task(r, id, {
              ...common,
              status: b.kind === "AWARD" ? "APPROVED" : "DONE",
            })
          : this.discipline.returnDirectorTask(r, id, common));
        break;
      case "FINANCE":
        result = await this.finance.decide(r, id, {
          ...common,
          key: b.key,
          action: b.action,
        });
        break;
      case "EXPENSE":
        result = await this.desk.decideExpense(r, id, {
          ...common,
          key: b.key,
          action: approved ? "APPROVE" : "RETURN",
          reference: "",
        });
        break;
      case "PAYROLL":
        result = await this.desk.decidePayroll(r, id, {
          ...common,
          key: b.key,
          action: approved ? "APPROVE" : "RETURN",
          reference: "",
        });
        break;
      case "KPI_ADVICE":
        result = await this.results.decideAdvice(r, id, {
          ...common,
          status: approved ? "ACCEPTED" : "REJECTED",
        });
        break;
    }
    const value = result as { state?: string; message?: string };
    return {
      ok: true,
      ...(typeof value?.state === "string" ? { state: value.state } : {}),
      ...(typeof value?.message === "string" ? { message: value.message } : {}),
    };
  }

  kpiDetail(r: AuthRequest, id: string) {
    return this.run(r, async (tx, a) => {
      if (!this.allowed(a, "KPI")) throw new ForbiddenException();
      if (!(await this.kpi.access(tx, r)).read) throw new ForbiddenException();
      const c = await this.kpi.cycle(tx, r, id),
        graph = await this.compute.graph(tx, r.actor.schoolId, id),
        computed = graph.people.map((p) =>
          this.compute.compute(c.spec, p, graph),
        );
      const values = computed.filter(
          (p) => p.eligible && p.complete && p.score !== null,
        ),
        average = values.length
          ? Math.round(
              (values.reduce((n, p) => n + p.score!, 0) / values.length) * 10,
            ) / 10
          : null;
      const bins = [
        { label: "<60", min: 0, max: 60 },
        { label: "60–70", min: 60, max: 70 },
        { label: "70–80", min: 70, max: 80 },
        { label: "80–90", min: 80, max: 90 },
        { label: "90+", min: 90, max: Infinity },
      ].map((b) => ({
        label: b.label,
        count: values.filter((p) => p.score! >= b.min && p.score! < b.max)
          .length,
      }));
      const groups = [
        { label: "O‘qituvchi", types: ["TEACHER"] },
        { label: "O‘rinbosar (MMIBDO‘, O‘IBDO‘)", types: ["OIBDO", "MMIBDO"] },
        { label: "Buxgalter va kassir", types: ["ACCOUNTANT", "CASHIER"] },
        { label: "Boshqa", types: ["OTHER"] },
      ].map((g) => {
        const people = computed.filter((p) =>
            g.types.includes(p.person.staffType),
          ),
          done = people.filter(
            (p) => p.eligible && p.complete && p.score !== null,
          );
        return {
          label: g.label,
          count: people.length,
          complete: done.length,
          missing: people.filter(
            (p) =>
              p.eligibility.state === "WAITING" ||
              (p.eligible && (!p.complete || p.conflicts)),
          ).length,
          average: done.length
            ? Math.round(
                (done.reduce((n, p) => n + p.score!, 0) / done.length) * 10,
              ) / 10
            : null,
        };
      });
      const stale = !c.autoUpdatedAt || c.autoUpdatedAt < c.autoRequestedAt,
        remaining = computed.filter(
          (p) =>
            p.eligibility.state === "WAITING" ||
            (p.eligible && (!p.complete || p.conflicts)),
        ).length,
        ready =
          !stale && !remaining && c.term.endDate < dateOnly(schoolToday());
      const submission = await tx.auditEvent.findFirst({
        where: {
          entityId: c.id,
          action: "KPI_STUDIO_STAGE_CHANGED",
          after: { path: ["to"], equals: "REVIEW" },
        },
        select: { actorId: true, createdAt: true },
        orderBy: { sequence: "desc" },
      });
      const owner = await tx.user.findFirst({
        where: {
          schoolId: r.actor.schoolId,
          id: submission?.actorId ?? c.createdById,
        },
        select: { name: true },
      });
      await this.core.record(tx, r, "DIRECTOR_KPI_REVIEWED", id, {
        stage: c.stage,
      });
      return {
        id: c.id,
        title: c.title,
        date: submission?.createdAt ?? c.createdAt,
        term: c.term.name,
        version: c.version,
        stage: c.stage,
        published: !!c.publishedAt,
        requester: owner?.name ?? "Maktab",
        staff: computed.length,
        evaluated: values.length,
        remaining,
        average,
        bins,
        groups,
        stale,
        canApprove:
          this.allowed(a, "KPI", true) &&
          ["REVIEW", "CLOSED"].includes(c.stage) &&
          !c.publishedAt &&
          ready,
        canReturn:
          this.allowed(a, "KPI", true) &&
          ["REVIEW", "CLOSED"].includes(c.stage) &&
          !c.publishedAt,
      };
    });
  }
}
@Controller("director-approvals")
@Director()
export class DirectorApprovalsController {
  constructor(readonly s: DirectorApprovals) {}
  @Get() list(@Req() r: AuthRequest, @Query() q: DirectorApprovalQuery) {
    return this.s.list(r, q);
  }
  @Get("kpi/:id") kpi(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.s.kpiDetail(r, id);
  }
  @Get(":kind/:id") item(
    @Req() r: AuthRequest,
    @Param("kind") kind: Kind,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    if (!kinds.includes(kind)) throw new NotFoundException();
    return this.s.item(r, kind, id);
  }
  @Post(":id/decide") decide(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: DirectorDecision,
  ) {
    return this.s.decide(r, id, b);
  }
}
