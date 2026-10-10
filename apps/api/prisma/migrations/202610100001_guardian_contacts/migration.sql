BEGIN;
ALTER TABLE "Guardian"
  ADD COLUMN "secondaryPhone" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "email" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "telegram" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Guardian" ADD CONSTRAINT "Guardian_contacts" CHECK (
  ("secondaryPhone" = '' OR "secondaryPhone" ~ '^\+[1-9][0-9]{7,14}$')
  AND length("email") <= 254 AND "email" !~ '[[:cntrl:]]'
  AND ("telegram" = '' OR "telegram" ~ '^@[A-Za-z][A-Za-z0-9_]{4,31}$')
);
GRANT INSERT ("secondaryPhone","email","telegram"), UPDATE ("secondaryPhone","email","telegram") ON "Guardian" TO maktabcrm_app;

ALTER TABLE "StudentImport" ADD COLUMN "mode" TEXT NOT NULL DEFAULT 'CREATE', ADD COLUMN "unchanged" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StudentImport" ADD CONSTRAINT "StudentImport_mode" CHECK ("mode" IN ('CREATE','CONTACTS') AND "unchanged" BETWEEN 0 AND "total" AND "accepted"+"unchanged" <= "total");
GRANT INSERT ("mode","unchanged"), UPDATE ("unchanged") ON "StudentImport" TO maktabcrm_app;

-- Keep all historical and legacy links. New links allow one current contact;
-- a student lock prevents concurrent inserts from creating two current links.
CREATE OR REPLACE FUNCTION student_guardian_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
  PERFORM "id" FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  IF TG_OP='INSERT' THEN
    IF EXISTS (SELECT 1 FROM "StudentGuardian" WHERE "studentId"=NEW."studentId" AND "validTo" IS NULL) THEN RAISE EXCEPTION 'One current guardian required'; END IF;
    IF NOT EXISTS (SELECT 1 FROM "Guardian" WHERE "id"=NEW."guardianId" AND "schoolId"=NEW."schoolId" AND "active") OR NOT EXISTS (SELECT 1 FROM "User" WHERE "id"=NEW."confirmedById" AND "schoolId"=NEW."schoolId" AND "role"='DIRECTOR' AND "active") THEN RAISE EXCEPTION 'Director confirmed active guardian required'; END IF;
  ELSE
    IF OLD."validTo" IS NOT NULL OR NEW."validTo" IS NULL OR NEW."studentId"<>OLD."studentId" OR NEW."guardianId"<>OLD."guardianId" OR NEW."schoolId"<>OLD."schoolId" OR NEW."relationship"<>OLD."relationship" OR NEW."primaryContact"<>OLD."primaryContact" OR NEW."financialAccess"<>OLD."financialAccess" OR NEW."notifications"<>OLD."notifications" OR NEW."confirmedById"<>OLD."confirmedById" OR NEW."validFrom"<>OLD."validFrom" THEN RAISE EXCEPTION 'Guardian link immutable'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION student_guardian_guard() FROM PUBLIC;
COMMIT;
