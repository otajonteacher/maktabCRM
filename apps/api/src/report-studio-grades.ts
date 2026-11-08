import { Prisma } from "@prisma/client";
import type { ReportsService } from "./reports";
import type {
  StudioBuild,
  StudioPanel,
  StudioRow,
} from "./report-studio-types";
import { studentRanking } from "./director-ranking";
import { chooseLeaders, rankingAverage } from "./director-ranking-rules";
import type { ExamResultRow } from "./exams";
import {
  cap,
  chart,
  cols,
  filtered,
  grouped,
  ids,
  iso,
  mean,
  metric,
  months,
  monthName,
  palette,
  pct,
  table,
} from "./report-studio-utils";

const score = (r: StudioRow): number | null =>
  r.finalState === "Yakunlangan"
    ? r.final === null
      ? null
      : Number(r.final)
    : r.readiness === "Yetarli" && r.average !== null
      ? Number(r.average)
      : null;
export async function gradeReport(core: ReportsService, b: StudioBuild) {
  const { tx, r, q, a, c } = b,
    sid = r.actor.schoolId;
  const people = await core.population(tx, r, q, a, c);
  cap(people);
  const selected = q.studentId
    ? people.filter((p) => p.id === q.studentId)
    : people;
  const ownScope =
    q.tab === "card" && selected[0]
      ? { ...a, studentIds: [selected[0].id] }
      : a;
  const source = await core.grades(tx, r, q, ownScope, c, true),
    rows = source.tables[0].rows as StudioRow[];
  const attendance = await core.attendance(tx, r, q, a, c, true),
    att = new Map(attendance.tables[0].rows.map((p) => [String(p.id), p]));
  const points = await tx.$queryRaw<
    { id: string; penalty: number; reward: number }[]
  >(
    Prisma.sql`SELECT p."studentId" AS id,COALESCE(sum(p.points) FILTER(WHERE p.kind='PENALTY'),0)::int AS penalty,COALESCE(sum(p.points) FILTER(WHERE p.kind='REWARD'),0)::int AS reward FROM "StudentPoint" p LEFT JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."studentId" IN (${ids(people.map((p) => p.id))}) AND p."voidedAt" IS NULL AND p.status IN('APPROVED','REVIEW') AND COALESCE(p."eventDate",l.date) BETWEEN ${c.from}::date AND ${c.to}::date AND (l.id IS NULL OR NOT l.cancelled) GROUP BY p."studentId"`,
  );
  const pupilRows: StudioRow[] = people.map((p) => {
    const grades = rows.filter((g) => g.studentId === p.id),
      values = grades.map(score).filter((v): v is number => v !== null),
      at = att.get(p.id),
      point = points.find((x) => x.id === p.id);
    return {
      id: p.id,
      name: p.name,
      studentNo: p.studentNo,
      classCode: p.classCode,
      classId: p.classId,
      average: rankingAverage(values),
      count: grades.reduce((n, g) => n + Number(g.count), 0),
      attendance: at?.rate ?? null,
      penalty: point?.penalty ?? 0,
      reward: point?.reward ?? 0,
    };
  });
  const average = mean(pupilRows.map((p) => p.average as number | null));
  let metrics = [
    metric("average", "Maktab o‘rtachasi", average, "percent", "green"),
    metric(
      "ready",
      "Natijasi mavjud",
      pupilRows.filter((p) => p.average !== null).length,
    ),
    metric(
      "low",
      "55% dan past",
      pupilRows.filter((p) => p.average !== null && Number(p.average) < 55)
        .length,
      "number",
      "amber",
    ),
    metric(
      "missing",
      "Natija yetarli emas",
      pupilRows.filter((p) => p.average === null).length,
      "number",
      "red",
    ),
  ];
  let panels: StudioPanel[] = [];
  if (q.tab === "ledger") {
    const yearContext = {
        ...c,
        from: iso(c.year.startDate),
        to: iso(c.year.endDate),
      },
      yearQuery = {
        ...q,
        termId: undefined,
        from: yearContext.from,
        to: yearContext.to,
      };
    const all = (await core.grades(tx, r, yearQuery, a, yearContext, true))
      .tables[0].rows as StudioRow[];
    const terms = c.terms;
    const ledger: StudioRow[] = [];
    for (const [key, values] of grouped(
      all.map((g) => ({ ...g, pair: String(g.studentId) + ":" + g.subjectId })),
      "pair",
    )) {
      const first = values[0],
        row: StudioRow = {
          id: key,
          studentId: first.studentId,
          name: first.name,
          classCode: first.classCode,
          subject: first.subject,
          subjectId: first.subjectId,
          annual: values.find((v) => v.annual !== null)?.annual ?? null,
          exam: null,
          final: null,
        };
      for (const [i, t] of terms.entries()) {
        const g = values.find((v) => v.termId === t.id);
        row["t" + i] =
          g?.finalState === "Yakunlangan" ? g.final : g ? score(g) : null;
        row["t" + i + "State"] =
          g?.finalState === "Yakunlangan"
            ? "Yopilgan"
            : iso(t.startDate) > c.asOf
              ? "Kutilmoqda"
              : "Ochiq";
      }
      ledger.push(row);
    }
    const exams = await publishedResults(
      b,
      selected.map((p) => p.id),
    );
    for (const row of ledger) {
      const last = exams
        .filter(
          (e) => e.studentId === row.studentId && e.subjectId === row.subjectId,
        )
        .at(-1);
      row.exam = last?.percent ?? null;
    }
    panels = [
      table(
        "ledger",
        "Qaydnoma",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["subject", "Fan"],
          ...terms.map(
            (t, i) =>
              ["t" + i, t.name, "percent"] as [string, string, "percent"],
          ),
          ["annual", "Yillik", "percent"],
          ["exam", "Imtihon", "percent"],
          ["final", "Yakuniy", "percent"],
        ]),
        filtered(
          ledger.filter((p) => !q.studentId || p.studentId === q.studentId),
          q.search,
        ),
        "main",
      ),
      chart(
        "term-dynamics",
        "Sinf o‘rtachasi",
        "line",
        terms.map((t, i) => ({
          name: t.name,
          value: mean(ledger.map((row) => row["t" + i] as number | null)),
        })),
        "side",
      ),
    ];
  } else if (q.tab === "exams") {
    const exams = await publishedResults(
      b,
      people.map((p) => p.id),
    );
    const completed = exams.filter((p) => p.percent !== null),
      examMean = mean(completed.map((p) => Number(p.percent)));
    const perClass: StudioRow[] = [...grouped(exams, "classCode")].map(
      ([classCode, ps]) => ({
        classCode,
        teacher: [...new Set(ps.map((p) => p.teacher))].join(", "),
        participants: ps.length,
        average: mean(ps.map((p) => p.percent as number | null)),
        highest: ps.some((p) => p.percent !== null)
          ? Math.max(
              ...ps
                .filter((p) => p.percent !== null)
                .map((p) => Number(p.percent)),
            )
          : null,
        lowest: ps.some((p) => p.percent !== null)
          ? Math.min(
              ...ps
                .filter((p) => p.percent !== null)
                .map((p) => Number(p.percent)),
            )
          : null,
      }),
    );
    metrics = [
      metric(
        "participation",
        "Natijasi chiqarilgan",
        pct(completed.length, exams.length),
        "percent",
        "blue",
        completed.length + " / " + exams.length,
      ),
      metric("average", "O‘rtacha ball", examMean, "percent", "green"),
      metric(
        "excellent",
        "85% va yuqori",
        completed.filter((p) => Number(p.percent) >= 85).length,
        "number",
        "green",
      ),
      metric("exams", "Imtihonlar", new Set(exams.map((e) => e.examId)).size),
    ];
    const ranges = [
      [0, 40],
      [41, 55],
      [56, 70],
      [71, 85],
      [86, 100],
    ];
    panels = [
      chart(
        "distribution",
        "Ball taqsimoti",
        "columns",
        ranges.map(([min, max], i) => ({
          name: min + "–" + max,
          value: completed.filter(
            (p) => Number(p.percent) >= min && Number(p.percent) <= max,
          ).length,
          color: [palette[3], "#f2a04f", palette[2], palette[1], "#126542"][i],
        })),
        "half",
      ),
      table(
        "classes",
        "Sinflar bo‘yicha",
        cols([
          ["classCode", "Sinf"],
          ["teacher", "O‘qituvchi"],
          ["participants", "O‘quvchi", "number"],
          ["average", "O‘rtacha", "progress"],
          ["highest", "Eng yuqori", "percent"],
          ["lowest", "Eng past", "percent"],
        ]),
        perClass,
        "half",
      ),
      table(
        "exam-pupils",
        "Nashr qilingan imtihon natijalari",
        cols([
          ["exam", "Imtihon"],
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["subject", "Fan"],
          ["teacher", "O‘qituvchi"],
          ["percent", "Natija", "percent"],
          ["state", "Holat", "badge"],
        ]),
        filtered(exams, q.search),
        "full",
      ),
    ];
  } else if (q.tab === "ranking") {
    const classes = await tx.schoolClass.findMany({
      where: { schoolId: sid, id: { in: c.classes.map((cl) => cl.id) } },
      select: { id: true, grade: true },
      take: 1001,
    });
    let ranking: StudioRow[];
    const active = await tx.academicYear.findFirst({
      where: { schoolId: sid, status: "ACTIVE" },
      select: { id: true },
      orderBy: { startDate: "desc" },
    });
    if (
      !a.classIds &&
      !a.staffId &&
      !q.classId &&
      !q.subjectId &&
      !q.groupId &&
      !q.teacherId &&
      active?.id === c.year.id
    ) {
      const d = await studentRanking(tx, r, {
        termId: q.termId,
        grade: q.grade,
      });
      ranking = d.items.map((p) => ({
        ...p,
        average: p.score,
        id: people.find((x) => x.studentNo === p.studentNo)?.id ?? p.studentNo,
      }));
    } else
      ranking = chooseLeaders(
        pupilRows
          .filter((p) => p.average !== null)
          .map((p) => ({
            studentNo: String(p.studentNo),
            name: String(p.name),
            classCode: String(p.classCode),
            grade: classes.find((cl) => cl.id === p.classId)?.grade ?? 0,
            score: Number(p.average),
            count: Number(p.count),
            attendance: p.attendance as number | null,
            penalty: Number(p.penalty),
          })),
      ).map((p) => ({
        ...p,
        id: people.find((x) => x.studentNo === p.studentNo)?.id ?? p.studentNo,
        average: p.score,
      }));
    const parallels = [
      ...grouped(
        pupilRows.map((p) => ({
          ...p,
          grade: classes.find((cl) => cl.id === p.classId)?.grade ?? 0,
        })),
        "grade",
      ),
    ].map(([name, ps]) => ({
      name: name + "-sinf",
      value: mean(ps.map((p) => p.average as number | null)),
    }));
    metrics = [
      metric(
        "leader",
        "1-o‘rin",
        (ranking[0]?.average as number) ?? null,
        "percent",
        "green",
        (ranking[0]?.name as string) ?? "",
      ),
      metric("average", "Maktab o‘rtachasi", average, "percent"),
      metric("parallels", "Parallellar", parallels.length),
    ];
    panels = [
      table(
        "ranking",
        a.classIds || a.staffId
          ? "Ruxsatli qamrov reytingi"
          : "Maktab bo‘yicha Top 20",
        cols([
          ["rank", "#", "number"],
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["average", "100 ballik o‘rtacha", "progress"],
          ["penalty", "Jarima", "number"],
        ]),
        ranking,
      ),
      chart("parallels", "Parallellar bo‘yicha o‘rtacha", "bars", parallels),
      table(
        "excellent",
        "A’lo natijali o‘quvchilar",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["average", "O‘rtacha", "percent"],
        ]),
        pupilRows.filter((p) => p.average !== null && Number(p.average) >= 85),
        "full",
      ),
    ];
  } else if (q.tab === "risk") {
    const risk: StudioRow[] = pupilRows
      .filter(
        (p) =>
          (p.average !== null && Number(p.average) < 55) ||
          (p.attendance !== null && Number(p.attendance) < 90),
      )
      .map(
        (p): StudioRow => ({
          ...p,
          reasons: [
            p.average !== null && Number(p.average) < 55 ? "Ball past" : "",
            p.attendance !== null && Number(p.attendance) < 90
              ? "Davomat past"
              : "",
            Number(p.penalty) < 0 ? "Jarima bor" : "",
          ]
            .filter(Boolean)
            .join(" · "),
        }),
      );
    const low = risk.filter(
        (p) => p.average !== null && Number(p.average) < 55,
      ).length,
      absent = risk.filter(
        (p) => p.attendance !== null && Number(p.attendance) < 90,
      ).length;
    metrics = [
      metric("risk", "Xavf ostida", risk.length, "number", "red"),
      metric("low", "Ball past (<55%)", low, "number", "red"),
      metric("attendance", "Davomat past (<90%)", absent, "number", "amber"),
      metric(
        "both",
        "Ikkalasi birga",
        risk.filter(
          (p) =>
            p.average !== null &&
            Number(p.average) < 55 &&
            p.attendance !== null &&
            Number(p.attendance) < 90,
        ).length,
      ),
    ];
    panels = [
      table(
        "risk",
        "Xavf guruhidagi o‘quvchilar",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["average", "O‘rtacha", "percent"],
          ["attendance", "Davomat", "percent"],
          ["penalty", "Jarima", "number"],
          ["reasons", "Sabablar", "badge"],
        ]),
        filtered(risk, q.search),
      ),
      chart("reasons", "Sabablar", "donut", [
        { name: "Ball past", value: low, color: palette[3] },
        { name: "Davomat past", value: absent, color: palette[2] },
        {
          name: "Jarima bor",
          value: risk.filter((p) => Number(p.penalty) < 0).length,
          color: palette[4],
        },
      ]),
    ];
  } else if (q.tab === "card") {
    const pupil = selected[0],
      data = pupilRows.find((p) => p.id === pupil?.id),
      personGrades = rows.filter((g) => g.studentId === pupil?.id),
      at = att.get(pupil?.id ?? "");
    const classScope = {
        ...a,
        classIds: pupil ? [pupil.classId] : [],
        studentIds: undefined,
      },
      classQuery = { ...q, classId: pupil?.classId, studentId: undefined };
    const classmates = pupil
      ? ((await core.grades(tx, r, classQuery, classScope, c, true)).tables[0]
          .rows as StudioRow[])
      : [];
    const cohortAverage = (rs: StudioRow[], current = false) =>
      mean(
        [...grouped(rs, "studentId")].map(([, gs]) =>
          rankingAverage(
            gs
              .map((g) =>
                current
                  ? g.readiness === "Yetarli" && g.average !== null
                    ? Number(g.average)
                    : null
                  : score(g),
              )
              .filter((v): v is number => v !== null),
          ),
        ),
      );
    metrics = [
      metric(
        "average",
        "O‘rtacha ball",
        (data?.average as number) ?? null,
        "percent",
        "green",
      ),
      metric(
        "class-average",
        "Sinf o‘rtachasi",
        cohortAverage(classmates),
        "percent",
      ),
      metric(
        "attendance",
        "Davomat",
        (data?.attendance as number) ?? null,
        "percent",
      ),
      metric(
        "discipline",
        "Intizom balansi",
        data ? Number(data.reward) + Number(data.penalty) : null,
        "number",
        "green",
      ),
    ];
    const dynamics = [];
    if (pupil)
      for (const month of months(c.from, c.to).filter((m) => m <= c.asOf)) {
        const last = new Date(month + "T00:00:00Z");
        last.setUTCMonth(last.getUTCMonth() + 1);
        last.setUTCDate(0);
        const from = month > c.from ? month : c.from,
          to = [iso(last), c.to, c.asOf].sort()[0];
        const current = (
          await core.grades(
            tx,
            r,
            { ...classQuery, from, to },
            classScope,
            { ...c, from, to },
            true,
          )
        ).tables[0].rows as StudioRow[];
        dynamics.push({
          name: monthName(month),
          value: null,
          values: {
            student: cohortAverage(
              current.filter((g) => g.studentId === pupil.id),
              true,
            ),
            class: cohortAverage(current, true),
          },
        });
      }
    const groupMembership = pupil
      ? await tx.groupMember.findMany({
          where: {
            schoolId: sid,
            studentId: pupil.id,
            startDate: { lte: new Date(c.asOf) },
            endDate: { gt: new Date(c.asOf) },
            group: { scheme: { mode: "LEVEL_GROUP" } },
          },
          select: {
            startDate: true,
            group: {
              select: {
                name: true,
                scheme: { select: { subject: { select: { name: true } } } },
              },
            },
          },
          take: 101,
        })
      : [];
    cap(groupMembership, 100);
    const attendanceDetails = pupil
      ? await tx.$queryRaw<StudioRow[]>(
          Prisma.sql`${core.lessonCte(r, q, a, c)} SELECT l.id,l.date::text AS date,l.ordinal,l."subjectName" AS subject,CASE p.attendance WHEN 'PRESENT' THEN 'Keldi' WHEN 'LATE' THEN 'Kechikdi' WHEN 'ABSENT' THEN 'Sababsiz' WHEN 'EXCUSED' THEN 'Sababli' ELSE 'Belgilanmagan' END AS status FROM lessons l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=${sid} WHERE p."studentId"=${pupil.id}::uuid AND NOT l.cancelled AND l.date<=${c.asOf}::date AND NOT EXISTS(SELECT 1 FROM "AttendanceSeal" seal WHERE seal."schoolId"=${sid} AND seal."lessonId"=l.id AND seal."finalizedAt" IS NULL) ORDER BY l.date DESC,l.ordinal LIMIT 10001`,
        )
      : [];
    cap(attendanceDetails);
    const disciplineDetails = pupil
      ? await tx.$queryRaw<StudioRow[]>(
          Prisma.sql`SELECT p.id,COALESCE(p."eventDate",l.date)::text AS date,p."criterionName" AS criterion,CASE p.kind WHEN 'REWARD' THEN 'Rag‘bat' ELSE 'Jarima' END AS kind,p.points FROM "StudentPoint" p LEFT JOIN "JournalLesson" l ON l.id=p."lessonId" AND l."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."studentId"=${pupil.id}::uuid AND p."voidedAt" IS NULL AND p.status IN('APPROVED','REVIEW') AND COALESCE(p."eventDate",l.date) BETWEEN ${c.from}::date AND ${c.to}::date AND (l.id IS NULL OR NOT l.cancelled) ORDER BY COALESCE(p."eventDate",l.date) DESC,p.id LIMIT 10001`,
        )
      : [];
    cap(disciplineDetails);
    panels = [
      table(
        "attendance-details",
        "Davomat yozuvlari",
        cols([
          ["date", "Sana", "date"],
          ["ordinal", "Dars", "number"],
          ["subject", "Fan"],
          ["status", "Holat", "badge"],
        ]),
        attendanceDetails,
        "full",
      ),
      table(
        "discipline-details",
        "Intizom yozuvlari",
        cols([
          ["date", "Sana", "date"],
          ["criterion", "Mezon"],
          ["kind", "Turi", "badge"],
          ["points", "Ball", "number"],
        ]),
        disciplineDetails,
        "full",
      ),
      table(
        "class-averages",
        "Sinf bo‘yicha anonim o‘rtachalar",
        cols([
          ["subject", "Fan"],
          ["average", "Sinf o‘rtachasi", "percent"],
        ]),
        [...grouped(classmates, "subject")].map(([subject, rs]) => ({
          subject,
          average: cohortAverage(rs),
        })),
        "full",
      ),
      {
        id: "profile",
        title: pupil?.name ?? "O‘quvchini tanlang",
        kind: "profile",
        width: "full",
        subtitle: pupil
          ? [pupil.classCode, pupil.studentNo].join(" · ")
          : "Bu tanlovda ruxsatli o‘quvchi yo‘q.",
      },
      chart("dynamics", "Oylik dinamika", "line", dynamics, "half", {
        series: [
          {
            key: "student",
            label: pupil?.name ?? "O‘quvchi",
            color: palette[0],
          },
          { key: "class", label: "Sinf o‘rtachasi", color: "#b4c3e1" },
        ],
      }),
      chart(
        "subjects",
        "Fanlar bo‘yicha",
        "bars",
        [...grouped(personGrades, "subject")].map(([name, gs]) => ({
          name,
          value: mean(gs.map(score)),
          color: "#126542",
        })),
        "half",
      ),
      chart("attendance", "Davomat", "donut", [
        {
          name: "Keldi",
          value: at ? Number(at.present) + Number(at.late) : 0,
          color: palette[1],
        },
        {
          name: "Sababli",
          value: at ? Number(at.excused) : 0,
          color: palette[5],
        },
        {
          name: "Sababsiz",
          value: at ? Number(at.absent) : 0,
          color: palette[3],
        },
      ]),
      {
        id: "discipline",
        title: "Intizom",
        kind: "notice",
        width: "side",
        rows: [
          { name: "Rag‘bat", value: data?.reward ?? null, tone: "green" },
          { name: "Jarima", value: data?.penalty ?? null, tone: "red" },
        ],
      },
      table(
        "levels",
        "Daraja guruhi",
        cols([
          ["group", "Guruh"],
          ["subject", "Fan"],
          ["since", "Biriktirilgan", "date"],
        ]),
        groupMembership.map((g) => ({
          group: g.group.name,
          subject: g.group.scheme.subject.name,
          since: iso(g.startDate),
        })),
        "side",
      ),
      table(
        "grades",
        "Fanlar natijalari",
        cols([
          ["subject", "Fan"],
          ["term", "Chorak"],
          ["average", "Joriy o‘rtacha", "percent"],
          ["final", "Yakuniy chorak", "percent"],
          ["annual", "Yillik", "percent"],
          ["readiness", "Yetarlilik"],
        ]),
        personGrades,
        "full",
      ),
    ];
  } else {
    const subjects = [...new Set(rows.map((g) => String(g.subject)))],
      classes = [...new Set(rows.map((g) => String(g.classCode)))];
    const matrix: StudioRow[] = classes.map((classCode) => {
      const row: StudioRow = {
        classCode,
        id: c.classes.find((x) => x.code === classCode)?.id ?? classCode,
      };
      for (const [i, s] of subjects.entries()) {
        const values = rows
          .filter((g) => g.classCode === classCode && g.subject === s)
          .map(score)
          .filter((v): v is number => v !== null);
        row["s" + i] = mean(values);
        row["s" + i + "Mastery"] = pct(
          values.filter((v) => v >= 55).length,
          values.length,
        );
        row["s" + i + "Below"] = values.filter((v) => v < 55).length;
      }
      return row;
    });
    const bySubject = subjects.map((name) => ({
      name,
      value: mean(rows.filter((g) => g.subject === name).map(score)),
      id: String(rows.find((g) => g.subject === name)?.subjectId ?? ""),
    }));
    const ready = bySubject
      .filter((p) => p.value !== null)
      .sort((x, y) => y.value! - x.value!);
    metrics = [
      metrics[0],
      metric(
        "best",
        "Eng yuqori fan",
        ready[0] ? ready[0].name + " · " + ready[0].value + "%" : null,
      ),
      metric(
        "worst",
        "Eng past fan",
        ready.at(-1)
          ? ready.at(-1)!.name + " · " + ready.at(-1)!.value + "%"
          : null,
        undefined,
        "red",
      ),
      metrics[2],
    ];
    panels = [
      {
        id: "matrix",
        title: "Sinf × fan o‘rtacha ball",
        kind: "matrix",
        width: "main",
        columns: [
          { key: "classCode", label: "Sinf" },
          ...subjects.map((label, i) => ({
            key: "s" + i,
            label,
            kind: "percent" as const,
            link: String(
              rows.find((g) => g.subject === label)?.subjectId ?? "",
            ),
          })),
        ],
        rows: matrix,
        total: matrix.length,
        subtitle: "Katakdan ruxsatli o‘quvchilar ro‘yxati ochiladi",
      },
      chart("subjects", "Fanlar bo‘yicha o‘rtacha", "bars", bySubject),
      table(
        "pupils",
        "O‘quvchilar natijalari",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["subject", "Fan"],
          ["term", "Chorak"],
          ["average", "Joriy o‘rtacha", "percent"],
          ["final", "Yakuniy chorak", "percent"],
          ["readiness", "Yetarlilik"],
        ]),
        filtered(rows, q.search),
        "full",
      ),
    ];
  }
  return {
    metrics,
    panels,
    notes: [
      "Joriy baho jurnalning qayta topshirish, minimal baholar va baholash siyosati bilan hisoblanadi. Yetarli natija bo‘lmasa — ko‘rsatiladi.",
      "Yopilgan chorak natijasi saqlangan jurnal nusxasidan olinadi. Nashr qilinmagan imtihon natijalari va javoblar chiqarilmaydi.",
      "Reyting bosh sahifa manbasi va tartiblash qoidalariga tayanadi: kamida 5 baho, har paralleldan ko‘pi bilan 5, maktabda Top 20. Yakuniy baho tasdiqlangan manbada bo‘lmaguncha taxmin qilinmaydi.",
    ],
  };
}

async function publishedResults(
  b: StudioBuild,
  pupilIds: string[],
): Promise<StudioRow[]> {
  const { tx, r, q, c } = b;
  const decisions = await tx.examDecision.findMany({
    where: {
      schoolId: r.actor.schoolId,
      kind: "PUBLISHED",
      exam: {
        academicYearId: c.year.id,
        ...(q.termId ? { termId: q.termId } : {}),
        ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        ...(q.examId ? { id: q.examId } : {}),
        startsAt: {
          gte: new Date(c.from),
          lt: new Date(new Date(c.to).getTime() + 86400000),
        },
      },
    },
    include: {
      exam: {
        select: { id: true, name: true, subjectId: true, startsAt: true },
      },
    },
    orderBy: [{ examId: "asc" }, { revision: "desc" }],
    take: 1001,
  });
  cap(decisions, 1000);
  const seen = new Set<string>(),
    out: StudioRow[] = [];
  const subjects = await tx.subject.findMany({
    where: {
      schoolId: r.actor.schoolId,
      id: { in: decisions.map((d) => d.exam.subjectId) },
    },
    select: { id: true, name: true },
  });
  const scopes = await tx.examScope.findMany({
    where: {
      schoolId: r.actor.schoolId,
      examId: { in: decisions.map((d) => d.examId) },
    },
    select: { id: true, teacherId: true },
    take: 10001,
  });
  cap(scopes);
  const teachers = await tx.staffProfile.findMany({
    where: {
      schoolId: r.actor.schoolId,
      id: { in: scopes.map((s) => s.teacherId) },
    },
    select: { id: true, lastName: true, firstName: true },
  });
  for (const d of decisions) {
    if (seen.has(d.examId)) continue;
    seen.add(d.examId);
    const rows = Array.isArray(d.snapshot)
      ? (d.snapshot as unknown as ExamResultRow[])
      : [];
    cap(rows);
    for (const row of rows) {
      if (!pupilIds.includes(row.studentId)) continue;
      const scope = scopes.find((s) => s.id === row.scopeId);
      if (b.a.staffId && scope?.teacherId !== b.a.staffId) continue;
      const teacher = teachers.find((t) => t.id === scope?.teacherId);
      out.push({
        id: row.studentId,
        studentId: row.studentId,
        examId: d.examId,
        subjectId: d.exam.subjectId,
        exam: d.exam.name,
        name: row.studentName,
        studentNo: row.studentNo,
        classCode: row.classCode,
        subject: subjects.find((s) => s.id === d.exam.subjectId)?.name ?? "—",
        teacher: teacher
          ? [teacher.lastName, teacher.firstName].join(" ")
          : "—",
        percent: row.percent,
        state: row.state === "GRADED" ? "Baholangan" : "Natija yo‘q",
        date: iso(d.exam.startsAt),
      });
    }
  }
  cap(out);
  out.sort(
    (x, y) =>
      String(x.date).localeCompare(String(y.date)) ||
      String(x.id).localeCompare(String(y.id)),
  );
  return out;
}
