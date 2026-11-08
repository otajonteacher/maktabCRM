import { Prisma } from "@prisma/client";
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
  mean,
  metric,
  palette,
  pct,
  table,
} from "./report-studio-utils";
import {
  journalDeadline,
  journalIsDue,
  journalIsTimely,
} from "./journal-completion-rules";
import { peakTeachingLoad } from "./teaching-assignments";
import { schoolClock } from "./school-clock";
import { dateOnly } from "./student-rules";
type Lesson = {
  id: string | null;
  seriesId: string;
  date: string;
  ordinal: number;
  teacherId: string;
  teacherName: string;
  subjectId: string;
  subjectName: string;
  scopeName: string;
  roomName: string;
  startMinute: number;
  endMinute: number;
  topic: string | null;
  cancelled: boolean;
  completedAt: Date | null;
  participants: number;
  absent: boolean;
  groupId: string | null;
};
export async function lessonReport(core: ReportsService, b: StudioBuild) {
  const { tx, r, q, a, c } = b,
    sid = r.actor.schoolId,
    clock = schoolClock();
  const lessons = await tx.$queryRaw<Lesson[]>(
    Prisma.sql`${core.lessonCte(r, q, a, c)} SELECT l.*,l.date::text AS date,j."completedAt",(SELECT count(*)::int FROM "JournalParticipant" p WHERE p."schoolId"=${sid} AND p."lessonId"=l.id) AS participants,EXISTS(SELECT 1 FROM "TeacherAbsence" ta WHERE ta."schoolId"=${sid} AND ta."teacherId"=l."teacherId" AND ta.status='ACTIVE' AND l.date BETWEEN ta."startDate" AND ta."endDate" AND cardinality(ta.ordinals)=0) AS absent FROM lessons l LEFT JOIN "JournalCompletion" j ON j."lessonId"=l.id AND j."schoolId"=${sid} AND j."teacherId"=l."teacherId" ORDER BY l.date,l.ordinal,l."seriesId" LIMIT 10001`,
  );
  cap(lessons);
  const due = lessons.filter(
      (l) => !l.cancelled && !l.absent && journalIsDue(l, clock.date),
    ),
    timely = due.filter(journalIsTimely);
  const teacherRows: StudioRow[] = [
    ...new Set(lessons.map((l) => l.teacherId)),
  ].map((id) => {
    const ls = lessons.filter((l) => l.teacherId === id),
      ds = due.filter((l) => l.teacherId === id),
      completed = ds.filter(
        (l) => l.completedAt && l.topic?.trim() && l.participants > 0,
      ),
      late = completed.filter((l) => !journalIsTimely(l));
    return {
      id,
      teacher: ls[0].teacherName,
      total: ds.length,
      completed: completed.length,
      late: late.length,
      missing: ds.length - completed.length,
      rate: pct(ds.filter(journalIsTimely).length, ds.length),
    };
  });
  const detail: StudioRow[] = lessons.map((l) => ({
    id: l.id ?? l.seriesId + ":" + l.date,
    date: l.date,
    ordinal: l.ordinal,
    teacher: l.teacherName,
    subject: l.subjectName,
    scope: l.scopeName,
    room: l.roomName,
    deadline: journalDeadline(l.date),
    due: !l.cancelled && !l.absent && journalIsDue(l, clock.date),
    timely: journalIsTimely(l),
    state: l.cancelled
      ? "Bekor qilingan"
      : l.date > clock.date ||
          (l.date === clock.date && l.startMinute > clock.minute)
        ? "Kelajakdagi dars"
        : l.completedAt
          ? "Jurnal yakunlangan"
          : l.id && l.topic?.trim()
            ? "Mavzu kiritilgan"
            : "Jurnal to‘ldirilmagan",
    teacherId: l.teacherId,
    started:
      l.date < clock.date ||
      (l.date === clock.date && l.endMinute <= clock.minute),
    cancelled: l.cancelled,
    recorded: !!l.id && !!l.topic?.trim(),
    completedAt: l.completedAt?.toISOString() ?? null,
  }));
  let metrics = [
    metric(
      "rate",
      "O‘z vaqtida to‘ldirilgan",
      pct(timely.length, due.length),
      "percent",
      "green",
    ),
    metric(
      "missing",
      "To‘ldirilmagan",
      teacherRows.reduce((n, t) => n + Number(t.missing), 0),
      "number",
      "red",
      "Muddati kelgan darslar",
    ),
    metric(
      "late",
      "Kechikib to‘ldirilgan",
      teacherRows.reduce((n, t) => n + Number(t.late), 0),
      "number",
      "amber",
      "3 kunlik muddatdan keyin",
    ),
    metric(
      "lowest",
      "Eng past",
      ([...teacherRows]
        .filter((t) => t.rate !== null)
        .sort((x, y) => Number(x.rate) - Number(y.rate))[0]
        ?.teacher as string) ?? null,
    ),
  ];
  let panels: StudioPanel[] = [];
  if (q.tab === "held") {
    const started = lessons.filter(
        (l) =>
          l.date < clock.date ||
          (l.date === clock.date && l.endMinute <= clock.minute),
      ),
      recorded = started.filter((l) => !l.cancelled && l.id && l.topic?.trim()),
      unrecorded = started.filter(
        (l) => !l.cancelled && (!l.id || !l.topic?.trim()),
      );
    const subs = await tx.lessonSubstitution.findMany({
      where: {
        schoolId: sid,
        targetDate: { gte: dateOnly(c.from), lte: dateOnly(c.to) },
        status: { in: ["CONFIRMED", "COMPLETED"] },
        ...(a.staffId ? { teacherId: a.staffId } : {}),
        ...(q.teacherId ? { teacherId: q.teacherId } : {}),
        ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        ...(q.classId ? { classIds: { has: q.classId } } : {}),
      },
      select: {
        id: true,
        targetDate: true,
        scopeName: true,
        subjectName: true,
        teacherName: true,
        originalTeacherName: true,
        decision: true,
        note: true,
        ordinal: true,
      },
      orderBy: { targetDate: "desc" },
      take: 10001,
    });
    cap(subs);
    const weeks = [
      ...grouped(
        started.map((l) => ({
          ...l,
          week: new Date(
            dateOnly(l.date).getTime() -
              ((dateOnly(l.date).getUTCDay() + 6) % 7) * 86400000,
          )
            .toISOString()
            .slice(0, 10),
        })) as unknown as StudioRow[],
        "week",
      ),
    ].map(([name, ls]) => ({
      name,
      value: pct(
        ls.filter((l) => !l.cancelled && !!l.id && String(l.topic ?? "").trim())
          .length,
        ls.filter((l) => !l.cancelled).length,
      ),
    }));
    metrics = [
      metric("planned", "Jadval bo‘yicha darslar", started.length),
      metric(
        "recorded",
        "O‘tilgani qayd etilgan",
        pct(recorded.length, started.filter((l) => !l.cancelled).length),
        "percent",
        "green",
        recorded.length + " dars",
      ),
      metric(
        "unrecorded",
        "Qayd etilmagan",
        unrecorded.length,
        "number",
        "red",
      ),
      metric(
        "substituted",
        "Almashtirildi",
        subs.filter((s) => s.decision !== "CANCEL").length,
        "number",
        "amber",
      ),
    ];
    panels = [
      chart(
        "weekly",
        "Haftalik o‘tilgani qayd etilgan darslar",
        "columns",
        weeks,
        "half",
      ),
      table(
        "substitutions",
        "Dars almashtirishlar (zamena)",
        cols([
          ["date", "Sana", "date"],
          ["scope", "Sinf / guruh"],
          ["subject", "Fan"],
          ["replacement", "Kim kimning o‘rniga"],
          ["reason", "Sabab"],
          ["ordinal", "Dars", "number"],
        ]),
        subs.map((s) => ({
          id: s.id,
          date: s.targetDate.toISOString().slice(0, 10),
          scope: s.scopeName,
          subject: s.subjectName,
          replacement: s.originalTeacherName + " → " + s.teacherName,
          reason: s.note || s.decision,
          ordinal: s.ordinal,
        })),
        "half",
      ),
      table(
        "lessons",
        "Darslar tafsiloti",
        cols([
          ["date", "Sana", "date"],
          ["ordinal", "Dars", "number"],
          ["scope", "Sinf / guruh"],
          ["subject", "Fan"],
          ["teacher", "O‘qituvchi"],
          ["state", "Holat", "badge"],
        ]),
        filtered(detail, q.search),
        "full",
      ),
    ];
  } else if (q.tab === "workload") {
    const loads = await tx.$queryRaw<
      {
        teacherId: string;
        hours: number;
        startDate: Date;
        endDate: Date;
        subject: string;
        classCode: string;
      }[]
    >(
      Prisma.sql`${core.courses(r, q, a, c)} SELECT DISTINCT ON(pc."scopeId",pc."teacherId",pc."startDate",pc."endDate") pc."teacherId",p."weeklyHours" AS hours,pc."startDate",pc."endDate",su.name AS subject,cl.code AS "classCode" FROM permitted_courses pc JOIN "ClassTeachingPlan" p ON p."schoolId"=${sid} AND p."classId"=pc."classId" AND p."subjectId"=pc."subjectId" AND (pc."groupId" IS NULL AND p.id=pc."scopeId" OR pc."groupId" IS NOT NULL AND p."schemeId"=(SELECT g."schemeId" FROM "TeachingGroup" g WHERE g.id=pc."groupId" AND g."schoolId"=${sid})) JOIN "Subject" su ON su.id=p."subjectId" AND su."schoolId"=${sid} JOIN "SchoolClass" cl ON cl.id=p."classId" AND cl."schoolId"=${sid} WHERE pc."teacherId" IS NOT NULL AND pc."startDate"<=${c.to}::date AND pc."endDate">${c.from}::date ORDER BY pc."scopeId",pc."teacherId",pc."startDate",pc."endDate",p.id LIMIT 10001`,
    );
    cap(loads);
    const teachers = await tx.staffProfile.findMany({
      where: {
        schoolId: sid,
        kind: "TEACHER",
        ...(a.staffId || q.teacherId ? { id: a.staffId || q.teacherId } : {}),
        active: true,
      },
      select: { id: true, lastName: true, firstName: true },
      take: 1001,
    });
    cap(teachers, 1000);
    const limits = await tx.staffProfileDetails.findMany({
      where: { schoolId: sid, staffId: { in: teachers.map((t) => t.id) } },
      select: { staffId: true, weeklyLimit: true },
    });
    const rows: StudioRow[] = teachers.map((t) => {
      const own = loads.filter((l) => l.teacherId === t.id),
        hours = peakTeachingLoad(
          own,
          dateOnly(c.from),
          new Date(dateOnly(c.to).getTime() + 86400000),
        ),
        standard = limits.find((l) => l.staffId === t.id)?.weeklyLimit ?? 18;
      return {
        id: t.id,
        teacher: [t.lastName, t.firstName].join(" "),
        subjects:
          [...new Set(own.map((l) => l.subject + " · " + l.classCode))].join(
            ", ",
          ) || "Biriktirilmagan",
        hours,
        standard,
        difference: hours - standard,
        state:
          hours > standard
            ? "Ortiqcha"
            : hours < standard
              ? "Bo‘sh yuklama"
              : "Me’yorda",
      };
    });
    metrics = [
      metric(
        "average",
        "O‘rtacha yuklama",
        mean(rows.map((t) => Number(t.hours))),
        undefined,
        "blue",
        "Haftalik dars soati",
      ),
      metric(
        "over",
        "Ortiqcha yuklama",
        rows.filter((t) => Number(t.hours) > Number(t.standard)).length,
        "number",
        "red",
      ),
      metric(
        "under",
        "Bo‘sh yuklama",
        rows.filter((t) => Number(t.hours) < Number(t.standard)).length,
        "number",
        "amber",
      ),
      metric("teachers", "O‘qituvchilar", rows.length),
    ];
    panels = [
      chart(
        "hours",
        "Haftalik soatlar",
        "bars",
        rows.map((t) => ({
          name: String(t.teacher),
          id: String(t.id),
          value: Number(t.hours),
          color: Number(t.hours) > Number(t.standard) ? "#c5342d" : palette[0],
        })),
        "side",
      ),
      table(
        "workload",
        "Yuklama tafsiloti",
        cols([
          ["teacher", "O‘qituvchi"],
          ["subjects", "Fan va sinflar"],
          ["hours", "Haftalik soat", "number"],
          ["standard", "Me’yor", "number"],
          ["difference", "Farq", "number"],
          ["state", "Holat", "badge"],
        ]),
        filtered(rows, q.search),
      ),
    ];
  } else if (q.tab === "quality") {
    const dayGroups = grouped(
        lessons
          .filter((l) => !l.cancelled)
          .map((l) => ({
            ...l,
            key: l.teacherId + ":" + l.date,
          })) as unknown as StudioRow[],
        "key",
      ),
      issues: StudioRow[] = [];
    let windows = 0,
      collisions = 0;
    for (const ls of dayGroups.values()) {
      const sorted = [...ls].sort(
        (x, y) => Number(x.startMinute) - Number(y.startMinute),
      );
      for (let i = 1; i < sorted.length; i++) {
        const previous = sorted[i - 1],
          current = sorted[i];
        if (Number(current.startMinute) < Number(previous.endMinute)) {
          collisions++;
          issues.push({
            name: current.teacherName,
            date: current.date,
            description:
              previous.scopeName +
              " / " +
              current.scopeName +
              " · vaqtlar ustma-ust",
            kind: "To‘qnashuv",
            state: "Ochiq",
          });
        } else if (Number(current.ordinal) > Number(previous.ordinal) + 1) {
          const n = Number(current.ordinal) - Number(previous.ordinal) - 1;
          windows += n;
          issues.push({
            name: current.teacherName,
            date: current.date,
            description:
              previous.ordinal +
              " va " +
              current.ordinal +
              " dars orasida " +
              n +
              " ta oyna",
            kind: "Oyna",
            state: "Ochiq",
          });
        }
      }
    }
    const byScope = grouped(
      lessons
        .filter((l) => !l.cancelled)
        .map((l) => ({
          ...l,
          key: l.scopeName + ":" + l.date,
        })) as unknown as StudioRow[],
      "key",
    );
    for (const ls of byScope.values()) {
      const cl = c.classes.find((cl) => cl.code === ls[0].scopeName);
      const grade = cl ? Number(cl.code.match(/^\d+/)?.[0] ?? 0) : 0,
        standard = grade ? (grade <= 4 ? 5 : 6) : null;
      if (standard && ls.length > standard)
        issues.push({
          name: ls[0].scopeName,
          date: ls[0].date,
          description: ls.length + " dars (me’yor " + standard + ")",
          kind: "Ortiqcha",
          state: "Ochiq",
        });
    }
    const byDay = [
      ...grouped(
        lessons
          .filter((l) => !l.cancelled)
          .map((l) => ({
            ...l,
            day: String(dateOnly(l.date).getUTCDay()),
          })) as unknown as StudioRow[],
        "day",
      ),
    ]
      .sort(([x], [y]) => (Number(x) || 7) - (Number(y) || 7))
      .map(([day, ls]) => ({
        name: ["Yak", "Dush", "Sesh", "Chor", "Pay", "Juma", "Shan"][
          Number(day)
        ],
        value:
          Math.round(
            (ls.length /
              Math.max(
                1,
                new Set(ls.map((l) => l.date + ":" + l.scopeName)).size,
              )) *
              10,
          ) / 10,
      }));
    const groups = await tx.teachingGroup.findMany({
      where: {
        schoolId: sid,
        id: {
          in: [
            ...new Set(lessons.flatMap((l) => (l.groupId ? [l.groupId] : []))),
          ],
        },
        scheme: { mode: "LEVEL_GROUP" },
      },
      select: {
        id: true,
        schemeId: true,
        scheme: {
          select: {
            name: true,
            groups: { where: { active: true }, select: { id: true } },
          },
        },
      },
      take: 1001,
    });
    cap(groups, 1000);
    const synchronized: StudioRow[] = [
      ...grouped(
        lessons
          .filter((l) => !l.cancelled && groups.some((g) => g.id === l.groupId))
          .map((l) => ({
            ...l,
            scheme: groups.find((g) => g.id === l.groupId)!.schemeId,
            key:
              groups.find((g) => g.id === l.groupId)!.schemeId +
              ":" +
              l.date +
              ":" +
              l.startMinute +
              ":" +
              l.endMinute,
          })) as unknown as StudioRow[],
        "key",
      ),
    ].map(([id, ls]) => {
      const g = groups.find((g) => g.schemeId === ls[0].scheme)!;
      return {
        id,
        name: g.scheme.name,
        date: ls[0].date,
        ordinal: ls[0].ordinal,
        expected: g.scheme.groups.length,
        actual: new Set(ls.map((l) => l.groupId)).size,
        synchronized: g.scheme.groups.every((g) =>
          ls.some((l) => l.groupId === g.id),
        ),
      };
    });
    metrics = [
      metric("collisions", "To‘qnashuvlar", collisions, "number", "red"),
      metric("windows", "O‘qituvchi oynalari", windows, "number", "amber"),
      metric(
        "over",
        "Me’yordan ortiq kun",
        issues.filter((i) => i.kind === "Ortiqcha").length,
        "number",
        "red",
      ),
      metric(
        "synchronized",
        "Daraja darslari bir vaqtda",
        pct(
          synchronized.filter((s) => s.synchronized).length,
          synchronized.length,
        ),
        "percent",
        "green",
      ),
    ];
    panels = [
      chart(
        "days",
        "Kunlar bo‘yicha o‘rtacha dars soni",
        "columns",
        byDay,
        "side",
      ),
      table(
        "issues",
        "Aniqlangan muammolar",
        cols([
          ["name", "Kim"],
          ["date", "Kun", "date"],
          ["description", "Tavsif"],
          ["kind", "Turi", "badge"],
          ["state", "Holat", "badge"],
        ]),
        filtered(issues, q.search),
      ),
      table(
        "synchronization",
        "Daraja guruhlarining bir vaqtdaligi",
        cols([
          ["name", "Sxema"],
          ["date", "Sana", "date"],
          ["ordinal", "Dars", "number"],
          ["expected", "Jami guruh", "number"],
          ["actual", "Bir vaqtdagi guruh", "number"],
        ]),
        synchronized,
        "full",
      ),
    ];
  } else if (q.tab === "rooms") {
    const rooms = await tx.room.findMany({
      where: { schoolId: sid, active: true },
      select: { id: true, name: true, code: true },
      orderBy: { code: "asc" },
      take: 1001,
    });
    cap(rooms, 1000);
    const roomNames = [
      ...new Set(lessons.filter((l) => !l.cancelled).map((l) => l.roomName)),
    ];
    const slots = new Set(
      lessons
        .filter((l) => !l.cancelled)
        .map((l) => l.date + ":" + l.startMinute + ":" + l.endMinute),
    );
    const rows: StudioRow[] = rooms.map((room) => {
      const own = lessons.filter(
          (l) =>
            !l.cancelled &&
            (l.roomName === room.name || l.roomName === room.code),
        ),
        occupied = new Set(
          own.map((l) => l.date + ":" + l.startMinute + ":" + l.endMinute),
        ).size;
      return {
        id: room.id,
        room: room.name || room.code,
        occupied,
        available: slots.size,
        rate: pct(occupied, slots.size),
      };
    });
    for (const name of roomNames)
      if (!rooms.some((room) => room.name === name || room.code === name))
        rows.push({
          id: name,
          room: name,
          occupied: lessons.filter((l) => !l.cancelled && l.roomName === name)
            .length,
          available: slots.size,
          rate: pct(
            new Set(
              lessons
                .filter((l) => !l.cancelled && l.roomName === name)
                .map((l) => l.date + ":" + l.startMinute + ":" + l.endMinute),
            ).size,
            slots.size,
          ),
        });
    const sorted = [...rows]
      .filter((x) => x.rate !== null)
      .sort((x, y) => Number(y.rate) - Number(x.rate));
    const date = lessons.find((l) => !l.cancelled)?.date,
      ordinals = [
        ...new Set(
          lessons
            .filter((l) => l.date === date && !l.cancelled)
            .map((l) => l.ordinal),
        ),
      ].sort((x, y) => x - y);
    const matrix = rows.map((room) => {
      const row: StudioRow = { id: room.id, room: room.room, rate: room.rate };
      for (const n of ordinals)
        row["p" + n] = lessons.some(
          (l) =>
            !l.cancelled &&
            l.date === date &&
            (l.roomName === room.room ||
              rooms.some(
                (source) => source.id === room.id && source.code === l.roomName,
              )) &&
            l.ordinal === n,
        )
          ? "Band"
          : "Bo‘sh";
      return row;
    });
    metrics = [
      metric(
        "average",
        "O‘rtacha bandlik",
        mean(rows.map((row) => row.rate as number | null)),
        "percent",
        "green",
      ),
      metric(
        "busiest",
        "Eng band",
        sorted[0] ? sorted[0].room + " · " + sorted[0].rate + "%" : null,
      ),
      metric(
        "least",
        "Kam ishlatiladi",
        sorted.at(-1)
          ? sorted.at(-1)!.room + " · " + sorted.at(-1)!.rate + "%"
          : null,
        undefined,
        "amber",
      ),
      metric("rooms", "Xonalar", rows.length),
    ];
    panels = [
      {
        id: "rooms",
        title: "Xonalar bandligi" + (date ? " · " + date : ""),
        kind: "matrix",
        width: "main",
        columns: [
          { key: "room", label: "Xona" },
          ...ordinals.map((n) => ({ key: "p" + n, label: n + "-dars" })),
          { key: "rate", label: "Bandlik", kind: "percent" },
        ],
        rows: matrix,
        total: matrix.length,
      },
      table(
        "least",
        "Kam ishlatiladigan xonalar",
        cols([
          ["room", "Xona"],
          ["rate", "Bandlik", "progress"],
          ["occupied", "Band slot", "number"],
          ["available", "Umumiy slot", "number"],
        ]),
        [...rows].sort((x, y) => Number(x.rate) - Number(y.rate)),
        "side",
      ),
    ];
  } else
    panels = [
      chart(
        "teachers",
        "O‘qituvchilar bo‘yicha to‘ldirish",
        "bars",
        teacherRows.map((t) => ({
          name: String(t.teacher),
          id: String(t.id),
          value: t.rate as number | null,
          color: Number(t.rate) >= 95 ? "#126542" : palette[0],
        })),
        "side",
      ),
      table(
        "completion",
        "Jurnal intizomi",
        cols([
          ["teacher", "O‘qituvchi"],
          ["total", "Muddati kelgan dars", "number"],
          ["completed", "To‘ldirilgan", "number"],
          ["late", "Kechikkan", "number"],
          ["missing", "To‘ldirilmagan", "number"],
          ["rate", "O‘z vaqtida", "percent"],
        ]),
        filtered(teacherRows, q.search),
      ),
      table(
        "completion-details",
        "Darslar tafsiloti",
        cols([
          ["date", "Sana", "date"],
          ["teacher", "O‘qituvchi"],
          ["scope", "Sinf / guruh"],
          ["subject", "Fan"],
          ["deadline", "Muddat", "date"],
          ["state", "Holat", "badge"],
        ]),
        filtered(detail, q.search),
        "full",
      ),
    ];
  return {
    metrics,
    panels,
    notes: [
      "Jurnal intizomi KPI bilan bir xil dars manbasi va 3 kunlik yakunlash qoidasidan olinadi. To‘liq kunlik tasdiqlangan o‘qituvchi yo‘qligi KPI jurnal qamrovidan chiqariladi.",
      "“O‘tilgani qayd etilgan” — jurnal mavzusi mavjudligini bildiradi. Manbada haqiqiy o‘tilgani tasdiqlanmagan darsga taxminiy tasdiq qo‘yilmaydi.",
      "Yuklama fan biriktirishdagi haftalik soatlar va davrlar kesishuvidagi eng yuqori yuklama bilan hisoblanadi. Xona foizi tanlangan jadvaldagi noyob vaqt slotlariga nisbatan.",
    ],
  };
}
