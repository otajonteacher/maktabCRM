BEGIN;
ALTER TABLE "School"
 ADD COLUMN "menuBackground" TEXT NOT NULL DEFAULT '#14213d',
 ADD COLUMN "menuActiveColor" TEXT NOT NULL DEFAULT '#fca311',
 ADD CONSTRAINT "School_menu_colors_check" CHECK ("menuBackground" ~ '^#[0-9a-fA-F]{6}$' AND "menuActiveColor" ~ '^#[0-9a-fA-F]{6}$');

UPDATE "School" SET "menuBackground"='#ffffff' WHERE "menuTheme"='LIGHT';

-- All year/term child relations use RESTRICT/NO ACTION, including journal states,
-- results, imports, exams and finance. Never detach or cascade their history.
-- Finalized empty records must also survive even if they have no child rows.
CREATE FUNCTION settings_calendar_delete_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Migration/maintenance credentials keep their existing cleanup authority.
 IF session_user <> 'maktabcrm_app' THEN RETURN OLD; END IF;
 IF TG_TABLE_NAME='AcademicYear' THEN
  IF OLD.status::text IN ('CLOSED','ARCHIVED') THEN
   RAISE foreign_key_violation USING MESSAGE='Finalized academic year cannot be deleted';
  END IF;
 ELSE
  IF OLD.status::text='CLOSED' OR EXISTS (SELECT 1 FROM public."AcademicYear" WHERE id=OLD."academicYearId" AND status IN ('CLOSED','ARCHIVED')) THEN
   RAISE foreign_key_violation USING MESSAGE='Finalized term cannot be deleted';
  END IF;
 END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION settings_calendar_delete_guard() FROM PUBLIC;
CREATE TRIGGER settings_calendar_delete BEFORE DELETE ON "AcademicYear" FOR EACH ROW EXECUTE FUNCTION settings_calendar_delete_guard();
CREATE TRIGGER settings_calendar_delete BEFORE DELETE ON "Term" FOR EACH ROW EXECUTE FUNCTION settings_calendar_delete_guard();
-- Runtime keeps no general DELETE privilege on calendar tables. The API can
-- delete only one scoped/versioned unused record inside its audited transaction.
CREATE FUNCTION settings_delete_calendar(kind text, target uuid, school text, expected_version integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE affected integer;
BEGIN
 IF kind='years' THEN
  DELETE FROM public."AcademicYear" WHERE id=target AND "schoolId"=school AND version=expected_version;
 ELSIF kind='terms' THEN
  DELETE FROM public."Term" WHERE id=target AND "schoolId"=school AND version=expected_version;
 ELSE RAISE invalid_parameter_value USING MESSAGE='Invalid calendar kind';
 END IF;
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected;
EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN RETURN -1;
END $$;
REVOKE ALL ON FUNCTION settings_delete_calendar(text,uuid,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION settings_delete_calendar(text,uuid,text,integer) TO maktabcrm_app;
COMMIT;
