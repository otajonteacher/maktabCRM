BEGIN;
CREATE TABLE "JournalLesson" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"sourceId" uuid NOT NULL,"seriesId" uuid NOT NULL,"scopeId" uuid NOT NULL,
 "academicYearId" uuid NOT NULL,"termId" uuid NOT NULL,"subjectId" uuid NOT NULL,"teacherId" uuid NOT NULL,"groupId" uuid,
 "date" date NOT NULL,"ordinal" integer NOT NULL CHECK("ordinal" BETWEEN 1 AND 30),
 "startMinute" integer NOT NULL,"endMinute" integer NOT NULL CHECK("endMinute">"startMinute" AND "endMinute"<=1440),
 "mode" text NOT NULL CHECK("mode" IN ('WHOLE_CLASS','INTERNAL_GROUP','LEVEL_GROUP')),
 "subjectName" text NOT NULL,"teacherName" text NOT NULL,"scopeName" text NOT NULL,"roomName" text NOT NULL,
 "topic" text NOT NULL DEFAULT '' CHECK(length("topic")<=500),"privateNote" text NOT NULL DEFAULT '' CHECK(length("privateNote")<=1000),
 "cancelled" boolean NOT NULL DEFAULT false,"version" integer NOT NULL DEFAULT 0,
 "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("id","schoolId"),UNIQUE("sourceId","date"),UNIQUE("seriesId","date"),
 FOREIGN KEY("sourceId") REFERENCES "ScheduleLesson"("id") ON DELETE RESTRICT,
 FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("termId","schoolId") REFERENCES "Term"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("subjectId","schoolId") REFERENCES "Subject"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("teacherId","schoolId") REFERENCES "StaffProfile"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("groupId","schoolId") REFERENCES "TeachingGroup"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "JournalLesson"("schoolId","termId","scopeId","date");
CREATE INDEX ON "JournalLesson"("schoolId","academicYearId","subjectId","date");
CREATE TABLE "JournalParticipant" (
 "schoolId" text NOT NULL,"lessonId" uuid NOT NULL,"studentId" uuid NOT NULL,"classId" uuid NOT NULL,"classCode" text NOT NULL,
 "attendance" text NOT NULL DEFAULT 'UNKNOWN' CHECK("attendance" IN ('UNKNOWN','PRESENT','ABSENT','LATE','EXCUSED')),
 "attendanceNote" text NOT NULL DEFAULT '' CHECK(length("attendanceNote")<=500),
 PRIMARY KEY("lessonId","studentId"),UNIQUE("lessonId","studentId","schoolId"),
 FOREIGN KEY("lessonId","schoolId") REFERENCES "JournalLesson"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "JournalParticipant"("schoolId","studentId","lessonId");
CREATE TABLE "JournalAssessment" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"lessonId" uuid NOT NULL,
 "kind" text NOT NULL CHECK("kind" IN ('CURRENT','CONTROL')),"name" text NOT NULL CHECK(length(btrim("name")) BETWEEN 1 AND 150),
 "rootId" uuid,"createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("id","lessonId","schoolId"),UNIQUE("id","schoolId"),
 CHECK("id" IS DISTINCT FROM "rootId"),
 FOREIGN KEY("rootId","schoolId") REFERENCES "JournalAssessment"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("lessonId","schoolId") REFERENCES "JournalLesson"("id","schoolId") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "JournalAssessment_daily" ON "JournalAssessment"("lessonId") WHERE "kind"='CURRENT' AND "rootId" IS NULL;
CREATE INDEX ON "JournalAssessment"("lessonId");CREATE INDEX ON "JournalAssessment"("rootId");
CREATE TABLE "JournalMark" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"lessonId" uuid NOT NULL,"assessmentId" uuid NOT NULL,"studentId" uuid NOT NULL,
 "score" integer,"status" text NOT NULL CHECK("status" IN ('SCORED','NOT_SUBMITTED','VOIDED','PENDING')),
 "comment" text NOT NULL DEFAULT '' CHECK(length("comment")<=500),"visibleComment" boolean NOT NULL DEFAULT false,
 "authorId" uuid NOT NULL,"version" integer NOT NULL DEFAULT 0,"updatedAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(("status"='SCORED' AND "score" IS NOT NULL AND "score" BETWEEN 0 AND 100) OR ("status"<>'SCORED' AND "score" IS NULL)),
 UNIQUE("assessmentId","studentId"),
 FOREIGN KEY("lessonId","studentId","schoolId") REFERENCES "JournalParticipant"("lessonId","studentId","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("assessmentId","lessonId","schoolId") REFERENCES "JournalAssessment"("id","lessonId","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("authorId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "JournalMark"("schoolId","studentId","lessonId");
CREATE TABLE "GradingPolicy" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"academicYearId" uuid NOT NULL,"subjectId" uuid NOT NULL,"classId" uuid,
 "effectiveFrom" date NOT NULL,"minimumCount" integer NOT NULL CHECK("minimumCount" BETWEEN 1 AND 100),
 "rounding" text NOT NULL CHECK("rounding" IN ('INTEGER','ONE_DECIMAL')),
 "annualPrecision" text NOT NULL CHECK("annualPrecision" IN ('EXACT','ROUNDED')),
 "retake" text NOT NULL CHECK("retake" IN ('LAST','BEST')),"createdById" uuid NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("id","schoolId"),
 FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("subjectId","schoolId") REFERENCES "Subject"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "GradingPolicy"("schoolId","academicYearId","subjectId","effectiveFrom");
CREATE TABLE "JournalGrant" (
 "id" uuid PRIMARY KEY,"schoolId" text NOT NULL,"lessonId" uuid NOT NULL,"userId" uuid NOT NULL,"expiresAt" timestamptz(3) NOT NULL,
 "revokedAt" timestamptz(3),"reason" text NOT NULL CHECK(length(btrim("reason")) BETWEEN 5 AND 300),
 "createdById" uuid NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK("expiresAt">"createdAt"),
 FOREIGN KEY("lessonId","schoolId") REFERENCES "JournalLesson"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("userId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "JournalGrant"("schoolId","lessonId","userId","expiresAt");
CREATE TABLE "JournalTermState" (
 "termId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"closedAt" timestamptz(3),"version" integer NOT NULL DEFAULT 0,"results" jsonb NOT NULL,
 FOREIGN KEY("termId","schoolId") REFERENCES "Term"("id","schoolId") ON DELETE RESTRICT
);
CREATE TABLE "JournalPermission" (
 "userId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"canRead" boolean NOT NULL DEFAULT false,"canCorrect" boolean NOT NULL DEFAULT false,
 "canReopen" boolean NOT NULL DEFAULT false,"version" integer NOT NULL DEFAULT 0,
 CHECK("canRead" OR NOT ("canCorrect" OR "canReopen")),
 FOREIGN KEY("userId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT
);
CREATE FUNCTION journal_snapshot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='JournalLesson' AND
  (to_jsonb(NEW)-ARRAY['topic','privateNote','cancelled','version']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['topic','privateNote','cancelled','version']) THEN RAISE EXCEPTION 'Journal snapshot is immutable'; END IF;
 IF TG_TABLE_NAME='JournalParticipant' AND
  (to_jsonb(NEW)-ARRAY['attendance','attendanceNote']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['attendance','attendanceNote']) THEN RAISE EXCEPTION 'Journal roster is immutable'; END IF;
 IF TG_TABLE_NAME='JournalMark' AND
  (to_jsonb(NEW)-ARRAY['score','status','comment','visibleComment','version','updatedAt']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['score','status','comment','visibleComment','version','updatedAt']) THEN RAISE EXCEPTION 'Grade identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER journal_lesson_snapshot BEFORE UPDATE ON "JournalLesson" FOR EACH ROW EXECUTE FUNCTION journal_snapshot_guard();
CREATE TRIGGER journal_roster_snapshot BEFORE UPDATE ON "JournalParticipant" FOR EACH ROW EXECUTE FUNCTION journal_snapshot_guard();
CREATE TRIGGER journal_mark_identity BEFORE UPDATE ON "JournalMark" FOR EACH ROW EXECUTE FUNCTION journal_snapshot_guard();
CREATE FUNCTION journal_reference_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE l "JournalLesson"; s "ScheduleLesson"; t "Term"; p "ClassTeachingPlan"; a "JournalAssessment";
BEGIN
 IF TG_TABLE_NAME='JournalLesson' THEN
  SELECT * INTO s FROM "ScheduleLesson" WHERE "id"=NEW."sourceId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO t FROM "Term" WHERE "id"=NEW."termId" AND "schoolId"=NEW."schoolId";
  IF s."id" IS NULL OR s."seriesId"<>NEW."seriesId" OR s."termId" IS DISTINCT FROM NEW."termId" OR s."teacherId"<>NEW."teacherId"
   OR NEW."date"<s."startDate" OR NEW."date">=s."endDate" OR NEW."date"<t."startDate" OR NEW."date">t."endDate"
   OR t."academicYearId"<>NEW."academicYearId" THEN RAISE EXCEPTION 'Invalid dated lesson'; END IF;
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
CREATE TRIGGER journal_source_reference BEFORE INSERT ON "JournalLesson" FOR EACH ROW EXECUTE FUNCTION journal_reference_guard();
CREATE TRIGGER journal_retake_reference BEFORE INSERT ON "JournalAssessment" FOR EACH ROW EXECUTE FUNCTION journal_reference_guard();
CREATE TRIGGER journal_permission_reference BEFORE INSERT OR UPDATE ON "JournalPermission" FOR EACH ROW EXECUTE FUNCTION journal_reference_guard();
-- Creation is limited to linked academic accounts; runtime keeps no general User INSERT/role UPDATE privilege.
CREATE FUNCTION create_academic_account(actor uuid, session_id uuid, new_id uuid, login_name text, password_hash text, target_role text, profile_id uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; display_name text; linked uuid;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes';
 IF sid IS NULL OR password_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'Forbidden account creation'; END IF;
 IF target_role='TEACHER' THEN
  SELECT concat_ws(' ',"lastName","firstName","middleName"),"userId" INTO display_name,linked FROM public."StaffProfile" WHERE "id"=profile_id AND "schoolId"=sid AND "active" AND "kind"='TEACHER' FOR UPDATE;
 ELSIF target_role='PARENT' THEN
  SELECT concat_ws(' ',"lastName","firstName","middleName"),"userId" INTO display_name,linked FROM public."Guardian" WHERE "id"=profile_id AND "schoolId"=sid AND "active" FOR UPDATE;
 ELSIF target_role='STUDENT' THEN
  SELECT concat_ws(' ',"lastName","firstName","middleName"),"userId" INTO display_name,linked FROM public."Student" WHERE "id"=profile_id AND "schoolId"=sid FOR UPDATE;
 ELSE RAISE EXCEPTION 'Unsupported academic role'; END IF;
 IF display_name IS NULL OR linked IS NOT NULL THEN RAISE EXCEPTION 'Profile unavailable'; END IF;
 INSERT INTO public."User"("id","schoolId","login","name","role","passwordHash") VALUES(new_id,sid,login_name,display_name,target_role::public."Role",password_hash);
 IF target_role='TEACHER' THEN UPDATE public."StaffProfile" SET "userId"=new_id WHERE "id"=profile_id;
 ELSIF target_role='PARENT' THEN UPDATE public."Guardian" SET "userId"=new_id WHERE "id"=profile_id;
 ELSE UPDATE public."Student" SET "userId"=new_id WHERE "id"=profile_id; END IF;
 RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION journal_snapshot_guard(),journal_reference_guard(),create_academic_account(uuid,uuid,uuid,text,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_academic_account(uuid,uuid,uuid,text,text,text,uuid) TO maktabcrm_app;
CREATE FUNCTION set_academic_account_state(actor uuid,session_id uuid,target_id uuid,new_state boolean)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes';
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Forbidden account state change'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1
 WHERE "id"=target_id AND "schoolId"=sid AND "role" IN ('TEACHER','PARENT','STUDENT','ASSISTANT') RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Academic account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id;
 DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $$;
REVOKE ALL ON FUNCTION set_academic_account_state(uuid,uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_academic_account_state(uuid,uuid,uuid,boolean) TO maktabcrm_app;
REVOKE ALL ON "JournalLesson","JournalParticipant","JournalAssessment","JournalMark","GradingPolicy","JournalGrant","JournalTermState","JournalPermission" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "JournalLesson","JournalParticipant","JournalAssessment","JournalMark","GradingPolicy","JournalGrant","JournalTermState","JournalPermission" TO maktabcrm_app;
GRANT UPDATE("topic","privateNote","cancelled","version") ON "JournalLesson" TO maktabcrm_app;
GRANT UPDATE("attendance","attendanceNote") ON "JournalParticipant" TO maktabcrm_app;
GRANT UPDATE("score","status","comment","visibleComment","version","updatedAt") ON "JournalMark" TO maktabcrm_app;
GRANT UPDATE("revokedAt") ON "JournalGrant" TO maktabcrm_app;
GRANT UPDATE("closedAt","results","version") ON "JournalTermState" TO maktabcrm_app;
GRANT UPDATE("canRead","canCorrect","canReopen","version") ON "JournalPermission" TO maktabcrm_app;
COMMIT;
