CREATE TABLE "JournalCorrectionRequest" (
 id uuid PRIMARY KEY,"schoolId" text NOT NULL,"lessonId" uuid NOT NULL,"requesterId" uuid NOT NULL,"requestKey" uuid NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 5 AND 300),state text NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','APPROVED','REJECTED')),
 version integer NOT NULL DEFAULT 0 CHECK(version>=0),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"decidedAt" timestamptz(3),"decidedById" uuid,"decisionReason" text,"grantId" uuid,
 UNIQUE("schoolId","requesterId","requestKey"),
 FOREIGN KEY("lessonId","schoolId") REFERENCES "JournalLesson"(id,"schoolId"),
 FOREIGN KEY("requesterId","schoolId") REFERENCES "User"(id,"schoolId"),
 FOREIGN KEY("decidedById","schoolId") REFERENCES "User"(id,"schoolId"),
 FOREIGN KEY("grantId") REFERENCES "JournalGrant"(id),
 CHECK ((state='PENDING' AND "decidedAt" IS NULL AND "decidedById" IS NULL AND "decisionReason" IS NULL AND "grantId" IS NULL)
 OR (state<>'PENDING' AND "decidedAt" IS NOT NULL AND "decidedById" IS NOT NULL AND length(btrim("decisionReason")) BETWEEN 5 AND 300 AND (state='APPROVED')=("grantId" IS NOT NULL)))
);
CREATE UNIQUE INDEX "JournalCorrectionRequest_pending" ON "JournalCorrectionRequest"("schoolId","lessonId","requesterId") WHERE state='PENDING';
CREATE INDEX "JournalCorrectionRequest_schoolId_state_createdAt_idx" ON "JournalCorrectionRequest"("schoolId",state,"createdAt");
CREATE FUNCTION deputy_journal_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Journal request history is immutable'; END IF;
 IF TG_OP='INSERT' AND (NEW.state<>'PENDING' OR NEW.version<>0) THEN RAISE EXCEPTION 'Invalid initial request'; END IF;
 IF TG_OP='UPDATE' AND (OLD.state<>'PENDING' OR NEW.state='PENDING' OR NEW.version<>OLD.version+1 OR (to_jsonb(NEW)-ARRAY['state','version','decidedAt','decidedById','decisionReason','grantId'])<>(to_jsonb(OLD)-ARRAY['state','version','decidedAt','decidedById','decisionReason','grantId'])) THEN RAISE EXCEPTION 'Invalid journal request transition'; END IF;
 IF NEW."grantId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM "JournalGrant" g WHERE g.id=NEW."grantId" AND g."schoolId"=NEW."schoolId" AND g."lessonId"=NEW."lessonId" AND g."userId"=NEW."requesterId" AND g."createdById"=NEW."decidedById") THEN RAISE EXCEPTION 'Unrelated correction grant';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER deputy_journal_request_guard BEFORE INSERT OR UPDATE OR DELETE ON "JournalCorrectionRequest" FOR EACH ROW EXECUTE FUNCTION deputy_journal_request_guard();
CREATE FUNCTION deputy_journal_request_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(
  SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" AND u."schoolId"=NEW."schoolId" AND u.active
  WHERE a."entityId"=NEW.id::text AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint
  AND ((TG_OP='INSERT' AND a.action='JOURNAL_CORRECTION_REQUESTED' AND u.id=NEW."requesterId" AND u.role='TEACHER'
    AND EXISTS(SELECT 1 FROM "StaffProfile" p JOIN "JournalLesson" l ON l."teacherId"=p.id AND l."schoolId"=p."schoolId" WHERE l.id=NEW."lessonId" AND p."userId"=u.id AND p.active AND p.kind='TEACHER'))
   OR (TG_OP='UPDATE' AND a.action='JOURNAL_CORRECTION_DECIDED' AND u.id=NEW."decidedById" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active AND p."employmentStatus"='ACTIVE' AND p."staffType"='OIBDO' AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))))))
 THEN RAISE EXCEPTION 'Journal request audit required'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER deputy_journal_request_audit AFTER INSERT OR UPDATE ON "JournalCorrectionRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION deputy_journal_request_audit();
DO $$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='maktabcrm_app') THEN GRANT SELECT,INSERT,UPDATE ON "JournalCorrectionRequest" TO maktabcrm_app; END IF; END $$;
