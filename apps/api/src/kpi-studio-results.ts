import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { KpiStudioCore } from "./kpi-studio-core";
import { CommunityTx, fail, json } from "./community-core";
import { AuthRequest } from "./security";
import {
  KpiComputed,
  kpiRound,
  kpiDay,
  criteriaOf,
  KpiAutoMeasure,
} from "./kpi-studio-rules";
import * as D from "./kpi-studio-dto";
import { FinanceService } from "./finance";
import { worksheet, workbookParts } from "./xlsx-workbook";
import { zipParts } from "./teacher-xlsx";
import { receiptPdf } from "./finance-pdf";
import { schoolClock } from "./school-clock";
const levelNames: Record<string, string> = {
  EXCELLENT: "A’lo",
  GOOD: "Yaxshi",
  SATISFACTORY: "Qoniqarli",
  LOW: "Past",
  NOT_EVALUATED: "Baholanmaydi",
};
@Injectable()
export class KpiStudioResults {
  constructor(
    readonly core: KpiStudioCore,
    readonly finance: FinanceService,
  ) {}
  async rows(tx: CommunityTx, r: AuthRequest, q: D.KpiList) {
    const a = await this.core.access(tx, r);
    if (!a.read) throw new ForbiddenException();
    let cycles = await tx.kpiCycle.findMany({
      where: {
        schoolId: r.actor.schoolId,
        ...(q.cycleId ? { id: q.cycleId } : {}),
        ...(q.termId ? { termId: q.termId } : {}),
      },
      select: {
        id: true,
        title: true,
        termId: true,
        stage: true,
        publishedAt: true,
        approverIds: true,
        revision: true,
      },
      orderBy: { createdAt: "desc" },
      take: 501,
    });
    if (cycles.length > 500) fail("Davrni filtrlang.", 413);
    if (!q.cycleId && cycles.length)
      cycles = cycles.filter((c) => c.termId === cycles[0].termId);
    const allowed = cycles.filter(
        (c) =>
          a.director ||
          c.publishedAt ||
          (a.write && c.approverIds.includes(r.actor.id)),
      ),
      finals = await tx.kpiFinal.findMany({
        where: {
          schoolId: r.actor.schoolId,
          cycleId: { in: allowed.map((c) => c.id) },
          voidedAt: null,
          ...(q.staffId ? { staffId: q.staffId } : {}),
        },
        orderBy: [{ score: "desc" }, { staffId: "asc" }],
        take: 2001,
      });
    if (finals.length > 2000) fail("Natijalar hajmi katta.", 413);
    return {
      access: a,
      cycles: allowed,
      finals: finals.filter(
        (f) =>
          !q.q ||
          (f.snapshot as unknown as KpiComputed).person.name
            .toLowerCase()
            .includes(q.q.toLowerCase()),
      ),
    };
  }
  list(r: AuthRequest, q: D.KpiList) {
    return this.core.run(r, async (tx) => {
      const data = await this.rows(tx, r, q),
        all = data.finals.map((f) => ({
          id: f.id,
          cycleId: f.cycleId,
          staffId: f.staffId,
          publishedAt: f.publishedAt,
          createdAt: f.createdAt,
          revision: f.revision,
          ...(f.snapshot as unknown as KpiComputed),
        })),
        eligible = all.filter((x) => x.eligible && x.score !== null),
        previous = await tx.kpiFinal.findMany({
          where: {
            schoolId: r.actor.schoolId,
            staffId: { in: all.map((x) => x.staffId) },
            voidedAt: null,
            publishedAt: { not: null },
            cycleId: { notIn: data.cycles.map((c) => c.id) },
          },
          select: { staffId: true, score: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 5000,
        });
      for (const p of all) {
        const prior = previous.find(
          (x) => x.staffId === p.staffId && x.createdAt < p.createdAt,
        );
        p.previousScore =
          prior?.score === null || prior?.score === undefined
            ? null
            : Number(prior.score);
        p.change =
          p.previousScore === null || p.score === null
            ? null
            : kpiRound(p.score - p.previousScore);
      }
      const average = eligible.length
          ? kpiRound(
              eligible.reduce((s, x) => s + x.score!, 0) / eligible.length,
            )
          : null,
        byType = [...new Set(eligible.map((x) => x.person.staffType))].map(
          (type) => {
            const rows = eligible.filter((x) => x.person.staffType === type);
            return {
              name: type,
              value: kpiRound(
                rows.reduce((s, x) => s + x.score!, 0) / rows.length,
              ),
              count: rows.length,
            };
          },
        ),
        bySubject = [
          ...new Map(
            eligible.flatMap((p) =>
              p.person.subjects.map((s) => [s.id, s] as const),
            ),
          ).values(),
        ].map((subject) => {
          const rows = eligible.filter((p) =>
            p.person.subjects.some((s) => s.id === subject.id),
          );
          return {
            id: subject.id,
            name: subject.name,
            value: kpiRound(
              rows.reduce((n, p) => n + p.score!, 0) / rows.length,
            ),
            count: rows.length,
          };
        }),
        groups = new Map<
          string,
          { name: string; points: number; max: number }
        >();
      for (const p of eligible)
        for (const g of p.groups) {
          const old = groups.get(g.key) || { name: g.name, points: 0, max: 0 };
          old.points += g.points;
          old.max += g.max;
          groups.set(g.key, old);
        }
      const groupAnalysis = [...groups]
        .map(([key, g]) => ({
          key,
          name: g.name,
          value: g.max ? kpiRound((g.points / g.max) * 100) : 0,
        }))
        .sort((a, b) => a.value - b.value);
      return {
        cycles: data.cycles,
        items: all
          .slice((q.page - 1) * 25, q.page * 25)
          .map(({ measures, ...row }) => row),
        total: all.length,
        page: q.page,
        pages: Math.max(1, Math.ceil(all.length / 25)),
        access: data.access,
        summary: {
          evaluated: eligible.length,
          average,
          excellent: eligible.filter((x) => x.level === "EXCELLENT").length,
          low: eligible.filter((x) => x.level === "LOW").length,
          recommended: eligible.filter((x) => x.bonusPercent > 0).length,
        },
        analysis: {
          histogram: [0, 20, 40, 60, 75, 90].map((from, i, arr) => ({
            from,
            to: arr[i + 1] || 101,
            count: eligible.filter(
              (x) => x.score! >= from && x.score! < (arr[i + 1] || 101),
            ).length,
          })),
          byType,
          bySubject,
          groups: groupAnalysis,
          lowest: groupAnalysis[0] || null,
        },
        payroll: {
          count: eligible.filter((x) => x.bonusPercent > 0).length,
          amount: null,
          currency: "UZS",
          note: "Ish haqi stavkalari kiritilmaguncha summa hisoblanmaydi.",
        },
      };
    });
  }
  async final(tx: CommunityTx, r: AuthRequest, id: string) {
    const row = await tx.kpiFinal.findFirst({
      where: { schoolId: r.actor.schoolId, id },
    });
    if (!row) throw new NotFoundException();
    const a = await this.core.access(tx, r),
      cycle = await tx.kpiCycle.findFirstOrThrow({
        where: { schoolId: r.actor.schoolId, id: row.cycleId },
      });
    if (
      a.director ||
      (a.read &&
        (row.publishedAt ||
          (a.write && cycle.approverIds.includes(r.actor.id))))
    )
      return { row, a, own: false };
    const own = await this.core.ownStaff(tx, r);
    if (row.staffId !== own || !row.publishedAt) throw new NotFoundException();
    return { row, a, own: true };
  }
  detail(r: AuthRequest, id: string) {
    return this.core.run(
      r,
      async (tx) => {
        const { row, a, own } = await this.final(tx, r, id),
          snapshot = row.snapshot as unknown as KpiComputed,
          history = await tx.kpiFinal.findMany({
            where: {
              schoolId: r.actor.schoolId,
              staffId: row.staffId,
              voidedAt: null,
              ...(!a.director ? { publishedAt: { not: null } } : {}),
            },
            select: {
              id: true,
              cycleId: true,
              score: true,
              publishedAt: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
            take: 30,
          }),
          appeal = await tx.kpiAppeal.findUnique({
            where: { finalId: id },
            select: {
              id: true,
              body: true,
              response: true,
              status: true,
              createdAt: true,
              version: true,
            },
          });
        return {
          id: row.id,
          cycleId: row.cycleId,
          staffId: row.staffId,
          revision: row.revision,
          publishedAt: row.publishedAt,
          voidedAt: row.voidedAt,
          voidReason: row.voidReason,
          createdAt: row.createdAt,
          snapshot: { ...snapshot, ...(own ? { rank: null } : {}) },
          history,
          appeal,
          canAppeal:
            own &&
            !!row.publishedAt &&
            !row.voidedAt &&
            !appeal &&
            schoolClock().date <= kpiDay(schoolClock(row.publishedAt).date, 5),
          access: { ...a, own },
        };
      },
      "own",
    );
  }
  mine(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => {
        const staffId = await this.core.ownStaff(tx, r),
          rows = await tx.kpiFinal.findMany({
            where: {
              schoolId: r.actor.schoolId,
              staffId,
              publishedAt: { not: null },
            },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          participants = await tx.kpiParticipant.findMany({
            where: { schoolId: r.actor.schoolId, staffId },
            select: {
              cycleId: true,
              eligibility: true,
              automatic: true,
              autoUpdatedAt: true,
            },
            take: 100,
          }),
          cycles = await tx.kpiCycle.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: participants.map((p) => p.cycleId) },
              stage: { in: ["COLLECTING", "MANUAL", "REVIEW"] },
            },
            select: {
              id: true,
              title: true,
              stage: true,
              templateVersionId: true,
            },
          });
        const templates = await tx.kpiTemplateVersion.findMany({
          where: {
            schoolId: r.actor.schoolId,
            id: { in: cycles.map((c) => c.templateVersionId) },
          },
          select: { id: true, spec: true },
        });
        return {
          items: rows.map((f) => {
            const s = f.snapshot as unknown as KpiComputed;
            return {
              id: f.id,
              cycleId: f.cycleId,
              staffId: f.staffId,
              revision: f.revision,
              publishedAt: f.publishedAt,
              voidedAt: f.voidedAt,
              score: s.score,
              level: s.level,
              person: s.person,
              groups: s.groups,
              bonusPercent: s.bonusPercent,
            };
          }),
          live: participants.flatMap((p) => {
            const c = cycles.find((c) => c.id === p.cycleId);
            return c
              ? [
                  {
                    cycleId: c.id,
                    title: c.title,
                    stage: c.stage,
                    automatic: (p.automatic as unknown as KpiAutoMeasure[]).map(
                      (a) => ({
                        ...a,
                        name:
                          criteriaOf(
                            templates.find((t) => t.id === c.templateVersionId)!
                              .spec as unknown as D.KpiTemplateSpec,
                          ).find((k) => k.key === a.key)?.name ||
                          "Avtomatik mezon",
                      }),
                    ),
                    eligibility: p.eligibility,
                    updatedAt: p.autoUpdatedAt,
                  },
                ]
              : [];
          }),
        };
      },
      "own",
    );
  }
  appeal(r: AuthRequest, id: string, b: D.KpiAppealBody) {
    return this.core.run(
      r,
      async (tx) => {
        const staffId = await this.core.ownStaff(tx, r),
          f = await tx.kpiFinal.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              id,
              staffId,
              publishedAt: { not: null },
              voidedAt: null,
            },
          });
        if (!f) throw new NotFoundException();
        if (schoolClock().date > kpiDay(schoolClock(f.publishedAt!).date, 5))
          fail("E’tiroz bildirishning 5 kunlik muddati tugagan.");
        if (await tx.kpiAppeal.count({ where: { finalId: id } }))
          fail("Shu natija uchun e’tiroz mavjud.", 409);
        const row = await tx.kpiAppeal.create({
          data: {
            schoolId: r.actor.schoolId,
            staffId,
            finalId: id,
            authorId: r.actor.id,
            body: b.body,
          },
        });
        await this.core.record(tx, r, "APPEAL_CREATED", row.id, {
          finalId: id,
          staffId,
        });
        return { id: row.id };
      },
      "own",
    );
  }
  appeals(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => {
        const rows = await tx.kpiAppeal.findMany({
          where: { schoolId: r.actor.schoolId },
          select: {
            id: true,
            finalId: true,
            staffId: true,
            body: true,
            response: true,
            status: true,
            version: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        });
        return { items: rows };
      },
      "director",
    );
  }
  respond(r: AuthRequest, id: string, b: D.KpiVersion) {
    return this.core.run(
      r,
      async (tx) => {
        const old = await tx.kpiAppeal.findFirst({
          where: { schoolId: r.actor.schoolId, id },
        });
        if (!old) throw new NotFoundException();
        this.core.version(old, b.version);
        const row = await tx.kpiAppeal.update({
          where: { id, version: b.version },
          data: {
            status: "RESOLVED",
            response: b.reason,
            respondedById: r.actor.id,
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "APPEAL_RESOLVED",
          id,
          { finalId: old.finalId },
          b.reason,
        );
        return { version: row.version };
      },
      "director",
    );
  }
  async export(r: AuthRequest, b: D.KpiExport) {
    if (b.staffId) {
      const a = await this.core.run(r, (tx) => this.core.access(tx, r), "own");
      if (!a.read) {
        const own = await this.core.run(
          r,
          (tx) => this.core.ownStaff(tx, r),
          "own",
        );
        if (own !== b.staffId) throw new NotFoundException();
      }
    }
    return this.core.run(
      r,
      async (tx) => {
        const access = await this.core.access(tx, r),
          own = !access.read ? await this.core.ownStaff(tx, r) : null;
        let rows;
        if (own) {
          if (b.format !== "PDF") throw new ForbiddenException();
          rows = await tx.kpiFinal.findMany({
            where: {
              schoolId: r.actor.schoolId,
              staffId: own,
              publishedAt: { not: null },
              voidedAt: null,
              ...(b.cycleId ? { cycleId: b.cycleId } : {}),
            },
            orderBy: { createdAt: "desc" },
            take: 1,
          });
        } else rows = (await this.rows(tx, r, b)).finals;
        if (b.format === "PDF" && !b.staffId && !own && rows.length > 10)
          fail("PDF uchun bitta xodimni tanlang.");
        await this.core.record(
          tx,
          r,
          "EXPORTED",
          r.actor.schoolId,
          {
            format: b.format,
            count: rows.length,
            cycleId: b.cycleId || null,
            staffId: b.staffId || own,
          },
          "KPI hisoboti yuklab olindi",
        );
        if (b.format === "PDF") {
          const lines = [
            "XODIM KPI VARAQASI",
            ...rows.flatMap((f) => {
              const s = f.snapshot as unknown as KpiComputed;
              return [
                s.person.name + " · " + s.person.employeeNo,
                "KPI: " +
                  (s.score ?? "Baholanmaydi") +
                  " / 100 · " +
                  levelNames[s.level],
                ...s.measures
                  .filter((m) => m.applicable)
                  .map(
                    (m) =>
                      m.name +
                      ": " +
                      (m.points ?? "—") +
                      " / " +
                      m.weight +
                      " · " +
                      m.detail,
                  ),
                ...s.measures.flatMap((m) =>
                  m.ratings
                    .filter((x) => x.comment)
                    .map((x) => x.name + ": " + x.comment),
                ),
                ...(s.bonusReason
                  ? ["Qo‘shimcha yutuq: " + s.bonus + " · " + s.bonusReason]
                  : []),
                "Mukofot tavsiyasi: " +
                  s.bonusPercent +
                  "% · bu avtomatik to‘lov emas.",
              ];
            }),
          ];
          return receiptPdf(lines, {
            footer: "Maktab · KPI",
            maxLines: 1500,
            maxWrapped: 15000,
          });
        }
        return zipParts(
          workbookParts([
            {
              name: "KPI reyting",
              xml: worksheet(
                [
                  [
                    "O‘rin",
                    "Xodim",
                    "Kod",
                    "KPI",
                    "Daraja",
                    "Mukofot tavsiyasi (%)",
                  ],
                  ...rows.map((f) => {
                    const s = f.snapshot as unknown as KpiComputed;
                    return [
                      String(s.rank || ""),
                      s.person.name,
                      s.person.employeeNo,
                      String(s.score ?? ""),
                      levelNames[s.level],
                      String(s.bonusPercent),
                    ];
                  }),
                ],
                [10, 40, 18, 14, 22, 28],
              ),
            },
          ]),
        );
      },
      "own",
    );
  }
  propose(r: AuthRequest, id: string, b: D.KpiAdviceBody) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        if (c.stage !== "CLOSED" || !c.publishedAt)
          fail("Avval yakuniy natijalarni e’lon qiling.");
        const old = await tx.kpiPayrollAdvice.findFirst({
          where: {
            schoolId: r.actor.schoolId,
            OR: [
              { requestKey: b.requestKey },
              { cycleId: id, revision: c.revision },
            ],
          },
        });
        if (old) {
          if (old.cycleId !== id || old.revision !== c.revision)
            fail("So‘rov kaliti boshqa tavsiyada ishlatilgan.", 409);
          return { id: old.id };
        }
        const finals = await tx.kpiFinal.findMany({
            where: {
              schoolId: r.actor.schoolId,
              cycleId: id,
              revision: c.revision,
              voidedAt: null,
            },
          }),
          items = finals.flatMap((f) => {
            const s = f.snapshot as unknown as KpiComputed;
            return s.bonusPercent > 0
              ? [
                  {
                    finalId: f.id,
                    staffId: f.staffId,
                    name: s.person.name,
                    employeeNo: s.person.employeeNo,
                    percent: s.bonusPercent,
                    amount: null,
                  },
                ]
              : [];
          });
        if (!items.length) fail("Mukofotga tavsiya qilingan xodim yo‘q.");
        const row = await tx.kpiPayrollAdvice.create({
          data: {
            schoolId: r.actor.schoolId,
            cycleId: id,
            revision: c.revision,
            requestKey: b.requestKey,
            items: json(items),
            reason: b.reason,
            createdById: r.actor.id,
          },
        });
        await this.core.record(
          tx,
          r,
          "PAYROLL_PROPOSED",
          row.id,
          { cycleId: id, revision: c.revision, count: items.length },
          b.reason,
        );
        return { id: row.id };
      },
      "director",
    );
  }
  async financeAccess(tx: CommunityTx, r: AuthRequest, write = false) {
    if (!["DIRECTOR", "ACCOUNTANT"].includes(r.actor.role))
      throw new ForbiddenException();
    const a = await this.finance.access(tx, r);
    if (!a.read || (write && !a.write)) throw new ForbiddenException();
  }
  advice(r: AuthRequest) {
    return this.core.run(
      r,
      async (tx) => {
        await this.financeAccess(tx, r);
        const items = await tx.kpiPayrollAdvice.findMany({
            where: { schoolId: r.actor.schoolId },
            select: {
              id: true,
              cycleId: true,
              revision: true,
              items: true,
              status: true,
              reason: true,
              decisionReason: true,
              createdAt: true,
              version: true,
            },
            orderBy: { createdAt: "desc" },
            take: 100,
          }),
          cycles = await tx.kpiCycle.findMany({
            where: {
              schoolId: r.actor.schoolId,
              id: { in: items.map((x) => x.cycleId) },
            },
            select: { id: true, stage: true, revision: true, title: true },
          });
        return {
          items: items.map((x) => {
            const c = cycles.find((c) => c.id === x.cycleId);
            return {
              ...x,
              title: c?.title || "",
              valid: c?.stage === "CLOSED" && c.revision === x.revision,
            };
          }),
        };
      },
      "own",
    );
  }
  decideAdvice(r: AuthRequest, id: string, b: D.KpiAdviceDecision) {
    return this.core.run(
      r,
      async (tx) => {
        await this.financeAccess(tx, r, true);
        const old = await tx.kpiPayrollAdvice.findFirst({
          where: { schoolId: r.actor.schoolId, id },
        });
        if (!old) throw new NotFoundException();
        this.core.version(old, b.version);
        if (old.status !== "PROPOSED")
          fail("Tavsiya allaqachon ko‘rib chiqilgan.", 409);
        const c = await this.core.cycle(tx, r, old.cycleId);
        if (c.stage !== "CLOSED" || c.revision !== old.revision)
          fail("KPI qayta ochilgan; tavsiya amal qilmaydi.", 409);
        const row = await tx.kpiPayrollAdvice.update({
          where: { id, version: b.version },
          data: {
            status: b.status,
            decisionReason: b.reason,
            decidedById: r.actor.id,
            version: { increment: 1 },
          },
        });
        await this.core.record(
          tx,
          r,
          "PAYROLL_DECIDED",
          id,
          { status: b.status },
          b.reason,
        );
        return { version: row.version };
      },
      "own",
    );
  }
}
