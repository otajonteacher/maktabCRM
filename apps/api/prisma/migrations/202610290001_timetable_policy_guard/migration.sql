BEGIN;
-- Polymorphic trigger records do not all have an id/periodKey column. Resolve
-- only the identity belonging to the actual table, retaining version checks.
CREATE OR REPLACE FUNCTION timetable_identity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_TABLE_NAME='TimetableDraft' THEN
  IF (NEW.id,NEW."schoolId",NEW."academicYearId",NEW."periodKey") IS DISTINCT FROM (OLD.id,OLD."schoolId",OLD."academicYearId",OLD."periodKey") THEN RAISE EXCEPTION 'Timetable identity immutable'; END IF;
 ELSIF TG_TABLE_NAME='TimetablePolicy' THEN
  IF (NEW."schoolId",NEW."academicYearId") IS DISTINCT FROM (OLD."schoolId",OLD."academicYearId") THEN RAISE EXCEPTION 'Timetable policy identity immutable'; END IF;
 END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Timetable version required'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION timetable_identity_guard() FROM PUBLIC;
COMMIT;
