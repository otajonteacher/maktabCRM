import { Injectable } from "@nestjs/common";
import { CommunityTx } from "./community-core";
import { KpiTemplateSpec } from "./kpi-studio-dto";
import {
  KpiComputed,
  KpiComputedMeasure,
  KpiAutoMeasure,
  KpiPerson,
  KpiEligibility,
  criteriaOf,
  kpiHash,
  kpiLevel,
  kpiRound,
} from "./kpi-studio-rules";
@Injectable()
export class KpiStudioCompute {
  async graph(tx: CommunityTx, sid: string, cycleId: string) {
    const [people, assignments, resolutions] = await Promise.all([
        tx.kpiParticipant.findMany({
          where: { schoolId: sid, cycleId },
          orderBy: { id: "asc" },
          take: 501,
        }),
        tx.kpiAssignment.findMany({
          where: { revokedAt: null, schoolId: sid, cycleId },
          take: 30001,
        }),
        tx.kpiResolution.findMany({
          where: { schoolId: sid, cycleId },
          take: 20001,
        }),
      ]),
      ratings = await tx.kpiRating.findMany({
        where: {
          schoolId: sid,
          assignmentId: { in: assignments.map((a) => a.id) },
        },
        take: 30001,
      }),
      users = await tx.user.findMany({
        where: {
          schoolId: sid,
          id: { in: [...new Set(assignments.map((a) => a.evaluatorId))] },
        },
        select: { id: true, name: true },
      });
    return { people, assignments, ratings, resolutions, users };
  }
  compute(
    spec: KpiTemplateSpec,
    p: Awaited<ReturnType<KpiStudioCompute["graph"]>>["people"][number],
    graph: Awaited<ReturnType<KpiStudioCompute["graph"]>>,
  ): KpiComputed {
    const person = p.person as unknown as KpiPerson,
      auto = p.automatic as unknown as KpiAutoMeasure[],
      measures: KpiComputedMeasure[] = criteriaOf(spec)
        .filter((c) => c.status === "ACTIVE" && c.weight > 0)
        .map((c) => {
          const applicable =
              (!c.homeroomOnly || !!person.homeroom.length) &&
              (c.source !== "POINTS" || !!person.homeroom.length) &&
              (!c.position || c.position === person.position) &&
              (!c.subjectIds.length ||
                person.subjects.some((s) => c.subjectIds.includes(s.id))),
            assignments = graph.assignments.filter(
              (a) => a.staffId === p.staffId && a.criterionKey === c.key,
            ),
            ratings = assignments.flatMap((a) => {
              const rating = graph.ratings.find((r) => r.assignmentId === a.id);
              return rating
                ? [
                    {
                      evaluatorId: a.evaluatorId,
                      name:
                        graph.users.find((u) => u.id === a.evaluatorId)?.name ||
                        "Baholovchi",
                      points: Number(rating.points),
                      percent: c.weight
                        ? kpiRound((Number(rating.points) / c.weight) * 100)
                        : 0,
                      comment: rating.comment,
                      version: rating.version,
                    },
                  ]
                : [];
            }),
            raw = auto.find((m) => m.key === c.key),
            sourceHash = kpiHash({
              automatic: raw || null,
              ratings,
              assignments: assignments.map((a) => a.id).sort(),
            }),
            resolution = graph.resolutions.find(
              (x) =>
                x.staffId === p.staffId &&
                x.criterionKey === c.key &&
                x.sourceHash === sourceHash,
            ),
            excluded = resolution?.mode === "EXCLUDE",
            manual =
              ratings.length && ratings.length === assignments.length
                ? kpiRound(
                    ratings.reduce((s, r) => s + r.percent, 0) / ratings.length,
                  )
                : null,
            range = ratings.length
              ? Math.max(...ratings.map((x) => x.percent)) -
                Math.min(...ratings.map((x) => x.percent))
              : 0,
            conflict = range > spec.settings.conflict && !resolution;
          let percent =
            c.type === "AUTO"
              ? (raw?.percent ?? null)
              : c.type === "MANUAL"
                ? manual
                : raw?.percent === null ||
                    raw?.percent === undefined ||
                    manual === null
                  ? null
                  : kpiRound(
                      (raw.percent * c.automaticShare) / 100 +
                        (manual * (100 - c.automaticShare)) / 100,
                    );
          if (resolution?.mode === "OVERRIDE")
            percent = Number(resolution.percent);
          if (resolution?.mode === "AVERAGE" && manual !== null)
            percent =
              c.type === "MIXED" &&
              raw?.percent !== null &&
              raw?.percent !== undefined
                ? kpiRound(
                    (raw.percent * c.automaticShare) / 100 +
                      (manual * (100 - c.automaticShare)) / 100,
                  )
                : manual;
          return {
            key: c.key,
            name: c.name,
            groupKey: c.groupKey,
            groupName: c.groupName,
            color: c.groupColor,
            weight: c.weight,
            type: c.type,
            source: c.source,
            method: c.method,
            target: c.target,
            zero: c.zero,
            value: raw?.value ?? null,
            percent,
            points:
              percent === null ? null : kpiRound((percent * c.weight) / 100),
            detail:
              raw?.detail ||
              (manual === null
                ? "Baholash kiritilmagan."
                : ratings.length + " baholovchi natijasining o‘rtachasi."),
            applicable,
            excluded,
            missing: applicable && !excluded && percent === null,
            conflict: applicable && !excluded && conflict,
            sourceHash,
            resolutionVersion:
              graph.resolutions.find(
                (x) => x.staffId === p.staffId && x.criterionKey === c.key,
              )?.version || 0,
            ratings,
            ...(resolution
              ? {
                  resolution: {
                    mode: resolution.mode,
                    reason: resolution.reason,
                  },
                }
              : {}),
            months: raw?.months || [],
          };
        }),
      used = measures.filter((m) => m.applicable && !m.excluded),
      max = used.reduce((s, m) => s + m.weight, 0),
      missing = used.filter((m) => m.missing).length,
      conflicts = used.filter((m) => m.conflict).length,
      eligibility = p.eligibility as unknown as KpiEligibility,
      eligible = !p.excluded && eligibility.state === "ELIGIBLE",
      complete = eligible && !!max && !missing && !conflicts,
      base = complete
        ? kpiRound((used.reduce((s, m) => s + (m.points || 0), 0) / max) * 100)
        : null,
      bonus = Math.min(Number(p.bonus), spec.settings.bonusCap),
      score = base === null ? null : kpiRound(Math.min(100, base + bonus)),
      level = score === null ? "NOT_EVALUATED" : kpiLevel(score, spec.settings),
      bonusPercent =
        level === "EXCELLENT"
          ? spec.settings.excellentBonus
          : level === "GOOD"
            ? spec.settings.goodBonus
            : level === "SATISFACTORY"
              ? spec.settings.satisfactoryBonus
              : 0;
    return {
      person,
      score,
      base,
      bonus,
      bonusReason: p.bonusReason,
      level,
      bonusPercent,
      complete,
      eligible,
      eligibility: p.excluded
        ? { ...eligibility, state: "EXCLUDED", reason: p.exclusionReason }
        : eligibility,
      missing,
      conflicts,
      max,
      groups: spec.groups.map((g) => ({
        key: g.key,
        name: g.name,
        color: g.color,
        points: kpiRound(
          used
            .filter((m) => m.groupKey === g.key)
            .reduce((s, m) => s + (m.points || 0), 0),
        ),
        max: kpiRound(
          used
            .filter((m) => m.groupKey === g.key)
            .reduce((s, m) => s + m.weight, 0),
        ),
      })),
      measures,
      calculatedAt: p.autoUpdatedAt?.toISOString() || new Date().toISOString(),
      rank: null,
    };
  }
}
