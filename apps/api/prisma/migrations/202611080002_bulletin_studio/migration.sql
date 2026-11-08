BEGIN;
-- AlterTable
ALTER TABLE "CommunicationRecipient" ADD COLUMN     "acknowledgedAt" TIMESTAMPTZ(3),
ADD COLUMN     "availableAt" TIMESTAMPTZ(3),
ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "renderedBody" TEXT,
ADD COLUMN     "seenAt" TIMESTAMPTZ(3),
ADD COLUMN     "segmentUnits" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "suppressedReason" TEXT;

-- CreateTable
CREATE TABLE "BulletinPost" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "currentId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "selector" JSONB NOT NULL,
    "templateId" UUID,
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "banner" BOOLEAN NOT NULL DEFAULT false,
    "requireAck" BOOLEAN NOT NULL DEFAULT false,
    "eventAt" TIMESTAMPTZ(3),
    "attachmentId" UUID,
    "sourceKey" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulletinRevision" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "postId" UUID NOT NULL,
    "communicationId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulletinSettings" (
    "schoolId" TEXT NOT NULL,
    "quietStart" INTEGER NOT NULL DEFAULT 1260,
    "quietEnd" INTEGER NOT NULL DEFAULT 420,
    "dailyLimit" INTEGER NOT NULL DEFAULT 3,
    "approvalThreshold" INTEGER NOT NULL DEFAULT 50,
    "dedupeMinutes" INTEGER NOT NULL DEFAULT 60,
    "smsUnitPrice" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "activatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinSettings_pkey" PRIMARY KEY ("schoolId")
);

-- CreateTable
CREATE TABLE "BulletinTemplate" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BulletinTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulletinTemplateVersion" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "templateId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinTemplateVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulletinRule" (
    "schoolId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "sms" BOOLEAN NOT NULL DEFAULT false,
    "templateId" UUID,
    "quiet" BOOLEAN NOT NULL DEFAULT true,
    "dailyLimit" INTEGER NOT NULL DEFAULT 1,
    "cursorAt" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BulletinRule_pkey" PRIMARY KEY ("schoolId","key")
);

-- CreateTable
CREATE TABLE "BulletinPreference" (
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "attendance" BOOLEAN NOT NULL DEFAULT true,
    "grades" BOOLEAN NOT NULL DEFAULT true,
    "discipline" BOOLEAN NOT NULL DEFAULT true,
    "announcements" BOOLEAN NOT NULL DEFAULT true,
    "cabinet" BOOLEAN NOT NULL DEFAULT true,
    "sms" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BulletinPreference_pkey" PRIMARY KEY ("schoolId","userId")
);

-- CreateTable
CREATE TABLE "BulletinPermission" (
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "canSend" BOOLEAN NOT NULL DEFAULT false,
    "canApprove" BOOLEAN NOT NULL DEFAULT false,
    "canExport" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BulletinPermission_pkey" PRIMARY KEY ("schoolId","userId")
);

-- CreateTable
CREATE TABLE "BulletinAttachment" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "encrypted" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BulletinEvent" (
    "schoolId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "postId" UUID,
    "outcome" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BulletinEvent_pkey" PRIMARY KEY ("schoolId","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "BulletinPost_currentId_key" ON "BulletinPost"("currentId");

-- CreateIndex
CREATE INDEX "BulletinPost_schoolId_kind_state_createdAt_idx" ON "BulletinPost"("schoolId", "kind", "state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinPost_id_schoolId_key" ON "BulletinPost"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinPost_schoolId_sourceKey_key" ON "BulletinPost"("schoolId", "sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinRevision_communicationId_key" ON "BulletinRevision"("communicationId");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinRevision_postId_revision_key" ON "BulletinRevision"("postId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinTemplate_id_schoolId_key" ON "BulletinTemplate"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinTemplate_schoolId_key_language_key" ON "BulletinTemplate"("schoolId", "key", "language");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinTemplateVersion_templateId_version_key" ON "BulletinTemplateVersion"("templateId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "BulletinAttachment_id_schoolId_key" ON "BulletinAttachment"("id", "schoolId");

ALTER TABLE "BulletinPost" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinPost" ADD FOREIGN KEY ("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "BulletinPost" ADD FOREIGN KEY ("currentId","schoolId") REFERENCES "Communication"(id,"schoolId");
ALTER TABLE "BulletinPost" ADD FOREIGN KEY ("templateId","schoolId") REFERENCES "BulletinTemplate"(id,"schoolId");
ALTER TABLE "BulletinPost" ADD FOREIGN KEY ("attachmentId","schoolId") REFERENCES "BulletinAttachment"(id,"schoolId");
ALTER TABLE "BulletinRevision" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinRevision" ADD FOREIGN KEY ("postId","schoolId") REFERENCES "BulletinPost"(id,"schoolId");
ALTER TABLE "BulletinRevision" ADD FOREIGN KEY ("communicationId","schoolId") REFERENCES "Communication"(id,"schoolId");
ALTER TABLE "BulletinSettings" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinTemplate" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinTemplateVersion" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinTemplateVersion" ADD FOREIGN KEY ("templateId","schoolId") REFERENCES "BulletinTemplate"(id,"schoolId");
ALTER TABLE "BulletinTemplateVersion" ADD FOREIGN KEY ("actorId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "BulletinRule" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinRule" ADD FOREIGN KEY ("templateId","schoolId") REFERENCES "BulletinTemplate"(id,"schoolId");
ALTER TABLE "BulletinPreference" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinPreference" ADD FOREIGN KEY ("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "BulletinPermission" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinPermission" ADD FOREIGN KEY ("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "BulletinAttachment" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinAttachment" ADD FOREIGN KEY ("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "BulletinEvent" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id);
ALTER TABLE "BulletinEvent" ADD FOREIGN KEY ("postId","schoolId") REFERENCES "BulletinPost"(id,"schoolId");

ALTER TABLE "BulletinPost" ADD CHECK(kind IN('MESSAGE','ANNOUNCEMENT') AND category IN('ATTENDANCE','GRADES','DISCIPLINE','FINANCE','GENERAL','URGENT','HOLIDAY','EVENT','PARENTS_MEETING','EXAM') AND state IN('DRAFT','PENDING','PUBLISHED','CANCELLED','REJECTED') AND version>=0 AND (kind='ANNOUNCEMENT' OR (NOT banner AND NOT "requireAck")));
ALTER TABLE "BulletinSettings" ADD CHECK("quietStart" BETWEEN 0 AND 1439 AND "quietEnd" BETWEEN 0 AND 1439 AND "dailyLimit" BETWEEN 1 AND 20 AND "approvalThreshold" BETWEEN 1 AND 1000 AND "dedupeMinutes" BETWEEN 60 AND 1440 AND "smsUnitPrice">=0 AND version>=0);
ALTER TABLE "BulletinTemplate" ADD CHECK(language IN('uz','ru') AND length(name) BETWEEN 1 AND 100 AND length(body) BETWEEN 1 AND 4000 AND version>=0);
ALTER TABLE "BulletinRule" ADD CHECK(key IN('ATTENDANCE','LOW_GRADE','TERM_RESULT','POINT','APPEAL','THRESHOLD','PAYMENT_DUE','DEBT','RECEIPT','SCHEDULE','BIRTHDAY') AND "dailyLimit" BETWEEN 1 AND 20 AND version>=0);
ALTER TABLE "BulletinAttachment" ADD CHECK(mime IN('image/png','application/pdf') AND size BETWEEN 1 AND 2097152 AND length(name) BETWEEN 1 AND 120);
ALTER TABLE "CommunicationRecipient" ADD CHECK("segmentUnits" BETWEEN 0 AND 64 AND ("renderedBody" IS NULL OR length("renderedBody") BETWEEN 1 AND 8000));
CREATE FUNCTION bulletin_context_valid(sid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT sid=current_setting('app.bulletin_school',true) AND EXISTS(SELECT 1 FROM "User" u WHERE u.id=NULLIF(current_setting('app.bulletin_actor',true),'')::uuid AND u."schoolId"=sid AND u.active AND (EXISTS(SELECT 1 FROM "Session" s WHERE s.id=NULLIF(current_setting('app.bulletin_session',true),'')::uuid AND s."userId"=u.id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">now() AND s."lastSeenAt">now()-interval '30 minutes') OR current_setting('app.bulletin_worker',true)='1' AND u.role='DIRECTOR'))
$$;
REVOKE ALL ON FUNCTION bulletin_context_valid(text) FROM PUBLIC;GRANT EXECUTE ON FUNCTION bulletin_context_valid(text) TO maktabcrm_app;
CREATE FUNCTION bulletin_audit_required() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text;actor uuid:=NULLIF(current_setting('app.bulletin_actor',true),'')::uuid;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL;END IF;
 entity:=CASE TG_TABLE_NAME WHEN 'BulletinSettings' THEN to_jsonb(NEW)->>'schoolId' WHEN 'BulletinRule' THEN (to_jsonb(NEW)->>'schoolId')||':'||(to_jsonb(NEW)->>'key') WHEN 'BulletinPreference' THEN to_jsonb(NEW)->>'userId' WHEN 'BulletinPermission' THEN to_jsonb(NEW)->>'userId' WHEN 'BulletinTemplateVersion' THEN to_jsonb(NEW)->>'templateId' WHEN 'BulletinRevision' THEN to_jsonb(NEW)->>'postId' WHEN 'BulletinEvent' THEN (to_jsonb(NEW)->>'schoolId')||':'||(to_jsonb(NEW)->>'key') ELSE to_jsonb(NEW)->>'id' END;
 IF NOT bulletin_context_valid(NEW."schoolId") OR NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=actor AND a."entityId"=entity AND a.action LIKE 'BULLETIN_%' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Bulletin audit required';END IF;
 RETURN NULL;
END $$;
CREATE FUNCTION bulletin_post_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "Communication" c WHERE c.id=NEW."currentId" AND c."schoolId"=NEW."schoolId" AND c.kind=NEW.kind AND c."createdById"=NEW."ownerId") THEN RAISE EXCEPTION 'Bulletin communication mismatch';END IF;
 IF TG_OP='UPDATE' AND (NEW.version<>OLD.version+1 OR NEW."ownerId"<>OLD."ownerId" OR NEW.kind<>OLD.kind OR NEW."sourceKey" IS DISTINCT FROM OLD."sourceKey" OR OLD.state='PUBLISHED' AND (NEW."currentId"<>OLD."currentId" OR NEW.selector IS DISTINCT FROM OLD.selector OR NEW.category<>OLD.category) AND NOT (NEW.state='DRAFT' AND EXISTS(SELECT 1 FROM "Communication" c WHERE c.id=OLD."currentId" AND (c."publishAt">now() OR OLD.kind='ANNOUNCEMENT' AND (c."expiresAt" IS NULL OR c."expiresAt">now()))) AND NOT EXISTS(SELECT 1 FROM "CommunicationRecipient" p WHERE p."communicationId"=OLD."currentId" AND p."smsState" IN('SENDING','ACCEPTED','DELIVERED','UNKNOWN')))) THEN RAISE EXCEPTION 'Bulletin history immutable';END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION bulletin_recipient_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."renderedBody" IS NOT NULL AND (to_jsonb(NEW)-ARRAY['smsState','providerId','attemptedAt','acceptedAt','readAt','seenAt','acknowledgedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['smsState','providerId','attemptedAt','acceptedAt','readAt','seenAt','acknowledgedAt']) THEN RAISE EXCEPTION 'Bulletin recipient payload immutable';END IF;
 IF OLD."acknowledgedAt" IS NOT NULL AND NEW."acknowledgedAt" IS DISTINCT FROM OLD."acknowledgedAt" OR OLD."seenAt" IS NOT NULL AND NEW."seenAt" IS DISTINCT FROM OLD."seenAt" THEN RAISE EXCEPTION 'Bulletin acknowledgement immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bulletin_recipient_guard BEFORE UPDATE ON "CommunicationRecipient" FOR EACH ROW EXECUTE FUNCTION bulletin_recipient_guard();
CREATE TRIGGER bulletin_post_guard BEFORE INSERT OR UPDATE ON "BulletinPost" FOR EACH ROW EXECUTE FUNCTION bulletin_post_guard();
ALTER TABLE "BulletinPost" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinPost" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinPost" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinPost" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinPost" TO maktabcrm_app;
ALTER TABLE "BulletinRevision" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinRevision" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinRevision" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinRevision" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER bulletin_immutable BEFORE UPDATE ON "BulletinRevision" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT ON "BulletinRevision" TO maktabcrm_app;
ALTER TABLE "BulletinSettings" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinSettings" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinSettings" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinSettings" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinSettings" TO maktabcrm_app;
ALTER TABLE "BulletinTemplate" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinTemplate" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinTemplate" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinTemplate" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinTemplate" TO maktabcrm_app;
ALTER TABLE "BulletinTemplateVersion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinTemplateVersion" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinTemplateVersion" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinTemplateVersion" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER bulletin_immutable BEFORE UPDATE ON "BulletinTemplateVersion" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT ON "BulletinTemplateVersion" TO maktabcrm_app;
ALTER TABLE "BulletinRule" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinRule" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinRule" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinRule" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinRule" TO maktabcrm_app;
ALTER TABLE "BulletinPreference" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinPreference" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinPreference" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinPreference" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinPreference" TO maktabcrm_app;
ALTER TABLE "BulletinPermission" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinPermission" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinPermission" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinPermission" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT,UPDATE ON "BulletinPermission" TO maktabcrm_app;
ALTER TABLE "BulletinAttachment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinAttachment" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinAttachment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinAttachment" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER bulletin_immutable BEFORE UPDATE ON "BulletinAttachment" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT ON "BulletinAttachment" TO maktabcrm_app;
ALTER TABLE "BulletinEvent" ENABLE ROW LEVEL SECURITY;
CREATE POLICY bulletin_school_scope ON "BulletinEvent" TO maktabcrm_app USING(bulletin_context_valid("schoolId")) WITH CHECK(bulletin_context_valid("schoolId"));
CREATE CONSTRAINT TRIGGER bulletin_audit AFTER INSERT OR UPDATE ON "BulletinEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION bulletin_audit_required();
CREATE TRIGGER bulletin_no_delete BEFORE DELETE ON "BulletinEvent" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER bulletin_immutable BEFORE UPDATE ON "BulletinEvent" FOR EACH ROW EXECUTE FUNCTION community_immutable();
GRANT SELECT,INSERT ON "BulletinEvent" TO maktabcrm_app;
REVOKE ALL ON FUNCTION bulletin_audit_required(),bulletin_post_guard(),bulletin_recipient_guard() FROM PUBLIC;
ALTER TABLE "BulletinTemplate" ADD COLUMN "ownerId" uuid;
ALTER TABLE "BulletinTemplate" ADD FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
COMMIT;

-- Compatibility boundary: old sources stay historical; configuring a rule
-- hands new notices to the bulletin outbox, including an explicit disabled rule.
CREATE FUNCTION bulletin_legacy_notice_allowed(sid text, rule_key text, made timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT NOT EXISTS(SELECT 1 FROM "BulletinRule" r WHERE r."schoolId"=sid AND r.key=rule_key AND r."cursorAt" IS NOT NULL AND made>=r."cursorAt")
$$;
REVOKE ALL ON FUNCTION bulletin_legacy_notice_allowed(text,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bulletin_legacy_notice_allowed(text,text,timestamptz) TO maktabcrm_app;

ALTER TABLE "BulletinRevision" ADD COLUMN "smsUnitPrice" NUMERIC(14,2);

ALTER TABLE "CommunicationRecipient" ADD COLUMN "platformHidden" BOOLEAN NOT NULL DEFAULT false;

-- Purge abandoned encrypted payloads after one hour; keep immutable metadata and audit.
DROP TRIGGER bulletin_immutable ON "BulletinAttachment";
CREATE FUNCTION bulletin_attachment_retention() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT bulletin_context_valid(OLD."schoolId") OR current_setting('app.bulletin_worker',true) IS DISTINCT FROM '1' OR OLD."expiresAt">now() OR NEW.encrypted<>'' OR (to_jsonb(NEW)-'encrypted') IS DISTINCT FROM (to_jsonb(OLD)-'encrypted') OR EXISTS(SELECT 1 FROM "BulletinPost" p WHERE p."schoolId"=OLD."schoolId" AND p."attachmentId"=OLD.id) THEN RAISE EXCEPTION 'Attachment immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bulletin_attachment_retention BEFORE UPDATE ON "BulletinAttachment" FOR EACH ROW EXECUTE FUNCTION bulletin_attachment_retention();
GRANT UPDATE(encrypted) ON "BulletinAttachment" TO maktabcrm_app;
REVOKE ALL ON FUNCTION bulletin_attachment_retention() FROM PUBLIC;
CREATE INDEX "AttendanceNotice_bulletin_source" ON "AttendanceNotice"("schoolId",event,"createdAt",id);
CREATE INDEX "SubstitutionNotice_bulletin_source" ON "SubstitutionNotice"("schoolId","createdAt",id);
CREATE INDEX "FinanceOperation_bulletin_source" ON "FinanceOperation"("schoolId",kind,"createdAt",id);
CREATE INDEX "StudentPoint_bulletin_appeal" ON "StudentPoint"("schoolId",(appeal->>'decidedAt'),id);

-- Apply the same opt-out to queued legacy jobs and to inbox counts. Mandatory
-- categories are supplied by server-owned source metadata, never by the reader.
CREATE FUNCTION bulletin_preference_allowed(sid text, uid uuid, category text, channel text, mandatory boolean) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT mandatory OR uid IS NULL OR NOT EXISTS(SELECT 1 FROM "BulletinPreference" p WHERE p."schoolId"=sid AND p."userId"=uid AND (CASE category WHEN 'ATTENDANCE' THEN NOT p.attendance WHEN 'GRADES' THEN NOT p.grades WHEN 'DISCIPLINE' THEN NOT p.discipline ELSE NOT p.announcements END OR channel='SMS' AND NOT p.sms OR channel='CABINET' AND NOT p.cabinet))
$$;
REVOKE ALL ON FUNCTION bulletin_preference_allowed(text,uuid,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION bulletin_preference_allowed(text,uuid,text,text,boolean) TO maktabcrm_app;
