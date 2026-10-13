BEGIN;
ALTER TABLE "BellSchedule" ADD COLUMN "allClasses" boolean NOT NULL DEFAULT true;
ALTER TABLE "BellSchedule" DROP CONSTRAINT "BellSchedule_schoolId_academicYearId_shift_daterange_excl";
ALTER TABLE "BellSchedule" ADD CONSTRAINT "BellSchedule_default_no_overlap" EXCLUDE USING gist
 ("schoolId" WITH =,"academicYearId" WITH =,"shift" WITH =,daterange("startDate","endDate",'[)') WITH &&) WHERE ("allClasses");
CREATE TABLE "BellScheduleClass" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"scheduleId" uuid NOT NULL,"classId" uuid NOT NULL,
 UNIQUE("scheduleId","classId"),
 FOREIGN KEY("scheduleId","schoolId") REFERENCES "BellSchedule"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX "BellScheduleClass_classId_idx" ON "BellScheduleClass"("classId");

-- Scope is immutable. Populate it before the first slot; shortening the parent
-- date range preserves the original class scope for historical lessons.
CREATE FUNCTION schedule_class_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE b "BellSchedule"; c "SchoolClass";
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 SELECT * INTO b FROM "BellSchedule" WHERE "id"=NEW."scheduleId" AND "schoolId"=NEW."schoolId";
 SELECT * INTO c FROM "SchoolClass" WHERE "id"=NEW."classId" AND "schoolId"=NEW."schoolId";
 IF b."id" IS NULL OR c."id" IS NULL OR b."allClasses" OR NOT c."active" OR c."academicYearId"<>b."academicYearId" OR c."shift"<>b."shift"
 OR EXISTS(SELECT 1 FROM "BellSlot" WHERE "scheduleId"=b."id") THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_PROFILE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_class_validate BEFORE INSERT ON "BellScheduleClass" FOR EACH ROW EXECUTE FUNCTION schedule_class_guard();

CREATE VIEW schedule_source_classes AS
 SELECT l."id" lesson,l."schoolId" school,p."classId" class,greatest(l."startDate",p."startDate") starts,least(l."endDate",p."endDate") ends
 FROM "ScheduleLesson" l JOIN "ClassTeachingPlan" p ON p."id"=l."planId"
 UNION ALL
 SELECT l."id",l."schoolId",p."classId",greatest(l."startDate",p."startDate"),least(l."endDate",p."endDate")
 FROM "ScheduleLesson" l JOIN "TeachingGroup" g ON g."id"=l."groupId" JOIN "ClassTeachingPlan" p ON p."schemeId"=g."schemeId";

ALTER FUNCTION schedule_validate(text) RENAME TO schedule_validate_core;
CREATE FUNCTION schedule_validate(sid text) RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE problem text; d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
 problem := schedule_validate_core(sid); IF problem IS NOT NULL THEN RETURN problem; END IF;
 IF EXISTS(SELECT 1 FROM "BellScheduleClass" x JOIN "BellSchedule" a ON a."id"=x."scheduleId"
 JOIN "BellScheduleClass" z ON z."classId"=x."classId" AND z."scheduleId">x."scheduleId"
 JOIN "BellSchedule" b ON b."id"=z."scheduleId" WHERE x."schoolId"=sid AND a."startDate"<a."endDate" AND b."startDate"<b."endDate" AND a."startDate"<b."endDate" AND b."startDate"<a."endDate") THEN RETURN 'SCHEDULE_PROFILE'; END IF;
 IF EXISTS(SELECT 1 FROM "ScheduleLesson" l JOIN "BellSlot" s ON s."id"=l."slotId" JOIN "BellSchedule" b ON b."id"=s."scheduleId" WHERE l."schoolId"=sid AND NOT b."allClasses" AND schedule_weekday(greatest(l."startDate",d),l."endDate",s."weekday") AND NOT EXISTS(SELECT 1 FROM schedule_source_classes src JOIN "BellScheduleClass" bc ON bc."classId"=src.class AND bc."scheduleId"=b."id" WHERE src.lesson=l."id" AND src.starts<src.ends)) THEN RETURN 'SCHEDULE_PROFILE'; END IF;
 -- Each source class must have a matching actual time throughout the rule.
 -- Explicit class profiles override the general shift profile. Different
 -- period numbers may share a lesson when their start/end times are identical.
 IF EXISTS(
 SELECT 1 FROM schedule_source_classes src JOIN "ScheduleLesson" l ON l."id"=src.lesson JOIN "BellSlot" s ON s."id"=l."slotId"
 JOIN "SchoolClass" c ON c."id"=src.class
 WHERE src.school=sid AND schedule_weekday(greatest(src.starts,d),src.ends,s."weekday") AND NOT (
  coalesce((SELECT range_agg(daterange(b."startDate",b."endDate",'[)')) FROM "BellScheduleClass" bc JOIN "BellSchedule" b ON b."id"=bc."scheduleId" WHERE bc."classId"=src.class AND b."startDate"<b."endDate" AND EXISTS(SELECT 1 FROM "BellSlot" ready WHERE ready."scheduleId"=b."id") AND EXISTS(SELECT 1 FROM "BellSlot" bs WHERE bs."scheduleId"=b."id" AND bs."weekday"=s."weekday" AND bs."startMinute"=s."startMinute" AND bs."endMinute"=s."endMinute")),'{}'::datemultirange)
  + (coalesce((SELECT range_agg(daterange(b."startDate",b."endDate",'[)')) FROM "BellSchedule" b WHERE b."schoolId"=sid AND b."academicYearId"=c."academicYearId" AND b."shift"=c."shift" AND b."allClasses" AND b."startDate"<b."endDate" AND EXISTS(SELECT 1 FROM "BellSlot" bs WHERE bs."scheduleId"=b."id" AND bs."weekday"=s."weekday" AND bs."startMinute"=s."startMinute" AND bs."endMinute"=s."endMinute")),'{}'::datemultirange)
   - coalesce((SELECT range_agg(daterange(b."startDate",b."endDate",'[)')) FROM "BellScheduleClass" bc JOIN "BellSchedule" b ON b."id"=bc."scheduleId" WHERE bc."classId"=src.class AND b."startDate"<b."endDate" AND EXISTS(SELECT 1 FROM "BellSlot" ready WHERE ready."scheduleId"=b."id")),'{}'::datemultirange))
  ) @> daterange(greatest(src.starts,d),src.ends,'[)')
 ) THEN RETURN 'SCHEDULE_PROFILE'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION schedule_sources_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE sid text; problem text;
BEGIN
 FOR sid IN SELECT "id" FROM "School" ORDER BY "id" FOR UPDATE LOOP
  problem := schedule_validate(sid);
  IF problem IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE=problem; END IF;
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER schedule_classes_check AFTER INSERT ON "BellScheduleClass" FOR EACH STATEMENT EXECUTE FUNCTION schedule_sources_guard();
-- A slot finishes creation of a profile; profiles need an explicit class scope
-- before they can be used, and the completed times must validate existing rules.
CREATE FUNCTION schedule_slot_profile_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "BellSchedule" b WHERE b."id"=NEW."scheduleId" AND NOT b."allClasses" AND NOT EXISTS(SELECT 1 FROM "BellScheduleClass" c WHERE c."scheduleId"=b."id")) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='SCHEDULE_PROFILE'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_slot_profile_check BEFORE INSERT ON "BellSlot" FOR EACH ROW EXECUTE FUNCTION schedule_slot_profile_guard();
CREATE TRIGGER schedule_slots_check AFTER INSERT ON "BellSlot" FOR EACH STATEMENT EXECUTE FUNCTION schedule_sources_guard();
REVOKE ALL ON "BellScheduleClass",schedule_source_classes FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "BellScheduleClass" TO maktabcrm_app;
GRANT SELECT ON schedule_source_classes TO maktabcrm_app;
REVOKE ALL ON FUNCTION schedule_validate(text),schedule_class_guard(),schedule_slot_profile_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schedule_validate(text),schedule_validate_core(text) TO maktabcrm_app;
COMMIT;
