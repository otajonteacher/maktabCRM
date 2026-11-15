-- Existing confirmations remain effective. Teacher acceptance is requested explicitly on new confirmations.
ALTER TABLE "LessonSubstitution" ADD COLUMN "teacherResponse" text NOT NULL DEFAULT 'ACCEPTED';
ALTER TABLE "LessonSubstitution" ADD CONSTRAINT "LessonSubstitution_teacherResponse_check" CHECK ("teacherResponse" IN ('PENDING','ACCEPTED','DECLINED'));

CREATE OR REPLACE FUNCTION substitution_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE n bigint;
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public."SubstitutionCounter"("schoolId","nextValue") VALUES(NEW."schoolId",2) ON CONFLICT("schoolId") DO UPDATE SET "nextValue"="SubstitutionCounter"."nextValue"+1 RETURNING "nextValue"-1 INTO n;
  NEW.code:='zam'||lpad(n::text,GREATEST(4,length(n::text)),'0');
 ELSIF NOT (OLD.status='CONFIRMED' AND NEW.status='CONFIRMED' AND OLD."teacherResponse"='PENDING' AND NEW."teacherResponse"='ACCEPTED' AND NEW.version=OLD.version+1 AND (to_jsonb(NEW)-'teacherResponse'-'version')=(to_jsonb(OLD)-'teacherResponse'-'version')) AND (NEW.code<>OLD.code OR NEW."schoolId"<>OLD."schoolId" OR NEW."sourceId"<>OLD."sourceId" OR NEW."absenceId"<>OLD."absenceId" OR NEW.date<>OLD.date OR OLD.status='CANCELLED' OR OLD.status='COMPLETED' AND NEW.status<>'CANCELLED' OR OLD.status='CONFIRMED' AND NEW.status NOT IN('COMPLETED','CANCELLED')) THEN RAISE EXCEPTION 'Invalid substitution transition'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION substitution_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a LEFT JOIN public."User" u ON u.id=a."actorId"
 WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action LIKE 'SUBSTITUTION_%'
 AND ((a."actorRole"='SYSTEM' AND TG_TABLE_NAME='LessonSubstitution' AND a.action='SUBSTITUTION_COMPLETED' AND a."actorId" IS NULL AND to_jsonb(NEW)->>'status'='COMPLETED')
 OR (u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE' AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))
 OR TG_TABLE_NAME='LessonSubstitution' AND u.role='TEACHER' AND (to_jsonb(OLD)->>'teacherResponse')='PENDING' AND (to_jsonb(OLD)->>'status')='CONFIRMED' AND (to_jsonb(NEW)-'teacherResponse'-'version'-'status'-'cancelledAt')=(to_jsonb(OLD)-'teacherResponse'-'version'-'status'-'cancelledAt') AND ((a.action='SUBSTITUTION_TEACHER_ACCEPTED' AND to_jsonb(NEW)->>'teacherResponse'='ACCEPTED' AND to_jsonb(NEW)->>'status'='CONFIRMED') OR (a.action='SUBSTITUTION_TEACHER_DECLINED' AND to_jsonb(NEW)->>'teacherResponse'='DECLINED' AND to_jsonb(NEW)->>'status'='CANCELLED')) AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p.id=(to_jsonb(NEW)->>'teacherId')::uuid AND p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p.kind='TEACHER' AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))
 OR TG_TABLE_NAME='TeacherAbsence' AND a.action='SUBSTITUTION_ABSENCE_CREATED' AND to_jsonb(NEW)->>'status'='PENDING' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p.id=(to_jsonb(NEW)->>'teacherId')::uuid AND p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p.kind='TEACHER'))))) THEN RAISE EXCEPTION 'Substitution audit authorization required'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION substitution_protect() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE src public."ScheduleLesson"; a public."TeacherAbsence"; clock timestamp := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent';
BEGIN
 IF TG_TABLE_NAME='TeacherAbsence' THEN
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW."teacherId"<>OLD."teacherId" OR NEW."requestKey"<>OLD."requestKey" OR NEW."createdById"<>OLD."createdById" OR NEW."createdAt"<>OLD."createdAt" OR OLD.status='CANCELLED') THEN RAISE EXCEPTION 'Absence identity is immutable'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status IN('CONFIRMED','COMPLETED') AND ((to_jsonb(NEW)-ARRAY['status','version','cancelledAt','teacherResponse']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','cancelledAt','teacherResponse']) OR NEW."teacherResponse"<>OLD."teacherResponse" AND NOT(OLD.status='CONFIRMED' AND OLD."teacherResponse"='PENDING' AND NEW."teacherResponse" IN('ACCEPTED','DECLINED') AND NEW.version=OLD.version+1 AND (NEW."targetDate">clock::date OR NEW."targetDate"=clock::date AND NEW."startMinute">extract(hour from clock)*60+extract(minute from clock)))) THEN RAISE EXCEPTION 'Confirmed substitution is immutable'; END IF;
 IF NEW.status='COMPLETED' AND (TG_OP<>'UPDATE' OR OLD.status<>'CONFIRMED' OR NEW."targetDate">clock::date OR NEW."targetDate"=clock::date AND NEW."endMinute">extract(hour from clock)*60+extract(minute from clock)) THEN RAISE EXCEPTION 'Substitution has not ended'; END IF;
 IF NEW.status IN('DRAFT','CONFIRMED') THEN
  SELECT * INTO src FROM public."ScheduleLesson" WHERE id=NEW."sourceId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO a FROM public."TeacherAbsence" WHERE id=NEW."absenceId" AND "schoolId"=NEW."schoolId";
  IF src.id IS NULL OR a.id IS NULL OR a.status<>'ACTIVE' OR a."teacherId"<>src."teacherId" OR NEW."originalTeacherId"<>src."teacherId" OR NEW.date<a."startDate" OR NEW.date>a."endDate" OR NEW.date<src."startDate" OR NEW.date>=src."endDate" OR NOT EXISTS(SELECT 1 FROM public."BellSlot" b WHERE b.id=src."slotId" AND b."weekday"=extract(isodow from NEW.date) AND b.ordinal=NEW."originalOrdinal" AND b."startMinute"=NEW."originalStart" AND b."endMinute"=NEW."originalEnd" AND (cardinality(a.ordinals)=0 OR b.ordinal=ANY(a.ordinals))) OR NEW."originalRoomId"<>src."roomId" OR NEW."groupId" IS DISTINCT FROM src."groupId" THEN RAISE EXCEPTION 'Invalid substitution source'; END IF;
  IF EXISTS(SELECT 1 FROM unnest(NEW."classIds") cid WHERE NOT EXISTS(SELECT 1 FROM public."SchoolClass" c WHERE c.id=cid AND c."schoolId"=NEW."schoolId")) THEN RAISE EXCEPTION 'Invalid substitution class'; END IF;
  IF NEW.decision<>'CANCEL' AND NOT EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p.id=NEW."teacherId" AND p."schoolId"=NEW."schoolId" AND p.kind='TEACHER' AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=NEW."targetDate" AND (p."endDate" IS NULL OR p."endDate">=NEW."targetDate")) THEN RAISE EXCEPTION 'Invalid substitution teacher'; END IF;
  IF NEW.decision='MOVE' AND (NEW."targetDate"=NEW.date OR NEW."targetDate">=src."startDate" AND NEW."targetDate"<src."endDate" AND extract(isodow from NEW."targetDate")=extract(isodow from NEW.date)) THEN RAISE EXCEPTION 'Move duplicates a weekly occurrence'; END IF;
  IF NEW.status='CONFIRMED' AND NEW.decision<>'CANCEL' AND (EXISTS(SELECT 1 FROM public."TeacherAbsence" x WHERE x."schoolId"=NEW."schoolId" AND x."teacherId"=NEW."teacherId" AND x.status='ACTIVE' AND NEW."targetDate" BETWEEN x."startDate" AND x."endDate" AND (cardinality(x.ordinals)=0 OR NEW.ordinal=ANY(x.ordinals))) OR EXISTS(SELECT 1 FROM public."LessonSubstitution" x WHERE x."schoolId"=NEW."schoolId" AND x.id<>NEW.id AND x.status IN('CONFIRMED','COMPLETED') AND x.decision<>'CANCEL' AND x."targetDate"=NEW."targetDate" AND x."startMinute"<NEW."endMinute" AND NEW."startMinute"<x."endMinute" AND (x."teacherId"=NEW."teacherId" OR x."roomId"=NEW."roomId"))) THEN RAISE EXCEPTION 'Substitution resource conflict'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION journal_reference_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "JournalLesson"; s "ScheduleLesson"; t "Term"; p "ClassTeachingPlan"; a "JournalAssessment"; z "LessonSubstitution";
BEGIN
 IF TG_TABLE_NAME='JournalLesson' THEN
  SELECT * INTO s FROM "ScheduleLesson" WHERE "id"=NEW."sourceId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO t FROM "Term" WHERE "id"=NEW."termId" AND "schoolId"=NEW."schoolId";
  IF NEW."substitutionId" IS NOT NULL THEN
   SELECT * INTO z FROM "LessonSubstitution" WHERE id=NEW."substitutionId" AND "schoolId"=NEW."schoolId";
   IF z.id IS NULL OR z."teacherResponse"<>'ACCEPTED' OR z.status NOT IN('CONFIRMED','COMPLETED') OR z.decision='CANCEL' OR z."sourceId"<>s.id OR z."targetDate"<>NEW.date OR z."teacherId"<>NEW."teacherId" OR z."subjectId"<>NEW."subjectId" OR z.ordinal<>NEW.ordinal OR z."startMinute"<>NEW."startMinute" OR z."endMinute"<>NEW."endMinute" OR z."roomName"<>NEW."roomName" OR s."seriesId"<>NEW."seriesId" OR s."termId"<>NEW."termId" OR t."academicYearId"<>NEW."academicYearId" OR NEW."scopeId"<>COALESCE(s."groupId",s."planId") OR NEW."groupId" IS DISTINCT FROM s."groupId" OR NEW.date<t."startDate" OR NEW.date>t."endDate" THEN RAISE EXCEPTION 'Invalid substitution journal'; END IF;
  ELSE
   IF s."id" IS NULL OR s."seriesId"<>NEW."seriesId" OR s."termId" IS DISTINCT FROM NEW."termId" OR s."teacherId"<>NEW."teacherId" OR NEW."date"<s."startDate" OR NEW."date">=s."endDate" OR NEW."date"<t."startDate" OR NEW."date">t."endDate" OR t."academicYearId"<>NEW."academicYearId" OR EXISTS(SELECT 1 FROM "LessonSubstitution" x WHERE x."schoolId"=NEW."schoolId" AND x."sourceId"=s.id AND x.date=NEW.date AND x.status IN('CONFIRMED','COMPLETED')) THEN RAISE EXCEPTION 'Invalid dated lesson'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='JournalAssessment' THEN
  IF NEW."rootId" IS NOT NULL THEN
  SELECT * INTO a FROM "JournalAssessment" WHERE "id"=NEW."rootId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO l FROM "JournalLesson" WHERE "id"=a."lessonId";
  IF a."id" IS NULL OR a."rootId" IS NOT NULL OR NOT EXISTS(SELECT 1 FROM "JournalLesson" n WHERE n."id"=NEW."lessonId"
   AND n."schoolId"=l."schoolId" AND n."scopeId"=l."scopeId" AND n."termId"=l."termId" AND n."subjectId"=l."subjectId" AND n."date">=l."date")
   THEN RAISE EXCEPTION 'Invalid retake source'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='JournalPermission' THEN
  IF NOT EXISTS(SELECT 1 FROM "User" WHERE "id"=NEW."userId" AND "schoolId"=NEW."schoolId" AND "role"='ASSISTANT') THEN RAISE EXCEPTION 'Assistant permissions only'; END IF;
 END IF;
 RETURN NEW;
END $$;


CREATE TABLE "TeacherLevelRecommendation" (
 id uuid PRIMARY KEY,"schoolId" text NOT NULL,"teacherId" uuid NOT NULL,"groupId" uuid NOT NULL,"schemeId" uuid NOT NULL,"studentId" uuid NOT NULL,"fromLevelId" uuid NOT NULL,"toLevelId" uuid NOT NULL,"requestKey" uuid NOT NULL,reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 300),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("schoolId","teacherId","requestKey"),
 FOREIGN KEY("teacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),
 FOREIGN KEY("groupId","schemeId","schoolId") REFERENCES "TeachingGroup"(id,"schemeId","schoolId"),
 FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId"),
 FOREIGN KEY("fromLevelId","schemeId","schoolId") REFERENCES "GroupLevel"(id,"schemeId","schoolId"),
 FOREIGN KEY("toLevelId","schemeId","schoolId") REFERENCES "GroupLevel"(id,"schemeId","schoolId")
);
CREATE INDEX "TeacherLevelRecommendation_schoolId_teacherId_createdAt_idx" ON "TeacherLevelRecommendation"("schoolId","teacherId","createdAt");
REVOKE ALL ON "TeacherLevelRecommendation" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "TeacherLevelRecommendation" TO maktabcrm_app;
CREATE FUNCTION teacher_recommendation_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" JOIN public."StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action='TEACHER_LEVEL_RECOMMENDED' AND u.active AND u.role='TEACHER' AND u."schoolId"=NEW."schoolId" AND p.id=NEW."teacherId" AND p.active AND p.kind='TEACHER') THEN RAISE EXCEPTION 'Teacher recommendation audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER teacher_recommendation_audit AFTER INSERT ON "TeacherLevelRecommendation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION teacher_recommendation_audit();
REVOKE ALL ON FUNCTION teacher_recommendation_audit() FROM PUBLIC;
