BEGIN;
CREATE UNIQUE INDEX "ScheduleLesson_id_schoolId_key" ON "ScheduleLesson"(id,"schoolId");
CREATE TABLE "TeacherAbsence" (id uuid PRIMARY KEY,"schoolId" text NOT NULL,"requestKey" uuid NOT NULL,"teacherId" uuid NOT NULL,reason text NOT NULL,"startDate" date NOT NULL,"endDate" date NOT NULL,ordinals int[] NOT NULL,note text NOT NULL DEFAULT '',document text,status text NOT NULL DEFAULT 'ACTIVE',"createdById" uuid NOT NULL,"approvedById" uuid,version int NOT NULL DEFAULT 1,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),UNIQUE("schoolId","requestKey"),FOREIGN KEY("teacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("approvedById","schoolId") REFERENCES "User"(id,"schoolId"),CHECK("startDate"<="endDate" AND "endDate"-"startDate"<=92 AND cardinality(ordinals)<=30 AND reason IN('SICK','TRIP','LEAVE','PERSONAL','OTHER') AND status IN('PENDING','ACTIVE','CANCELLED') AND length(note)<=500 AND version>0));
CREATE INDEX ON "TeacherAbsence"("schoolId","teacherId","startDate","endDate");
CREATE TABLE "SubstitutionCounter" ("schoolId" text PRIMARY KEY REFERENCES "School"(id),"nextValue" bigint NOT NULL DEFAULT 1 CHECK("nextValue">0));
CREATE TABLE "LessonSubstitution" (id uuid PRIMARY KEY,"schoolId" text NOT NULL,code text NOT NULL,"absenceId" uuid NOT NULL,"sourceId" uuid NOT NULL,date date NOT NULL,decision text NOT NULL,"teacherId" uuid,"subjectId" uuid NOT NULL,"roomId" uuid NOT NULL,"targetDate" date NOT NULL,ordinal int NOT NULL,"startMinute" int NOT NULL,"endMinute" int NOT NULL,"originalTeacherId" uuid NOT NULL,"originalSubjectId" uuid NOT NULL,"originalRoomId" uuid NOT NULL,"originalOrdinal" int NOT NULL,"originalStart" int NOT NULL,"originalEnd" int NOT NULL,"classIds" uuid[] NOT NULL,"groupId" uuid,"scopeName" text NOT NULL,"subjectName" text NOT NULL,"teacherName" text NOT NULL,"originalTeacherName" text NOT NULL,"roomName" text NOT NULL,note text NOT NULL DEFAULT '',"notifyParents" boolean NOT NULL DEFAULT false,status text NOT NULL DEFAULT 'DRAFT',"createdById" uuid NOT NULL,"approvedById" uuid,version int NOT NULL DEFAULT 1,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"approvedAt" timestamptz(3),"cancelledAt" timestamptz(3),UNIQUE(id,"schoolId"),UNIQUE("schoolId",code),FOREIGN KEY("absenceId","schoolId") REFERENCES "TeacherAbsence"(id,"schoolId"),FOREIGN KEY("sourceId","schoolId") REFERENCES "ScheduleLesson"(id,"schoolId"),FOREIGN KEY("teacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("originalTeacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("subjectId","schoolId") REFERENCES "Subject"(id,"schoolId"),FOREIGN KEY("originalSubjectId","schoolId") REFERENCES "Subject"(id,"schoolId"),FOREIGN KEY("roomId","schoolId") REFERENCES "Room"(id,"schoolId"),FOREIGN KEY("originalRoomId","schoolId") REFERENCES "Room"(id,"schoolId"),FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("approvedById","schoolId") REFERENCES "User"(id,"schoolId"),CHECK(decision IN('TEACHER','CANCEL','SUBJECT','MOVE') AND status IN('DRAFT','CONFIRMED','COMPLETED','CANCELLED') AND ordinal BETWEEN 1 AND 30 AND "startMinute">=0 AND "endMinute"<=1440 AND "startMinute"<"endMinute" AND (decision='CANCEL' OR "teacherId" IS NOT NULL) AND (status NOT IN('CONFIRMED','COMPLETED') OR "approvedById" IS NOT NULL) AND length(note)<=500 AND version>0));
CREATE UNIQUE INDEX ON "LessonSubstitution"("schoolId","sourceId",date) WHERE status<>'CANCELLED';
CREATE UNIQUE INDEX ON "LessonSubstitution"("schoolId","sourceId","targetDate") WHERE status<>'CANCELLED' AND decision='MOVE';
CREATE INDEX ON "LessonSubstitution"("schoolId",date,status);
CREATE INDEX ON "LessonSubstitution"("schoolId","teacherId","targetDate");
CREATE TABLE "SubstitutionNotice" (id uuid PRIMARY KEY,"schoolId" text NOT NULL,"substitutionId" uuid NOT NULL,"userId" uuid,"profileId" uuid NOT NULL,"profileKind" text NOT NULL,"createdById" uuid NOT NULL,"securityVersion" int NOT NULL,event text NOT NULL,title text NOT NULL,body text NOT NULL,"phoneHash" text,"phoneEncrypted" text,"smsState" text NOT NULL DEFAULT 'NONE',"readAt" timestamptz(3),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE("substitutionId","profileKind","profileId",event),FOREIGN KEY("substitutionId","schoolId") REFERENCES "LessonSubstitution"(id,"schoolId"),FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId"),CHECK("profileKind" IN('STAFF','GUARDIAN') AND "smsState" IN('NONE','QUEUED','SENDING','ACCEPTED','FAILED','UNKNOWN','SKIPPED')));
CREATE INDEX ON "SubstitutionNotice"("schoolId","userId","readAt");
ALTER TABLE "JournalLesson" ADD COLUMN "substitutionId" uuid;
ALTER TABLE "JournalLesson" ADD FOREIGN KEY("substitutionId","schoolId") REFERENCES "LessonSubstitution"(id,"schoolId");
CREATE FUNCTION substitution_identity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE n bigint;
BEGIN
 IF TG_OP='INSERT' THEN
  INSERT INTO public."SubstitutionCounter"("schoolId","nextValue") VALUES(NEW."schoolId",2) ON CONFLICT("schoolId") DO UPDATE SET "nextValue"="SubstitutionCounter"."nextValue"+1 RETURNING "nextValue"-1 INTO n;
  NEW.code:='zam'||lpad(n::text,GREATEST(4,length(n::text)),'0');
 ELSIF NEW.code<>OLD.code OR NEW."schoolId"<>OLD."schoolId" OR NEW."sourceId"<>OLD."sourceId" OR NEW."absenceId"<>OLD."absenceId" OR NEW.date<>OLD.date OR OLD.status='CANCELLED' OR OLD.status='COMPLETED' AND NEW.status<>'CANCELLED' OR OLD.status='CONFIRMED' AND NEW.status NOT IN('COMPLETED','CANCELLED') THEN RAISE EXCEPTION 'Invalid substitution transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER substitution_identity BEFORE INSERT OR UPDATE ON "LessonSubstitution" FOR EACH ROW EXECUTE FUNCTION substitution_identity();
CREATE FUNCTION substitution_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a LEFT JOIN public."User" u ON u.id=a."actorId"
 WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action LIKE 'SUBSTITUTION_%'
 AND ((a."actorRole"='SYSTEM' AND TG_TABLE_NAME='LessonSubstitution' AND a.action='SUBSTITUTION_COMPLETED' AND a."actorId" IS NULL AND to_jsonb(NEW)->>'status'='COMPLETED')
 OR (u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE' AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))
 OR TG_TABLE_NAME='TeacherAbsence' AND a.action='SUBSTITUTION_ABSENCE_CREATED' AND to_jsonb(NEW)->>'status'='PENDING' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p.id=(to_jsonb(NEW)->>'teacherId')::uuid AND p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p.kind='TEACHER'))))) THEN RAISE EXCEPTION 'Substitution audit authorization required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER substitution_audit AFTER INSERT OR UPDATE ON "LessonSubstitution" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_required_audit();
CREATE CONSTRAINT TRIGGER absence_audit AFTER INSERT OR UPDATE ON "TeacherAbsence" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_required_audit();
CREATE FUNCTION substitution_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Substitution history is immutable'; END $$;
CREATE TRIGGER substitution_no_delete BEFORE DELETE ON "LessonSubstitution" FOR EACH ROW EXECUTE FUNCTION substitution_no_delete();
CREATE TRIGGER absence_no_delete BEFORE DELETE ON "TeacherAbsence" FOR EACH ROW EXECUTE FUNCTION substitution_no_delete();
GRANT SELECT,INSERT,UPDATE ON "TeacherAbsence","LessonSubstitution","SubstitutionNotice" TO maktabcrm_app;
GRANT SELECT("substitutionId"),INSERT("substitutionId") ON "JournalLesson" TO maktabcrm_app;
REVOKE ALL ON "SubstitutionCounter" FROM PUBLIC,maktabcrm_app;
REVOKE ALL ON FUNCTION substitution_identity(),substitution_required_audit(),substitution_no_delete() FROM PUBLIC;
CREATE OR REPLACE FUNCTION journal_reference_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "JournalLesson"; s "ScheduleLesson"; t "Term"; p "ClassTeachingPlan"; a "JournalAssessment"; z "LessonSubstitution";
BEGIN
 IF TG_TABLE_NAME='JournalLesson' THEN
  SELECT * INTO s FROM "ScheduleLesson" WHERE "id"=NEW."sourceId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO t FROM "Term" WHERE "id"=NEW."termId" AND "schoolId"=NEW."schoolId";
  IF NEW."substitutionId" IS NOT NULL THEN
   SELECT * INTO z FROM "LessonSubstitution" WHERE id=NEW."substitutionId" AND "schoolId"=NEW."schoolId";
   IF z.id IS NULL OR z.status NOT IN('CONFIRMED','COMPLETED') OR z.decision='CANCEL' OR z."sourceId"<>s.id OR z."targetDate"<>NEW.date OR z."teacherId"<>NEW."teacherId" OR z."subjectId"<>NEW."subjectId" OR z.ordinal<>NEW.ordinal OR z."startMinute"<>NEW."startMinute" OR z."endMinute"<>NEW."endMinute" OR z."roomName"<>NEW."roomName" OR s."seriesId"<>NEW."seriesId" OR s."termId"<>NEW."termId" OR t."academicYearId"<>NEW."academicYearId" OR NEW."scopeId"<>COALESCE(s."groupId",s."planId") OR NEW."groupId" IS DISTINCT FROM s."groupId" OR NEW.date<t."startDate" OR NEW.date>t."endDate" THEN RAISE EXCEPTION 'Invalid substitution journal'; END IF;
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

CREATE FUNCTION substitution_protect() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE src public."ScheduleLesson"; a public."TeacherAbsence"; clock timestamp := CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent';
BEGIN
 IF TG_TABLE_NAME='TeacherAbsence' THEN
  IF TG_OP='UPDATE' AND (NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW."teacherId"<>OLD."teacherId" OR NEW."requestKey"<>OLD."requestKey" OR NEW."createdById"<>OLD."createdById" OR NEW."createdAt"<>OLD."createdAt" OR OLD.status='CANCELLED') THEN RAISE EXCEPTION 'Absence identity is immutable'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND OLD.status IN('CONFIRMED','COMPLETED') AND (to_jsonb(NEW)-ARRAY['status','version','cancelledAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','cancelledAt']) THEN RAISE EXCEPTION 'Confirmed substitution is immutable'; END IF;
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
CREATE TRIGGER absence_protect BEFORE INSERT OR UPDATE ON "TeacherAbsence" FOR EACH ROW EXECUTE FUNCTION substitution_protect();
CREATE TRIGGER substitution_protect BEFORE INSERT OR UPDATE ON "LessonSubstitution" FOR EACH ROW EXECUTE FUNCTION substitution_protect();
CREATE FUNCTION substitution_schedule_lock() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public."LessonSubstitution" z WHERE z."sourceId"=OLD.id AND z."schoolId"=OLD."schoolId" AND z.status IN('DRAFT','CONFIRMED') AND (TG_OP='DELETE' OR NEW."endDate"<=GREATEST(z.date,z."targetDate") OR NEW."startDate">LEAST(z.date,z."targetDate") OR NEW."slotId"<>OLD."slotId" OR NEW."teacherId"<>OLD."teacherId" OR NEW."roomId"<>OLD."roomId")) THEN RAISE EXCEPTION 'SUBSTITUTION_SCHEDULE_LOCK'; END IF;
 RETURN COALESCE(NEW,OLD);
END $$;
CREATE TRIGGER substitution_schedule_lock BEFORE UPDATE OR DELETE ON "ScheduleLesson" FOR EACH ROW EXECUTE FUNCTION substitution_schedule_lock();
REVOKE ALL ON FUNCTION substitution_protect(),substitution_schedule_lock() FROM PUBLIC;
-- Future approved resources cannot silently become invalid through another module.
CREATE FUNCTION substitution_dependency_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE z record; clock timestamp:=CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent'; required_type text; settings jsonb;
BEGIN
 FOR z IN SELECT x.*,t.active AS teacher_active,t.kind::text AS teacher_kind,g.active AS group_active,g."startDate" AS group_start,g."endDate" AS group_end,t."employmentStatus",t."startDate" AS teacher_start,t."endDate" AS teacher_end,r.active AS room_active,r.state::text AS room_state,r.type::text AS room_type,r.capacity AS room_capacity,COALESCE(g.capacity,c.capacity) AS needed_capacity,sub.active AS subject_active,sub.name AS subject_name,sub.code AS subject_code,COALESCE(gs."academicYearId",c."academicYearId") AS year_id
 FROM public."LessonSubstitution" x JOIN public."ScheduleLesson" l ON l.id=x."sourceId" AND l."schoolId"=x."schoolId"
 JOIN public."StaffProfile" t ON t.id=x."teacherId" AND t."schoolId"=x."schoolId" JOIN public."Room" r ON r.id=x."roomId" AND r."schoolId"=x."schoolId" JOIN public."Subject" sub ON sub.id=x."subjectId" AND sub."schoolId"=x."schoolId"
 LEFT JOIN public."TeachingGroup" g ON g.id=l."groupId" LEFT JOIN public."GroupScheme" gs ON gs.id=g."schemeId" LEFT JOIN public."ClassTeachingPlan" p ON p.id=l."planId" LEFT JOIN public."SchoolClass" c ON c.id=p."classId"
 WHERE x."schoolId"=NEW."schoolId" AND (
  TG_TABLE_NAME='StaffProfile' AND x."teacherId"=(to_jsonb(NEW)->>'id')::uuid
  OR TG_TABLE_NAME='Room' AND x."roomId"=(to_jsonb(NEW)->>'id')::uuid
  OR TG_TABLE_NAME='Subject' AND x."subjectId"=(to_jsonb(NEW)->>'id')::uuid
  OR TG_TABLE_NAME='StaffSubject' AND x.decision='SUBJECT' AND x."teacherId"=(to_jsonb(NEW)->>'staffId')::uuid AND x."subjectId"=(to_jsonb(NEW)->>'subjectId')::uuid
  OR TG_TABLE_NAME='SchoolClass' AND (to_jsonb(NEW)->>'id')::uuid=ANY(x."classIds")
  OR TG_TABLE_NAME='TeachingGroup' AND x."groupId"=(to_jsonb(NEW)->>'id')::uuid
  OR TG_TABLE_NAME='TimetablePolicy' AND COALESCE(gs."academicYearId",c."academicYearId")=(to_jsonb(NEW)->>'academicYearId')::uuid
 ) AND x.status='CONFIRMED' AND x.decision<>'CANCEL' AND (x."targetDate">clock::date OR x."targetDate"=clock::date AND x."endMinute">extract(hour from clock)*60+extract(minute from clock)) LOOP
  SELECT rules INTO settings FROM public."TimetablePolicy" WHERE "schoolId"=z."schoolId" AND "academicYearId"=z.year_id;
  required_type:=CASE WHEN z.subject_name||' '||z.subject_code ~* 'informat|dasturl|computer|kompyuter' THEN 'COMPUTER' WHEN z.subject_name||' '||z.subject_code ~* 'jismon|sport' THEN 'SPORT' ELSE NULL END;
  IF required_type IS NULL THEN SELECT x->>'type' INTO required_type FROM jsonb_array_elements(COALESCE(settings->'roomTypes','[]')) x WHERE x->>'subjectId'=z."subjectId"::text LIMIT 1; END IF;
  IF NOT z.teacher_active OR z.teacher_kind<>'TEACHER' OR z."groupId" IS NOT NULL AND (NOT z.group_active OR z.group_start>z."targetDate" OR z.group_end<=z."targetDate") OR z."employmentStatus" NOT IN('ACTIVE','PROBATION') OR z.teacher_start>z."targetDate" OR z.teacher_end<z."targetDate" OR NOT z.room_active OR z.room_state<>'ACTIVE' OR NOT z.subject_active OR z.room_capacity<z.needed_capacity OR required_type IS NOT NULL AND required_type<>z.room_type
   OR z.decision='SUBJECT' AND NOT EXISTS(SELECT 1 FROM public."StaffSubject" ss WHERE ss."schoolId"=z."schoolId" AND ss."staffId"=z."teacherId" AND ss."subjectId"=z."subjectId" AND ss.active)
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(settings->'daysOff','[]')) d WHERE d->>'teacherId'=z."teacherId"::text AND d->'days' @> to_jsonb(ARRAY[extract(isodow from z."targetDate")::int])) THEN RAISE EXCEPTION 'SUBSTITUTION_DEPENDENCY_LOCK'; END IF;
 END LOOP; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER substitution_staff_dependency AFTER UPDATE ON "StaffProfile" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_room_dependency AFTER UPDATE ON "Room" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_subject_dependency AFTER UPDATE ON "Subject" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_qualification_dependency AFTER UPDATE ON "StaffSubject" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_group_dependency AFTER UPDATE ON "TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_capacity_dependency AFTER UPDATE ON "SchoolClass" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
CREATE CONSTRAINT TRIGGER substitution_policy_dependency AFTER INSERT OR UPDATE ON "TimetablePolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION substitution_dependency_guard();
REVOKE ALL ON FUNCTION substitution_dependency_guard() FROM PUBLIC;
COMMIT;
