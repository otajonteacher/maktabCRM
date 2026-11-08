import { Prisma } from "@prisma/client";
import type { AttendanceService } from "./attendance";
import type { ReportsService } from "./reports";
import type {
  StudioBuild,
  StudioPanel,
  StudioRow,
} from "./report-studio-types";
import {
  cap,
  chart,
  cols,
  filtered,
  grouped,
  ids,
  metric,
  palette,
  pct,
  sum,
  table,
} from "./report-studio-utils";
import { schoolClock } from "./school-clock";
import { ForbiddenException } from "@nestjs/common";
import { DisciplineQuery } from "./discipline-dto";
import type { DisciplineSuggestions } from "./discipline-suggestions";

export async function attendanceReport(
  core: ReportsService,
  attendance: AttendanceService,
  b: StudioBuild,
  suggestions: DisciplineSuggestions,
) {
  const { tx, r, q, a, c } = b,
    sid = r.actor.schoolId,
    clock = schoolClock();
  const people = await core.population(tx, r, q, a, c);
  cap(people);
  const byId = new Map(people.map((p) => [p.id, p]));
  const base = await core.attendance(tx, r, q, a, c, true);
  const rows: StudioRow[] = base.tables[0].rows.map((p) => ({
    ...p,
    classCode: byId.get(String(p.id))?.classCode ?? "—",
  }));
  const classRows: StudioRow[] = [...grouped(rows, "classCode")].map(
    ([classCode, ps]) => {
      const present = sum(ps, "present"),
        late = sum(ps, "late"),
        absent = sum(ps, "absent"),
        excused = sum(ps, "excused"),
        duty = sum(ps, "duty"),
        unknown = sum(ps, "unknown");
      return {
        classCode,
        id: people.find((p) => p.classCode === classCode)?.classId ?? "",
        present,
        late,
        absent,
        excused,
        unknown,
        rate: pct(present + late, present + late + absent + excused - duty),
      };
    },
  );
  let panels: StudioPanel[] = [],
    metrics = base.metrics
      .slice(0, 4)
      .map((m, i) =>
        metric(
          ["rate", "absent", "excused", "late"][i],
          m.label,
          m.value,
          m.kind,
          i === 0 ? "green" : i === 1 ? "red" : i === 3 ? "amber" : undefined,
          m.note,
        ),
      );
  const pupilColumns = cols([
    ["name", "O‘quvchi"],
    ["classCode", "Sinf"],
    ["rate", "Davomat", "progress"],
    ["absent", "Sababsiz", "number"],
    ["excused", "Sababli", "number"],
    ["late", "Kechikish", "number"],
    ["unknown", "Belgilanmagan", "number"],
  ]);
  if (q.tab === "today") {
    const date = c.asOf,
      data = (await attendance.dayData(tx, r, date))
        .map((d) => ({ ...d, rows: d.rows.filter((p) => byId.has(p.id)) }))
        .filter((d) => d.rows.length);
    const daily = attendance.dailyPupils(data, date),
      summary = attendance.dailySummary(data, date);
    const cls = await tx.schoolClass.findMany({
      where: {
        schoolId: sid,
        id: {
          in: c.classes
            .filter((x) => !q.classId || x.id === q.classId)
            .map((x) => x.id),
        },
      },
      select: {
        id: true,
        code: true,
        homeroomTeacher: { select: { lastName: true, firstName: true } },
      },
      orderBy: { code: "asc" },
      take: 1001,
    });
    cap(cls, 1000);
    const byClass: StudioRow[] = cls.map((cl) => {
      const pupils = attendance.dailyPupils(data, date, cl.id),
        s = attendance.dailySummary(data, date, cl.id);
      return {
        id: cl.id,
        classCode: cl.code,
        teacher: cl.homeroomTeacher
          ? [cl.homeroomTeacher.lastName, cl.homeroomTeacher.firstName].join(
              " ",
            )
          : "—",
        present: pupils.filter((x) => x.status === "PRESENT").length,
        late: pupils.filter((x) => x.status === "LATE").length,
        absent: s.absent,
        excused: s.excused,
        unknown: pupils.filter((x) => x.status === "UNKNOWN").length,
        total: s.total,
        rate: s.rate,
      };
    });
    const missing = byClass.filter((cl) => Number(cl.unknown) > 0);
    metrics = [
      metric("rate", "Bugungi davomat", summary.rate, "percent", "green"),
      metric(
        "absent",
        "Kelmadi",
        summary.absent + summary.excused,
        "number",
        "red",
        `Sababli ${summary.excused} · sababsiz ${summary.absent}`,
      ),
      metric(
        "late",
        "Kechikdi",
        daily.filter((x) => x.status === "LATE").length,
        "number",
        "amber",
      ),
      metric(
        "unmarked",
        "Belgilanmagan sinf",
        missing.length,
        "number",
        "red",
        missing.map((cl) => cl.classCode).join(", ") ||
          "Boshlangan darslar bo‘yicha",
      ),
    ];
    panels = [
      chart(
        "today",
        "Sinflar bo‘yicha bugungi holat",
        "stacked",
        byClass
          .filter((x) => Number(x.total) > 0)
          .map((cl) => ({
            name: String(cl.classCode),
            id: String(cl.id),
            value: cl.rate as number | null,
            values: {
              present: Number(cl.present),
              excused: Number(cl.excused),
              absent: Number(cl.absent),
              late: Number(cl.late),
              unknown: Number(cl.unknown),
            },
          })),
        "main",
        {
          series: [
            { key: "present", label: "Keldi", color: palette[1] },
            { key: "excused", label: "Sababli", color: palette[5] },
            { key: "absent", label: "Sababsiz", color: palette[3] },
            { key: "late", label: "Kechikdi", color: palette[2] },
            { key: "unknown", label: "Belgilanmagan", color: "#dce3ef" },
          ],
        },
      ),
      table(
        "unmarked",
        "Davomat belgilanmagan",
        cols([
          ["classCode", "Sinf"],
          ["teacher", "Sinf rahbari"],
          ["unknown", "Belgilanmagan", "number"],
        ]),
        missing,
        "side",
      ),
      table(
        "daily-pupils",
        date + " · o‘quvchilar",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["status", "Holat", "badge"],
        ]),
        daily.map((p) => ({
          id: p.id,
          name: byId.get(p.id)?.name ?? "—",
          classCode: byId.get(p.id)?.classCode ?? "—",
          status: (
            {
              PRESENT: "Keldi",
              LATE: "Kechikdi",
              ABSENT: "Sababsiz",
              EXCUSED: "Sababli",
              UNKNOWN: "Belgilanmagan",
            } as Record<string, string>
          )[p.status],
        })),
        "full",
      ),
    ];
  } else if (q.tab === "classes") {
    const rates = classRows
      .filter((x) => x.rate !== null)
      .sort((x, y) => Number(y.rate) - Number(x.rate));
    metrics = [
      metrics[0],
      metric(
        "best",
        "Eng yuqori",
        rates[0] ? rates[0].classCode + " · " + rates[0].rate + "%" : null,
        undefined,
        "blue",
      ),
      metric(
        "worst",
        "Eng past",
        rates.at(-1)
          ? rates.at(-1)!.classCode + " · " + rates.at(-1)!.rate + "%"
          : null,
        undefined,
        "red",
      ),
      metric(
        "unknown",
        "Belgilanmagan",
        sum(rows, "unknown"),
        "number",
        "amber",
      ),
    ];
    const weeks = await tx.$queryRaw<
      { name: string; present: number; known: number }[]
    >(
      Prisma.sql`${core.lessonCte(r, q, a, c)} SELECT to_char(date_trunc('week',l.date),'DD.MM') AS name,count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE'))::int AS present,count(*) FILTER(WHERE p.attendance IN('PRESENT','LATE','ABSENT','EXCUSED') AND NOT(p.attendance='EXCUSED' AND EXISTS(SELECT 1 FROM "StudentExcuse" e WHERE e."schoolId"=${sid} AND e."studentId"=p."studentId" AND e.reason='COMPETITION' AND e.status IN('APPROVED','ENDED') AND e."cancelledAt" IS NULL AND e."startDate"<=l.date AND e."endDate">=l.date AND (e."endedOn" IS NULL OR e."endedOn">l.date OR e."endedOn"=l.date AND e."endedOrdinal">l.ordinal) AND (cardinality(e.ordinals)=0 OR l.ordinal=ANY(e.ordinals)))))::int AS known FROM lessons l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${sid} WHERE NOT l.cancelled AND l.date<=${clock.date}::date AND p."studentId" IN (${ids(people.map((p) => p.id))}) AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" s WHERE s."schoolId"=${sid} AND s."lessonId"=l.id AND s."finalizedAt" IS NULL) GROUP BY date_trunc('week',l.date) ORDER BY date_trunc('week',l.date)`,
    );
    panels = [
      chart(
        "classes",
        "Sinflar bo‘yicha davomat",
        "columns",
        classRows.map((cl) => ({
          name: String(cl.classCode),
          id: String(cl.id),
          value: cl.rate as number | null,
        })),
        "half",
      ),
      chart(
        "weekly",
        "Hafta bo‘yicha dinamika",
        "line",
        weeks.map((w) => ({ name: w.name, value: pct(w.present, w.known) })),
        "half",
      ),
      table(
        "classes-list",
        "Sinflar davomati",
        cols([
          ["classCode", "Sinf"],
          ["rate", "Davomat", "progress"],
          ["present", "Keldi", "number"],
          ["late", "Kechikdi", "number"],
          ["absent", "Sababsiz", "number"],
          ["excused", "Sababli", "number"],
          ["unknown", "Belgilanmagan", "number"],
        ]),
        classRows,
        "full",
      ),
    ];
  } else if (q.tab === "problems") {
    const days = await tx.$queryRaw<
      { id: string; date: string; absent: boolean }[]
    >(
      Prisma.sql`${core.lessonCte(r, q, a, c)} SELECT p."studentId" AS id,l.date::text AS date,bool_and(p.attendance='ABSENT') AS absent FROM lessons l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${sid} WHERE NOT l.cancelled AND l.date<=${clock.date}::date AND p."studentId" IN (${ids(people.map((p) => p.id))}) AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" s WHERE s."schoolId"=${sid} AND s."lessonId"=l.id AND s."finalizedAt" IS NULL) GROUP BY p."studentId",l.date ORDER BY p."studentId",l.date DESC LIMIT 100001`,
    );
    cap(days, 100000);
    const notices = await tx.attendanceNotice.findMany({
      where: {
        schoolId: sid,
        studentId: { in: people.map((p) => p.id) },
        profileKind: "GUARDIAN",
        date: { gte: new Date(c.from), lte: new Date(c.to) },
      },
      select: { studentId: true, smsState: true, userId: true },
      take: 10001,
    });
    cap(notices);
    const problems: StudioRow[] = rows
      .map((row): StudioRow => {
        let streak = 0;
        for (const d of days.filter((d) => d.id === row.id)) {
          if (!d.absent) break;
          streak++;
        }
        const sent = notices.some(
          (n) =>
            n.studentId === row.id &&
            (["ACCEPTED", "DELIVERED"].includes(n.smsState ?? "") ||
              !!n.userId),
        );
        return {
          ...row,
          streak,
          message: sent ? "Yuborildi" : "Yuborilmagan",
          action: "Davomatni ko‘rish",
        };
      })
      .filter(
        (row) =>
          Number(row.streak) >= 2 ||
          Number(row.absent) >= 3 ||
          Number(row.late) >= 3,
      );
    let proposals: number | null = null;
    const term = q.termId
      ? c.terms.find((t) => t.id === q.termId)
      : c.terms.find(
          (t) =>
            t.startDate <= new Date(c.asOf) && t.endDate >= new Date(c.asOf),
        );
    if (term)
      try {
        const items = await suggestions.rows(
          tx,
          r,
          Object.assign(new DisciplineQuery(), {
            termId: term.id,
            kind: "PENALTY",
            ...(q.classId ? { classId: q.classId } : {}),
          }),
        );
        proposals = items.items.filter(
          (item) =>
            problems.some((p) => p.id === item.studentId) &&
            item.date >= c.from &&
            item.date <= c.to,
        ).length;
      } catch (e) {
        if (!(e instanceof ForbiddenException)) throw e;
      }
    metrics = [
      metric("problems", "Muammoli o‘quvchi", problems.length),
      metric(
        "streak",
        "Ketma-ket 3+ kun",
        problems.filter((p) => Number(p.streak) >= 3).length,
        "number",
        "red",
      ),
      metric(
        "not-sent",
        "Xabar yuborilmagan",
        problems.filter((p) => p.message === "Yuborilmagan").length,
        "number",
        "amber",
      ),
      metric("proposals", "Jarima taklifi", proposals, "number", "blue"),
    ];
    panels = [
      table(
        "problems",
        "Muammoli davomat",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["streak", "Ketma-ket kun", "number"],
          ["absent", "Sababsiz dars", "number"],
          ["late", "Kechikish", "number"],
          ["message", "Xabar", "badge"],
        ]),
        filtered(problems, q.search),
      ),
      chart(
        "absence-days",
        "Sababsiz qoldirish dinamikasi",
        "columns",
        [
          ...grouped(
            days.filter((d) => d.absent).map((d) => ({ ...d })),
            "date",
          ),
        ].map(([name, ps]) => ({ name, value: ps.length })),
      ),
    ];
  } else {
    const bins = [
      { name: "100%", match: (x: number) => x === 100 },
      { name: "95–99%", match: (x: number) => x >= 95 && x < 100 },
      { name: "90–94%", match: (x: number) => x >= 90 && x < 95 },
      { name: "90% dan past", match: (x: number) => x < 90 },
    ];
    metrics = [
      metric(
        "perfect",
        "100% davomatli",
        rows.filter((p) => p.rate === 100).length,
        "number",
        "green",
      ),
      metric(
        "above90",
        "90–99%",
        rows.filter(
          (p) =>
            p.rate !== null && Number(p.rate) >= 90 && Number(p.rate) < 100,
        ).length,
      ),
      metric(
        "below90",
        "90% dan past",
        rows.filter((p) => p.rate !== null && Number(p.rate) < 90).length,
        "number",
        "red",
      ),
      metric("late", "Kechikish", sum(rows, "late"), "number", "amber"),
    ];
    panels = [
      table(
        "students",
        "O‘quvchilar davomati",
        pupilColumns,
        filtered(rows, q.search),
      ),
      chart(
        "distribution",
        "Taqsimot",
        "donut",
        bins.map((bin, i) => ({
          name: bin.name,
          value: rows.filter(
            (p) => p.rate !== null && bin.match(Number(p.rate)),
          ).length,
          color: [palette[1], palette[0], palette[2], palette[3]][i],
        })),
      ),
    ];
  }
  return {
    metrics,
    panels,
    notes: [
      "Bugungi holat Davomat bo‘limining birinchi boshlangan dars bo‘yicha kunlik qoidasi bilan olinadi.",
      "Davriy foizlar jurnalning belgilangan dars-o‘quvchi yozuvlaridan olinadi. Belgilanmagan va maktab topshirig‘idagi yozuvlar maxrajga kirmaydi.",
      "Ketma-ket qoldirish — o‘quvchining oxirgi rejalashtirilgan va belgilangan o‘quv kunlari. Xabar va jarima taklifi vakolatli manba bo‘limida bajariladi.",
    ],
  };
}
