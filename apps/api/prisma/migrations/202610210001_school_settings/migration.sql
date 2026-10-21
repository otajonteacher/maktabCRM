-- The enum value commits before subsequent DDL, including on PostgreSQL 17.
ALTER TYPE "RoomType" ADD VALUE IF NOT EXISTS 'COMPUTER';
BEGIN;
ALTER TABLE "School" ADD COLUMN "menuTheme" text NOT NULL DEFAULT 'DARK', ADD COLUMN "brandingConfigured" boolean NOT NULL DEFAULT false, ADD COLUMN "logoSquare" bytea, ADD COLUMN "logoWide" bytea, ADD COLUMN favicon bytea;
ALTER TABLE "School" ADD CONSTRAINT school_brand_theme CHECK("menuTheme" IN ('DARK','LIGHT')),
 ADD CONSTRAINT school_brand_images CHECK(octet_length("logoSquare")<=1048576 AND octet_length("logoWide")<=1048576 AND octet_length(favicon)<=65536);
-- Existing longer text stays readable; no branding content is truncated by migration.
ALTER TABLE "School" ADD CONSTRAINT school_brand_lengths CHECK(length(btrim(name)) BETWEEN 1 AND 80 AND length("shortName")<=20 AND length(slogan)<=70) NOT VALID;
ALTER TABLE "Subject" ADD COLUMN state text NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "Room" ADD COLUMN state text NOT NULL DEFAULT 'ACTIVE';
UPDATE "Subject" SET state='ARCHIVED' WHERE NOT active;
UPDATE "Room" SET state='ARCHIVED' WHERE NOT active;
ALTER TABLE "Subject" ADD CONSTRAINT subject_state CHECK(state IN ('ACTIVE','PLANNED','ARCHIVED'));
ALTER TABLE "Room" ADD CONSTRAINT room_state CHECK(state IN ('ACTIVE','REPAIR','PLANNED','ARCHIVED'));
ALTER TABLE "Subject" DROP CONSTRAINT "Subject_code";
ALTER TABLE "Room" DROP CONSTRAINT "Room_code";
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_code" CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$');
ALTER TABLE "Room" ADD CONSTRAINT "Room_code" CHECK(code ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$');
-- Previous codes were uppercase-only, so these indexes preserve all existing identities.
CREATE UNIQUE INDEX subject_code_case_unique ON "Subject" ("schoolId",lower(code));
CREATE UNIQUE INDEX room_code_case_unique ON "Room" ("schoolId",lower(code));
CREATE FUNCTION settings_year_dates() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' OR NEW."startDate" IS DISTINCT FROM OLD."startDate" OR NEW."endDate" IS DISTINCT FROM OLD."endDate" THEN
  PERFORM 1 FROM "School" WHERE id=NEW."schoolId" FOR UPDATE;
  IF NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'SETTINGS_YEAR_RANGE'; END IF;
  IF EXISTS(SELECT 1 FROM "AcademicYear" y WHERE y."schoolId"=NEW."schoolId" AND y.id<>NEW.id AND y."startDate"<=NEW."endDate" AND y."endDate">=NEW."startDate") THEN RAISE EXCEPTION 'SETTINGS_YEAR_OVERLAP'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER aa_settings_year_dates BEFORE INSERT OR UPDATE ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION settings_year_dates();
REVOKE ALL ON FUNCTION settings_year_dates() FROM PUBLIC;
CREATE FUNCTION catalog_state_sync() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='INSERT' THEN
  IF NOT NEW.active AND NEW.state='ACTIVE' THEN NEW.state='ARCHIVED'; ELSE NEW.active=(NEW.state='ACTIVE'); END IF;
 ELSIF NEW.state IS DISTINCT FROM OLD.state THEN NEW.active=(NEW.state='ACTIVE');
 ELSIF NEW.active IS DISTINCT FROM OLD.active THEN NEW.state=CASE WHEN NEW.active THEN 'ACTIVE' ELSE 'ARCHIVED' END;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER aa_subject_state BEFORE INSERT OR UPDATE ON "Subject" FOR EACH ROW EXECUTE FUNCTION catalog_state_sync();
CREATE TRIGGER aa_room_state BEFORE INSERT OR UPDATE ON "Room" FOR EACH ROW EXECUTE FUNCTION catalog_state_sync();
-- Identity codes remain stable for imports/history; runtime no longer has code-update privileges.
REVOKE UPDATE(code) ON "Subject","Room" FROM maktabcrm_app;
GRANT UPDATE(state) ON "Subject","Room" TO maktabcrm_app;
ALTER TABLE "Term" ADD COLUMN "autoCalendar" boolean NOT NULL DEFAULT false;
ALTER TABLE "JournalTermState" ADD COLUMN "reopenedUntil" timestamptz(3);
GRANT UPDATE("reopenedUntil") ON "JournalTermState" TO maktabcrm_app;
REVOKE ALL ON FUNCTION catalog_state_sync() FROM PUBLIC;
COMMIT;
