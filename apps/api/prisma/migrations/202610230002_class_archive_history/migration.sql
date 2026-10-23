BEGIN;
-- Archiving preserves existing enrollment history; capacity protection remains.
CREATE OR REPLACE FUNCTION student_class_capacity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE peak INTEGER; today DATE=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  WITH events AS (
    SELECT GREATEST("startDate",today) AS day,1 AS delta FROM "ClassEnrollment" WHERE "classId"=NEW."id" AND "endDate">today
    UNION ALL SELECT "endDate",-1 FROM "ClassEnrollment" WHERE "classId"=NEW."id" AND "endDate">today
  ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY day) AS seats FROM events GROUP BY day)
  SELECT COALESCE(MAX(seats),0) INTO peak FROM totals;
  IF peak>NEW."capacity" THEN RAISE EXCEPTION 'Class capacity exceeded'; END IF;
  RETURN NEW;
END $$;
COMMIT;
