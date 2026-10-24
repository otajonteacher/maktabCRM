import { Prisma } from "@prisma/client";
// Normalize the new prefix without renumbering historical identities.
export const studentCode = (value: string) => /^stud[0-9]+$/i.test(value.trim()) ? 'stud' + value.trim().slice(4) : value.trim().toUpperCase();
// Reuse the formatter, not its date value: every call still reads the current
// server date in Asia/Tashkent, including across midnight during long imports.
const schoolDayFormatter = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Tashkent",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const schoolToday = () => schoolDayFormatter.format(new Date());
export const dateOnly = (value: string) => new Date(value + "T00:00:00Z");
export const nextDate = (value: Date) => new Date(value.getTime() + 86400000);
// Count concurrent seats over the entire proposed interval, including transfers,
// rather than trusting the current head count or only the first admission day.
export async function enrollmentPeak(
  tx: Prisma.TransactionClient,
  classId: string,
  from: Date,
  to: Date,
) {
  const [result] = await tx.$queryRaw<{ peak: number }[]>`
    WITH events AS (
      SELECT GREATEST("startDate", ${from}::date) AS day, 1 AS delta FROM "ClassEnrollment"
        WHERE "classId"=${classId}::uuid AND "startDate"<${to}::date AND "endDate">${from}::date
      UNION ALL
      SELECT LEAST("endDate", ${to}::date) AS day, -1 AS delta FROM "ClassEnrollment"
        WHERE "classId"=${classId}::uuid AND "startDate"<${to}::date AND "endDate">${from}::date
    ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY day) AS seats FROM events GROUP BY day)
    SELECT COALESCE(MAX(seats),0)::int AS peak FROM totals`;
  return result.peak;
}
