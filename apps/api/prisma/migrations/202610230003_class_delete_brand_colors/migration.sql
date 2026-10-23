BEGIN;
ALTER TABLE "School"
 ADD COLUMN "buttonColor" text NOT NULL DEFAULT '#7049df',
 ADD COLUMN "logoBackground" text NOT NULL DEFAULT '#7049df',
 ADD CONSTRAINT "School_independent_colors_check" CHECK ("buttonColor" ~ '^#[0-9a-fA-F]{6}$' AND "logoBackground" ~ '^#[0-9a-fA-F]{6}$');
-- Preserve the current appearance of configured schools, including their sidebar logo.
UPDATE "School" SET "buttonColor"=color,
 "logoBackground"=CASE WHEN "brandingConfigured" THEN "menuActiveColor" ELSE color END;

CREATE FUNCTION settings_class_delete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE year_status text;
BEGIN
 IF session_user <> 'maktabcrm_app' THEN RETURN OLD; END IF;
 SELECT status::text INTO year_status FROM public."AcademicYear" WHERE id=OLD."academicYearId" FOR UPDATE;
 IF year_status IN ('CLOSED','ARCHIVED') THEN
  RAISE foreign_key_violation USING MESSAGE='Finalized class cannot be deleted';
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION settings_class_delete_guard() FROM PUBLIC;
CREATE TRIGGER settings_class_delete BEFORE DELETE ON "SchoolClass" FOR EACH ROW EXECUTE FUNCTION settings_class_delete_guard();

-- Runtime receives no general class DELETE privilege. All child foreign keys
-- (pupils, plans, journals, exams, bell profiles and imports) keep RESTRICT/NO ACTION.
CREATE FUNCTION settings_delete_class(target uuid, school text, expected_version integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE affected integer;
BEGIN
 DELETE FROM public."SchoolClass" WHERE id=target AND "schoolId"=school AND version=expected_version;
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected;
EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN RETURN -1;
END $$;
REVOKE ALL ON FUNCTION settings_delete_class(uuid,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION settings_delete_class(uuid,text,integer) TO maktabcrm_app;
COMMIT;
