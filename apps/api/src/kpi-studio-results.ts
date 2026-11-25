import { financeAreaAllowed } from "./finance-page-permissions";
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, KpiFinal as FinalEntity } from "@prisma/client";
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
  async context(tx: CommunityTx, r: AuthRequest) {
    const access = await this.core.access(tx, r);
    if (!access.read) throw new ForbiddenException();
    const rows = await tx.kpiCycle.findMany({
      where: { schoolId: r.actor.schoolId },
      select: {
        id: true,
        title: true,
        termId: true,
        templateVersionId: true,
        stage: true,
        publishedAt: true,
        approverIds: true,
        revision: true,
        version: true,
      },
      orderBy: { createdAt: "desc" },
      take: 501,
    });
    if (rows.length > 500) fail("Davrlar hajmi chegaradan oshdi.", 413);
    const allowed = rows.filter(
      (c) =>
        access.director ||
        c.publishedAt ||
        (access.write && c.approverIds.includes(r.actor.id)),
    );
    const [terms, templates] = await Promise.all([
      tx.term.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: allowed.map((c) => c.termId) },
        },
        select: {
          id: true,
          name: true,
          startDate: true,
          endDate: true,
          academicYear: { select: { name: true } },
        },
      }),
      tx.kpiTemplateVersion.findMany({
        where: {
          schoolId: r.actor.schoolId,
          id: { in: allowed.map((c) => c.templateVersionId) },
        },
        select: { id: true, revision: true, spec: true },
      }),
    ]);
    const cycles = allowed.map(({ approverIds, ...c }) => {
      const t = terms.find((t) => t.id === c.termId)!,
        v = templates.find((t) => t.id === c.templateVersionId)!,
        spec = v.spec as unknown as D.KpiTemplateSpec;
      return {
        ...c,
        period: {
          id: t.id,
          name: t.name,
          yearName: t.academicYear.name,
          startDate: t.startDate.toISOString().slice(0, 10),
          endDate: t.endDate.toISOString().slice(0, 10),
        },
        policy: {
          id: v.id,
          name: spec.name,
          revision: v.revision,
          staffTypes: spec.staffTypes,
          settings: spec.settings,
        },
        legend: spec.groups
          .filter((g) => g.weight > 0)
          .map((g) => ({ key: g.key, name: g.name, color: g.color })),
        canPublish: access.director && c.stage === "CLOSED" && !c.publishedAt,
        canPropose: access.director && c.stage === "CLOSED" && !!c.publishedAt,
      };
    });
    return { access, cycles };
  }
  async rows(tx: CommunityTx, r: AuthRequest, q: D.KpiResultsQuery) {
    const context = await this.context(tx, r);
    let cycles = context.cycles;
    if (q.cycleId) cycles = cycles.filter((c) => c.id === q.cycleId);
    if (q.termId) cycles = cycles.filter((c) => c.termId === q.termId);
    if (!q.cycleId && !q.termId && cycles.length) {
      const latest =
        [...cycles]
          .filter((c) => c.stage === "CLOSED")
          .sort((a, b) =>
            b.period.startDate.localeCompare(a.period.startDate),
          )[0] || cycles[0];
      cycles = cycles.filter((c) => c.termId === latest.termId);
    }
    if (q.staffType)
      cycles = cycles.filter((c) => c.policy.staffTypes.includes(q.staffType!));
    const finals = await tx.kpiFinal.findMany({
      where: {
        schoolId: r.actor.schoolId,
        cycleId: { in: cycles.map((c) => c.id) },
        voidedAt: null,
        ...(q.staffId ? { staffId: q.staffId } : {}),
      },
      orderBy: [{ score: { sort: "desc", nulls: "last" } }, { staffId: "asc" }],
      take: 2001,
    });
    if (finals.length > 2000) fail("Natijalar hajmi katta.", 413);
    return {
      ...context,
      availableCycles: context.cycles,
      cycles,
      finals: finals.filter((f) => {
        const s = f.snapshot as unknown as KpiComputed;
        return (
          (!q.q ||
            s.person.name
              .toLocaleLowerCase()
              .includes(q.q.toLocaleLowerCase())) &&
          (!q.staffType || s.person.staffType === q.staffType) &&
          (!q.subjectId ||
            s.person.subjects.some((x) => x.id === q.subjectId)) &&
          (!q.level || s.level === q.level)
        );
      }),
    };
  }
  async history(
    tx: CommunityTx,
    r: AuthRequest,
    staffIds: string[],
    before: string,
    director: boolean,
  ) {
    if (!staffIds.length) return [];
    const rows = await tx.$queryRaw<
      {
        id: string;
        staffId: string;
        cycleId: string;
        score: string | null;
        createdAt: Date;
        publishedAt: Date | null;
        startDate: string;
        termName: string;
        yearName: string;
      }[]
    >(
      Prisma.sql`WITH h AS(SELECT f.id,f."staffId",f."cycleId",f.score::text,f."createdAt",f."publishedAt",t."startDate"::text AS "startDate",t.name AS "termName",y.name AS "yearName",row_number() OVER(PARTITION BY f."staffId" ORDER BY t."startDate" DESC,f."createdAt" DESC) AS n FROM "KpiFinal" f JOIN "KpiCycle" c ON c.id=f."cycleId" AND c."schoolId"=f."schoolId" JOIN "Term" t ON t.id=c."termId" AND t."schoolId"=c."schoolId" JOIN "AcademicYear" y ON y.id=t."academicYearId" AND y."schoolId"=t."schoolId" WHERE f."schoolId"=${r.actor.schoolId} AND f."staffId" IN (${Prisma.join(staffIds.map((id) => Prisma.sql`${id}::uuid`))}) AND f."voidedAt" IS NULL AND t."startDate"<=${before}::date ${director ? Prisma.empty : Prisma.sql`AND f."publishedAt" IS NOT NULL`}) SELECT id,"staffId","cycleId",score,"createdAt","publishedAt","startDate","termName","yearName" FROM h WHERE n<=6 ORDER BY "startDate" DESC,"createdAt" DESC`,
    );
    return rows.map((v) => ({
      ...v,
      score: v.score === null ? null : Number(v.score),
    }));
  }
  list(r: AuthRequest, q: D.KpiResultsQuery) {
    return this.core.run(r, async (tx) => {
      const data = await this.rows(tx, r, q),
        period = data.cycles[0]?.period,
        history = period
          ? await this.history(
              tx,
              r,
              data.finals.map((f) => f.staffId),
              period.startDate,
              data.access.director,
            )
          : [],
        all = data.finals.map((f) => {
          const s = f.snapshot as unknown as KpiComputed,
            start = data.cycles.find((c) => c.id === f.cycleId)!.period
              .startDate,
            previous = history.find(
              (v) => v.staffId === f.staffId && v.startDate < start,
            ),
            previousScore = previous?.score ?? null;
          return {
            id: f.id,
            cycleId: f.cycleId,
            staffId: f.staffId,
            publishedAt: f.publishedAt,
            createdAt: f.createdAt,
            revision: f.revision,
            ...s,
            previousScore,
            change:
              previousScore === null || s.score === null
                ? null
                : kpiRound(s.score - previousScore),
          };
        }),
        eligible = all.filter((s) => s.eligible && s.score !== null),
        mean = (values: number[]) =>
          values.length
            ? kpiRound(values.reduce((n, v) => n + v, 0) / values.length)
            : null;
      const byType = [...new Set(eligible.map((s) => s.person.staffType))].map(
          (name) => {
            const rows = eligible.filter((s) => s.person.staffType === name);
            return {
              name,
              value: mean(rows.map((s) => s.score!))!,
              count: rows.length,
            };
          },
        ),
        bySubject = [
          ...new Map(
            eligible.flatMap((s) =>
              s.person.subjects.map((v) => [v.id, v] as const),
            ),
          ).values(),
        ]
          .map((subject) => {
            const rows = eligible.filter((s) =>
              s.person.subjects.some((v) => v.id === subject.id),
            );
            return {
              ...subject,
              value: mean(rows.map((s) => s.score!))!,
              count: rows.length,
            };
          })
          .sort((a, b) => b.value - a.value),
        groups = new Map<
          string,
          { name: string; color: string; points: number; max: number }
        >(),
        criteria = new Map<
          string,
          { name: string; groupName: string; percent: number; count: number }
        >();
      for (const s of eligible) {
        for (const g of s.groups) {
          const identity = g.key + ":" + g.name;
          const old = groups.get(identity) || {
            name: g.name,
            color: g.color,
            points: 0,
            max: 0,
          };
          old.points += g.points;
          old.max += g.max;
          groups.set(identity, old);
        }
        for (const m of s.measures.filter(
          (m) => m.applicable && !m.excluded && m.percent !== null,
        )) {
          const identity = m.key + ":" + m.name;
          const old = criteria.get(identity) || {
            name: m.name,
            groupName: m.groupName,
            percent: 0,
            count: 0,
          };
          old.percent += m.percent!;
          old.count++;
          criteria.set(identity, old);
        }
      }
      const groupAnalysis = [...groups]
          .filter(([, g]) => g.max > 0)
          .map(([key, g]) => ({
            key,
            name: g.name,
            color: g.color,
            value: kpiRound((g.points / g.max) * 100),
          }))
          .sort((a, b) => a.value - b.value),
        criterionAnalysis = [...criteria]
          .map(([key, g]) => ({
            key,
            name: g.name,
            groupName: g.groupName,
            value: kpiRound(g.percent / g.count),
            count: g.count,
          }))
          .sort((a, b) => a.value - b.value),
        policies = [
          ...new Map(data.cycles.map((c) => [c.policy.id, c.policy])).values(),
        ],
        legend = [
          ...new Map(
            data.cycles.flatMap((c) =>
              c.legend.map((g) => [g.key + ":" + g.name, g] as const),
            ),
          ).values(),
        ],
        advice = await tx.kpiPayrollAdvice.findMany({
          where: {
            schoolId: r.actor.schoolId,
            cycleId: {
              in: data.cycles
                .filter((c) => c.stage === "CLOSED")
                .map((c) => c.id),
            },
          },
          select: {
            id: true,
            cycleId: true,
            revision: true,
            status: true,
            items: true,
          },
          take: 500,
        });
      const summaries = data.cycles.map((c) => {
        const f = data.finals.filter((f) => f.cycleId === c.id),
          a = advice.find(
            (a) => a.cycleId === c.id && a.revision === c.revision,
          );
        return {
          ...c,
          approvedAt: f[0]?.createdAt ?? null,
          hasResults: !!f.length,
          advice: a ? { id: a.id, status: a.status } : null,
        };
      });
      let amount: string | null = null;
      if (data.access.director) {
        const recommended = eligible.filter((s) => s.bonusPercent > 0),
          saved = recommended.map(
            (s) =>
              (
                advice.find(
                  (a) => a.cycleId === s.cycleId && a.revision === s.revision,
                )?.items as unknown as
                  | { staffId: string; amount: string | null }[]
                  | undefined
              )?.find((v) => v.staffId === s.staffId)?.amount,
          );
        if (recommended.length && saved.every((v) => typeof v === "string"))
          amount = saved
            .reduce<Prisma.Decimal>((n, v) => n.add(v!), new Prisma.Decimal(0))
            .toFixed(2);
      }
      return {
        cycles: summaries,
        availableCycles: data.availableCycles.map(
          ({ legend, policy, ...c }) => ({
            ...c,
            policy: {
              id: policy.id,
              name: policy.name,
              staffTypes: policy.staffTypes,
            },
          }),
        ),
        policies,
        legend,
        period,
        items: all
          .slice((q.page - 1) * 25, q.page * 25)
          .map(({ measures, ...s }) => s),
        total: all.length,
        page: q.page,
        pages: Math.max(1, Math.ceil(all.length / 25)),
        access: data.access,
        summary: {
          evaluated: eligible.length,
          average: mean(eligible.map((s) => s.score!)),
          previousAverage: mean(
            eligible.flatMap((s) =>
              s.previousScore === null ? [] : [s.previousScore],
            ),
          ),
          highest: eligible.length
            ? Math.max(...eligible.map((s) => s.score!))
            : null,
          lowest: eligible.length
            ? Math.min(...eligible.map((s) => s.score!))
            : null,
          excellent: eligible.filter((s) => s.level === "EXCELLENT").length,
          low: eligible.filter((s) => s.level === "LOW").length,
          recommended: eligible.filter((s) => s.bonusPercent > 0).length,
        },
        analysis: {
          histogram: [0, 20, 40, 60, 75, 90].map((from, i, arr) => ({
            from,
            to: arr[i + 1] || 101,
            count: eligible.filter(
              (s) => s.score! >= from && s.score! < (arr[i + 1] || 101),
            ).length,
          })),
          levels: ["LOW", "SATISFACTORY", "GOOD", "EXCELLENT"].map((level) => ({
            level,
            count: eligible.filter((s) => s.level === level).length,
          })),
          byType,
          bySubject,
          groups: groupAnalysis,
          criteria: criterionAnalysis,
          lowest: groupAnalysis[0] || null,
          lowestCriterion: criterionAnalysis[0] || null,
        },
        payroll: {
          count: eligible.filter((s) => s.bonusPercent > 0).length,
          amount,
          currency: "UZS",
          excellent: eligible.filter(
            (s) => s.level === "EXCELLENT" && s.bonusPercent > 0,
          ).length,
          good: eligible.filter((s) => s.level === "GOOD" && s.bonusPercent > 0)
            .length,
          note:
            amount === null
              ? "Taxminiy summa uchun oylik stavkalarni kiriting."
              : "Kiritilgan oylik stavkalar asosidagi tavsiya. To‘lovni buxgalter alohida tasdiqlaydi.",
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
          cycle = await this.core.cycle(tx, r, row.cycleId),
          history = await this.history(
            tx,
            r,
            [row.staffId],
            cycle.term.startDate.toISOString().slice(0, 10),
            a.director,
          ),
          prior = history.find(
            (v) =>
              v.startDate < cycle.term.startDate.toISOString().slice(0, 10),
          ),
          recommendation = await tx.kpiPayrollAdvice.findFirst({
            where: {
              schoolId: r.actor.schoolId,
              cycleId: row.cycleId,
              revision: row.revision,
            },
            select: { status: true },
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
          history: history.slice(0, 5).reverse(),
          period: {
            id: cycle.term.id,
            name: cycle.term.name,
            yearName: cycle.term.academicYear.name,
            startDate: cycle.term.startDate.toISOString().slice(0, 10),
          },
          policy: {
            id: cycle.template.id,
            name: cycle.spec.name,
            revision: cycle.template.revision,
            settings: cycle.spec.settings,
          },
          previousScore: prior?.score ?? null,
          change:
            prior?.score === null ||
            prior?.score === undefined ||
            snapshot.score === null
              ? null
              : kpiRound(snapshot.score - prior.score),
          appealDeadline: row.publishedAt
            ? kpiDay(schoolClock(row.publishedAt).date, 5)
            : null,
          recommendationStatus: row.voidedAt
            ? "WITHDRAWN"
            : recommendation?.status || null,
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
        if (b.finalId) {
          if (b.format !== "PDF") throw new ForbiddenException();
          rows = [(await this.final(tx, r, b.finalId)).row];
        } else if (own) {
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
            finalId: b.finalId || null,
            termId: b.termId || null,
            staffType: b.staffType || null,
            subjectId: b.subjectId || null,
            level: b.level || null,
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
                ...(f.voidedAt
                  ? [
                      "QAYTA KO‘RIB CHIQILMOQDA · AMALDAGI YAKUN EMAS",
                      f.voidReason,
                    ]
                  : []),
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
  priced(finals: FinalEntity[], rates: D.KpiSalary[]) {
    const eligible = finals.filter(
        (f) => (f.snapshot as unknown as KpiComputed).bonusPercent > 0,
      ),
      map = new Map(
        rates.map((v) => [v.staffId, new Prisma.Decimal(v.monthlySalary)]),
      );
    if (map.size !== rates.length) fail("Xodim stavkasi takrorlangan.");
    if (rates.some((v) => !eligible.some((f) => f.staffId === v.staffId)))
      throw new NotFoundException();
    const items = eligible.map((f) => {
        const s = f.snapshot as unknown as KpiComputed,
          salary = map.get(f.staffId),
          amount =
            salary === undefined
              ? null
              : salary
                  .mul(s.bonusPercent)
                  .div(100)
                  .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
                  .toFixed(2);
        return {
          finalId: f.id,
          staffId: f.staffId,
          name: s.person.name,
          employeeNo: s.person.employeeNo,
          percent: s.bonusPercent,
          monthlySalary: salary?.toFixed(2) ?? null,
          amount,
        };
      }),
      missing = items.filter((v) => v.amount === null).length;
    return {
      items,
      missing,
      total:
        items.length && !missing
          ? items
              .reduce((n, v) => n.add(v.amount!), new Prisma.Decimal(0))
              .toFixed(2)
          : null,
    };
  }
  estimate(r: AuthRequest, b: D.KpiEstimateBody) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, b.cycleId);
        if (c.stage !== "CLOSED")
          fail("Taxminiy mukofot yopilgan sikl natijasidan hisoblanadi.");
        const finals = await tx.kpiFinal.findMany({
          where: {
            schoolId: r.actor.schoolId,
            cycleId: c.id,
            revision: c.revision,
            voidedAt: null,
          },
          take: 501,
        });
        if (finals.length > 500) fail("Sikl hajmi katta.", 413);
        const result = this.priced(finals, b.rates);
        await this.core.record(
          tx,
          r,
          "BONUS_ESTIMATED",
          c.id,
          {
            revision: c.revision,
            count: result.items.length,
            missing: result.missing,
            total: result.total,
          },
          "Oylik stavkalar asosida taxminiy KPI mukofoti hisoblandi",
        );
        return { cycleId: c.id, revision: c.revision, ...result };
      },
      "director",
    );
  }
  propose(r: AuthRequest, id: string, b: D.KpiAdviceBody) {
    return this.core.run(
      r,
      async (tx) => {
        const c = await this.core.cycle(tx, r, id);
        if (c.stage !== "CLOSED" || !c.publishedAt)
          fail("Avval yakuniy natijalarni e’lon qiling.");
        if (b.revision !== undefined && b.revision !== c.revision)
          fail("Natija qayta tasdiqlangan. Mukofotni qayta hisoblang.", 409);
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
          if (b.rates.length) {
            const saved = old.items as unknown as {
              staffId: string;
              monthlySalary?: string | null;
            }[];
            if (
              saved.length !== b.rates.length ||
              b.rates.some(
                (v) =>
                  saved.find((s) => s.staffId === v.staffId)?.monthlySalary !==
                  new Prisma.Decimal(v.monthlySalary).toFixed(2),
              )
            )
              fail(
                "Bu yakun uchun boshqa stavkali tavsiya allaqachon yuborilgan.",
                409,
              );
          }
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
          priced = this.priced(finals, b.rates),
          items = priced.items;
        if (b.rates.length && priced.missing)
          fail(
            "Barcha tavsiya qilingan xodimlarning oylik stavkasini kiriting.",
          );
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
          {
            cycleId: id,
            revision: c.revision,
            count: items.length,
            total: priced.total,
            hasRates: b.rates.length > 0,
          },
          b.reason,
        );
        return { id: row.id };
      },
      "director",
    );
  }
  async financeAccess(tx: CommunityTx, r: AuthRequest, write = false) {
    if (!["DIRECTOR", "ACCOUNTANT"].includes(r.actor.role) || !financeAreaAllowed(r, "payroll", write ? "approve" : "read"))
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
