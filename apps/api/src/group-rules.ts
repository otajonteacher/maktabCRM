import { HttpException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { dateOnly, nextDate, schoolToday } from "./student-rules";
const messages = {
  GROUP_PERIOD: "Sana haqiqiy va o‘quv yili/sxema/guruh davriga mos bo‘lsin.",
  GROUP_SOURCE: "Faol sinf, fan yoki mos guruh sxemasini tanlang.",
  GROUP_TEACHER:
    "O‘qituvchi faol, shu fanga biriktirilgan va butun davrda ishlaydigan bo‘lsin.",
  GROUP_OVERLAP:
    "Bu sinf va fan uchun tanlangan davrda rejim mavjud. Avval eski rejimni sana bilan yakunlang.",
  GROUP_INTERNAL: "Ichki guruh sxemasi faqat bitta sinf uchun yaratiladi.",
  GROUP_CAPACITY:
    "Guruh sig‘imi tanlangan davrdagi jami o‘quvchilar uchun yetarli emas.",
  GROUP_MEMBER:
    "O‘quvchi faol bo‘lishi va shu sxemadagi sinf/fan davriga mos kelishi kerak.",
  GROUP_ASSIGNED:
    "O‘quvchi shu davrda guruhga biriktirilgan. Ko‘chirish amalidan foydalaning.",
  GROUP_HISTORY:
    "Tugagan tarixni almashtirib bo‘lmaydi. Amal sanasi boshlanishdan keyin va kelajakda bo‘lmasin.",
  GROUP_IN_USE:
    "Bog‘langan o‘quvchilar yoki kelgusi fan rejimi bor. Avval ularni sana bilan yakunlang.",
  GROUP_TEACHER_DUPLICATE:
    "Bu o‘qituvchi shu sinf/fan sxemasining boshqa guruhiga tanlangan davrda biriktirilgan. Boshqa o‘qituvchini tanlang.",
  GROUP_CLASS_CAPACITY:
    "Guruhlarning jami sig‘imi sinfdagi faol o‘quvchilar sonidan oshmasin. Qolgan sig‘imni tekshiring.",
  GROUP_MINIMUM_TWO: "Sinf guruhlaridan bittasini qoldirib bo‘lmaydi. Ikkalasini o‘chirish uchun foydalanilmagan guruhni o‘chirish oynasini oching.",
  GROUP_DELETE_USED:
    "Guruhda amaldagi yoki kelgusi a’zoliklar bor. Avval o‘quvchilarni boshqa guruhga ko‘chiring yoki a’zoliklarini yakunlang, keyin o‘chiring.",
  SCHEME_DELETE_USED:
    "Sxemada faol guruh yoki amaldagi/kelgusi biriktirishlar bor. Avval guruhlarni, o‘quvchi va o‘qituvchi biriktirishlarini yakunlang yoki bo‘sh guruhlarni o‘chiring.",
  GROUP_GUARD:
    "Bog‘lanish, sana yoki tarix chekloviga zid amal rad etildi. Ro‘yxatni yangilang.",
  GROUP_EXPORT_LIMIT:
    "Eksport 5000 qator yoki 5 MiB chegarasidan oshdi. Qidirishni toraytiring yoki guruhni alohida eksport qiling. Fayl qisqartirib berilmadi.",
} as const;
export class GroupError extends HttpException {
  constructor(
    readonly code: keyof typeof messages,
    status = 409,
  ) {
    super({ code, message: messages[code] }, status);
  }
}
export function period(start: string, end: string) {
  const from = dateOnly(start),
    last = dateOnly(end);
  if (
    !Number.isFinite(from.getTime()) ||
    !Number.isFinite(last.getTime()) ||
    from.toISOString().slice(0, 10) !== start ||
    last.toISOString().slice(0, 10) !== end ||
    from > last
  )
    throw new GroupError("GROUP_PERIOD", 400);
  return { startDate: from, endDate: nextDate(last) };
}
export function actionDate(date: string) {
  const value = dateOnly(date);
  if (
    !Number.isFinite(value.getTime()) ||
    value.toISOString().slice(0, 10) !== date ||
    date > schoolToday()
  )
    throw new GroupError("GROUP_HISTORY", 400);
  return value;
}
export const teacherSelect = {
  id: true,
  employeeNo: true,
  lastName: true,
  firstName: true,
  middleName: true,
} as const;
export const classSelect = {
  id: true,
  code: true,
  grade: true,
  label: true,
  academicYearId: true,
} as const;
export const planSelect = {
  id: true,
  classId: true,
  subjectId: true,
  schemeId: true,
  mode: true,
  startDate: true,
  endDate: true,
  version: true,
  schoolClass: { select: classSelect },
  subject: { select: { id: true, name: true, code: true } },
  teacher: { select: teacherSelect },
} as const;
export const schemeSelect = {
  id: true,
  academicYearId: true,
  subjectId: true,
  code: true,
  name: true,
  mode: true,
  startDate: true,
  endDate: true,
  active: true,
  version: true,
  subject: { select: { id: true, name: true, code: true } },
  plans: {
    select: planSelect,
    orderBy: { schoolClass: { grade: "asc" as const } },
  },
} as const;
export const groupSelect = {
  deletedAt: true,
  id: true,
  schemeId: true,
  code: true,
  name: true,
  level: true,
  capacity: true,
  startDate: true,
  endDate: true,
  active: true,
  version: true,
} as const;
export async function teacherFor(
  tx: Prisma.TransactionClient,
  schoolId: string,
  id: string,
  subjectId: string,
  from: Date,
  to: Date,
) {
  const teacher = await tx.staffProfile.findFirst({
    where: {
      id,
      schoolId,
      active: true,
      kind: "TEACHER",
      startDate: { lte: from },
      OR: [
        { endDate: null },
        { endDate: { gte: new Date(to.getTime() - 86400000) } },
      ],
      subjects: {
        some: { subjectId, schoolId, active: true, subject: { active: true } },
      },
    },
    select: teacherSelect,
  });
  if (!teacher) throw new GroupError("GROUP_TEACHER");
  return teacher;
}
export async function groupPeak(
  tx: Prisma.TransactionClient,
  groupId: string,
  from: Date,
  to: Date,
) {
  const [r] = await tx.$queryRaw<
    { peak: number }[]
  >`WITH events AS (SELECT GREATEST("startDate",${from}::date) "eventDate",1 delta FROM "GroupMember" WHERE "groupId"=${groupId}::uuid AND "startDate"<${to}::date AND "endDate">${from}::date AND "startDate"<"endDate" UNION ALL SELECT LEAST("endDate",${to}::date),-1 FROM "GroupMember" WHERE "groupId"=${groupId}::uuid AND "startDate"<${to}::date AND "endDate">${from}::date AND "startDate"<"endDate"), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY "eventDate") seats FROM events GROUP BY "eventDate") SELECT COALESCE(MAX(seats),0)::int peak FROM totals`;
  return r.peak;
}

export async function internalBudget(
  tx: Prisma.TransactionClient,
  schoolId: string,
  schemeId: string,
  from: Date,
  to: Date,
  exclude: string | null = null,
) {
  const [row] = await tx.$queryRaw<
    { pupils: number; reserved: number; remaining: number }[]
  >`SELECT * FROM internal_group_budget(${schemeId}::uuid,${schoolId},${from}::date,${to}::date,${exclude}::uuid)`;
  return row;
}
export async function teacherConflicts(
  tx: Prisma.TransactionClient,
  schoolId: string,
  schemeId: string,
  from: Date,
  to: Date,
  exclude: string | null = null,
) {
  const rows = await tx.$queryRaw<
    { teacherId: string }[]
  >`SELECT DISTINCT a."teacherId" FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" AND g."schoolId"=a."schoolId" WHERE a."schoolId"=${schoolId} AND g."schemeId"=${schemeId}::uuid AND g."active" AND g."deletedAt" IS NULL AND (${exclude}::uuid IS NULL OR g."id"<>${exclude}::uuid) AND a."startDate"<a."endDate" AND a."startDate"<${to}::date AND a."endDate">${from}::date ORDER BY a."teacherId"`;
  return rows.map((r) => r.teacherId);
}
export async function teacherUsage(
  tx: Prisma.TransactionClient,
  schoolId: string,
  schemeId: string,
  from: Date,
  to: Date,
  exclude: string | null = null,
) {
  return tx.$queryRaw<{ teacherId: string; groups: number }[]>`
    SELECT a."teacherId",COUNT(DISTINCT g."id")::int AS groups
    FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" AND g."schoolId"=a."schoolId"
    WHERE a."schoolId"=${schoolId} AND g."schemeId"=${schemeId}::uuid AND g."active" AND g."deletedAt" IS NULL
      AND (${exclude}::uuid IS NULL OR g."id"<>${exclude}::uuid)
      AND a."startDate"<a."endDate" AND a."startDate"<${to}::date AND a."endDate">${from}::date
    GROUP BY a."teacherId" ORDER BY a."teacherId"`;
}

// Shared relation for roster and export: client IDs never define the school scope.
export function rosterRelation(
  schoolId: string,
  schemeId: string,
  date: Date,
  q: { q: string; state?: string; groupId?: string },
) {
  // After a bulk insert, membership statistics can still describe an empty
  // table. Keep this lookup correlated to one pupil (OFFSET 0 prevents subquery
  // flattening), so the existing school/scheme/student index is usable instead
  // of rescanning a materialized scheme roster for every pupil. Do not LIMIT:
  // preserve all matching rows and the same date/school scope for export too.
  return Prisma.sql`FROM "Student" s JOIN "ClassEnrollment" e ON e."studentId"=s."id" AND e."schoolId"=${schoolId} AND e."startDate"<=${date}::date AND e."endDate">${date}::date
    JOIN "SchoolClass" c ON c."id"=e."classId" AND c."schoolId"=${schoolId}
    JOIN "ClassTeachingPlan" p ON p."classId"=c."id" AND p."schoolId"=${schoolId} AND p."schemeId"=${schemeId}::uuid AND p."startDate"<=${date}::date AND p."endDate">${date}::date
    LEFT JOIN LATERAL (
      SELECT member."id",member."groupId",member."startDate",member."endDate"
      FROM "GroupMember" member
      WHERE member."studentId"=s."id" AND member."schemeId"=${schemeId}::uuid AND member."schoolId"=${schoolId}
        AND member."startDate"<=${date}::date AND member."endDate">${date}::date
      OFFSET 0
    ) m ON TRUE
    LEFT JOIN "TeachingGroup" g ON g."id"=m."groupId" AND g."schoolId"=${schoolId}
    WHERE s."schoolId"=${schoolId} AND (s."studentNo" ILIKE ${"%" + q.q + "%"} OR s."lastName" ILIKE ${"%" + q.q + "%"} OR s."firstName" ILIKE ${"%" + q.q + "%"})
    ${q.state === "UNASSIGNED" ? Prisma.sql`AND m."id" IS NULL` : q.state === "ASSIGNED" ? Prisma.sql`AND m."id" IS NOT NULL` : Prisma.empty}
    ${q.groupId ? Prisma.sql`AND m."groupId"=${q.groupId}::uuid` : Prisma.empty}`;
}
export async function checkInternalTeacher(
  tx: Prisma.TransactionClient,
  schoolId: string,
  scheme: { id: string; mode: string },
  teacherId: string,
  from: Date,
  to: Date,
  exclude: string | null = null,
) {
  if (
    scheme.mode === "INTERNAL_GROUP" &&
    (
      await teacherConflicts(tx, schoolId, scheme.id, from, to, exclude)
    ).includes(teacherId)
  )
    throw new GroupError("GROUP_TEACHER_DUPLICATE");
}
