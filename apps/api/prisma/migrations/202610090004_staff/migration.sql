BEGIN;
-- CreateEnum
CREATE TYPE "StaffKind" AS ENUM ('TEACHER', 'STAFF');

-- CreateEnum
CREATE TYPE "TeacherImportStatus" AS ENUM ('VALIDATING', 'READY', 'INVALID', 'FAILED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "StaffProfile" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "userId" UUID,
    "employeeNo" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "middleName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "kind" "StaffKind" NOT NULL,
    "position" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffSubject" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "staffId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "StaffSubject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherImport" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "actorId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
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

    CONSTRAINT "TeacherImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffProfile_userId_key" ON "StaffProfile"("userId");

-- CreateIndex
CREATE INDEX "StaffProfile_schoolId_active_kind_createdAt_id_idx" ON "StaffProfile"("schoolId", "active", "kind", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StaffProfile_id_schoolId_key" ON "StaffProfile"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffProfile_schoolId_employeeNo_key" ON "StaffProfile"("schoolId", "employeeNo");

-- CreateIndex
CREATE UNIQUE INDEX "StaffProfile_userId_schoolId_key" ON "StaffProfile"("userId", "schoolId");

-- CreateIndex
CREATE INDEX "StaffSubject_staffId_active_idx" ON "StaffSubject"("staffId", "active");

-- CreateIndex
CREATE INDEX "StaffSubject_subjectId_idx" ON "StaffSubject"("subjectId");

-- CreateIndex
CREATE INDEX "TeacherImport_expiresAt_idx" ON "TeacherImport"("expiresAt");

-- CreateIndex
CREATE INDEX "TeacherImport_actorId_status_idx" ON "TeacherImport"("actorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "User_id_schoolId_key" ON "User"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_id_schoolId_key" ON "Subject"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_userId_schoolId_fkey" FOREIGN KEY ("userId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSubject" ADD CONSTRAINT "StaffSubject_staffId_schoolId_fkey" FOREIGN KEY ("staffId", "schoolId") REFERENCES "StaffProfile"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffSubject" ADD CONSTRAINT "StaffSubject_subjectId_schoolId_fkey" FOREIGN KEY ("subjectId", "schoolId") REFERENCES "Subject"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherImport" ADD CONSTRAINT "TeacherImport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherImport" ADD CONSTRAINT "TeacherImport_actorId_schoolId_fkey" FOREIGN KEY ("actorId", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_fields" CHECK ("employeeNo" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$' AND length(btrim("firstName")) BETWEEN 1 AND 100 AND length(btrim("lastName")) BETWEEN 1 AND 100 AND length("middleName") <= 100 AND length(btrim("position")) BETWEEN 1 AND 100 AND ("phone" = '' OR "phone" ~ '^\+[1-9][0-9]{7,14}$') AND "version" >= 0), ADD CONSTRAINT "StaffProfile_dates" CHECK ("startDate" BETWEEN DATE '2000-01-01' AND DATE '2099-12-31' AND (("active" AND "endDate" IS NULL) OR (NOT "active" AND "endDate" BETWEEN "startDate" AND DATE '2099-12-31')));
ALTER TABLE "StaffSubject" ADD CONSTRAINT "StaffSubject_dates" CHECK (("active" AND "endedAt" IS NULL) OR (NOT "active" AND "endedAt" >= "createdAt"));
CREATE UNIQUE INDEX "StaffSubject_one_current" ON "StaffSubject" ("staffId", "subjectId") WHERE "active";
CREATE UNIQUE INDEX "TeacherImport_one_validation" ON "TeacherImport" ("actorId") WHERE "status" = 'VALIDATING';
ALTER TABLE "TeacherImport" ADD CONSTRAINT "TeacherImport_limits" CHECK ("total" BETWEEN 0 AND 5000 AND "errors" BETWEEN 0 AND 40000 AND "accepted" BETWEEN 0 AND "total" AND "expiresAt" > "createdAt" AND length("sourceHash") = 64 AND length("templateVersion") <= 50 AND length("encryptedPreview") <= 16000000);
CREATE FUNCTION staff_subject_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
 IF NEW."active" THEN
  IF NOT EXISTS (SELECT 1 FROM "StaffProfile" WHERE "id" = NEW."staffId" AND "schoolId" = NEW."schoolId" AND "kind" = 'TEACHER') THEN RAISE EXCEPTION 'Teacher profile required'; END IF;
  IF TG_OP = 'INSERT' AND NOT EXISTS (SELECT 1 FROM "Subject" WHERE "id" = NEW."subjectId" AND "schoolId" = NEW."schoolId" AND "active") THEN RAISE EXCEPTION 'Active subject required'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER staff_subject_validate BEFORE INSERT OR UPDATE ON "StaffSubject" FOR EACH ROW EXECUTE FUNCTION staff_subject_guard();
CREATE FUNCTION staff_profile_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
 IF NEW."kind" <> 'TEACHER' AND EXISTS (SELECT 1 FROM "StaffSubject" WHERE "staffId" = NEW."id" AND "active") THEN RAISE EXCEPTION 'Teacher profile required'; END IF;
 IF NEW."userId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "User" WHERE "id" = NEW."userId" AND "schoolId" = NEW."schoolId" AND "role" IN ('TEACHER','ASSISTANT','ACCOUNTANT')) THEN RAISE EXCEPTION 'Invalid staff account'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER staff_profile_validate BEFORE INSERT OR UPDATE ON "StaffProfile" FOR EACH ROW EXECUTE FUNCTION staff_profile_guard();
-- A narrowly scoped definer trigger revokes the linked account without granting general User UPDATE to runtime.
CREATE FUNCTION staff_archive_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
 IF OLD."active" AND NOT NEW."active" AND OLD."userId" IS NOT NULL THEN
  UPDATE public."User" SET "active" = false, "securityVersion" = "securityVersion" + 1 WHERE "id" = OLD."userId" AND "schoolId" = OLD."schoolId" AND "role" IN ('TEACHER','ASSISTANT','ACCOUNTANT');
  DELETE FROM public."Session" WHERE "userId" = OLD."userId";
  DELETE FROM public."Challenge" WHERE "userId" = OLD."userId";
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER staff_archive_revoke AFTER UPDATE ON "StaffProfile" FOR EACH ROW EXECUTE FUNCTION staff_archive_account();
REVOKE ALL ON FUNCTION staff_subject_guard(), staff_profile_guard(), staff_archive_account() FROM PUBLIC;
REVOKE ALL ON "StaffProfile", "StaffSubject", "TeacherImport" FROM PUBLIC, maktabcrm_app;
GRANT SELECT ON "StaffProfile", "StaffSubject", "TeacherImport" TO maktabcrm_app;
GRANT INSERT ("id", "schoolId", "employeeNo", "lastName", "firstName", "middleName", "phone", "kind", "position", "startDate", "endDate", "active", "version", "createdAt") ON "StaffProfile" TO maktabcrm_app;
GRANT UPDATE ("employeeNo", "lastName", "firstName", "middleName", "phone", "kind", "position", "startDate", "endDate", "active", "version") ON "StaffProfile" TO maktabcrm_app;
GRANT INSERT ON "StaffSubject", "TeacherImport" TO maktabcrm_app;
GRANT UPDATE ("active", "endedAt") ON "StaffSubject" TO maktabcrm_app;
GRANT UPDATE ("status", "encryptedPreview", "total", "errors", "accepted", "failureCode") ON "TeacherImport" TO maktabcrm_app;
-- Only temporary import jobs may be deleted; business profiles and qualifications retain history.
GRANT DELETE ON "TeacherImport" TO maktabcrm_app;

COMMIT;
