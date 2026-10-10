import { Prisma, StaffKind } from "@prisma/client";
import { GroupError } from "./group-rules";
// Called inside AcademicService.write after the school lock, before changing teacher sources.
export async function assertTeacherSources(
  tx: Prisma.TransactionClient,
  schoolId: string,
  id: string,
  next: {
    active: boolean;
    kind: StaffKind;
    startDate: Date;
    endDate: Date | null;
    subjectIds: string[];
  },
) {
  const [r] = await tx.$queryRaw<{ blocked: boolean }[]>`WITH sources AS (
 SELECT a."startDate",a."endDate",s."subjectId" FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" AND g."schoolId"=a."schoolId" JOIN "GroupScheme" s ON s."id"=g."schemeId" AND s."schoolId"=g."schoolId" WHERE a."teacherId"=${id}::uuid AND a."schoolId"=${schoolId} AND g."active"
 UNION ALL SELECT "startDate","endDate","subjectId" FROM "ClassTeachingPlan" WHERE "teacherId"=${id}::uuid AND "schoolId"=${schoolId})
 SELECT EXISTS(SELECT 1 FROM sources WHERE "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (
 NOT ${next.active} OR ${next.kind}::text<>'TEACHER' OR "startDate"<${next.startDate}::date OR (${next.endDate}::date IS NOT NULL AND "endDate">${next.endDate}::date+1) OR NOT ("subjectId"=ANY(${next.subjectIds}::uuid[])))) blocked`;
  if (r.blocked) throw new GroupError("GROUP_IN_USE");
}
