BEGIN;

-- CreateEnum
CREATE TYPE "AcademicYearStatus" AS ENUM ('DRAFT', 'ACTIVE', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TermStatus" AS ENUM ('PLANNED', 'OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "ClassShift" AS ENUM ('MORNING', 'AFTERNOON', 'FULL_DAY');

-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('GENERAL', 'LAB', 'SPORT', 'OTHER');

-- CreateTable
CREATE TABLE "AcademicYear" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "name" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "AcademicYearStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademicYear_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Term" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "academicYearId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "status" "TermStatus" NOT NULL DEFAULT 'PLANNED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Term_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "type" "RoomType" NOT NULL DEFAULT 'GENERAL',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolClass" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT 'school',
    "academicYearId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "grade" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "shift" "ClassShift" NOT NULL DEFAULT 'MORNING',
    "capacity" INTEGER NOT NULL,
    "mainRoomId" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolClass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_id_schoolId_key" ON "AcademicYear"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicYear_schoolId_name_key" ON "AcademicYear"("schoolId", "name");

-- CreateIndex
CREATE INDEX "Term_schoolId_idx" ON "Term"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Term_academicYearId_order_key" ON "Term"("academicYearId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "Subject_schoolId_code_key" ON "Subject"("schoolId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Room_id_schoolId_key" ON "Room"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Room_schoolId_code_key" ON "Room"("schoolId", "code");

-- CreateIndex
CREATE INDEX "SchoolClass_schoolId_academicYearId_idx" ON "SchoolClass"("schoolId", "academicYearId");

-- CreateIndex
CREATE INDEX "SchoolClass_mainRoomId_idx" ON "SchoolClass"("mainRoomId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_academicYearId_code_key" ON "SchoolClass"("academicYearId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolClass_academicYearId_grade_label_shift_key" ON "SchoolClass"("academicYearId", "grade", "label", "shift");

-- AddForeignKey
ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Term" ADD CONSTRAINT "Term_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_academicYearId_schoolId_fkey" FOREIGN KEY ("academicYearId", "schoolId") REFERENCES "AcademicYear"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_mainRoomId_schoolId_fkey" FOREIGN KEY ("mainRoomId", "schoolId") REFERENCES "Room"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AcademicYear" ADD CONSTRAINT "AcademicYear_dates" CHECK ("startDate" <= "endDate" AND "startDate" >= DATE '2000-01-01' AND "endDate" <= DATE '2099-12-31'), ADD CONSTRAINT "AcademicYear_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100), ADD CONSTRAINT "AcademicYear_version" CHECK ("version" >= 0);
CREATE UNIQUE INDEX "AcademicYear_one_active" ON "AcademicYear" ("schoolId") WHERE "status" = 'ACTIVE';
CREATE UNIQUE INDEX "AcademicYear_name_normalized" ON "AcademicYear" ("schoolId", lower(btrim("name")));
ALTER TABLE "Term" ADD CONSTRAINT "Term_dates" CHECK ("startDate" <= "endDate"), ADD CONSTRAINT "Term_order" CHECK ("order" BETWEEN 1 AND 4), ADD CONSTRAINT "Term_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100), ADD CONSTRAINT "Term_version" CHECK ("version" >= 0);
CREATE UNIQUE INDEX "Term_one_open" ON "Term" ("academicYearId") WHERE "status" = 'OPEN';
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_code" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'), ADD CONSTRAINT "Subject_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100), ADD CONSTRAINT "Subject_version" CHECK ("version" >= 0);
ALTER TABLE "Room" ADD CONSTRAINT "Room_code" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'), ADD CONSTRAINT "Room_name" CHECK (length(btrim("name")) BETWEEN 1 AND 100), ADD CONSTRAINT "Room_capacity" CHECK ("capacity" BETWEEN 1 AND 5000), ADD CONSTRAINT "Room_version" CHECK ("version" >= 0);
ALTER TABLE "SchoolClass" ADD CONSTRAINT "SchoolClass_code" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'), ADD CONSTRAINT "SchoolClass_grade" CHECK ("grade" BETWEEN 1 AND 11), ADD CONSTRAINT "SchoolClass_label" CHECK (length(btrim("label")) BETWEEN 1 AND 20), ADD CONSTRAINT "SchoolClass_capacity" CHECK ("capacity" BETWEEN 1 AND 500), ADD CONSTRAINT "SchoolClass_version" CHECK ("version" >= 0);

CREATE FUNCTION academic_year_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."status" IN ('CLOSED','ARCHIVED') AND (NEW."name" <> OLD."name" OR NEW."startDate" <> OLD."startDate" OR NEW."endDate" <> OLD."endDate" OR NOT (OLD."status" = 'CLOSED' AND NEW."status" = 'ARCHIVED')) THEN
    RAISE EXCEPTION 'Closed academic year is read only';
  END IF;
  IF OLD."status" = 'ACTIVE' AND NEW."status" IN ('DRAFT','ARCHIVED') THEN RAISE EXCEPTION 'Active academic year must be closed first'; END IF;
  IF EXISTS (SELECT 1 FROM "Term" WHERE "academicYearId" = OLD."id" AND ("startDate" < NEW."startDate" OR "endDate" > NEW."endDate")) THEN RAISE EXCEPTION 'Term outside academic year'; END IF;
  IF NEW."status" = 'CLOSED' AND EXISTS (SELECT 1 FROM "Term" WHERE "academicYearId" = OLD."id" AND "status" <> 'CLOSED') THEN RAISE EXCEPTION 'Close terms first'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER academic_year_validate BEFORE UPDATE ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION academic_year_guard();

CREATE FUNCTION academic_term_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent "AcademicYear"%ROWTYPE;
BEGIN
  SELECT * INTO parent FROM "AcademicYear" WHERE "id" = NEW."academicYearId" FOR UPDATE;
  IF parent."status" IN ('CLOSED','ARCHIVED') THEN RAISE EXCEPTION 'Closed academic year is read only'; END IF;
  IF TG_OP = 'UPDATE' AND OLD."status" = 'CLOSED' THEN RAISE EXCEPTION 'Closed term is read only'; END IF;
  IF NEW."status" = 'OPEN' AND parent."status" <> 'ACTIVE' THEN RAISE EXCEPTION 'Open term requires active academic year'; END IF;
  IF NEW."startDate" < parent."startDate" OR NEW."endDate" > parent."endDate" THEN RAISE EXCEPTION 'Term outside academic year'; END IF;
  IF EXISTS (SELECT 1 FROM "Term" WHERE "academicYearId" = NEW."academicYearId" AND "id" <> NEW."id" AND "startDate" <= NEW."endDate" AND "endDate" >= NEW."startDate") THEN RAISE EXCEPTION 'Terms overlap'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER academic_term_validate BEFORE INSERT OR UPDATE ON "Term" FOR EACH ROW EXECUTE FUNCTION academic_term_guard();

CREATE FUNCTION academic_class_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE year_status "AcademicYearStatus"; room_capacity INTEGER; room_active BOOLEAN;
BEGIN
  SELECT "status" INTO year_status FROM "AcademicYear" WHERE "id" = NEW."academicYearId" FOR UPDATE;
  IF year_status IN ('CLOSED','ARCHIVED') THEN RAISE EXCEPTION 'Closed academic year is read only'; END IF;
  IF NEW."mainRoomId" IS NOT NULL THEN
    SELECT "capacity", "active" INTO room_capacity, room_active FROM "Room" WHERE "id" = NEW."mainRoomId" AND "schoolId" = NEW."schoolId" FOR UPDATE;
    IF NOT room_active OR room_capacity < NEW."capacity" THEN RAISE EXCEPTION 'Room not suitable'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER academic_class_validate BEFORE INSERT OR UPDATE ON "SchoolClass" FOR EACH ROW EXECUTE FUNCTION academic_class_guard();
CREATE FUNCTION academic_room_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "SchoolClass" c JOIN "AcademicYear" y ON y."id" = c."academicYearId" WHERE c."mainRoomId" = OLD."id" AND c."active" AND y."status" IN ('DRAFT','ACTIVE') AND (NOT NEW."active" OR c."capacity" > NEW."capacity")) THEN RAISE EXCEPTION 'Room used by active class'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER academic_room_validate BEFORE UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION academic_room_guard();

REVOKE ALL ON "AcademicYear", "Term", "Subject", "Room", "SchoolClass" FROM PUBLIC, maktabcrm_app;
GRANT SELECT, INSERT ON "AcademicYear", "Term", "Subject", "Room", "SchoolClass" TO maktabcrm_app;
GRANT UPDATE ("name", "startDate", "endDate", "status", "version") ON "AcademicYear" TO maktabcrm_app;
GRANT UPDATE ("name", "order", "startDate", "endDate", "status", "version") ON "Term" TO maktabcrm_app;
GRANT UPDATE ("code", "name", "active", "version") ON "Subject" TO maktabcrm_app;
GRANT UPDATE ("code", "name", "capacity", "type", "active", "version") ON "Room" TO maktabcrm_app;
GRANT UPDATE ("code", "grade", "label", "shift", "capacity", "mainRoomId", "active", "version") ON "SchoolClass" TO maktabcrm_app;
REVOKE ALL ON FUNCTION academic_year_guard(), academic_term_guard(), academic_class_guard(), academic_room_guard() FROM PUBLIC;
COMMIT;
