-- Preserve finished scheme metadata and prevent closing teacher sources before groups.
BEGIN;

CREATE OR REPLACE FUNCTION group_year_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE y "AcademicYear";
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=NEW."academicYearId" AND "schoolId"=NEW."schoolId";
  IF y."id" IS NULL OR y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<y."startDate" OR NEW."endDate">y."endDate"+1 THEN RAISE EXCEPTION 'Group year/range invalid'; END IF;
  IF (TG_OP='INSERT' OR (TG_OP='UPDATE' AND NEW."active" AND NOT OLD."active")) AND NOT EXISTS (SELECT 1 FROM "Subject" WHERE "id"=NEW."subjectId" AND "schoolId"=NEW."schoolId" AND "active") THEN RAISE EXCEPTION 'Group subject invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."academicYearId",NEW."subjectId",NEW."mode",NEW."startDate",NEW."endDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."academicYearId",OLD."subjectId",OLD."mode",OLD."startDate",OLD."endDate",OLD."createdAt") THEN RAISE EXCEPTION 'Group scope immutable'; END IF;
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "schemeId"=NEW."id" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND "startDate"<"endDate") THEN RAISE EXCEPTION 'End class plans first'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION group_teacher_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g "TeachingGroup"; s "GroupScheme"; y "AcademicYear";
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO g FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO s FROM "GroupScheme" WHERE "id"=g."schemeId";
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=s."academicYearId";
  IF y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<g."startDate" OR NEW."endDate">g."endDate" THEN RAISE EXCEPTION 'Teacher range invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."groupId",NEW."teacherId",NEW."startDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."groupId",OLD."teacherId",OLD."startDate",OLD."createdAt") OR NEW."endDate">OLD."endDate" THEN RAISE EXCEPTION 'Teacher history immutable'; END IF;
  ELSE
    IF NOT g."active" OR NOT s."active" OR NOT EXISTS (SELECT 1 FROM "Subject" WHERE "id"=s."subjectId" AND "schoolId"=NEW."schoolId" AND "active") OR NEW."startDate">=NEW."endDate" OR NOT EXISTS (SELECT 1 FROM "StaffProfile" t JOIN "StaffSubject" a ON a."staffId"=t."id" AND a."schoolId"=t."schoolId" WHERE t."id"=NEW."teacherId" AND t."schoolId"=NEW."schoolId" AND t."kind"='TEACHER' AND t."active" AND a."active" AND a."subjectId"=s."subjectId" AND t."startDate"<=NEW."startDate" AND (t."endDate" IS NULL OR t."endDate"+1>=NEW."endDate")) THEN RAISE EXCEPTION 'Teacher invalid'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION group_sources_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  IF TG_TABLE_NAME='AcademicYear' THEN
    IF NEW."status" NOT IN ('DRAFT','ACTIVE') AND (EXISTS (SELECT 1 FROM "ClassTeachingPlan" p JOIN "SchoolClass" c ON c."id"=p."classId" WHERE c."academicYearId"=NEW."id" AND p."endDate">d AND p."startDate"<p."endDate") OR EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" JOIN "GroupScheme" s ON s."id"=g."schemeId" WHERE s."academicYearId"=NEW."id" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate")) THEN RAISE EXCEPTION 'Year has active plans'; END IF;
    IF EXISTS (SELECT 1 FROM "GroupScheme" WHERE "academicYearId"=NEW."id" AND ("startDate"<NEW."startDate" OR "endDate">NEW."endDate"+1)) OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" p JOIN "SchoolClass" c ON c."id"=p."classId" WHERE c."academicYearId"=NEW."id" AND (p."startDate"<NEW."startDate" OR p."endDate">NEW."endDate"+1)) THEN RAISE EXCEPTION 'Year has teaching history'; END IF;
  ELSIF TG_TABLE_NAME='SchoolClass' THEN
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "classId"=NEW."id" AND "endDate">d AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Class has teaching plans'; END IF;
  ELSIF TG_TABLE_NAME='Subject' THEN
    IF NOT NEW."active" AND (EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "subjectId"=NEW."id" AND "endDate">d AND "startDate"<"endDate") OR EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" JOIN "GroupScheme" s ON s."id"=g."schemeId" WHERE s."subjectId"=NEW."id" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate")) THEN RAISE EXCEPTION 'Subject has teaching plans'; END IF;
  ELSIF TG_TABLE_NAME='StaffProfile' THEN
    IF (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."endDate" IS NOT NULL OR NEW."startDate"<>OLD."startDate") AND (EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" WHERE a."teacherId"=NEW."id" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate" AND (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."startDate">a."startDate" OR (NEW."endDate" IS NOT NULL AND NEW."endDate"+1<a."endDate"))) OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "teacherId"=NEW."id" AND "endDate">d AND "startDate"<"endDate" AND (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."startDate">"startDate" OR (NEW."endDate" IS NOT NULL AND NEW."endDate"+1<"endDate")))) THEN RAISE EXCEPTION 'Teacher has assignments'; END IF;
  ELSIF TG_TABLE_NAME='StaffSubject' THEN
    IF NOT NEW."active" AND (EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" JOIN "GroupScheme" s ON s."id"=g."schemeId" WHERE a."teacherId"=NEW."staffId" AND s."subjectId"=NEW."subjectId" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate") OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "teacherId"=NEW."staffId" AND "subjectId"=NEW."subjectId" AND "endDate">d AND "startDate"<"endDate")) THEN RAISE EXCEPTION 'Teacher subject assigned'; END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION group_year_guard(),group_teacher_guard(),group_sources_guard() FROM PUBLIC;
COMMIT;
