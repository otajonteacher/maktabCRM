BEGIN;
-- CreateEnum
CREATE TYPE "TeachingMode" AS ENUM ('WHOLE_CLASS', 'INTERNAL_GROUP', 'LEVEL_GROUP');

-- CreateTable
CREATE TABLE "GroupScheme" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "academicYearId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mode" "TeachingMode" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupScheme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassTeachingPlan" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "classId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "schemeId" UUID,
    "teacherId" UUID,
    "mode" "TeachingMode" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassTeachingPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeachingGroup" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "schemeId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT '',
    "capacity" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeachingGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupTeacherAssignment" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "groupId" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupTeacherAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupMember" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "schemeId" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "planId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GroupMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupImport" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "actorId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "schemeId" UUID NOT NULL,
    "status" "TeacherImportStatus" NOT NULL DEFAULT 'VALIDATING',
    "sourceHash" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "encryptedPreview" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "accepted" INTEGER NOT NULL DEFAULT 0,
    "unchanged" INTEGER NOT NULL DEFAULT 0,
    "failureCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GroupImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GroupScheme_schoolId_academicYearId_active_createdAt_id_idx" ON "GroupScheme"("schoolId", "academicYearId", "active", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "GroupScheme_id_schoolId_key" ON "GroupScheme"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "GroupScheme_academicYearId_code_key" ON "GroupScheme"("academicYearId", "code");

-- CreateIndex
CREATE INDEX "ClassTeachingPlan_schoolId_classId_subjectId_startDate_endD_idx" ON "ClassTeachingPlan"("schoolId", "classId", "subjectId", "startDate", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "ClassTeachingPlan_id_schemeId_schoolId_key" ON "ClassTeachingPlan"("id", "schemeId", "schoolId");

-- CreateIndex
CREATE INDEX "TeachingGroup_schoolId_schemeId_active_createdAt_id_idx" ON "TeachingGroup"("schoolId", "schemeId", "active", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingGroup_id_schoolId_key" ON "TeachingGroup"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingGroup_id_schemeId_schoolId_key" ON "TeachingGroup"("id", "schemeId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "TeachingGroup_schemeId_code_key" ON "TeachingGroup"("schemeId", "code");

-- CreateIndex
CREATE INDEX "GroupTeacherAssignment_groupId_startDate_endDate_idx" ON "GroupTeacherAssignment"("groupId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "GroupTeacherAssignment_teacherId_endDate_idx" ON "GroupTeacherAssignment"("teacherId", "endDate");

-- CreateIndex
CREATE INDEX "GroupMember_groupId_startDate_endDate_idx" ON "GroupMember"("groupId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "GroupMember_schoolId_schemeId_studentId_startDate_endDate_idx" ON "GroupMember"("schoolId", "schemeId", "studentId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "GroupMember_enrollmentId_idx" ON "GroupMember"("enrollmentId");

-- CreateIndex
CREATE INDEX "GroupMember_planId_idx" ON "GroupMember"("planId");

-- CreateIndex
CREATE INDEX "GroupImport_expiresAt_idx" ON "GroupImport"("expiresAt");

-- CreateIndex
CREATE INDEX "GroupImport_actorId_status_idx" ON "GroupImport"("actorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ClassEnrollment_id_schoolId_key" ON "ClassEnrollment"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "GroupScheme" ADD CONSTRAINT "GroupScheme_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupScheme" ADD CONSTRAINT "GroupScheme_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupScheme" ADD CONSTRAINT "GroupScheme_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeachingPlan" ADD CONSTRAINT "ClassTeachingPlan_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "SchoolClass"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeachingPlan" ADD CONSTRAINT "ClassTeachingPlan_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeachingPlan" ADD CONSTRAINT "ClassTeachingPlan_schemeId_schoolId_fkey" FOREIGN KEY ("schemeId", "schoolId") REFERENCES "GroupScheme"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassTeachingPlan" ADD CONSTRAINT "ClassTeachingPlan_teacherId_schoolId_fkey" FOREIGN KEY ("teacherId", "schoolId") REFERENCES "StaffProfile"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeachingGroup" ADD CONSTRAINT "TeachingGroup_schemeId_schoolId_fkey" FOREIGN KEY ("schemeId", "schoolId") REFERENCES "GroupScheme"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupTeacherAssignment" ADD CONSTRAINT "GroupTeacherAssignment_groupId_schoolId_fkey" FOREIGN KEY ("groupId", "schoolId") REFERENCES "TeachingGroup"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupTeacherAssignment" ADD CONSTRAINT "GroupTeacherAssignment_teacherId_schoolId_fkey" FOREIGN KEY ("teacherId", "schoolId") REFERENCES "StaffProfile"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_groupId_schemeId_schoolId_fkey" FOREIGN KEY ("groupId", "schemeId", "schoolId") REFERENCES "TeachingGroup"("id", "schemeId", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_planId_schemeId_schoolId_fkey" FOREIGN KEY ("planId", "schemeId", "schoolId") REFERENCES "ClassTeachingPlan"("id", "schemeId", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupMember" ADD CONSTRAINT "GroupMember_enrollmentId_schoolId_fkey" FOREIGN KEY ("enrollmentId", "schoolId") REFERENCES "ClassEnrollment"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupImport" ADD CONSTRAINT "GroupImport_actorId_schoolId_fkey" FOREIGN KEY ("actorId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupImport" ADD CONSTRAINT "GroupImport_schemeId_schoolId_fkey" FOREIGN KEY ("schemeId", "schoolId") REFERENCES "GroupScheme"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- All periods are half-open. Empty periods are retained cancelled history.
ALTER TABLE "GroupImport" ADD CHECK ("total" BETWEEN 0 AND 5000), ADD CHECK ("errors" BETWEEN 0 AND 20000), ADD CHECK ("accepted">=0 AND "unchanged">=0 AND "accepted"+"unchanged"<="total"), ADD CHECK (("status" NOT IN ('COMPLETED','CANCELLED')) OR "encryptedPreview" IS NULL);
ALTER TABLE "GroupScheme" ADD CHECK ("startDate" < "endDate"), ADD CHECK ("mode" <> 'WHOLE_CLASS'), ADD CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'), ADD CHECK (length(btrim("name")) BETWEEN 1 AND 100);
ALTER TABLE "ClassTeachingPlan" ADD CHECK ("startDate" <= "endDate"), ADD CHECK (("mode"='WHOLE_CLASS' AND "schemeId" IS NULL AND "teacherId" IS NOT NULL) OR ("mode"<>'WHOLE_CLASS' AND "schemeId" IS NOT NULL AND "teacherId" IS NULL));
ALTER TABLE "TeachingGroup" ADD CHECK ("startDate" < "endDate"), ADD CHECK ("capacity" BETWEEN 1 AND 500), ADD CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'), ADD CHECK (length(btrim("name")) BETWEEN 1 AND 100), ADD CHECK (length("level") <= 100);
ALTER TABLE "GroupMember" ADD CHECK ("startDate" <= "endDate");
ALTER TABLE "GroupTeacherAssignment" ADD CHECK ("startDate" <= "endDate");
ALTER TABLE "ClassTeachingPlan" ADD CONSTRAINT teaching_plan_no_overlap EXCLUDE USING gist ("classId" WITH =,"subjectId" WITH =,daterange("startDate","endDate",'[)') WITH &&);
ALTER TABLE "GroupMember" ADD CONSTRAINT group_member_no_overlap EXCLUDE USING gist ("studentId" WITH =,"schemeId" WITH =,daterange("startDate","endDate",'[)') WITH &&);
ALTER TABLE "GroupTeacherAssignment" ADD CONSTRAINT group_teacher_no_overlap EXCLUDE USING gist ("groupId" WITH =,daterange("startDate","endDate",'[)') WITH &&);

CREATE FUNCTION group_year_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE y "AcademicYear";
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=NEW."academicYearId" AND "schoolId"=NEW."schoolId";
  IF y."id" IS NULL OR y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<y."startDate" OR NEW."endDate">y."endDate"+1 THEN RAISE EXCEPTION 'Group year/range invalid'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Subject" WHERE "id"=NEW."subjectId" AND "schoolId"=NEW."schoolId" AND "active") THEN RAISE EXCEPTION 'Group subject invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."academicYearId",NEW."subjectId",NEW."mode",NEW."startDate",NEW."endDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."academicYearId",OLD."subjectId",OLD."mode",OLD."startDate",OLD."endDate",OLD."createdAt") THEN RAISE EXCEPTION 'Group scope immutable'; END IF;
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "schemeId"=NEW."id" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND "startDate"<"endDate") THEN RAISE EXCEPTION 'End class plans first'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_scheme_validate BEFORE INSERT OR UPDATE ON "GroupScheme" FOR EACH ROW EXECUTE FUNCTION group_year_guard();

CREATE FUNCTION group_plan_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE c "SchoolClass"; y "AcademicYear"; s "GroupScheme";
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO c FROM "SchoolClass" WHERE "id"=NEW."classId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=c."academicYearId";
  IF c."id" IS NULL OR y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<y."startDate" OR NEW."endDate">y."endDate"+1 THEN RAISE EXCEPTION 'Plan year/range invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."classId",NEW."subjectId",NEW."mode",NEW."schemeId",NEW."teacherId",NEW."startDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."classId",OLD."subjectId",OLD."mode",OLD."schemeId",OLD."teacherId",OLD."startDate",OLD."createdAt") OR NEW."endDate">OLD."endDate" THEN RAISE EXCEPTION 'Plan history immutable'; END IF;
    RETURN NEW;
  END IF;
  IF NOT c."active" OR NOT EXISTS (SELECT 1 FROM "Subject" WHERE "id"=NEW."subjectId" AND "schoolId"=NEW."schoolId" AND "active") THEN RAISE EXCEPTION 'Plan source inactive'; END IF;
  IF NEW."schemeId" IS NOT NULL THEN
    SELECT * INTO s FROM "GroupScheme" WHERE "id"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
    IF s."id" IS NULL OR NOT s."active" OR s."subjectId"<>NEW."subjectId" OR s."academicYearId"<>c."academicYearId" OR s."mode"<>NEW."mode" OR NEW."startDate"<s."startDate" OR NEW."endDate">s."endDate" THEN RAISE EXCEPTION 'Plan scheme invalid'; END IF;
    IF s."mode"='INTERNAL_GROUP' AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "schemeId"=s."id" AND "classId"<>NEW."classId") THEN RAISE EXCEPTION 'Internal groups require one class'; END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM "StaffProfile" t JOIN "StaffSubject" a ON a."staffId"=t."id" AND a."schoolId"=t."schoolId" WHERE t."id"=NEW."teacherId" AND t."schoolId"=NEW."schoolId" AND t."kind"='TEACHER' AND t."active" AND a."active" AND a."subjectId"=NEW."subjectId" AND t."startDate"<=NEW."startDate" AND (t."endDate" IS NULL OR t."endDate"+1>=NEW."endDate")) THEN RAISE EXCEPTION 'Plan teacher invalid'; END IF;
  END IF;
  IF NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'Plan empty'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_plan_validate BEFORE INSERT OR UPDATE ON "ClassTeachingPlan" FOR EACH ROW EXECUTE FUNCTION group_plan_guard();

CREATE FUNCTION teaching_group_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE s "GroupScheme"; y "AcademicYear"; peak int;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  -- Version bumps from member/teacher triggers change no business fields.
  IF TG_OP='UPDATE' AND (NEW."id",NEW."schoolId",NEW."schemeId",NEW."code",NEW."name",NEW."level",NEW."capacity",NEW."startDate",NEW."endDate",NEW."active",NEW."createdAt") IS NOT DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."code",OLD."name",OLD."level",OLD."capacity",OLD."startDate",OLD."endDate",OLD."active",OLD."createdAt") THEN RETURN NEW; END IF;
  SELECT * INTO s FROM "GroupScheme" WHERE "id"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=s."academicYearId";
  IF s."id" IS NULL OR y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<s."startDate" OR NEW."endDate">s."endDate" THEN RAISE EXCEPTION 'Group range invalid'; END IF;
  IF TG_OP='INSERT' AND NOT s."active" THEN RAISE EXCEPTION 'Scheme inactive'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."schemeId",NEW."startDate",NEW."endDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."startDate",OLD."endDate",OLD."createdAt") THEN RAISE EXCEPTION 'Group identity immutable'; END IF;
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "GroupMember" WHERE "groupId"=NEW."id" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Group has members'; END IF;
    SELECT COALESCE(MAX(seats),0) INTO peak FROM (SELECT SUM(SUM(delta)) OVER (ORDER BY "eventDate") seats FROM (SELECT "startDate" "eventDate",1 delta FROM "GroupMember" WHERE "groupId"=NEW."id" AND "startDate"<"endDate" UNION ALL SELECT "endDate",-1 FROM "GroupMember" WHERE "groupId"=NEW."id" AND "startDate"<"endDate") e GROUP BY "eventDate") p;
    IF peak>NEW."capacity" THEN RAISE EXCEPTION 'Group capacity below history'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER teaching_group_validate BEFORE INSERT OR UPDATE ON "TeachingGroup" FOR EACH ROW EXECUTE FUNCTION teaching_group_guard();

CREATE FUNCTION group_teacher_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
    IF NOT g."active" OR NOT s."active" OR NEW."startDate">=NEW."endDate" OR NOT EXISTS (SELECT 1 FROM "StaffProfile" t JOIN "StaffSubject" a ON a."staffId"=t."id" AND a."schoolId"=t."schoolId" WHERE t."id"=NEW."teacherId" AND t."schoolId"=NEW."schoolId" AND t."kind"='TEACHER' AND t."active" AND a."active" AND a."subjectId"=s."subjectId" AND t."startDate"<=NEW."startDate" AND (t."endDate" IS NULL OR t."endDate"+1>=NEW."endDate")) THEN RAISE EXCEPTION 'Teacher invalid'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_teacher_validate BEFORE INSERT OR UPDATE ON "GroupTeacherAssignment" FOR EACH ROW EXECUTE FUNCTION group_teacher_guard();

CREATE FUNCTION group_member_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g "TeachingGroup"; p "ClassTeachingPlan"; e "ClassEnrollment"; s "Student"; peak int;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO g FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schemeId"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO p FROM "ClassTeachingPlan" WHERE "id"=NEW."planId" AND "schemeId"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO e FROM "ClassEnrollment" WHERE "id"=NEW."enrollmentId" AND "schoolId"=NEW."schoolId";
  IF g."id" IS NULL OR p."id" IS NULL OR e."id" IS NULL OR e."studentId"<>NEW."studentId" OR e."classId"<>p."classId" OR (NEW."startDate"<NEW."endDate" AND (NEW."startDate"<GREATEST(g."startDate",p."startDate",e."startDate") OR NEW."endDate">LEAST(g."endDate",p."endDate",e."endDate"))) THEN RAISE EXCEPTION 'Member source/range invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."schemeId",NEW."groupId",NEW."planId",NEW."studentId",NEW."enrollmentId",NEW."startDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."groupId",OLD."planId",OLD."studentId",OLD."enrollmentId",OLD."startDate",OLD."createdAt") OR NEW."endDate">OLD."endDate" THEN RAISE EXCEPTION 'Member history immutable'; END IF;
    -- Closing a source enrollment/plan before the member began retains a zero-length cancelled row.
    RETURN NEW;
  END IF;
  SELECT * INTO s FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId";
  IF s."status"<>'ACTIVE' OR NOT g."active" OR NOT EXISTS (SELECT 1 FROM "GroupScheme" gs JOIN "AcademicYear" y ON y."id"=gs."academicYearId" WHERE gs."id"=NEW."schemeId" AND gs."active" AND y."status" IN ('DRAFT','ACTIVE')) OR NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'Member inactive/date invalid'; END IF;
  IF NOT COALESCE((SELECT range_agg(daterange("startDate","endDate",'[)')) @> daterange(NEW."startDate",NEW."endDate",'[)') FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."groupId" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate"),false) THEN RAISE EXCEPTION 'Member teacher coverage required'; END IF;
  SELECT COALESCE(MAX(seats),0) INTO peak FROM (SELECT SUM(SUM(delta)) OVER (ORDER BY "eventDate") seats FROM (SELECT GREATEST("startDate",NEW."startDate") "eventDate",1 delta FROM "GroupMember" WHERE "groupId"=NEW."groupId" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate" UNION ALL SELECT LEAST("endDate",NEW."endDate"),-1 FROM "GroupMember" WHERE "groupId"=NEW."groupId" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate") ev GROUP BY "eventDate") totals;
  IF peak>=g."capacity" THEN RAISE EXCEPTION 'Member capacity exceeded'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_member_validate BEFORE INSERT OR UPDATE ON "GroupMember" FOR EACH ROW EXECUTE FUNCTION group_member_guard();

CREATE FUNCTION group_source_closed() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW."endDate"<OLD."endDate" THEN
    IF TG_TABLE_NAME='ClassEnrollment' THEN
      UPDATE "GroupMember" SET "endDate"=GREATEST("startDate",NEW."endDate") WHERE "enrollmentId"=NEW."id" AND "endDate">NEW."endDate" AND "startDate"<"endDate";
    ELSE
      UPDATE "GroupMember" SET "endDate"=GREATEST("startDate",NEW."endDate") WHERE "planId"=NEW."id" AND "endDate">NEW."endDate" AND "startDate"<"endDate";
      UPDATE "GroupScheme" SET "version"="version"+1 WHERE "id"=NEW."schemeId";
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_enrollment_closed AFTER UPDATE OF "endDate" ON "ClassEnrollment" FOR EACH ROW EXECUTE FUNCTION group_source_closed();
CREATE TRIGGER group_plan_closed AFTER UPDATE OF "endDate" ON "ClassTeachingPlan" FOR EACH ROW EXECUTE FUNCTION group_source_closed();

CREATE FUNCTION group_version_touch() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  UPDATE "TeachingGroup" SET "version"="version"+1 WHERE "id"=NEW."groupId";
  RETURN NEW;
END $$;
CREATE TRIGGER group_member_version AFTER INSERT OR UPDATE ON "GroupMember" FOR EACH ROW EXECUTE FUNCTION group_version_touch();
CREATE TRIGGER group_teacher_version AFTER INSERT OR UPDATE ON "GroupTeacherAssignment" FOR EACH ROW EXECUTE FUNCTION group_version_touch();

-- Stop source metadata from making future teaching assignments invalid.
CREATE FUNCTION group_sources_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  IF TG_TABLE_NAME='AcademicYear' THEN
    IF NEW."status" NOT IN ('DRAFT','ACTIVE') AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" p JOIN "SchoolClass" c ON c."id"=p."classId" WHERE c."academicYearId"=NEW."id" AND p."endDate">d AND p."startDate"<p."endDate") THEN RAISE EXCEPTION 'Year has active plans'; END IF;
    IF EXISTS (SELECT 1 FROM "GroupScheme" WHERE "academicYearId"=NEW."id" AND ("startDate"<NEW."startDate" OR "endDate">NEW."endDate"+1)) OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" p JOIN "SchoolClass" c ON c."id"=p."classId" WHERE c."academicYearId"=NEW."id" AND (p."startDate"<NEW."startDate" OR p."endDate">NEW."endDate"+1)) THEN RAISE EXCEPTION 'Year has teaching history'; END IF;
  ELSIF TG_TABLE_NAME='SchoolClass' THEN
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "classId"=NEW."id" AND "endDate">d AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Class has teaching plans'; END IF;
  ELSIF TG_TABLE_NAME='Subject' THEN
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "subjectId"=NEW."id" AND "endDate">d AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Subject has teaching plans'; END IF;
  ELSIF TG_TABLE_NAME='StaffProfile' THEN
    IF (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."endDate" IS NOT NULL OR NEW."startDate"<>OLD."startDate") AND (EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" WHERE a."teacherId"=NEW."id" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate" AND (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."startDate">a."startDate" OR (NEW."endDate" IS NOT NULL AND NEW."endDate"+1<a."endDate"))) OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "teacherId"=NEW."id" AND "endDate">d AND "startDate"<"endDate" AND (NOT NEW."active" OR NEW."kind"<>'TEACHER' OR NEW."startDate">"startDate" OR (NEW."endDate" IS NOT NULL AND NEW."endDate"+1<"endDate")))) THEN RAISE EXCEPTION 'Teacher has assignments'; END IF;
  ELSIF TG_TABLE_NAME='StaffSubject' THEN
    IF NOT NEW."active" AND (EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" JOIN "GroupScheme" s ON s."id"=g."schemeId" WHERE a."teacherId"=NEW."staffId" AND s."subjectId"=NEW."subjectId" AND g."active" AND a."endDate">d AND a."startDate"<a."endDate") OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "teacherId"=NEW."staffId" AND "subjectId"=NEW."subjectId" AND "endDate">d AND "startDate"<"endDate")) THEN RAISE EXCEPTION 'Teacher subject assigned'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER group_year_source BEFORE UPDATE ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION group_sources_guard();
CREATE TRIGGER group_class_source BEFORE UPDATE ON "SchoolClass" FOR EACH ROW EXECUTE FUNCTION group_sources_guard();
CREATE TRIGGER group_subject_source BEFORE UPDATE ON "Subject" FOR EACH ROW EXECUTE FUNCTION group_sources_guard();
CREATE TRIGGER group_staff_source BEFORE UPDATE ON "StaffProfile" FOR EACH ROW EXECUTE FUNCTION group_sources_guard();
CREATE TRIGGER group_staff_subject_source BEFORE UPDATE ON "StaffSubject" FOR EACH ROW EXECUTE FUNCTION group_sources_guard();

GRANT SELECT,INSERT ON "GroupScheme","ClassTeachingPlan","TeachingGroup","GroupTeacherAssignment","GroupMember","GroupImport" TO maktabcrm_app;
GRANT UPDATE ("code","name","active","version") ON "GroupScheme" TO maktabcrm_app;
GRANT UPDATE ("endDate","version") ON "ClassTeachingPlan" TO maktabcrm_app;
GRANT UPDATE ("code","name","level","capacity","active","version") ON "TeachingGroup" TO maktabcrm_app;
GRANT UPDATE ("endDate") ON "GroupTeacherAssignment","GroupMember" TO maktabcrm_app;
GRANT UPDATE ("status","encryptedPreview","total","errors","accepted","unchanged","failureCode"),DELETE ON "GroupImport" TO maktabcrm_app;
REVOKE ALL ON FUNCTION group_year_guard(),group_plan_guard(),teaching_group_guard(),group_teacher_guard(),group_member_guard(),group_source_closed(),group_version_touch(),group_sources_guard() FROM PUBLIC;

COMMIT;
