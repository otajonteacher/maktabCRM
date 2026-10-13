BEGIN;
-- No speculative reassignment/backfill: earlier rules retain their IDs/history.
CREATE UNIQUE INDEX "Term_id_schoolId_key" ON "Term"("id","schoolId");
ALTER TABLE "ScheduleLesson" ADD COLUMN "termId" uuid;
ALTER TABLE "ScheduleLesson" ADD CONSTRAINT "ScheduleLesson_termId_schoolId_fkey"
 FOREIGN KEY("termId","schoolId") REFERENCES "Term"("id","schoolId") ON DELETE RESTRICT;
CREATE INDEX "ScheduleLesson_schoolId_termId_startDate_endDate_idx"
 ON "ScheduleLesson"("schoolId","termId","startDate","endDate");

CREATE FUNCTION schedule_term_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE t "Term"; year_id uuid; d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF NEW."termId" IS NULL THEN
  -- Legacy continuations are allowed only within a retained series. This also
  -- lets existing bell-profile revisions preserve history without inventing terms.
  IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM "ScheduleLesson" l
   WHERE l."schoolId"=NEW."schoolId" AND l."seriesId"=NEW."seriesId" AND l."termId" IS NULL)
  THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_TERM'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO t FROM "Term" WHERE "id"=NEW."termId" AND "schoolId"=NEW."schoolId";
 SELECT b."academicYearId" INTO year_id FROM "BellSlot" s JOIN "BellSchedule" b ON b."id"=s."scheduleId" WHERE s."id"=NEW."slotId";
 IF t."id" IS NULL OR t."academicYearId"<>year_id OR t."status"='CLOSED' OR t."endDate"<d
 OR NEW."startDate"<t."startDate" OR NEW."endDate">t."endDate"+1
 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_TERM'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_term_validate BEFORE INSERT OR UPDATE ON "ScheduleLesson"
 FOR EACH ROW EXECUTE FUNCTION schedule_term_guard();

-- Term date edits cannot detach retained lessons, including historical ones.
-- Closing a term is supported; subsequent lesson writes are blocked above.
CREATE FUNCTION schedule_term_dates_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF EXISTS(SELECT 1 FROM "ScheduleLesson" l WHERE l."termId"=OLD."id" AND
 (NEW."schoolId"<>OLD."schoolId" OR NEW."academicYearId"<>OLD."academicYearId"
 OR l."startDate"<NEW."startDate" OR l."endDate">NEW."endDate"+1))
 OR (OLD."status"='CLOSED' AND NEW IS DISTINCT FROM OLD)
 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_TERM'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_term_dates_validate BEFORE UPDATE ON "Term"
 FOR EACH ROW EXECUTE FUNCTION schedule_term_dates_guard();
REVOKE ALL ON FUNCTION schedule_term_guard(),schedule_term_dates_guard() FROM PUBLIC;
COMMIT;
