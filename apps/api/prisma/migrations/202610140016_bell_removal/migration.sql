-- Immutable card-removal marker; schedule/slot/lesson history is retained.
CREATE TABLE "BellScheduleRemoval" (
 "scheduleId" uuid PRIMARY KEY,
 "schoolId" text NOT NULL,
 "removedAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("scheduleId","schoolId") REFERENCES "BellSchedule"("id","schoolId") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "BellScheduleRemoval_scheduleId_schoolId_key" ON "BellScheduleRemoval"("scheduleId","schoolId");
CREATE FUNCTION schedule_removal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE b "BellSchedule"; d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 SELECT * INTO b FROM "BellSchedule" WHERE "id"=NEW."scheduleId" AND "schoolId"=NEW."schoolId";
 IF NOT FOUND OR b."endDate">greatest(b."startDate",d) THEN
  RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_HISTORY';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_removal_validate BEFORE INSERT ON "BellScheduleRemoval" FOR EACH ROW EXECUTE FUNCTION schedule_removal_guard();
REVOKE ALL ON "BellScheduleRemoval" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "BellScheduleRemoval" TO maktabcrm_app;
