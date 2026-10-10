BEGIN;
-- Trusted PostgreSQL extension supplies UUID operators for the non-overlap constraint.
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('READY', 'ACTIVE', 'PAUSED', 'WITHDRAWN', 'GRADUATED');

-- CreateEnum
CREATE TYPE "StudentGender" AS ENUM ('UNKNOWN', 'MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "GuardianRelationship" AS ENUM ('MOTHER', 'FATHER', 'GUARDIAN', 'OTHER');

-- CreateTable
CREATE TABLE "Student" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "userId" UUID,
    "studentNo" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT NOT NULL DEFAULT '',
    "birthDate" DATE,
    "gender" "StudentGender" NOT NULL DEFAULT 'UNKNOWN',
    "status" "StudentStatus" NOT NULL DEFAULT 'READY',
    "version" INTEGER NOT NULL DEFAULT 0,
    "importId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassEnrollment" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Guardian" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "userId" UUID,
    "lastName" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Guardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentGuardian" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "studentId" UUID NOT NULL,
    "guardianId" UUID NOT NULL,
    "relationship" "GuardianRelationship" NOT NULL,
    "primaryContact" BOOLEAN NOT NULL DEFAULT false,
    "financialAccess" BOOLEAN NOT NULL DEFAULT false,
    "notifications" BOOLEAN NOT NULL DEFAULT false,
    "confirmedById" UUID NOT NULL,
    "validFrom" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validTo" TIMESTAMPTZ(3),

    CONSTRAINT "StudentGuardian_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentImport" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "actorId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "status" "TeacherImportStatus" NOT NULL DEFAULT 'VALIDATING',
    "sourceHash" TEXT NOT NULL,
    "templateVersion" TEXT NOT NULL,
    "encryptedPreview" TEXT,
    "total" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "accepted" INTEGER NOT NULL DEFAULT 0,
    "failureCode" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StudentImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Student_userId_key" ON "Student"("userId");

-- CreateIndex
CREATE INDEX "Student_schoolId_status_createdAt_id_idx" ON "Student"("schoolId", "status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Student_importId_idx" ON "Student"("importId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_id_schoolId_key" ON "Student"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_schoolId_studentNo_key" ON "Student"("schoolId", "studentNo");

-- CreateIndex
CREATE UNIQUE INDEX "Student_userId_schoolId_key" ON "Student"("userId", "schoolId");

-- CreateIndex
CREATE INDEX "ClassEnrollment_classId_startDate_endDate_idx" ON "ClassEnrollment"("classId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "ClassEnrollment_studentId_startDate_idx" ON "ClassEnrollment"("studentId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "Guardian_userId_key" ON "Guardian"("userId");

-- CreateIndex
CREATE INDEX "Guardian_schoolId_active_createdAt_id_idx" ON "Guardian"("schoolId", "active", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Guardian_id_schoolId_key" ON "Guardian"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Guardian_userId_schoolId_key" ON "Guardian"("userId", "schoolId");

-- CreateIndex
CREATE INDEX "StudentGuardian_studentId_validTo_idx" ON "StudentGuardian"("studentId", "validTo");

-- CreateIndex
CREATE INDEX "StudentGuardian_guardianId_validTo_idx" ON "StudentGuardian"("guardianId", "validTo");

-- CreateIndex
CREATE INDEX "StudentImport_expiresAt_idx" ON "StudentImport"("expiresAt");

-- CreateIndex
CREATE INDEX "StudentImport_actorId_status_idx" ON "StudentImport"("actorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_id_schoolId_key" ON "SchoolClass"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_userId_schoolId_fkey" FOREIGN KEY ("userId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassEnrollment" ADD CONSTRAINT "ClassEnrollment_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassEnrollment" ADD CONSTRAINT "ClassEnrollment_classId_schoolId_fkey" FOREIGN KEY ("classId", "schoolId") REFERENCES "SchoolClass"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_userId_schoolId_fkey" FOREIGN KEY ("userId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_studentId_schoolId_fkey" FOREIGN KEY ("studentId", "schoolId") REFERENCES "Student"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_guardianId_schoolId_fkey" FOREIGN KEY ("guardianId", "schoolId") REFERENCES "Guardian"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_confirmedById_schoolId_fkey" FOREIGN KEY ("confirmedById", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentImport" ADD CONSTRAINT "StudentImport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentImport" ADD CONSTRAINT "StudentImport_actorId_schoolId_fkey" FOREIGN KEY ("actorId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StudentImport" ADD CONSTRAINT "StudentImport_year_school_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE RESTRICT;
ALTER TABLE "Student" ADD CONSTRAINT "Student_fields" CHECK ("studentNo" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$' AND length(btrim("firstName")) BETWEEN 1 AND 100 AND length(btrim("lastName")) BETWEEN 1 AND 100 AND length("middleName") <= 100 AND "version" >= 0 AND ("birthDate" IS NULL OR "birthDate" BETWEEN DATE '1900-01-01' AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date));
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_fields" CHECK (length(btrim("firstName")) BETWEEN 1 AND 100 AND length(btrim("lastName")) BETWEEN 1 AND 100 AND length("middleName") <= 100 AND "version" >= 0 AND ("phone" = '' OR "phone" ~ '^\+[1-9][0-9]{7,14}$'));
ALTER TABLE "ClassEnrollment" ADD CONSTRAINT "ClassEnrollment_dates" CHECK ("startDate" <= "endDate" AND "startDate" >= DATE '2000-01-01' AND "endDate" <= DATE '2100-01-01');
ALTER TABLE "ClassEnrollment" ADD CONSTRAINT "ClassEnrollment_no_overlap" EXCLUDE USING gist ("studentId" WITH =, daterange("startDate", "endDate", '[)') WITH &&);
CREATE UNIQUE INDEX "StudentGuardian_one_current" ON "StudentGuardian" ("studentId", "guardianId") WHERE "validTo" IS NULL;
CREATE UNIQUE INDEX "StudentGuardian_one_primary" ON "StudentGuardian" ("studentId") WHERE "validTo" IS NULL AND "primaryContact";
ALTER TABLE "StudentGuardian" ADD CONSTRAINT "StudentGuardian_dates" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom");
ALTER TABLE "StudentImport" ADD CONSTRAINT "StudentImport_counts" CHECK ("total" BETWEEN 0 AND 5000 AND "errors" >= 0 AND "accepted" BETWEEN 0 AND "total");

CREATE FUNCTION student_profile_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "User" WHERE "id"=NEW."userId" AND "schoolId"=NEW."schoolId" AND "role"='STUDENT') THEN RAISE EXCEPTION 'Student account role required'; END IF;
  IF EXISTS (SELECT 1 FROM "ClassEnrollment" WHERE "studentId"=NEW."id" AND (NEW."birthDate" IS NULL OR "startDate"<NEW."birthDate")) THEN RAISE EXCEPTION 'Birth date required for enrollment'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_profile_validate BEFORE INSERT OR UPDATE ON "Student" FOR EACH ROW EXECUTE FUNCTION student_profile_guard();

CREATE FUNCTION student_enrollment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE child "Student"%ROWTYPE; target "SchoolClass"%ROWTYPE; year "AcademicYear"%ROWTYPE; peak INTEGER;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO child FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO target FROM "SchoolClass" WHERE "id"=NEW."classId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO year FROM "AcademicYear" WHERE "id"=target."academicYearId";
  IF TG_OP='UPDATE' THEN
    IF NEW."startDate"<>OLD."startDate" OR NEW."classId"<>OLD."classId" OR NEW."studentId"<>OLD."studentId" OR NEW."schoolId"<>OLD."schoolId" OR NEW."endDate">OLD."endDate" OR OLD."endDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date THEN RAISE EXCEPTION 'Enrollment history immutable'; END IF;
  ELSE
    IF NOT target."active" OR year."status" NOT IN ('DRAFT','ACTIVE') OR child."status"<>'ACTIVE' THEN RAISE EXCEPTION 'Active student class required'; END IF;
  END IF;
  IF child."birthDate" IS NULL OR NEW."startDate"<child."birthDate" OR NEW."startDate"<year."startDate" OR NEW."endDate">year."endDate"+1 OR NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date THEN RAISE EXCEPTION 'Enrollment dates invalid'; END IF;
  WITH events AS (
    SELECT GREATEST("startDate",NEW."startDate") AS day,1 AS delta FROM "ClassEnrollment" WHERE "classId"=target."id" AND "id"<>NEW."id" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate"
    UNION ALL SELECT LEAST("endDate",NEW."endDate"),-1 FROM "ClassEnrollment" WHERE "classId"=target."id" AND "id"<>NEW."id" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate"
    UNION ALL SELECT NEW."startDate",1 UNION ALL SELECT NEW."endDate",-1
  ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY day) AS seats FROM events GROUP BY day)
  SELECT COALESCE(MAX(seats),0) INTO peak FROM totals;
  IF peak>target."capacity" THEN RAISE EXCEPTION 'Class capacity exceeded'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_enrollment_validate BEFORE INSERT OR UPDATE ON "ClassEnrollment" FOR EACH ROW EXECUTE FUNCTION student_enrollment_guard();

CREATE FUNCTION student_class_capacity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE peak INTEGER; today DATE=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "ClassEnrollment" WHERE "classId"=NEW."id" AND "endDate">today AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Class has active enrollments'; END IF;
  WITH events AS (
    SELECT GREATEST("startDate",today) AS day,1 AS delta FROM "ClassEnrollment" WHERE "classId"=NEW."id" AND "endDate">today
    UNION ALL SELECT "endDate",-1 FROM "ClassEnrollment" WHERE "classId"=NEW."id" AND "endDate">today
  ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY day) AS seats FROM events GROUP BY day)
  SELECT COALESCE(MAX(seats),0) INTO peak FROM totals;
  IF peak>NEW."capacity" THEN RAISE EXCEPTION 'Class capacity exceeded'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_class_capacity_validate BEFORE UPDATE ON "SchoolClass" FOR EACH ROW EXECUTE FUNCTION student_class_capacity_guard();

CREATE FUNCTION student_year_dates_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "ClassEnrollment" e JOIN "SchoolClass" c ON c."id"=e."classId" WHERE c."academicYearId"=NEW."id" AND (e."startDate"<NEW."startDate" OR e."endDate">NEW."endDate"+1)) THEN RAISE EXCEPTION 'Year contains enrollment history'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_year_dates_validate BEFORE UPDATE ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION student_year_dates_guard();

CREATE FUNCTION student_guardian_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM "Guardian" WHERE "id"=NEW."guardianId" AND "schoolId"=NEW."schoolId" AND "active") OR NOT EXISTS (SELECT 1 FROM "User" WHERE "id"=NEW."confirmedById" AND "schoolId"=NEW."schoolId" AND "role"='DIRECTOR' AND "active") THEN RAISE EXCEPTION 'Director confirmed active guardian required'; END IF;
  ELSE
    IF OLD."validTo" IS NOT NULL OR NEW."validTo" IS NULL THEN RAISE EXCEPTION 'Guardian link immutable'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_guardian_validate BEFORE INSERT OR UPDATE ON "StudentGuardian" FOR EACH ROW EXECUTE FUNCTION student_guardian_guard();
CREATE FUNCTION guardian_profile_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  IF NEW."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "User" WHERE "id"=NEW."userId" AND "schoolId"=NEW."schoolId" AND "role"='PARENT') THEN RAISE EXCEPTION 'Parent account role required'; END IF;
  IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "StudentGuardian" WHERE "guardianId"=NEW."id" AND "validTo" IS NULL) THEN RAISE EXCEPTION 'Guardian has active links'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guardian_profile_validate BEFORE INSERT OR UPDATE ON "Guardian" FOR EACH ROW EXECUTE FUNCTION guardian_profile_guard();

REVOKE ALL ON "Student", "ClassEnrollment", "Guardian", "StudentGuardian", "StudentImport" FROM PUBLIC,maktabcrm_app;
GRANT SELECT ON "Student", "ClassEnrollment", "Guardian", "StudentGuardian", "StudentImport" TO maktabcrm_app;
GRANT INSERT ("id","schoolId","studentNo","lastName","firstName","middleName","birthDate","gender","status","version","importId","createdAt") ON "Student" TO maktabcrm_app;
GRANT UPDATE ("studentNo","lastName","firstName","middleName","birthDate","gender","status","version") ON "Student" TO maktabcrm_app;
GRANT INSERT ("id","schoolId","studentId","classId","startDate","endDate","createdAt") ON "ClassEnrollment" TO maktabcrm_app;
GRANT UPDATE ("endDate") ON "ClassEnrollment" TO maktabcrm_app;
GRANT INSERT ("id","schoolId","lastName","firstName","middleName","phone","active","version","createdAt") ON "Guardian" TO maktabcrm_app;
GRANT UPDATE ("lastName","firstName","middleName","phone","active","version") ON "Guardian" TO maktabcrm_app;
GRANT INSERT ("id","schoolId","studentId","guardianId","relationship","primaryContact","financialAccess","notifications","confirmedById","validFrom") ON "StudentGuardian" TO maktabcrm_app;
GRANT UPDATE ("validTo") ON "StudentGuardian" TO maktabcrm_app;
GRANT INSERT ("id","schoolId","actorId","sessionId","academicYearId","status","sourceHash","templateVersion","encryptedPreview","total","errors","accepted","failureCode","expiresAt","createdAt") ON "StudentImport" TO maktabcrm_app;
GRANT UPDATE ("status","encryptedPreview","errors","accepted","failureCode"),DELETE ON "StudentImport" TO maktabcrm_app;
REVOKE ALL ON FUNCTION student_profile_guard(),student_enrollment_guard(),student_class_capacity_guard(),student_year_dates_guard(),student_guardian_guard(),guardian_profile_guard() FROM PUBLIC;
COMMIT;
