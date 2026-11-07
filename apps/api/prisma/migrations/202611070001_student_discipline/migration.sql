CREATE SEQUENCE discipline_criterion_no;
CREATE SEQUENCE discipline_point_no;
CREATE FUNCTION discipline_sequence_value(sequence_name regclass,width int) RETURNS text LANGUAGE plpgsql AS $$ DECLARE n text; BEGIN n:=nextval(sequence_name)::text; RETURN lpad(n,greatest(width,length(n)),'0'); END $$;
ALTER TABLE "StudentPointCriterion" ADD COLUMN code text, ADD COLUMN category text NOT NULL DEFAULT 'Intizom', ADD COLUMN rules jsonb NOT NULL DEFAULT '{}';
UPDATE "StudentPointCriterion" SET code=(CASE kind WHEN 'PENALTY' THEN 'JM-' ELSE 'RM-' END)||discipline_sequence_value('discipline_criterion_no',3);
ALTER TABLE "StudentPointCriterion" ALTER COLUMN code SET NOT NULL;
CREATE UNIQUE INDEX "StudentPointCriterion_school_code" ON "StudentPointCriterion"("schoolId",code);
ALTER TABLE "StudentPoint" ALTER COLUMN "lessonId" DROP NOT NULL;
ALTER TABLE "StudentPoint" ADD COLUMN code text, ADD COLUMN "termId" uuid, ADD COLUMN "classId" uuid, ADD COLUMN "eventDate" date, ADD COLUMN status text NOT NULL DEFAULT 'APPROVED', ADD COLUMN "approvedAt" timestamptz(3) DEFAULT now(), ADD COLUMN snapshot jsonb NOT NULL DEFAULT '{}', ADD COLUMN "evidenceId" uuid, ADD COLUMN "requestHash" text NOT NULL DEFAULT '', ADD COLUMN appeal jsonb;
UPDATE "StudentPoint" s SET code=(CASE s.kind WHEN 'PENALTY' THEN 'JF-' ELSE 'RF-' END)||discipline_sequence_value('discipline_point_no',5),"termId"=l."termId","eventDate"=l.date,"approvedAt"=s."createdAt","classId"=p."classId" FROM "JournalLesson" l,"JournalParticipant" p WHERE l.id=s."lessonId" AND p."lessonId"=l.id AND p."studentId"=s."studentId";
ALTER TABLE "StudentPoint" ALTER COLUMN code SET NOT NULL;
ALTER TABLE "StudentPoint" ADD CHECK(status IN('PENDING','APPROVED','REVIEW','VOID'));
ALTER TABLE "StudentPoint" ADD FOREIGN KEY("termId","schoolId") REFERENCES "Term"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"(id,"schoolId") ON DELETE RESTRICT;
CREATE INDEX "StudentPoint_term_scope" ON "StudentPoint"("schoolId","termId","classId",status);
CREATE FUNCTION discipline_codes() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_TABLE_NAME='StudentPointCriterion' THEN
  IF NEW.code IS NULL THEN NEW.code:=(CASE NEW.kind WHEN 'PENALTY' THEN 'JM-' ELSE 'RM-' END)||discipline_sequence_value('discipline_criterion_no',3); END IF;
 ELSE
  IF NEW.code IS NULL THEN NEW.code:=(CASE NEW.kind WHEN 'PENALTY' THEN 'JF-' ELSE 'RF-' END)||discipline_sequence_value('discipline_point_no',5); END IF;
  IF NEW."lessonId" IS NOT NULL THEN
   SELECT COALESCE(NEW."termId",l."termId"),COALESCE(NEW."eventDate",l.date),COALESCE(NEW."classId",p."classId") INTO NEW."termId",NEW."eventDate",NEW."classId" FROM "JournalLesson" l JOIN "JournalParticipant" p ON p."lessonId"=l.id AND p."schoolId"=l."schoolId" AND p."studentId"=NEW."studentId" WHERE l.id=NEW."lessonId" AND l."schoolId"=NEW."schoolId";
  END IF;
 END IF; RETURN NEW; END $$;
CREATE TRIGGER discipline_codes BEFORE INSERT ON "StudentPointCriterion" FOR EACH ROW EXECUTE FUNCTION discipline_codes();
CREATE TRIGGER discipline_codes BEFORE INSERT ON "StudentPoint" FOR EACH ROW EXECUTE FUNCTION discipline_codes();
GRANT USAGE ON SEQUENCE discipline_criterion_no,discipline_point_no TO maktabcrm_app;
CREATE TABLE "DisciplineSettings"("schoolId" text PRIMARY KEY REFERENCES "School"(id) ON DELETE CASCADE,config jsonb NOT NULL,version int NOT NULL DEFAULT 0);
CREATE TABLE "DisciplineTermPolicy"("termId" uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,config jsonb NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),FOREIGN KEY("termId","schoolId") REFERENCES "Term"(id,"schoolId"));
CREATE TABLE "DisciplineTask"(id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"termId" uuid NOT NULL,"studentId" uuid NOT NULL,"classId" uuid NOT NULL,key text NOT NULL,kind text NOT NULL,threshold int NOT NULL,title text NOT NULL,status text NOT NULL DEFAULT 'OPEN',version int NOT NULL DEFAULT 0,reason text NOT NULL DEFAULT '',UNIQUE("schoolId","termId","studentId",key),FOREIGN KEY("termId","schoolId") REFERENCES "Term"(id,"schoolId"),FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId"),FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"(id,"schoolId"),CHECK(kind IN('ACTION','AWARD')),CHECK(status IN('OPEN','PROPOSED','APPROVED','GIVEN','DONE','REVOKED')));
CREATE TABLE "DisciplineEvidence"(id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"ownerId" uuid NOT NULL,document text NOT NULL,mime text NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"));
ALTER TABLE "StudentPoint" ADD FOREIGN KEY("evidenceId","schoolId") REFERENCES "DisciplineEvidence"(id,"schoolId");
CREATE TABLE "DisciplineImport"(id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"ownerId" uuid NOT NULL,kind text NOT NULL,mode text NOT NULL,data text NOT NULL,result jsonb,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"expiresAt" timestamptz(3) NOT NULL,FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE TABLE "DisciplineDismissal"("schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"sourceKey" text NOT NULL,"actorId" uuid NOT NULL,reason text NOT NULL,PRIMARY KEY("schoolId","sourceKey"),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE TABLE "DisciplinePreference"("schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"userId" uuid NOT NULL,enabled boolean NOT NULL DEFAULT true,PRIMARY KEY("schoolId","userId"),FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE TABLE "DisciplineNotice"(id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE CASCADE,"pointId" uuid NOT NULL,"userId" uuid NOT NULL,state text NOT NULL DEFAULT 'PLATFORM',"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE("pointId","userId"),FOREIGN KEY("pointId","schoolId") REFERENCES "StudentPoint"(id,"schoolId"),FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"));
GRANT SELECT,INSERT,UPDATE ON "DisciplineSettings","DisciplineTermPolicy","DisciplineTask","DisciplineEvidence","DisciplineImport","DisciplineDismissal","DisciplinePreference","DisciplineNotice" TO maktabcrm_app;
-- History cannot be deleted, and identity/snapshots cannot be silently reassigned.
DROP TRIGGER community_point_guard ON "StudentPoint";
CREATE FUNCTION discipline_point_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.version<>OLD.version+1 OR (to_jsonb(NEW)-ARRAY['note','points','status','approvedAt','voidedAt','voidReason','version','appeal']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['note','points','status','approvedAt','voidedAt','voidReason','version','appeal']) THEN RAISE EXCEPTION 'Point identity is immutable'; END IF;
 IF NEW."voidedAt" IS NOT NULL THEN NEW.status:='VOID'; END IF;
 IF OLD."voidedAt" IS NOT NULL THEN RAISE EXCEPTION 'Voided history is immutable'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER discipline_point_guard BEFORE UPDATE ON "StudentPoint" FOR EACH ROW EXECUTE FUNCTION discipline_point_guard();
DROP TRIGGER community_no_delete ON "StudentPointCriterion";
GRANT DELETE ON "StudentPointCriterion" TO maktabcrm_app;
CREATE FUNCTION discipline_delete_criterion() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF EXISTS(SELECT 1 FROM "StudentPoint" WHERE "criterionId"=OLD.id) THEN RAISE EXCEPTION 'Used criterion cannot be deleted'; END IF;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=OLD.id::text AND a.action='DISCIPLINE_CRITERION_DELETED' AND u.role='DIRECTOR' AND u.active AND u."schoolId"=OLD."schoolId") THEN RAISE EXCEPTION 'Deletion audit required'; END IF; RETURN OLD; END $$;
CREATE TRIGGER discipline_delete_criterion BEFORE DELETE ON "StudentPointCriterion" FOR EACH ROW EXECUTE FUNCTION discipline_delete_criterion();
CREATE FUNCTION discipline_audit() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE entity text; BEGIN
 entity:=CASE TG_TABLE_NAME WHEN 'DisciplineSettings' THEN to_jsonb(NEW)->>'schoolId' WHEN 'DisciplineTermPolicy' THEN to_jsonb(NEW)->>'termId' WHEN 'DisciplinePreference' THEN to_jsonb(NEW)->>'userId' WHEN 'DisciplineDismissal' THEN to_jsonb(NEW)->>'sourceKey' ELSE to_jsonb(NEW)->>'id' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND (a.action LIKE 'DISCIPLINE_%' OR TG_TABLE_NAME='StudentPoint' AND a.action IN('STUDENT_POINT_GIVEN','STUDENT_POINT_VOIDED')) AND u."schoolId"=NEW."schoolId" AND u.active) THEN RAISE EXCEPTION 'Discipline audit required'; END IF; RETURN NEW; END $$;
DROP TRIGGER community_audit ON "StudentPoint";
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT OR UPDATE ON "StudentPoint" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT OR UPDATE ON "DisciplineSettings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT ON "DisciplineTermPolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();
CREATE TRIGGER discipline_policy_immutable BEFORE UPDATE OR DELETE ON "DisciplineTermPolicy" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT OR UPDATE ON "DisciplineTask" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT OR UPDATE ON "DisciplinePreference" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();
CREATE CONSTRAINT TRIGGER discipline_audit AFTER INSERT ON "DisciplineDismissal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION discipline_audit();

GRANT DELETE ON "DisciplineImport","DisciplineEvidence" TO maktabcrm_app;

ALTER TABLE "DisciplineNotice" ADD COLUMN "phoneHash" text,ADD COLUMN "actorId" uuid,ADD COLUMN "securityVersion" int,ADD COLUMN "providerId" text,ADD COLUMN "attemptedAt" timestamptz(3);
ALTER TABLE "DisciplineNotice" ADD FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId");

CREATE UNIQUE INDEX "StudentPoint_school_code" ON "StudentPoint"("schoolId",code);
