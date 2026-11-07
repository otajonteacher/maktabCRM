import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { ReportsService } from "./reports";
import { ReportQuery } from "./reports-dto";
import { CommunityTx, fail } from "./community-core";
import { dateOnly, schoolToday } from "./student-rules";
import { schoolClock } from "./school-clock";
import { KpiTemplateSpec, KpiCriterionSpec } from "./kpi-studio-dto";
import {
  KpiAutoMeasure,
  KpiEligibility,
  KpiPerson,
  kpiRound,
  criteriaOf,
  criterionPercent,
  kpiDay as nextDate,
} from "./kpi-studio-rules";
type Scope = {
  schoolId: string;
  term: { id: string; academicYearId: string; startDate: Date; endDate: Date };
  spec: KpiTemplateSpec;
};
type Lesson = {
  id: string | null;
  date: string;
  subjectId: string;
  topic: string | null;
  completedAt: Date | null;
  finalizedAt: Date | null;
  firstFinalizedAt: Date | null;
  participants: number;
};
type Learning = {
  studentId: string;
  subjectId: string;
  classId: string;
  grade: number;
  value: number;
};
const date = (d: Date) => d.toISOString().slice(0, 10);
function monthAfter(s: string, n: number) {
  const d = dateOnly(s),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(
    Math.min(
      day,
      new Date(
        Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
      ).getUTCDate(),
    ),
  );
  return date(d);
}
function days(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to; d = nextDate(d)) {
    const n = dateOnly(d).getUTCDay();
    if (n !== 0) out.push(d);
    if (out.length > 370) fail("KPI davri bir yildan uzun.", 413);
  }
  return out;
}
@Injectable()
export class KpiStudioSources {
  constructor(readonly reports: ReportsService) {}
  async eligibility(
    tx: CommunityTx,
    c: Scope,
    p: KpiPerson,
  ): Promise<KpiEligibility> {
    const start = date(c.term.startDate),
      end = date(c.term.endDate),
      today = schoolToday(),
      employment = await tx.staffProfile.findFirst({
        where: { schoolId: c.schoolId, id: p.id },
        select: { endDate: true },
      }),
      to = [
        end,
        today,
        ...(employment?.endDate ? [date(employment.endDate)] : []),
      ].sort()[0],
      probation = monthAfter(p.startDate, c.spec.settings.probationMonths),
      from = [start, p.startDate, probation].sort().at(-1)!,
      [closures, absences] = await Promise.all([
        tx.schoolClosure.findMany({
          where: {
            schoolId: c.schoolId,
            cancelledAt: null,
            startDate: { lte: dateOnly(end) },
            endDate: { gte: c.term.startDate },
          },
          select: { startDate: true, endDate: true },
        }),
        tx.teacherAbsence.findMany({
          where: {
            schoolId: c.schoolId,
            teacherId: p.id,
            status: "ACTIVE",
            startDate: { lte: dateOnly(end) },
            endDate: { gte: c.term.startDate },
          },
          select: { startDate: true, endDate: true, ordinals: true },
        }),
      ]);
    const expected = days(start, to).filter(
        (d) =>
          !closures.some((x) => date(x.startDate) <= d && date(x.endDate) >= d),
      ),
      worked = expected.filter(
        (d) =>
          d >= from &&
          !absences.some(
            (x) =>
              !x.ordinals.length &&
              date(x.startDate) <= d &&
              date(x.endDate) >= d,
          ),
      ),
      percent = expected.length
        ? kpiRound((worked.length / expected.length) * 100)
        : 0,
      state =
        probation > to
          ? "PROBATION"
          : percent < c.spec.settings.minimumWorkPercent
            ? "NOT_EVALUATED"
            : "ELIGIBLE";
    return {
      state,
      reason:
        state === "PROBATION"
          ? "Ish boshlaganidan keyingi " +
            c.spec.settings.probationMonths +
            " oy hisobga olinmaydi."
          : state === "NOT_EVALUATED"
            ? "Haqiqiy ishlangan kunlar " +
              c.spec.settings.minimumWorkPercent +
              "% dan kam."
            : "Ishlagan kunlarga nisbatan hisoblanadi.",
      expectedDays: expected.length,
      workedDays: worked.length,
      percent,
      from,
      to,
    };
  }
  async lessons(
    tx: CommunityTx,
    c: Scope,
    p: KpiPerson,
    from: string,
    to: string,
  ) {
    if (from > to) return [] as Lesson[];
    const q = new ReportQuery();
    q.teacherId = p.id;
    q.termId = c.term.id;
    const rows = await tx.$queryRaw<
      Lesson[]
    >(Prisma.sql`${this.reports.lessonSchoolCte(c.schoolId, q, { academic: true, academicExport: false, finance: false, financeExport: false, staffId: null }, { year: { id: c.term.academicYearId }, from, to })}
 SELECT l.id,l.date::text AS date,l."subjectId",l.topic,j."completedAt",s."finalizedAt",s."firstFinalizedAt",(SELECT count(*)::int FROM "JournalParticipant" p WHERE p."schoolId"=${c.schoolId} AND p."lessonId"=l.id) AS participants FROM lessons l LEFT JOIN "JournalCompletion" j ON j."lessonId"=l.id AND j."schoolId"=${c.schoolId} AND j."teacherId"=${p.id}::uuid LEFT JOIN "AttendanceSeal" s ON s."lessonId"=l.id AND s."schoolId"=${c.schoolId} WHERE NOT l.cancelled AND NOT EXISTS (SELECT 1 FROM "TeacherAbsence" a WHERE a."schoolId"=${c.schoolId} AND a."teacherId"=${p.id}::uuid AND a.status='ACTIVE' AND l.date BETWEEN a."startDate" AND a."endDate" AND cardinality(a.ordinals)=0) LIMIT 10001`);
    if (rows.length > 10000) fail("Dars qamrovi juda katta.", 413);
    return rows;
  }
  async learning(
    tx: CommunityTx,
    c: Scope,
    p: KpiPerson,
    from: string,
    to: string,
  ) {
    if (from > to)
      return {
        own: [] as Learning[],
        peers: [] as Learning[],
        prior: new Map<string, number>(),
      };
    const query = (own: boolean) =>
      tx.$queryRaw<Learning[]>(
        Prisma.sql`SELECT m."studentId",l."subjectId",p."classId",sc.grade,avg(m.score)::float AS value FROM "JournalMark" m JOIN "JournalLesson" l ON l.id=m."lessonId" AND l."schoolId"=m."schoolId" JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" AND p."studentId"=m."studentId" JOIN "SchoolClass" sc ON sc.id=p."classId" AND sc."schoolId"=p."schoolId" WHERE l."schoolId"=${c.schoolId} AND l."termId"=${c.term.id}::uuid AND l.date BETWEEN ${from}::date AND ${to}::date AND NOT l.cancelled AND m.status='SCORED' AND m.score IS NOT NULL ${own ? Prisma.sql`AND l."teacherId"=${p.id}::uuid` : Prisma.empty} GROUP BY m."studentId",l."subjectId",p."classId",sc.grade LIMIT 10001`,
      );
    const [own, peers, previous] = await Promise.all([
      query(true),
      query(false),
      tx.term.findFirst({
        where: { schoolId: c.schoolId, endDate: { lt: c.term.startDate } },
        select: { id: true },
        orderBy: { endDate: "desc" },
      }),
    ]);
    if (own.length > 10000 || peers.length > 10000)
      fail("O‘quv natijalari qamrovi chegaradan oshdi.", 413);
    const closed = previous
        ? await tx.journalTermState.findFirst({
            where: {
              schoolId: c.schoolId,
              termId: previous.id,
              closedAt: { not: null },
            },
            select: { results: true },
          })
        : null,
      prior = new Map<string, number>();
    for (const row of (closed?.results || []) as {
      studentId: string;
      subjectId: string;
      status: string;
      value: number | null;
    }[])
      if (row.status === "READY" && typeof row.value === "number")
        prior.set(row.studentId + ":" + row.subjectId, row.value);
    return { own, peers, prior };
  }
  async raw(
    tx: CommunityTx,
    c: Scope,
    p: KpiPerson,
    criterion: KpiCriterionSpec,
    from: string,
    to: string,
    lessons: Lesson[],
    learning: Awaited<ReturnType<KpiStudioSources["learning"]>>,
  ) {
    const subjects = criterion.subjectIds,
      rows = lessons.filter(
        (l) =>
          l.date >= from &&
          l.date <= to &&
          (!subjects.length || subjects.includes(l.subjectId)),
      ),
      own = learning.own.filter(
        (x) => !subjects.length || subjects.includes(x.subjectId),
      );
    const mean = (v: number[]) =>
      v.length ? kpiRound(v.reduce((s, n) => s + n, 0) / v.length) : null;
    if (criterion.source === "JOURNAL") {
      const due = rows.filter(
          (l) =>
            l.completedAt ||
            nextDate(nextDate(nextDate(l.date))) < schoolToday(),
        ),
        timely = due.filter(
          (l) =>
            l.topic?.trim() &&
            l.completedAt &&
            l.participants > 0 &&
            schoolClock(l.completedAt).date <=
              nextDate(nextDate(nextDate(l.date))),
        );
      return {
        value: due.length ? kpiRound((timely.length / due.length) * 100) : null,
        count: due.length,
        detail: `${timely.length}/${due.length} dars; mavzu va jurnal yakuni 3 kun ichida. Muddati kelmagan darslar kiritilmaydi.`,
      };
    }
    if (criterion.source === "ATTENDANCE") {
      const due = rows.filter((l) => l.finalizedAt || l.date < schoolToday()),
        timely = due.filter(
          (l) =>
            l.finalizedAt &&
            l.firstFinalizedAt &&
            l.participants > 0 &&
            schoolClock(l.firstFinalizedAt).date <= l.date,
        );
      return {
        value: due.length ? kpiRound((timely.length / due.length) * 100) : null,
        count: due.length,
        detail: `${timely.length}/${due.length} darsda davomat dars kuni yakunlangan.`,
      };
    }
    if (criterion.source === "LEARNING")
      return {
        value: mean(own.map((x) => x.value)),
        count: own.length,
        detail: `${own.length} o‘quvchi–fan juftligi, har biri bir xil ulush bilan.`,
      };
    if (criterion.source === "GROWTH" || criterion.source === "PEER_GROWTH") {
      const deltas = own.flatMap((x) => {
        const v = learning.prior.get(x.studentId + ":" + x.subjectId);
        return v === undefined ? [] : [x.value - v];
      });
      let value = mean(deltas),
        detail = `Bir xil o‘quvchi–fan bo‘yicha ${deltas.length} ta oldingi chorak bilan taqqoslash.`;
      if (criterion.source === "PEER_GROWTH") {
        const classes = new Set(own.map((x) => x.classId)),
          scope = new Set(own.map((x) => x.grade + ":" + x.subjectId)),
          parallel = learning.peers
            .filter(
              (x) =>
                !classes.has(x.classId) &&
                scope.has(x.grade + ":" + x.subjectId),
            )
            .flatMap((x) => {
              const v = learning.prior.get(x.studentId + ":" + x.subjectId);
              return v === undefined ? [] : [x.value - v];
            }),
          baseline = mean(parallel);
        value =
          value === null || baseline === null
            ? null
            : kpiRound(value - baseline);
        detail += ` Parallel sinflarda ${parallel.length} juftlik; ularning o‘sishi ${baseline ?? "—"} foiz punkt.`;
      }
      return { value, count: deltas.length, detail };
    }
    if (criterion.source === "POINTS") {
      const classes = await tx.schoolClass.findMany({
        where: {
          schoolId: c.schoolId,
          academicYearId: c.term.academicYearId,
          homeroomTeacherId: p.id,
        },
        select: { id: true },
      });
      const classIds = classes.map((x) => x.id);
      const population = await tx.classEnrollment.findMany({
        where: {
          schoolId: c.schoolId,
          classId: { in: classIds },
          startDate: { lte: dateOnly(to) },
          endDate: { gt: dateOnly(from) },
        },
        select: { studentId: true },
        distinct: ["studentId"],
        take: 5001,
      });
      if (population.length > 5000) fail("Sinf qamrovi katta.", 413);
      const events = await tx.studentPoint.findMany({
        where: {
          schoolId: c.schoolId,
          classId: { in: classIds },
          termId: c.term.id,
          status: { in: ["APPROVED", "REVIEW"] },
          voidedAt: null,
          eventDate: { gte: dateOnly(from), lte: dateOnly(to) },
        },
        select: { kind: true, points: true },
        take: 10001,
      });
      if (events.length > 10000) fail("Ballar hajmi katta.", 413);
      const penalty = events
          .filter((x) => x.kind === "PENALTY")
          .reduce((n, x) => n + x.points, 0),
        reward = events
          .filter((x) => x.kind === "REWARD")
          .reduce((n, x) => n + x.points, 0),
        count = population.length;
      return {
        value: count ? kpiRound((reward - penalty) / count) : null,
        count,
        detail: `Sinf intizomi: ${count} o‘quvchi; rag‘bat ${reward}, jarima ${penalty}; bir o‘quvchiga sof ${(count ? (reward - penalty) / count : 0).toFixed(2)} ball. Faqat sinf rahbariga, ko‘pi bilan 5 ball. Xodimning shaxsiy ballari olinmaydi.`,
      };
    }
    if (criterion.source === "SUBSTITUTIONS") {
      const [completed, confirmed] = await Promise.all([
        tx.lessonSubstitution.count({
          where: {
            schoolId: c.schoolId,
            teacherId: p.id,
            targetDate: { gte: dateOnly(from), lte: dateOnly(to) },
            status: "COMPLETED",
          },
        }),
        tx.lessonSubstitution.count({
          where: {
            schoolId: c.schoolId,
            teacherId: p.id,
            targetDate: { gte: dateOnly(from), lte: dateOnly(to) },
            status: { in: ["CONFIRMED", "COMPLETED"] },
          },
        }),
      ]);
      return {
        value: confirmed ? kpiRound((completed / confirmed) * 100) : null,
        count: confirmed,
        detail: `${completed}/${confirmed} tasdiqlangan zamena o‘tkazilgan.`,
      };
    }
    if (criterion.source === "EXAM") {
      const [summary] = await tx.$queryRaw<
        { n: number; value: number | null }[]
      >(
        Prisma.sql`SELECT count(*)::int AS n,avg((row->>'percent')::numeric)::float AS value FROM "Exam" e JOIN LATERAL (SELECT d.snapshot FROM "ExamDecision" d WHERE d."schoolId"=e."schoolId" AND d."examId"=e.id AND d.kind='PUBLISHED' ORDER BY d.revision DESC LIMIT 1) pub ON true CROSS JOIN LATERAL jsonb_array_elements(pub.snapshot) row JOIN "ExamParticipant" ep ON ep."examId"=e.id AND ep."schoolId"=e."schoolId" AND ep."studentId"=(row->>'studentId')::uuid JOIN "ExamScope" es ON es.id=ep."scopeId" AND es."schoolId"=ep."schoolId" WHERE e."schoolId"=${c.schoolId} AND e."termId"=${c.term.id}::uuid AND es."teacherId"=${p.id}::uuid AND e.status='PUBLISHED' AND row->>'state'='GRADED' AND jsonb_typeof(row->'percent')='number' AND (e."startsAt" AT TIME ZONE 'Asia/Tashkent')::date BETWEEN ${from}::date AND ${to}::date ${subjects.length ? Prisma.sql`AND e."subjectId" IN (${Prisma.join(subjects.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty}`,
      );
      return {
        value: summary.value === null ? null : kpiRound(summary.value),
        count: summary.n,
        detail: `E’lon qilingan imtihon qaroridagi ${summary.n} o‘quvchining tasdiqlangan natijasi.`,
      };
    }
    return { value: null, count: 0, detail: "Bu manba hali ulanmagan." };
  }
  async calculate(tx: CommunityTx, c: Scope, p: KpiPerson) {
    const eligibility = await this.eligibility(tx, c, p),
      from = eligibility.from,
      to = eligibility.to,
      active = criteriaOf(c.spec).filter(
        (x) => x.status === "ACTIVE" && x.type !== "MANUAL",
      );
    if (from > to)
      return {
        eligibility,
        automatic: active.map((x) => ({
          key: x.key,
          value: null,
          percent: null,
          points: null,
          detail: eligibility.reason,
          count: 0,
          months: [],
        })) as KpiAutoMeasure[],
      };
    const [lessons, learning] = await Promise.all([
        active.some((x) => ["JOURNAL", "ATTENDANCE"].includes(x.source))
          ? this.lessons(tx, c, p, from, to)
          : Promise.resolve([] as Lesson[]),
        active.some((x) =>
          ["LEARNING", "GROWTH", "PEER_GROWTH"].includes(x.source),
        )
          ? this.learning(tx, c, p, from, to)
          : Promise.resolve({
              own: [] as Learning[],
              peers: [] as Learning[],
              prior: new Map<string, number>(),
            }),
      ]),
      automatic: KpiAutoMeasure[] = [];
    for (const criterion of active) {
      const raw = await this.raw(
          tx,
          c,
          p,
          criterion,
          from,
          to,
          lessons,
          learning,
        ),
        months: KpiAutoMeasure["months"] = [];
      for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
        const start = m + "-01" > from ? m + "-01" : from,
          last = date(
            new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 0)),
          ),
          end = last < to ? last : to;
        const monthLearning = ["LEARNING", "GROWTH", "PEER_GROWTH"].includes(
            criterion.source,
          )
            ? await this.learning(tx, c, p, start, end)
            : learning,
          v = await this.raw(
            tx,
            c,
            p,
            criterion,
            start,
            end,
            lessons,
            monthLearning,
          );
        months.push({ month: m, ...v });
        const n = dateOnly(m + "-01");
        n.setUTCMonth(n.getUTCMonth() + 1);
        m = date(n).slice(0, 7);
        if (months.length > 12) fail("Davr juda uzun.", 413);
      }
      const percent =
        raw.value === null ? null : criterionPercent(criterion, raw.value);
      automatic.push({
        key: criterion.key,
        ...raw,
        percent,
        points:
          percent === null
            ? null
            : kpiRound((percent * criterion.weight) / 100),
        months,
      });
    }
    return { eligibility, automatic };
  }
}
