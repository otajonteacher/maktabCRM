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
  iso,
  maskPhone,
  metric,
  months,
  monthName,
  palette,
  pct,
  table,
} from "./report-studio-utils";
import { dateOnly } from "./student-rules";

export async function studentReport(core: ReportsService, b: StudioBuild) {
  const { tx, r, q, a, c } = b,
    sid = r.actor.schoolId;
  const people = await core.population(tx, r, q, a, c);
  cap(people);
  const live = people.filter((p) => p.active),
    personIds = people.map((p) => p.id);
  const pupils = await tx.student.findMany({
    where: { schoolId: sid, id: { in: personIds } },
    select: {
      id: true,
      gender: true,
      departureDate: true,
      departureNote: true,
    },
    take: 10001,
  });
  cap(pupils);
  const classes = await tx.schoolClass.findMany({
    where: {
      schoolId: sid,
      academicYearId: c.year.id,
      id: {
        in: c.classes
          .filter((x) => !q.classId || x.id === q.classId)
          .map((x) => x.id),
      },
      ...(q.grade ? { grade: q.grade } : {}),
    },
    select: {
      id: true,
      code: true,
      grade: true,
      capacity: true,
      homeroomTeacher: { select: { lastName: true, firstName: true } },
    },
    orderBy: [{ grade: "asc" }, { code: "asc" }],
    take: 1001,
  });
  cap(classes, 1000);
  const classIds = classes.map((x) => x.id),
    selected = live.filter((p) => classIds.includes(p.classId));
  const sex = new Map(pupils.map((p) => [p.id, p.gender]));
  const classRows: StudioRow[] = classes.map((cl) => {
    const ps = selected.filter((p) => p.classId === cl.id);
    return {
      id: cl.id,
      classCode: cl.code,
      grade: cl.grade,
      teacher: cl.homeroomTeacher
        ? [cl.homeroomTeacher.lastName, cl.homeroomTeacher.firstName].join(" ")
        : "—",
      students: ps.length,
      capacity: cl.capacity,
      fill: pct(ps.length, cl.capacity),
      boys: ps.filter((p) => sex.get(p.id) === "MALE").length,
      girls: ps.filter((p) => sex.get(p.id) === "FEMALE").length,
      unknown: ps.filter((p) => sex.get(p.id) === "UNKNOWN").length,
    };
  });
  const base = await core.students(tx, r, q, a, c, true),
    groups = base.tables.find((t) => t.key === "groups")!.rows as StudioRow[];
  const groupDefs = await tx.teachingGroup.findMany({
    where: { schoolId: sid, id: { in: groups.map((g) => String(g.id)) } },
    select: {
      id: true,
      scheme: {
        select: {
          mode: true,
          subject: { select: { name: true } },
          plans: { select: { classId: true } },
        },
      },
    },
    take: 1001,
  });
  for (const g of groups) {
    const d = groupDefs.find((d) => d.id === g.id);
    g.mode = d?.scheme.mode === "LEVEL_GROUP" ? "Daraja guruhi" : "Sinf guruhi";
    g.subject = d?.scheme.subject.name ?? "—";
    g.fill = pct(Number(g.occupied), Number(g.capacity));
    g.classCodes =
      d?.scheme.plans
        .map((p) => c.classes.find((x) => x.id === p.classId)?.code)
        .filter(Boolean)
        .join(", ") ?? "";
  }
  const unassigned = await tx.$queryRaw<StudioRow[]>(Prisma.sql`
    SELECT s.id,s."studentNo",concat_ws(' ',s."lastName",s."firstName") AS name,cl.code AS "classCode",su.name AS subject,p.mode::text AS mode,'Guruhga biriktirilmagan'::text AS reason
    FROM "ClassEnrollment" e JOIN "Student" s ON s.id=e."studentId" AND s."schoolId"=e."schoolId"
    JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId"
    JOIN "ClassTeachingPlan" p ON p."classId"=e."classId" AND p."schoolId"=e."schoolId"
    JOIN "Subject" su ON su.id=p."subjectId" AND su."schoolId"=p."schoolId"
    WHERE e."schoolId"=${sid} AND e."studentId" IN (${ids(selected.map((p) => p.id))}) AND cl.id IN (${ids(classIds)})
    AND e."startDate"<=${c.asOf}::date AND e."endDate">${c.asOf}::date AND p."startDate"<=${c.asOf}::date AND p."endDate">${c.asOf}::date
    AND p.mode<>'WHOLE_CLASS' ${q.subjectId ? Prisma.sql`AND p."subjectId"=${q.subjectId}::uuid` : Prisma.empty}
    AND NOT EXISTS(SELECT 1 FROM "GroupMember" m JOIN "TeachingGroup" g ON g.id=m."groupId" AND g."schoolId"=m."schoolId" WHERE m."schoolId"=e."schoolId" AND m."enrollmentId"=e.id AND g."schemeId"=p."schemeId" AND m."startDate"<=${c.asOf}::date AND m."endDate">${c.asOf}::date)
    ORDER BY cl.grade,cl.code,s."lastName",s.id LIMIT 10001`);
  cap(unassigned);
  const tablePeople = table(
    "pupils",
    "O‘quvchilar ro‘yxati",
    cols([
      ["studentNo", "Ichki raqam"],
      ["name", "O‘quvchi"],
      ["classCode", "Sinf"],
      ["statusLabel", "Holat"],
    ]),
    selected.map((p) => ({ ...p, statusLabel: "Sinfga biriktirilgan" })),
    "full",
  );
  const capacity = classRows.reduce((n, cl) => n + Number(cl.capacity), 0);
  let metrics = [
    metric("pupils", "Jami o‘quvchi", selected.length),
    metric("classes", "Sinflar", classes.length),
    metric(
      "capacity",
      "Sinf to‘ldirilishi",
      pct(selected.length, capacity),
      "percent",
      "blue",
      "Sig‘imga nisbatan",
    ),
    metric(
      "unassigned",
      "Biriktirilmagan",
      new Set(unassigned.map((p) => p.id)).size,
      "number",
      "amber",
      "Guruhlarga",
    ),
  ];
  let panels: StudioPanel[] = [];
  if (q.tab === "classes") {
    const membership = await tx.$queryRaw<
      { classId: string; groups: string }[]
    >(
      Prisma.sql`SELECT p."classId",string_agg(DISTINCT su.name||' '||g.name,', ' ORDER BY su.name||' '||g.name) AS groups FROM "ClassTeachingPlan" p JOIN "TeachingGroup" g ON g."schemeId"=p."schemeId" AND g."schoolId"=p."schoolId" JOIN "Subject" su ON su.id=p."subjectId" AND su."schoolId"=p."schoolId" WHERE p."schoolId"=${sid} AND p."classId" IN (${ids(classIds)}) AND p."startDate"<=${c.asOf}::date AND p."endDate">${c.asOf}::date AND g."startDate"<=${c.asOf}::date AND g."endDate">${c.asOf}::date AND g."deletedAt" IS NULL GROUP BY p."classId"`,
    );
    for (const cl of classRows)
      cl.groups = membership.find((x) => x.classId === cl.id)?.groups ?? "—";
    panels = [
      table(
        "classes",
        "Sinflar bo‘yicha o‘quvchilar soni",
        cols([
          ["classCode", "Sinf"],
          ["teacher", "Sinf rahbari"],
          ["students", "O‘quvchi", "number"],
          ["capacity", "Sig‘im", "number"],
          ["fill", "To‘ldirilish", "progress"],
          ["boys", "O‘g‘il", "number"],
          ["girls", "Qiz", "number"],
          ["unknown", "Belgilanmagan", "number"],
          ["groups", "Guruhlar"],
        ]),
        filtered(classRows, q.search),
      ),
      chart(
        "capacity",
        "Sig‘im bo‘yicha",
        "bars",
        classRows.map((x) => ({
          name: String(x.classCode),
          value: x.fill as number | null,
          id: String(x.id),
          color: Number(x.fill) > 100 ? "#c5342d" : palette[0],
        })),
      ),
    ];
  } else if (q.tab === "movements") {
    const movements = await tx.$queryRaw<StudioRow[]>(
      Prisma.sql`WITH history AS(SELECT e.*,lag(e."classId") OVER(PARTITION BY e."studentId",cl."academicYearId" ORDER BY e."startDate",e.id) AS previous FROM "ClassEnrollment" e JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId" WHERE e."schoolId"=${sid} AND e."studentId" IN (${ids(personIds)}) AND e."startDate"<e."endDate") SELECT e."studentId" AS id,e."startDate"::text AS date,s."studentNo",concat_ws(' ',s."lastName",s."firstName") AS name,cl.code AS "classCode",CASE WHEN e.previous IS NULL THEN 'Keldi' ELSE 'Ko‘chirildi' END AS kind,CASE WHEN e.previous IS NULL THEN 'Qabul' ELSE old.code||' → '||cl.code END AS reason FROM history e JOIN "Student" s ON s.id=e."studentId" AND s."schoolId"=e."schoolId" JOIN "SchoolClass" cl ON cl.id=e."classId" AND cl."schoolId"=e."schoolId" LEFT JOIN "SchoolClass" old ON old.id=e.previous AND old."schoolId"=e."schoolId" WHERE e."startDate" BETWEEN ${c.from}::date AND ${c.to}::date AND cl.id IN (${ids(classIds)}) ORDER BY e."startDate" DESC,s.id LIMIT 10001`,
    );
    cap(movements);
    for (const p of pupils)
      if (
        p.departureDate &&
        iso(p.departureDate) >= c.from &&
        iso(p.departureDate) <= c.to
      ) {
        const person = people.find((x) => x.id === p.id)!;
        if (classIds.includes(person.classId))
          movements.push({
            id: p.id,
            date: iso(p.departureDate),
            name: person.name,
            studentNo: person.studentNo,
            classCode: person.classCode,
            kind: "Ketdi",
            reason: p.departureNote || "Sabab kiritilmagan",
          });
      }
    movements.sort(
      (x, y) =>
        String(y.date).localeCompare(String(x.date)) ||
        String(x.id).localeCompare(String(y.id)),
    );
    const entered = movements.filter((x) => x.kind === "Keldi").length,
      left = movements.filter((x) => x.kind === "Ketdi").length;
    metrics = [
      metric("entered", "Kelgan", entered, "number", "green"),
      metric("left", "Ketgan", left, "number", "red"),
      metric(
        "transfers",
        "Ko‘chirilgan",
        movements.filter((x) => x.kind === "Ko‘chirildi").length,
      ),
      metric("growth", "Sof o‘sish", entered - left, "number", "green"),
    ];
    panels = [
      chart(
        "movements",
        "Kelgan va ketganlar",
        "columns",
        months(c.from, c.to)
          .filter((m) => m <= c.asOf)
          .map((m) => ({
            name: monthName(m),
            value: null,
            values: {
              entered: movements.filter(
                (x) =>
                  String(x.date).startsWith(m.slice(0, 7)) &&
                  x.kind === "Keldi",
              ).length,
              left: movements.filter(
                (x) =>
                  String(x.date).startsWith(m.slice(0, 7)) &&
                  x.kind === "Ketdi",
              ).length,
            },
          })),
        "main",
        {
          series: [
            { key: "entered", label: "Kelgan", color: palette[1] },
            { key: "left", label: "Ketgan", color: palette[3] },
          ],
        },
      ),
      chart(
        "reasons",
        "Ketish sabablari",
        "donut",
        [
          ...grouped(
            movements.filter((x) => x.kind === "Ketdi"),
            "reason",
          ),
        ].map(([name, rows]) => ({ name, value: rows.length })),
      ),
      table(
        "movements-list",
        "So‘nggi harakatlar",
        cols([
          ["date", "Sana", "date"],
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["kind", "Turi", "badge"],
          ["reason", "Izoh"],
        ]),
        filtered(movements, q.search),
        "full",
      ),
    ];
  } else if (q.tab === "groups") {
    metrics = [
      metric(
        "internal",
        "Sinf guruhlari",
        groups.filter((g) => g.mode === "Sinf guruhi").length,
      ),
      metric(
        "levels",
        "Daraja guruhlari",
        groups.filter((g) => g.mode === "Daraja guruhi").length,
      ),
      metric(
        "over",
        "Sig‘imdan oshgan",
        groups.filter((g) => Number(g.occupied) > Number(g.capacity)).length,
        "number",
        "red",
      ),
      metric(
        "unassigned",
        "Biriktirilmagan",
        new Set(unassigned.map((p) => p.id)).size,
        "number",
        "amber",
      ),
    ];
    panels = [
      chart(
        "internal",
        "Sinf guruhlari to‘liqligi",
        "bars",
        groups
          .filter((g) => g.mode === "Sinf guruhi")
          .map((g) => ({
            name: String(g.subject) + " · " + g.name,
            value: g.fill as number | null,
            id: String(g.id),
          })),
        "half",
      ),
      chart(
        "levels",
        "Daraja guruhlari",
        "bars",
        groups
          .filter((g) => g.mode === "Daraja guruhi")
          .map((g, i) => ({
            name: String(g.subject) + " · " + g.name,
            value: g.fill as number | null,
            id: String(g.id),
            color: palette[(i + 1) % palette.length],
          })),
        "half",
      ),
      table(
        "unassigned",
        "Biriktirilmagan o‘quvchilar",
        cols([
          ["name", "O‘quvchi"],
          ["classCode", "Sinf"],
          ["subject", "Qaysi fanga"],
          ["reason", "Sabab"],
        ]),
        filtered(unassigned, q.search),
        "full",
      ),
      table(
        "groups",
        "Guruhlar sig‘imi",
        cols([
          ["name", "Guruh"],
          ["subject", "Fan"],
          ["classCodes", "Sinflar"],
          ["capacity", "Sig‘im", "number"],
          ["occupied", "Biriktirilgan", "number"],
          ["free", "Bo‘sh", "number"],
          ["fill", "To‘ldirilish", "progress"],
        ]),
        filtered(groups, q.search),
        "full",
      ),
    ];
  } else if (q.tab === "parents") {
    const links = await tx.studentGuardian.findMany({
      where: {
        schoolId: sid,
        studentId: { in: selected.map((p) => p.id) },
        validFrom: { lte: new Date() },
        OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
        guardian: { active: true, deletedAt: null, mergedIntoId: null },
      },
      select: {
        studentId: true,
        guardian: {
          select: {
            id: true,
            lastName: true,
            firstName: true,
            phone: true,
            secondaryPhone: true,
            userId: true,
            lastLoginAt: true,
            cabinetBlocked: true,
          },
        },
      },
      take: 20001,
    });
    cap(links, 20000);
    const parents = new Map(links.map((l) => [l.guardian.id, l.guardian])),
      phones = new Map<string, Set<string>>();
    for (const p of parents.values())
      for (const v of [p.phone, p.secondaryPhone]) {
        const normalized = v.replace(/\D/g, "");
        if (normalized) {
          const set = phones.get(normalized) || new Set<string>();
          set.add(p.id);
          phones.set(normalized, set);
        }
      }
    const issues: StudioRow[] = [],
      allParents: StudioRow[] = [];
    for (const p of parents.values()) {
      const phone = p.phone || p.secondaryPhone,
        duplicate = [p.phone, p.secondaryPhone].some(
          (v) => (phones.get(v.replace(/\D/g, ""))?.size ?? 0) > 1,
        ),
        reason = !phone
          ? "Telefon yo‘q"
          : !/^\+?\d[\d ()-]{6,24}$/.test(phone)
            ? "Noto‘g‘ri format"
            : duplicate
              ? "Takroriy raqam"
              : !p.lastLoginAt
                ? "Kabinetga kirmagan"
                : p.cabinetBlocked
                  ? "Kabinet bloklangan"
                  : null;
      const row = {
        id: p.id,
        missingPhone: !phone,
        duplicatePhone: duplicate,
        noLogin: !p.lastLoginAt,
        guardianName: [p.lastName, p.firstName].join(" "),
        students: links
          .filter((l) => l.guardian.id === p.id)
          .map((l) => {
            const student = selected.find((x) => x.id === l.studentId);
            return student ? student.name + " · " + student.classCode : "";
          })
          .filter(Boolean)
          .join(", "),
        phone: b.masked === false ? phone : maskPhone(phone),
        problem: reason ?? "Muammo yo‘q",
      };
      allParents.push(row);
      if (reason) issues.push(row);
    }
    const all = [...parents.values()],
      entered = all.filter((p) => p.lastLoginAt).length;
    metrics = [
      metric("parents", "Ota-onalar", all.length),
      metric(
        "missing-phone",
        "Telefonsiz",
        all.filter((p) => !p.phone && !p.secondaryPhone).length,
        "number",
        "red",
      ),
      metric(
        "duplicate-phone",
        "Takroriy raqam",
        all.filter((p) =>
          [p.phone, p.secondaryPhone].some(
            (v) => (phones.get(v.replace(/\D/g, ""))?.size ?? 0) > 1,
          ),
        ).length,
        "number",
        "amber",
      ),
      metric("no-login", "Kabinetga kirmagan", all.length - entered),
    ];
    panels = [
      chart("cabinet", "Kabinet faolligi", "donut", [
        { name: "Kirgan", value: entered, color: palette[1] },
        { name: "Kirmagan", value: all.length - entered, color: palette[3] },
      ]),
      table(
        "parents",
        "Muammoli yozuvlar",
        cols([
          ["guardianName", "Ota-ona"],
          ["students", "O‘quvchilar"],
          ["phone", "Telefon"],
          ["problem", "Muammo", "badge"],
        ]),
        filtered(issues, q.search),
      ),
      table(
        "parents-all",
        "Ota-onalar tafsiloti",
        cols([
          ["guardianName", "Ota-ona"],
          ["students", "O‘quvchilar"],
          ["phone", "Telefon"],
          ["problem", "Holat", "badge"],
        ]),
        filtered(allParents, q.search),
        "full",
      ),
    ];
  } else {
    const gradeRows = [...grouped(classRows, "grade")].map(([name, rows]) => ({
      name: name + "-sinf",
      value: rows.reduce((n, r) => n + Number(r.students), 0),
    }));
    const history = await tx.classEnrollment.findMany({
      where: {
        schoolId: sid,
        studentId: { in: personIds },
        classId: { in: classIds },
        startDate: { lte: dateOnly(c.asOf) },
        endDate: { gt: dateOnly(c.from) },
      },
      select: { studentId: true, startDate: true, endDate: true },
      take: 20001,
    });
    cap(history, 20000);
    const dynamics = months(c.from, c.to)
      .filter((m) => m <= c.asOf)
      .map((m) => {
        const d = dateOnly(m);
        d.setUTCMonth(d.getUTCMonth() + 1);
        d.setUTCDate(0);
        const cut = iso(d) < c.asOf ? iso(d) : c.asOf;
        return {
          name: monthName(m),
          value: new Set(
            history
              .filter((e) => iso(e.startDate) <= cut && iso(e.endDate) > cut)
              .map((e) => e.studentId),
          ).size,
        };
      });
    panels = [
      chart(
        "grades",
        "Sinf bosqichlari bo‘yicha o‘quvchilar",
        "columns",
        gradeRows,
        "main",
      ),
      chart("gender", "O‘g‘il va qizlar", "donut", [
        {
          name: "Qizlar",
          value: selected.filter((p) => sex.get(p.id) === "FEMALE").length,
          color: "#e97ea6",
        },
        {
          name: "O‘g‘illar",
          value: selected.filter((p) => sex.get(p.id) === "MALE").length,
        },
        {
          name: "Belgilanmagan",
          value: selected.filter((p) => sex.get(p.id) === "UNKNOWN").length,
          color: "#b7c2d7",
        },
      ]),
      chart(
        "dynamics",
        "O‘quvchilar soni dinamikasi",
        "line",
        dynamics,
        "main",
      ),
      {
        id: "attention",
        title: "Diqqat talab qiladi",
        kind: "notice",
        width: "side",
        rows: [
          {
            name: "Sig‘imdan oshgan sinflar",
            value:
              classRows
                .filter((x) => Number(x.fill) > 100)
                .map((x) => x.classCode)
                .join(", ") || "Yo‘q",
            tone: "amber",
          },
          {
            name: "Guruhga biriktirilmagan",
            value: new Set(unassigned.map((p) => p.id)).size,
            tone: "red",
          },
          {
            name: "Eng to‘la sinf",
            value:
              [...classRows].sort(
                (x, y) => Number(y.students) - Number(x.students),
              )[0]?.classCode ?? "—",
            tone: "blue",
          },
        ],
      },
      tablePeople,
    ];
  }
  return {
    metrics,
    panels,
    notes: [
      "Sinf va guruh a’zoligi kesim sanasiga qaraladi. Jami son noyob o‘quvchilar bo‘yicha hisoblanadi.",
      "Jins belgilanmagan yozuvlar alohida ko‘rsatiladi. Kelgan/ketgan/ko‘chgan hodisalari manbadagi haqiqiy sanalardan olinadi.",
    ],
  };
}
