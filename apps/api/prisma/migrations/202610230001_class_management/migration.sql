BEGIN;
-- No existing class, code, relationship or student history is rewritten.
-- If legacy labels collide across shifts, stop for an explicit data review.
CREATE UNIQUE INDEX "SchoolClass_year_grade_label_key" ON "SchoolClass"("academicYearId",grade,upper(label));
ALTER TABLE "SchoolClass"
 ADD COLUMN language text NOT NULL DEFAULT 'UZ' CHECK(language IN ('UZ','RU','EN','FOREIGN')),
 ADD COLUMN "homeroomTeacherId" uuid,
 ADD CONSTRAINT "SchoolClass_homeroom_school_fkey" FOREIGN KEY("homeroomTeacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId") ON DELETE RESTRICT,
 ALTER COLUMN shift SET DEFAULT 'FULL_DAY',
 ALTER COLUMN capacity SET DEFAULT 24;
GRANT UPDATE(language,"homeroomTeacherId") ON "SchoolClass" TO maktabcrm_app;
ALTER TABLE "CatalogImport" DROP CONSTRAINT "CatalogImport_kind_check";
ALTER TABLE "CatalogImport" ADD CONSTRAINT "CatalogImport_kind_check" CHECK(kind IN ('subjects','rooms','classes'));
CREATE OR REPLACE FUNCTION academic_class_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE year_status "AcademicYearStatus"; room_active BOOLEAN; teacher_active BOOLEAN;
BEGIN
 SELECT status INTO year_status FROM "AcademicYear" WHERE id=NEW."academicYearId" FOR UPDATE;
 IF year_status IN ('CLOSED','ARCHIVED') THEN RAISE EXCEPTION 'Closed academic year is read only'; END IF;
 IF NEW."mainRoomId" IS NOT NULL THEN
  SELECT active INTO room_active FROM "Room" WHERE id=NEW."mainRoomId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  IF room_active IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Room not suitable'; END IF;
 END IF;
 IF NEW."homeroomTeacherId" IS NOT NULL AND (TG_OP='INSERT' OR NEW."homeroomTeacherId" IS DISTINCT FROM OLD."homeroomTeacherId") THEN
  SELECT active AND kind='TEACHER' INTO teacher_active FROM "StaffProfile" WHERE id=NEW."homeroomTeacherId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  IF teacher_active IS DISTINCT FROM TRUE THEN RAISE EXCEPTION 'Homeroom teacher not suitable'; END IF;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
