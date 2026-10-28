BEGIN;
ALTER TABLE "ClassTeachingPlan" ADD COLUMN "weeklyHours" integer NOT NULL DEFAULT 0 CHECK("weeklyHours" BETWEEN 0 AND 30);
GRANT UPDATE("weeklyHours") ON "ClassTeachingPlan" TO maktabcrm_app;
CREATE TABLE "TimetableDraft"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"academicYearId" uuid NOT NULL,"periodKey" text NOT NULL,version integer NOT NULL DEFAULT 0,entries jsonb NOT NULL DEFAULT '[]',"baseHash" text NOT NULL,status text NOT NULL DEFAULT 'DRAFT',"updatedAt" timestamptz NOT NULL DEFAULT now(),FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"(id,"schoolId") ON DELETE RESTRICT,UNIQUE("schoolId","academicYearId","periodKey"),UNIQUE(id,"schoolId"),CHECK(jsonb_typeof(entries)='array' AND jsonb_array_length(entries)<=2000 AND octet_length(entries::text)<=1048576),CHECK(status IN('DRAFT','PUBLISHED') AND length("baseHash")=64 AND version>=0));
CREATE TABLE "TimetablePublication"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"draftId" uuid NOT NULL,"draftVersion" integer NOT NULL,"classIds" uuid[] NOT NULL,"effectiveDate" date NOT NULL,entries jsonb NOT NULL,"actorId" uuid NOT NULL,reason text NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),FOREIGN KEY("draftId","schoolId") REFERENCES "TimetableDraft"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT,UNIQUE("draftId","draftVersion"),CHECK(length(reason) BETWEEN 5 AND 300));
CREATE INDEX "TimetablePublication_schoolId_createdAt_idx" ON "TimetablePublication"("schoolId","createdAt");
CREATE TABLE "TimetablePolicy"("academicYearId" uuid PRIMARY KEY,"schoolId" text NOT NULL,version integer NOT NULL DEFAULT 0,rules jsonb NOT NULL DEFAULT '{"daysOff":[],"roomTypes":[]}',FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"(id,"schoolId") ON DELETE RESTRICT,CHECK(octet_length(rules::text)<=65536));
CREATE FUNCTION timetable_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Timetable publication history is immutable'; END $$;
CREATE TRIGGER timetable_history BEFORE UPDATE OR DELETE ON "TimetablePublication" FOR EACH ROW EXECUTE FUNCTION timetable_history_immutable();
CREATE FUNCTION timetable_identity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF TG_TABLE_NAME='TimetableDraft' AND (NEW.id,NEW."schoolId",NEW."academicYearId",NEW."periodKey") IS DISTINCT FROM(OLD.id,OLD."schoolId",OLD."academicYearId",OLD."periodKey") THEN RAISE EXCEPTION 'Timetable identity immutable'; END IF;
 IF TG_TABLE_NAME='TimetablePolicy' AND (NEW."schoolId",NEW."academicYearId") IS DISTINCT FROM(OLD."schoolId",OLD."academicYearId") THEN RAISE EXCEPTION 'Timetable policy identity immutable'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Timetable version required'; END IF; RETURN NEW; END $$;
CREATE TRIGGER timetable_draft_identity BEFORE UPDATE ON "TimetableDraft" FOR EACH ROW EXECUTE FUNCTION timetable_identity_guard();
CREATE TRIGGER timetable_policy_identity BEFORE UPDATE ON "TimetablePolicy" FOR EACH ROW EXECUTE FUNCTION timetable_identity_guard();
CREATE FUNCTION timetable_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text:=CASE WHEN TG_TABLE_NAME='TimetablePolicy' THEN to_jsonb(NEW)->>'academicYearId' WHEN TG_TABLE_NAME='ClassTeachingPlan' THEN COALESCE(to_jsonb(NEW)->>'schemeId',to_jsonb(NEW)->>'id') ELSE to_jsonb(NEW)->>'id' END;
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action IN('TIMETABLE_SAVED','TIMETABLE_RESET','TIMETABLE_PUBLISHED','TIMETABLE_POLICY','TIMETABLE_HOURS') AND u."schoolId"=NEW."schoolId" AND u.active AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active AND p."employmentStatus"='ACTIVE' AND p."staffType" IN('OIBDO','MMIBDO') AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) THEN RAISE EXCEPTION 'Timetable audit required'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER timetable_audit AFTER INSERT OR UPDATE ON "TimetableDraft" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION timetable_required_audit();
CREATE CONSTRAINT TRIGGER timetable_audit AFTER INSERT OR UPDATE ON "TimetablePolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION timetable_required_audit();
CREATE CONSTRAINT TRIGGER timetable_audit AFTER INSERT ON "TimetablePublication" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION timetable_required_audit();
CREATE CONSTRAINT TRIGGER timetable_hours_audit AFTER UPDATE ON "ClassTeachingPlan" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW."weeklyHours" IS DISTINCT FROM OLD."weeklyHours") EXECUTE FUNCTION timetable_required_audit();
REVOKE ALL ON "TimetableDraft","TimetablePublication","TimetablePolicy" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "TimetableDraft","TimetablePublication","TimetablePolicy" TO maktabcrm_app;
GRANT UPDATE(version,entries,"baseHash",status,"updatedAt") ON "TimetableDraft" TO maktabcrm_app;
GRANT UPDATE(version,rules) ON "TimetablePolicy" TO maktabcrm_app;
REVOKE ALL ON FUNCTION timetable_history_immutable(),timetable_identity_guard(),timetable_required_audit() FROM PUBLIC;
-- Full-day classes share first-shift actual times. Keep all other source,
-- qualification, overlap and history guards in the existing function intact.
DO $$ DECLARE body text; BEGIN
 SELECT pg_get_functiondef('schedule_validate_core(text)'::regprocedure) INTO body;
 body:=replace(body,'sc."shift"<>b."shift"','(CASE WHEN sc."shift"=''FULL_DAY'' THEN ''MORNING'' ELSE sc."shift"::text END)<>(CASE WHEN b."shift"=''FULL_DAY'' THEN ''MORNING'' ELSE b."shift"::text END)');
 body:=replace(body,'c."shift"<>b."shift"','(CASE WHEN c."shift"=''FULL_DAY'' THEN ''MORNING'' ELSE c."shift"::text END)<>(CASE WHEN b."shift"=''FULL_DAY'' THEN ''MORNING'' ELSE b."shift"::text END)');
 EXECUTE body;
END $$;
-- These checks apply to retained import/manual endpoints too. Deferred checks
-- inspect the final state so an entire parallel block can be replaced atomically.
CREATE FUNCTION timetable_lesson_rules() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE l "ScheduleLesson"; d date:=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date; s record; ceiling int; settings jsonb; required_type text; daypoint date;
BEGIN
 SELECT * INTO l FROM "ScheduleLesson" WHERE id=NEW.id;
 IF l.id IS NULL OR l."startDate">=l."endDate" OR l."endDate"<=d THEN RETURN NULL; END IF;
 SELECT sub.id subject_id,sub.name,sub.code,bs.weekday,b."academicYearId",r.type::text room_type,r.capacity,
  COALESCE(g.capacity,c.capacity) required_capacity INTO s
 FROM "BellSlot" bs JOIN "BellSchedule" b ON b.id=bs."scheduleId" JOIN "Room" r ON r.id=l."roomId"
 LEFT JOIN "ClassTeachingPlan" p ON p.id=l."planId" LEFT JOIN "SchoolClass" c ON c.id=p."classId"
 LEFT JOIN "TeachingGroup" g ON g.id=l."groupId" LEFT JOIN "GroupScheme" gs ON gs.id=g."schemeId"
 JOIN "Subject" sub ON sub.id=COALESCE(p."subjectId",gs."subjectId") WHERE bs.id=l."slotId";
 IF NOT schedule_weekday(GREATEST(l."startDate",d),l."endDate",s.weekday) THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM "StaffProfile" t WHERE t.id=l."teacherId" AND t."schoolId"=l."schoolId" AND t.active AND t."employmentStatus" IN('ACTIVE','PROBATION')) THEN RAISE EXCEPTION 'SCHEDULE_SOURCE'; END IF;
 SELECT rules INTO settings FROM "TimetablePolicy" WHERE "academicYearId"=s."academicYearId" AND "schoolId"=l."schoolId";
 required_type:=CASE WHEN s.name||' '||s.code ~* 'informat|dasturl|computer|kompyuter' THEN 'COMPUTER' WHEN s.name||' '||s.code ~* 'jismon|sport' THEN 'SPORT' ELSE NULL END;
 IF required_type IS NULL THEN SELECT x->>'type' INTO required_type FROM jsonb_array_elements(COALESCE(settings->'roomTypes','[]')) x WHERE x->>'subjectId'=s.subject_id::text LIMIT 1; END IF;
 IF s.capacity<s.required_capacity OR (required_type IS NOT NULL AND s.room_type<>required_type) THEN RAISE EXCEPTION 'SCHEDULE_ROOM_REQUIREMENT'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(settings->'daysOff','[]')) x WHERE x->>'teacherId'=l."teacherId"::text AND x->'days' @> to_jsonb(ARRAY[s.weekday])) THEN RAISE EXCEPTION 'SCHEDULE_DAY_OFF'; END IF;
 SELECT COALESCE((SELECT "weeklyHours" FROM "ClassTeachingPlan" WHERE id=l."planId"),(SELECT min(p."weeklyHours") FROM "ClassTeachingPlan" p JOIN "TeachingGroup" g ON g."schemeId"=p."schemeId" WHERE g.id=l."groupId" AND p."startDate"<l."endDate" AND p."endDate">GREATEST(l."startDate",d)),0) INTO ceiling;
 IF ceiling=0 THEN RETURN NULL; END IF;
 FOR daypoint IN SELECT DISTINCT GREATEST(x."startDate",d) FROM "ScheduleLesson" x WHERE x."schoolId"=l."schoolId" AND (x."planId"=l."planId" OR x."groupId"=l."groupId") AND x."startDate"<x."endDate" AND x."endDate">d LOOP
  IF (SELECT count(*) FROM "ScheduleLesson" x WHERE x."schoolId"=l."schoolId" AND (x."planId"=l."planId" OR x."groupId"=l."groupId") AND x."startDate"<=daypoint AND x."endDate">daypoint)>ceiling THEN RAISE EXCEPTION 'SCHEDULE_WEEKLY_HOURS'; END IF;
 END LOOP; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER timetable_live_rules AFTER INSERT OR UPDATE ON "ScheduleLesson" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION timetable_lesson_rules();
REVOKE ALL ON FUNCTION timetable_lesson_rules() FROM PUBLIC;
COMMIT;
