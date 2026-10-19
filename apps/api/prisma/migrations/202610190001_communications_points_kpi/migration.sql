BEGIN;
-- CreateTable
CREATE TABLE "CommunityPermission" (
    "userId" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "canMessage" BOOLEAN NOT NULL DEFAULT false,
    "canKpiRead" BOOLEAN NOT NULL DEFAULT false,
    "canKpiWrite" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CommunityPermission_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "Communication" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "requestKey" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "publishAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3),
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Communication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunicationRecipient" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "communicationId" UUID NOT NULL,
    "recipientKey" TEXT NOT NULL,
    "profileKind" TEXT NOT NULL,
    "profileId" UUID NOT NULL,
    "userId" UUID,
    "studentIds" UUID[],
    "readAt" TIMESTAMPTZ(3),
    "phoneEncrypted" TEXT,
    "phoneHash" TEXT,
    "smsState" TEXT NOT NULL DEFAULT 'NONE',
    "providerId" TEXT,
    "attemptedAt" TIMESTAMPTZ(3),
    "acceptedAt" TIMESTAMPTZ(3),

    CONSTRAINT "CommunicationRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmsBudget" (
    "schoolId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "limit" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SmsBudget_pkey" PRIMARY KEY ("schoolId","month")
);

-- CreateTable
CREATE TABLE "StudentPointCriterion" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StudentPointCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentPoint" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "requestKey" UUID NOT NULL,
    "lessonId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "criterionName" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ(3),
    "voidReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StudentPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalCompletion" (
    "lessonId" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "teacherId" UUID NOT NULL,
    "completedById" UUID NOT NULL,
    "completedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalCompletion_pkey" PRIMARY KEY ("lessonId")
);

-- CreateTable
CREATE TABLE "KpiPolicy" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "effectiveMonth" TEXT NOT NULL,
    "criteria" JSONB NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KpiPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiResult" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffId" UUID NOT NULL,
    "month" TEXT NOT NULL,
    "policyId" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approvedById" UUID,
    "approvedAt" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL,

    CONSTRAINT "KpiResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Communication_schoolId_kind_status_publishAt_idx" ON "Communication"("schoolId", "kind", "status", "publishAt");

-- CreateIndex
CREATE UNIQUE INDEX "Communication_schoolId_requestKey_key" ON "Communication"("schoolId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "Communication_id_schoolId_key" ON "Communication"("id", "schoolId");

-- CreateIndex
CREATE INDEX "CommunicationRecipient_schoolId_userId_communicationId_idx" ON "CommunicationRecipient"("schoolId", "userId", "communicationId");

-- CreateIndex
CREATE INDEX "CommunicationRecipient_schoolId_communicationId_smsState_idx" ON "CommunicationRecipient"("schoolId", "communicationId", "smsState");

-- CreateIndex
CREATE UNIQUE INDEX "CommunicationRecipient_communicationId_recipientKey_key" ON "CommunicationRecipient"("communicationId", "recipientKey");

-- CreateIndex
CREATE INDEX "StudentPointCriterion_schoolId_kind_active_idx" ON "StudentPointCriterion"("schoolId", "kind", "active");

-- CreateIndex
CREATE UNIQUE INDEX "StudentPointCriterion_id_schoolId_key" ON "StudentPointCriterion"("id", "schoolId");

-- CreateIndex
CREATE INDEX "StudentPoint_schoolId_studentId_createdAt_idx" ON "StudentPoint"("schoolId", "studentId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentPoint_schoolId_lessonId_idx" ON "StudentPoint"("schoolId", "lessonId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentPoint_schoolId_requestKey_key" ON "StudentPoint"("schoolId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "StudentPoint_id_schoolId_key" ON "StudentPoint"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiPolicy_schoolId_effectiveMonth_key" ON "KpiPolicy"("schoolId", "effectiveMonth");

-- CreateIndex
CREATE UNIQUE INDEX "KpiPolicy_id_schoolId_key" ON "KpiPolicy"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiResult_schoolId_staffId_month_revision_key" ON "KpiResult"("schoolId", "staffId", "month", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "KpiResult_id_schoolId_key" ON "KpiResult"("id", "schoolId");

ALTER TABLE "CommunityPermission" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "Communication" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "CommunicationRecipient" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "SmsBudget" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "StudentPointCriterion" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "JournalCompletion" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "KpiPolicy" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "KpiResult" ADD FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT;
ALTER TABLE "CommunityPermission" ADD FOREIGN KEY ("userId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "Communication" ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "CommunicationRecipient" ADD FOREIGN KEY ("communicationId","schoolId") REFERENCES "Communication"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "CommunicationRecipient" ADD FOREIGN KEY ("userId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY ("lessonId","schoolId") REFERENCES "JournalLesson"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY ("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY ("criterionId","schoolId") REFERENCES "StudentPointCriterion"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "StudentPoint" ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "JournalCompletion" ADD FOREIGN KEY ("lessonId","schoolId") REFERENCES "JournalLesson"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "JournalCompletion" ADD FOREIGN KEY ("teacherId","schoolId") REFERENCES "StaffProfile"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "JournalCompletion" ADD FOREIGN KEY ("completedById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "KpiPolicy" ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "KpiResult" ADD FOREIGN KEY ("staffId","schoolId") REFERENCES "StaffProfile"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "KpiResult" ADD FOREIGN KEY ("policyId","schoolId") REFERENCES "KpiPolicy"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "KpiResult" ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "KpiResult" ADD FOREIGN KEY ("approvedById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;

ALTER TABLE "CommunityPermission" ADD CHECK ("version">=0 AND ("canKpiRead" OR NOT "canKpiWrite"));
ALTER TABLE "Communication" ADD CHECK (kind IN ('MESSAGE','ANNOUNCEMENT') AND channel IN ('PLATFORM','SMS','BOTH') AND status IN ('DRAFT','PUBLISHED','WITHDRAWN') AND length(title) BETWEEN 1 AND 200 AND length(body) BETWEEN 1 AND 4000 AND ("expiresAt" IS NULL OR "expiresAt">"publishAt") AND version>=0);
ALTER TABLE "CommunicationRecipient" ADD CHECK ("profileKind" IN ('USER','STAFF','GUARDIAN','STUDENT') AND "smsState" IN ('NONE','QUEUED','SENDING','ACCEPTED','DELIVERED','FAILED','UNKNOWN','SKIPPED') AND (("phoneEncrypted" IS NULL)=("phoneHash" IS NULL)));
ALTER TABLE "SmsBudget" ADD CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND "limit">=0 AND reserved>=0 AND reserved<="limit");
ALTER TABLE "StudentPointCriterion" ADD CHECK (kind IN ('PENALTY','REWARD') AND points BETWEEN 1 AND 1000 AND length(name) BETWEEN 1 AND 200 AND version>=0);
ALTER TABLE "StudentPoint" ADD CHECK (kind IN ('PENALTY','REWARD') AND points BETWEEN 1 AND 1000 AND version>=0 AND (("voidedAt" IS NULL)=("voidReason" IS NULL)));
ALTER TABLE "KpiPolicy" ADD CHECK ("effectiveMonth" ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$');
ALTER TABLE "KpiResult" ADD CHECK (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$' AND status IN ('DRAFT','APPROVED','VOIDED') AND version>=0 AND (status<>'APPROVED' OR ("approvedAt" IS NOT NULL AND "approvedById" IS NOT NULL)));
CREATE FUNCTION community_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; actions text[];
BEGIN
 entity:=CASE WHEN TG_TABLE_NAME='CommunityPermission' THEN (to_jsonb(NEW)->>'userId') WHEN TG_TABLE_NAME='SmsBudget' THEN NEW."schoolId"||':'||(to_jsonb(NEW)->>'month') WHEN TG_TABLE_NAME='JournalCompletion' THEN (to_jsonb(NEW)->>'lessonId') ELSE (to_jsonb(NEW)->>'id') END;
 actions:=CASE TG_TABLE_NAME WHEN 'CommunityPermission' THEN ARRAY['COMMUNITY_PERMISSION_CHANGED'] WHEN 'Communication' THEN ARRAY['COMMUNICATION_CREATED','COMMUNICATION_PUBLISHED','COMMUNICATION_WITHDRAWN','COMMUNICATION_SMS_STARTED'] WHEN 'SmsBudget' THEN ARRAY['SMS_BUDGET_CHANGED'] WHEN 'StudentPointCriterion' THEN ARRAY['POINT_CRITERION_SAVED'] WHEN 'StudentPoint' THEN ARRAY['STUDENT_POINT_GIVEN','STUDENT_POINT_VOIDED'] WHEN 'JournalCompletion' THEN ARRAY['JOURNAL_SAVED'] WHEN 'KpiPolicy' THEN ARRAY['KPI_POLICY_CREATED'] WHEN 'KpiResult' THEN ARRAY['KPI_RESULT_SAVED','KPI_RESULT_APPROVED','KPI_RESULT_VOIDED'] END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND u."schoolId"=NEW."schoolId" AND a.action=ANY(actions) AND u.active AND (TG_TABLE_NAME NOT IN ('CommunityPermission','StudentPointCriterion','KpiPolicy') OR u.role='DIRECTOR') AND (a.action NOT IN ('KPI_RESULT_APPROVED','KPI_RESULT_VOIDED') OR u.role='DIRECTOR')) THEN RAISE EXCEPTION 'Required community audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION community_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'History is immutable'; END $$;
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "CommunityPermission" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "CommunityPermission" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "CommunityPermission" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "Communication" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "Communication" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "Communication" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "SmsBudget" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "SmsBudget" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "SmsBudget" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "StudentPointCriterion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "StudentPointCriterion" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "StudentPointCriterion" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "StudentPoint" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "StudentPoint" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "StudentPoint" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "JournalCompletion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT ON "JournalCompletion" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "JournalCompletion" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "KpiPolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT ON "KpiPolicy" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "KpiPolicy" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER community_audit AFTER INSERT OR UPDATE ON "KpiResult" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION community_required_audit();
GRANT SELECT,INSERT,UPDATE ON "KpiResult" TO maktabcrm_app;
CREATE TRIGGER community_no_delete BEFORE DELETE ON "KpiResult" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER community_no_update BEFORE UPDATE ON "JournalCompletion" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER community_no_update BEFORE UPDATE ON "KpiPolicy" FOR EACH ROW EXECUTE FUNCTION community_immutable();

GRANT SELECT,INSERT,UPDATE ON "CommunicationRecipient" TO maktabcrm_app;
CREATE FUNCTION community_protect_row() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_TABLE_NAME='CommunityPermission' THEN IF NOT EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."userId" AND u."schoolId"=NEW."schoolId" AND u.role='ASSISTANT') THEN RAISE EXCEPTION 'Assistant permission only'; END IF; END IF;
 IF TG_TABLE_NAME='JournalCompletion' THEN IF NOT EXISTS(SELECT 1 FROM "JournalLesson" l JOIN "StaffProfile" s ON s.id=l."teacherId" AND s."schoolId"=l."schoolId" JOIN "User" u ON u.id=s."userId" AND u."schoolId"=s."schoolId" WHERE l.id=NEW."lessonId" AND l."schoolId"=NEW."schoolId" AND l."teacherId"=NEW."teacherId" AND u.id=NEW."completedById" AND u.role='TEACHER' AND u.active AND s.active AND btrim(l.topic)<>'' AND NOT l.cancelled AND EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."lessonId"=l.id AND p."schoolId"=l."schoolId") AND NOT EXISTS(SELECT 1 FROM "JournalParticipant" p WHERE p."lessonId"=l.id AND p."schoolId"=l."schoolId" AND p.attendance='UNKNOWN')) THEN RAISE EXCEPTION 'Incomplete journal evidence'; END IF; END IF;
 IF TG_OP='UPDATE' THEN
  IF TG_TABLE_NAME='StudentPoint' THEN IF ((to_jsonb(NEW)-ARRAY['voidedAt','voidReason','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['voidedAt','voidReason','version']) OR OLD."voidedAt" IS NOT NULL OR NEW."voidedAt" IS NULL OR NEW.version<>OLD.version+1) THEN RAISE EXCEPTION 'Point history is immutable'; END IF; END IF;
  IF TG_TABLE_NAME='Communication' THEN IF ((to_jsonb(NEW)-ARRAY['status','version','smsStartedAt','smsStartedById','smsSecurityVersion']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','smsStartedAt','smsStartedById','smsSecurityVersion']) OR NEW.version<>OLD.version+1 OR OLD.status='WITHDRAWN' OR OLD.status='PUBLISHED' AND NOT (NEW.status='WITHDRAWN' AND NEW."smsStartedAt" IS NOT DISTINCT FROM OLD."smsStartedAt" AND NEW."smsStartedById" IS NOT DISTINCT FROM OLD."smsStartedById" AND NEW."smsSecurityVersion" IS NOT DISTINCT FROM OLD."smsSecurityVersion" OR NEW.status='PUBLISHED' AND OLD."smsStartedAt" IS NULL AND NEW."smsStartedAt" IS NOT NULL)) THEN RAISE EXCEPTION 'Communication history is immutable'; END IF; END IF;
  IF TG_TABLE_NAME='KpiResult' THEN IF OLD.status<>'DRAFT' AND ((to_jsonb(NEW)-ARRAY['status','version','reason']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','reason']) OR OLD.status<>'APPROVED' OR NEW.status<>'VOIDED' OR NEW.version<>OLD.version+1) THEN RAISE EXCEPTION 'Approved KPI is immutable'; END IF; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER community_permission_guard BEFORE INSERT OR UPDATE ON "CommunityPermission" FOR EACH ROW EXECUTE FUNCTION community_protect_row();
CREATE TRIGGER community_completion_guard BEFORE INSERT ON "JournalCompletion" FOR EACH ROW EXECUTE FUNCTION community_protect_row();
CREATE TRIGGER community_point_guard BEFORE UPDATE ON "StudentPoint" FOR EACH ROW EXECUTE FUNCTION community_protect_row();
CREATE TRIGGER community_message_guard BEFORE UPDATE ON "Communication" FOR EACH ROW EXECUTE FUNCTION community_protect_row();
CREATE TRIGGER community_kpi_guard BEFORE UPDATE ON "KpiResult" FOR EACH ROW EXECUTE FUNCTION community_protect_row();
REVOKE ALL ON FUNCTION community_required_audit(),community_immutable(),community_protect_row() FROM PUBLIC;
ALTER TABLE "Communication" ADD COLUMN "smsStartedById" uuid,ADD COLUMN "smsStartedAt" timestamptz(3),ADD COLUMN "smsSecurityVersion" integer;
ALTER TABLE "Communication" ADD FOREIGN KEY ("smsStartedById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "Communication" ADD CHECK (("smsStartedAt" IS NULL)=("smsStartedById" IS NULL) AND ("smsStartedAt" IS NULL)=("smsSecurityVersion" IS NULL) AND ("smsSecurityVersion" IS NULL OR "smsSecurityVersion">=0));
CREATE INDEX "Communication_sms_dispatch_idx" ON "Communication"("smsStartedAt","id") WHERE status='PUBLISHED' AND "smsStartedAt" IS NOT NULL;
CREATE INDEX "StudentPoint_schoolId_createdById_createdAt_idx" ON "StudentPoint"("schoolId","createdById","createdAt");
COMMIT;
