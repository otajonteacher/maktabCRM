BEGIN;
CREATE TABLE "AttendanceSeal"("lessonId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"finalizedAt" timestamptz,"finalizedById" uuid,"firstFinalizedAt" timestamptz,"updatedAt" timestamptz NOT NULL DEFAULT now(),FOREIGN KEY("lessonId","schoolId") REFERENCES "JournalLesson"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("finalizedById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT);
CREATE TABLE "StudentExcuse"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"studentId" uuid NOT NULL,"startDate" date NOT NULL,"endDate" date NOT NULL CHECK("endDate">="startDate" AND "endDate"-"startDate"<=92),reason text NOT NULL CHECK(reason IN('ILLNESS','FAMILY','COMPETITION','OTHER')),note text NOT NULL DEFAULT '' CHECK(length(note)<=300),application boolean NOT NULL DEFAULT false,"createdById" uuid NOT NULL,"cancelledAt" timestamptz,version int NOT NULL DEFAULT 0,"createdAt" timestamptz NOT NULL DEFAULT now(),FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT,EXCLUDE USING gist("studentId" WITH =,daterange("startDate","endDate",'[]') WITH &&) WHERE("cancelledAt" IS NULL));
CREATE INDEX "StudentExcuse_schoolId_studentId_startDate_idx" ON "StudentExcuse"("schoolId","studentId","startDate");
-- Recipient user IDs are logical outbox references. API/inbox/delivery recheck
-- the current school/profile link; avoiding an FK also avoids recipient-session
-- row locks while an attendance transaction already owns the school lock.
CREATE TABLE "AttendanceNotice"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"sourceId" uuid NOT NULL,date date NOT NULL,"studentId" uuid,event text NOT NULL,"profileId" uuid NOT NULL,"profileKind" text NOT NULL CHECK("profileKind" IN('STAFF','GUARDIAN','USER')),"userId" uuid,"createdById" uuid,"securityVersion" int,title text NOT NULL CHECK(length(title)<=100),body text NOT NULL CHECK(length(body)<=1000),"phoneHash" text,"smsState" text NOT NULL DEFAULT 'NONE' CHECK("smsState" IN('NONE','QUEUED','SENDING','ACCEPTED','UNKNOWN','REJECTED','SKIPPED')),"readAt" timestamptz,"createdAt" timestamptz NOT NULL DEFAULT now(),dedupe text NOT NULL UNIQUE,FOREIGN KEY("sourceId","schoolId") REFERENCES "ScheduleLesson"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT);
CREATE INDEX "AttendanceNotice_schoolId_userId_readAt_idx" ON "AttendanceNotice"("schoolId","userId","readAt");
CREATE FUNCTION attendance_reopen() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$ BEGIN IF NEW.attendance IS DISTINCT FROM OLD.attendance OR NEW."attendanceNote" IS DISTINCT FROM OLD."attendanceNote" THEN UPDATE "AttendanceSeal" SET "finalizedAt"=NULL,"finalizedById"=NULL,"updatedAt"=now() WHERE "lessonId"=NEW."lessonId" AND "schoolId"=NEW."schoolId"; END IF; RETURN NULL; END $$;
CREATE TRIGGER attendance_reopen AFTER UPDATE ON "JournalParticipant" FOR EACH ROW EXECUTE FUNCTION attendance_reopen();
CREATE FUNCTION attendance_audit_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ DECLARE entity text; BEGIN
 entity:=to_jsonb(NEW)->>CASE WHEN TG_TABLE_NAME='AttendanceSeal' THEN 'lessonId' ELSE 'id' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND (a.action LIKE 'ATTENDANCE_%' OR TG_TABLE_NAME='AttendanceSeal' AND a.action='JOURNAL_SAVED')) THEN RAISE EXCEPTION 'Attendance audit required'; END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER attendance_seal_audit AFTER INSERT OR UPDATE ON "AttendanceSeal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION attendance_audit_guard();
CREATE CONSTRAINT TRIGGER attendance_excuse_audit AFTER INSERT OR UPDATE ON "StudentExcuse" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION attendance_audit_guard();
-- Participant edits from the electronic journal reopen a finalised attendance sheet.
-- Their existing JOURNAL_SAVED audit also authorises that automatic seal change.
REVOKE ALL ON "AttendanceSeal","StudentExcuse","AttendanceNotice" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "AttendanceSeal","StudentExcuse","AttendanceNotice" TO maktabcrm_app;
GRANT UPDATE("finalizedAt","finalizedById","firstFinalizedAt","updatedAt") ON "AttendanceSeal" TO maktabcrm_app;
GRANT UPDATE("cancelledAt",version) ON "StudentExcuse" TO maktabcrm_app;
GRANT UPDATE("readAt","smsState") ON "AttendanceNotice" TO maktabcrm_app;
REVOKE ALL ON FUNCTION attendance_reopen(),attendance_audit_guard() FROM PUBLIC;
CREATE TABLE "SchoolClosure"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"startDate" date NOT NULL,"endDate" date NOT NULL CHECK("endDate">="startDate" AND "endDate"-"startDate"<=92),reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 150),"createdById" uuid NOT NULL,"cancelledAt" timestamptz,version int NOT NULL DEFAULT 0,FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT,EXCLUDE USING gist("schoolId" WITH =,daterange("startDate","endDate",'[]') WITH &&) WHERE("cancelledAt" IS NULL));
CREATE INDEX "SchoolClosure_schoolId_startDate_endDate_idx" ON "SchoolClosure"("schoolId","startDate","endDate");
CREATE CONSTRAINT TRIGGER attendance_closure_audit AFTER INSERT OR UPDATE ON "SchoolClosure" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION attendance_audit_guard();
REVOKE ALL ON "SchoolClosure" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "SchoolClosure" TO maktabcrm_app;
GRANT UPDATE("cancelledAt",version) ON "SchoolClosure" TO maktabcrm_app;
COMMIT;
