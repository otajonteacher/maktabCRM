BEGIN;
CREATE SEQUENCE exam_question_code_seq;
CREATE FUNCTION exam_next_question_code() RETURNS text LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$ SELECT 'q'||repeat('0',greatest(0,5-length(n::text)))||n::text FROM nextval('public.exam_question_code_seq') n $$;
REVOKE ALL ON FUNCTION exam_next_question_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION exam_next_question_code() TO maktabcrm_app;
ALTER TABLE "ExamQuestion" ADD COLUMN code text, ADD COLUMN status text NOT NULL DEFAULT 'APPROVED', ADD COLUMN explanation text NOT NULL DEFAULT '', ADD COLUMN "answerData" jsonb NOT NULL DEFAULT 'null'::jsonb, ADD COLUMN image text;
UPDATE "ExamQuestion" SET code=exam_next_question_code(),status=CASE WHEN active THEN 'APPROVED' ELSE 'ARCHIVED' END,version=version+1;
-- Flush deferred legacy audits before the following ALTER TABLE statements.
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;
ALTER TABLE "ExamQuestion" ALTER COLUMN code SET NOT NULL, ALTER COLUMN code SET DEFAULT exam_next_question_code();
CREATE UNIQUE INDEX "ExamQuestion_schoolId_code_key" ON "ExamQuestion"("schoolId",code);
ALTER TABLE "ExamQuestion" DROP CONSTRAINT "ExamQuestion_check";
ALTER TABLE "ExamQuestion" ADD CONSTRAINT exam_question_valid CHECK(grade BETWEEN 1 AND 11 AND difficulty IN('EASY','MEDIUM','HARD') AND kind IN('CHOICE','MULTI','BOOLEAN','SHORT','WRITTEN') AND "maxPoints" BETWEEN 1 AND 1000 AND length(text) BETWEEN 1 AND 4000 AND status IN('DRAFT','REVIEW','APPROVED','ARCHIVED') AND jsonb_typeof(options)='array' AND jsonb_array_length(options)<=6 AND length(explanation)<=2000);
ALTER TABLE "Exam" ADD COLUMN settings jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE "StaffSubject" ADD COLUMN "approveQuestions" boolean NOT NULL DEFAULT false;
GRANT USAGE,SELECT ON SEQUENCE exam_question_code_seq TO maktabcrm_app;
GRANT UPDATE(status,explanation,"answerData",image) ON "ExamQuestion" TO maktabcrm_app;
GRANT UPDATE(settings) ON "Exam" TO maktabcrm_app;
GRANT UPDATE("approveQuestions") ON "StaffSubject" TO maktabcrm_app;
-- Expand authorised actors without removing version, immutable snapshot or audit guards.
CREATE OR REPLACE FUNCTION exam_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; prefix text;
BEGIN
 entity:=CASE WHEN TG_TABLE_NAME='ExamDecision' THEN to_jsonb(NEW)->>'examId' ELSE to_jsonb(NEW)->>'id' END;
 prefix:=CASE WHEN TG_TABLE_NAME='ExamQuestion' THEN 'EXAM_QUESTION_%' WHEN TG_TABLE_NAME='ExamAttempt' THEN 'EXAM_ATTEMPT_%' ELSE 'EXAM_%' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND ((a."entityId"=entity AND a.action LIKE prefix) OR (TG_TABLE_NAME='ExamAttempt' AND a."entityId"=to_jsonb(NEW)->>'examId' AND a.action='EXAM_GRADING_OPENED' AND (u.role='DIRECTOR' OR EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE')))) AND u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE') OR u.role='TEACHER' AND (TG_TABLE_NAME IN('ExamQuestion','Exam','ExamAttempt') OR TG_TABLE_NAME='ExamDecision' AND to_jsonb(NEW)->>'kind'='REOPENED') OR TG_TABLE_NAME='ExamAttempt' AND u.role='STUDENT')) THEN RAISE EXCEPTION 'Required exam audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION exam_journal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE exam_id uuid;
BEGIN
 SELECT "examId" INTO exam_id FROM "ExamScope" WHERE "assessmentId"=NEW."assessmentId" AND "schoolId"=NEW."schoolId";
 IF exam_id IS NOT NULL AND session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=exam_id::text AND a.action IN('EXAM_APPROVED','EXAM_CANCELLED') AND u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE'))) THEN RAISE EXCEPTION 'Exam journal marks require approval'; END IF;
 RETURN NULL;
END $$;

CREATE TABLE "ExamBankPolicy"("schoolId" text PRIMARY KEY REFERENCES "School"(id),"requireApproval" boolean NOT NULL DEFAULT true,version integer NOT NULL DEFAULT 0);
REVOKE ALL ON "ExamBankPolicy" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "ExamBankPolicy" TO maktabcrm_app;
GRANT UPDATE("requireApproval",version) ON "ExamBankPolicy" TO maktabcrm_app;
CREATE TABLE "ExamBankImport"(id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id),"actorId" uuid NOT NULL,"sessionId" uuid NOT NULL,"securityVersion" int NOT NULL,payload text,status text NOT NULL DEFAULT 'READY',"expiresAt" timestamptz(3) NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE INDEX "ExamBankImport_schoolId_actorId_expiresAt_idx" ON "ExamBankImport"("schoolId","actorId","expiresAt");
REVOKE ALL ON "ExamBankImport" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "ExamBankImport" TO maktabcrm_app;
GRANT UPDATE(payload,status) ON "ExamBankImport" TO maktabcrm_app;

CREATE OR REPLACE FUNCTION exam_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e "Exam";
BEGIN
 IF TG_TABLE_NAME='ExamDecision' OR TG_TABLE_NAME='ExamParticipant' THEN RAISE EXCEPTION 'Exam snapshot is immutable'; END IF;
 IF TG_TABLE_NAME='ExamScope' OR TG_TABLE_NAME='ExamVariant' THEN
  SELECT * INTO e FROM "Exam" WHERE id=OLD."examId" AND "schoolId"=OLD."schoolId";
  IF TG_TABLE_NAME='ExamScope' AND TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['assessmentId','journalLessonId'])=(to_jsonb(OLD)-ARRAY['assessmentId','journalLessonId']) AND (OLD."journalLessonId" IS NULL OR NEW."journalLessonId"=OLD."journalLessonId") AND OLD."assessmentId" IS NULL AND e.status='GRADING' THEN RETURN NEW; END IF;
  END IF;
  IF e.status<>'DRAFT' THEN RAISE EXCEPTION 'Planned variants and scopes are immutable'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN IF TG_TABLE_NAME IN ('ExamScope','ExamVariant') THEN RETURN OLD; END IF; RAISE EXCEPTION 'Exam history cannot be deleted'; END IF;
 IF TG_TABLE_NAME='Exam' THEN
  IF NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Exam version required'; END IF;
  IF OLD.status<>'DRAFT' AND (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) THEN RAISE EXCEPTION 'Planned exam identity is immutable'; END IF;
 END IF;
 IF TG_TABLE_NAME='ExamQuestion' THEN
  IF NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW.code IS DISTINCT FROM OLD.code OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Question version required'; END IF;
 END IF;
 IF TG_TABLE_NAME='ExamAttempt' THEN
  SELECT * INTO e FROM "Exam" WHERE id=OLD."examId" AND "schoolId"=OLD."schoolId";
  IF e.status IN ('APPROVED','PUBLISHED','CANCELLED') OR NEW.version<>OLD.version+1 OR (to_jsonb(NEW)-ARRAY['state','startedAt','deadline','submittedAt','answers','grading','rawScore','percent','note','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','startedAt','deadline','submittedAt','answers','grading','rawScore','percent','note','version']) THEN RAISE EXCEPTION 'Attempt history is protected'; END IF;
 END IF;
 RETURN NEW;
END $$;

ALTER TABLE "Exam" DROP CONSTRAINT "Exam_check";
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_check" CHECK (kind IN ('ENTRY','INTERIM','QUARTER','ANNUAL','OTHER') AND mode IN ('PAPER','ONLINE') AND status IN ('DRAFT','PLANNED','GRADING','APPROVED','PUBLISHED','CANCELLED','ARCHIVED') AND "startsAt"<"endsAt" AND duration BETWEEN 5 AND 360 AND "passingPercent" BETWEEN 0 AND 100 AND "maximumAttempts" BETWEEN 1 AND 5 AND "retakeRule" IN ('BEST','LAST') AND "assessmentKind" IN ('CURRENT','CONTROL') AND version>=0);
ALTER TABLE "ExamVariant" DROP CONSTRAINT "ExamVariant_check";
ALTER TABLE "ExamVariant" ADD CONSTRAINT "ExamVariant_check" CHECK(jsonb_typeof(questions)='array' AND jsonb_array_length(questions) BETWEEN 0 AND 100 AND "maxPoints" BETWEEN 1 AND 100000);
CREATE FUNCTION exam_empty_variant_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF jsonb_array_length(NEW.questions)=0 AND NOT EXISTS(SELECT 1 FROM "Exam" e WHERE e.id=NEW."examId" AND e."schoolId"=NEW."schoolId" AND e.mode='PAPER' AND e.settings->>'selection'='NONE' AND NEW."maxPoints"=100) THEN RAISE EXCEPTION 'Empty variant requires paper score-only examination'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER exam_empty_variant BEFORE INSERT OR UPDATE ON "ExamVariant" FOR EACH ROW EXECUTE FUNCTION exam_empty_variant_guard();
REVOKE ALL ON FUNCTION exam_empty_variant_guard() FROM PUBLIC;
ALTER TABLE "ExamQuestion" ADD CONSTRAINT exam_question_answer_shape CHECK(version>=0 AND (
 kind IN('CHOICE','BOOLEAN') AND answer IS NOT NULL AND answer>=0 AND answer<jsonb_array_length(options) AND jsonb_array_length(options) BETWEEN 2 AND 6 AND (kind<>'BOOLEAN' OR jsonb_array_length(options)=2)
 OR kind='MULTI' AND answer IS NULL AND jsonb_array_length(options) BETWEEN 2 AND 6 AND jsonb_typeof("answerData")='array' AND jsonb_array_length("answerData") BETWEEN 1 AND 6
 OR kind='SHORT' AND answer IS NULL AND jsonb_array_length(options)=0 AND jsonb_typeof("answerData")='object' AND "answerData"->>'mode' IN('TEXT','NUMBER') AND length("answerData"->>'value') BETWEEN 1 AND 300
 OR kind='WRITTEN' AND answer IS NULL AND jsonb_array_length(options)=0));
GRANT UPDATE("journalLessonId") ON "ExamScope" TO maktabcrm_app;
CREATE OR REPLACE FUNCTION exam_children_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE data jsonb; exam_id uuid; sid text;
BEGIN
 data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END; exam_id:=(data->>'examId')::uuid; sid:=data->>'schoolId';
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "Exam" e JOIN "AuditEvent" a ON a."entityId"=e.id::text JOIN "User" u ON u.id=a."actorId" WHERE e.id=exam_id AND e."schoolId"=sid AND e.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a.xmin=e.xmin AND a.action LIKE 'EXAM_%' AND u.active AND u."schoolId"=sid AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=sid AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE') OR u.role='TEACHER' AND e.status='DRAFT' AND e."createdById"=u.id AND TG_TABLE_NAME IN('ExamScope','ExamVariant'))) THEN RAISE EXCEPTION 'Exam child write requires parent audit'; END IF;
 RETURN NULL;
END $$;

ALTER TABLE "ExamBankImport" ADD CHECK(status IN('READY','COMPLETED','EXPIRED') AND (status='READY' OR payload IS NULL));
CREATE FUNCTION exam_bank_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; action_name text;
BEGIN
 entity:=CASE WHEN TG_TABLE_NAME='ExamBankPolicy' THEN NEW."schoolId" ELSE to_jsonb(NEW)->>'id' END;
 action_name:=CASE WHEN TG_TABLE_NAME='ExamBankPolicy' THEN 'EXAM_BANK_POLICY' ELSE 'EXAM_BANK_IMPORT_%' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action LIKE action_name AND u.active AND u."schoolId"=NEW."schoolId" AND (TG_TABLE_NAME='ExamBankImport' AND u.id=(to_jsonb(NEW)->>'actorId')::uuid AND u.role IN('DIRECTOR','ASSISTANT','TEACHER') OR TG_TABLE_NAME='ExamBankPolicy' AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE')))) THEN RAISE EXCEPTION 'Exam bank audit required'; END IF; RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER exam_bank_policy_audit AFTER INSERT OR UPDATE ON "ExamBankPolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_bank_required_audit();
CREATE CONSTRAINT TRIGGER exam_bank_import_audit AFTER INSERT OR UPDATE ON "ExamBankImport" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_bank_required_audit();
REVOKE ALL ON FUNCTION exam_bank_required_audit() FROM PUBLIC;
COMMIT;
