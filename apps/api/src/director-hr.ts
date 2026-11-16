import { Prisma } from '@prisma/client';
import { AuthRequest } from './security';
import { dateOnly } from './student-rules';
import { schoolClock } from './school-clock';

/** Same dated source/closure/ordinal rules as affectedLessons. Read only. */
export async function directorAbsences(tx: Prisma.TransactionClient, r: AuthRequest) {
  const { date } = schoolClock(), today = dateOnly(date), weekday = today.getUTCDay() || 7;
  const from = new Date(today.getTime() - (weekday - 1) * 86400000), sid = r.actor.schoolId;
  const [row] = await tx.$queryRaw<{ teachers: number; affected: number; resolved: number }[]>`
    WITH absences AS (
      SELECT * FROM "TeacherAbsence" WHERE "schoolId"=${sid} AND status='ACTIVE'
        AND "startDate"<=${today} AND "endDate">=${from}
    ), affected AS (
      SELECT DISTINCT s.id,d.day::date AS date FROM absences a
      JOIN "ScheduleLesson" s ON s."schoolId"=a."schoolId" AND s."teacherId"=a."teacherId"
      JOIN "BellSlot" b ON b.id=s."slotId" AND b."schoolId"=s."schoolId"
      CROSS JOIN generate_series(${from}::date,${today}::date,'1 day'::interval) d(day)
      WHERE d.day BETWEEN a."startDate" AND a."endDate" AND s."startDate"<=d.day AND s."endDate">d.day
        AND b.weekday=EXTRACT(ISODOW FROM d.day)::int
        AND (cardinality(a.ordinals)=0 OR b.ordinal=ANY(a.ordinals))
        AND NOT EXISTS(SELECT 1 FROM "SchoolClosure" c WHERE c."schoolId"=${sid}
          AND c."cancelledAt" IS NULL AND d.day BETWEEN c."startDate" AND c."endDate")
    ) SELECT (SELECT count(DISTINCT "teacherId")::int FROM absences) AS teachers,
      count(*)::int AS affected,
      count(*) FILTER(WHERE EXISTS(SELECT 1 FROM "LessonSubstitution" x WHERE x."schoolId"=${sid}
        AND x."sourceId"=s.id AND x.date=s.date AND x.status IN('CONFIRMED','COMPLETED')
        AND x."teacherResponse"='ACCEPTED'))::int AS resolved FROM affected s`;
  return { from: from.toISOString().slice(0, 10), to: date, absentTeachers: row.teachers,
    affected: row.affected, resolved: row.resolved, unresolved: row.affected - row.resolved };
}
