BEGIN;
-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "ipHash" TEXT,
ADD COLUMN     "ipMasked" TEXT;

-- CreateTable
CREATE TABLE "SecurityPolicy" (
    "schoolId" TEXT NOT NULL,
    "idleMinutes" INTEGER NOT NULL DEFAULT 90,
    "financeIdleMinutes" INTEGER NOT NULL DEFAULT 15,
    "absoluteHours" INTEGER NOT NULL DEFAULT 20,
    "maxSessions" INTEGER NOT NULL DEFAULT 2,
    "teacherMfa" BOOLEAN NOT NULL DEFAULT false,
    "watermark" BOOLEAN NOT NULL DEFAULT true,
    "emergency" BOOLEAN NOT NULL DEFAULT false,
    "emergencyBy" UUID,
    "emergencyReason" TEXT,
    "emergencyAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityPolicy_pkey" PRIMARY KEY ("schoolId")
);

-- CreateTable
CREATE TABLE "SecurityRole" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "base" TEXT NOT NULL,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "readOnly" BOOLEAN NOT NULL DEFAULT false,
    "mfa" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityGrant" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "roleId" UUID NOT NULL,
    "module" TEXT NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "create" BOOLEAN NOT NULL DEFAULT false,
    "update" BOOLEAN NOT NULL DEFAULT false,
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "approve" BOOLEAN NOT NULL DEFAULT false,
    "export" BOOLEAN NOT NULL DEFAULT false,
    "scope" TEXT NOT NULL DEFAULT 'NONE',
    "fields" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityAssignment" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "from" TIMESTAMP(3) NOT NULL,
    "until" TIMESTAMP(3),
    "classIds" UUID[],
    "groupIds" UUID[],
    "revokedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityChange" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "ownerVersion" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewerId" UUID,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityInvite" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "userVersion" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityProof" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "securityVersion" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "authorizedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityDevice" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
    "lastUsedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "SecurityDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityAlert" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'NEW',
    "summary" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "reviewerId" UUID,
    "reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),

    CONSTRAINT "SecurityAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityAuditMeta" (
    "auditId" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ipHash" TEXT,
    "ipMasked" TEXT,
    "device" TEXT,
    "category" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "retentionUntil" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityAuditMeta_pkey" PRIMARY KEY ("auditId")
);

-- CreateTable
CREATE TABLE "SecurityReveal" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "guardianId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityReveal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityReview" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "roleId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "roleVersion" INTEGER NOT NULL,
    "quarter" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),

    CONSTRAINT "SecurityReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityCheckpoint" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "sequence" BIGINT NOT NULL,
    "hash" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),

    CONSTRAINT "SecurityCheckpoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityImport" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "ownerVersion" INTEGER NOT NULL,
    "payloadEncrypted" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'READY',
    "total" INTEGER NOT NULL,
    "accepted" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SecurityImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SecurityRole_schoolId_key_key" ON "SecurityRole"("schoolId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityRole_id_schoolId_key" ON "SecurityRole"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityGrant_roleId_module_key" ON "SecurityGrant"("roleId", "module");

-- CreateIndex
CREATE INDEX "SecurityAssignment_schoolId_userId_until_idx" ON "SecurityAssignment"("schoolId", "userId", "until");

-- CreateIndex
CREATE INDEX "SecurityChange_schoolId_state_createdAt_idx" ON "SecurityChange"("schoolId", "state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityInvite_tokenHash_key" ON "SecurityInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "SecurityInvite_schoolId_userId_state_idx" ON "SecurityInvite"("schoolId", "userId", "state");

-- CreateIndex
CREATE INDEX "SecurityProof_sessionId_expiresAt_idx" ON "SecurityProof"("sessionId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityDevice_tokenHash_key" ON "SecurityDevice"("tokenHash");

-- CreateIndex
CREATE INDEX "SecurityDevice_schoolId_userId_idx" ON "SecurityDevice"("schoolId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityAlert_key_key" ON "SecurityAlert"("key");

-- CreateIndex
CREATE INDEX "SecurityAlert_schoolId_state_createdAt_idx" ON "SecurityAlert"("schoolId", "state", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityAuditMeta_schoolId_category_idx" ON "SecurityAuditMeta"("schoolId", "category");

-- CreateIndex
CREATE INDEX "SecurityReveal_schoolId_userId_guardianId_idx" ON "SecurityReveal"("schoolId", "userId", "guardianId");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityReview_roleId_quarter_key" ON "SecurityReview"("roleId", "quarter");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityCheckpoint_schoolId_day_key" ON "SecurityCheckpoint"("schoolId", "day");


ALTER TABLE "SecurityPolicy" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityRole" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityGrant" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityAssignment" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityChange" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityInvite" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityProof" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityDevice" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityAlert" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityAuditMeta" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityReveal" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityReview" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityCheckpoint" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);

ALTER TABLE "SecurityImport" ADD FOREIGN KEY("schoolId") REFERENCES "School"(id);
ALTER TABLE "SecurityAssignment" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityAssignment" ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityChange" ADD FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityChange" ADD FOREIGN KEY("reviewerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityInvite" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityInvite" ADD FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityProof" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityDevice" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityAlert" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityAlert" ADD FOREIGN KEY("reviewerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityReveal" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityReview" ADD FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityImport" ADD FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId");
ALTER TABLE "SecurityGrant" ADD FOREIGN KEY("roleId","schoolId") REFERENCES "SecurityRole"(id,"schoolId");
ALTER TABLE "SecurityAssignment" ADD FOREIGN KEY("roleId","schoolId") REFERENCES "SecurityRole"(id,"schoolId");
ALTER TABLE "SecurityReview" ADD FOREIGN KEY("roleId","schoolId") REFERENCES "SecurityRole"(id,"schoolId");

ALTER TABLE "SecurityAuditMeta" ADD FOREIGN KEY("auditId") REFERENCES "AuditEvent"(id);
ALTER TABLE "SecurityPolicy" ADD CHECK("idleMinutes" BETWEEN 15 AND 90 AND "financeIdleMinutes" BETWEEN 5 AND 15 AND "absoluteHours" BETWEEN 1 AND 20 AND "maxSessions" BETWEEN 1 AND 2 AND version>=0 AND watermark);
ALTER TABLE "SecurityGrant" ADD CHECK(scope IN('NONE','OWN','ASSIGNED','ALL','FINANCE','OWN_CASH','ACCOUNTS','SECURITY','CHILDREN') AND version>=0 AND (read OR NOT("create" OR "update" OR archive OR approve OR export)));
ALTER TABLE "SecurityProof" ADD CHECK(attempts BETWEEN 0 AND 5 AND length("requestHash")=64);
ALTER TABLE "SecurityChange" ADD CHECK(state IN('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED') AND "reviewerId" IS DISTINCT FROM "ownerId" AND length(reason) BETWEEN 5 AND 300);
ALTER TABLE "SecurityInvite" ADD CHECK(state IN('PENDING','ACCEPTED','CANCELLED') AND length("tokenHash")=64);
ALTER TABLE "SecurityAssignment" ADD CHECK("until" IS NULL OR "until">"from");
CREATE FUNCTION public.security_idle_interval(actor uuid,finance boolean DEFAULT false) RETURNS interval LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT make_interval(mins=>CASE WHEN finance OR u.role='ACCOUNTANT' OR EXISTS(SELECT 1 FROM "StaffProfile" s WHERE s."userId"=u.id AND s."schoolId"=u."schoolId" AND s."staffType"='CASHIER') THEN COALESCE(p."financeIdleMinutes",15) ELSE COALESCE(p."idleMinutes",90) END)
 FROM "User" u LEFT JOIN "SecurityPolicy" p ON p."schoolId"=u."schoolId" WHERE u.id=actor
$$;
REVOKE ALL ON FUNCTION security_idle_interval(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_idle_interval(uuid,boolean) TO maktabcrm_app;
CREATE FUNCTION public.security_session_live(sess uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM "Session" s JOIN "User" u ON u.id=s."userId" AND u.active AND u."securityVersion"=s."securityVersion" WHERE s.id=sess AND s."expiresAt">(now() AT TIME ZONE 'UTC') AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-security_idle_interval(u.id,false))
$$;
REVOKE ALL ON FUNCTION security_session_live(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_session_live(uuid) TO maktabcrm_app;
CREATE FUNCTION public.security_context_valid(sid text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT sid=current_setting('app.security_school',true) AND EXISTS(SELECT 1 FROM "User" u WHERE u.id=NULLIF(current_setting('app.security_actor',true),'')::uuid AND u."schoolId"=sid AND u.active AND (EXISTS(SELECT 1 FROM "Session" s WHERE s.id=NULLIF(current_setting('app.security_session',true),'')::uuid AND s."userId"=u.id AND security_session_live(s.id)) OR current_setting('app.security_worker',true)='1' AND u.role='DIRECTOR'))
$$;
REVOKE ALL ON FUNCTION security_context_valid(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_context_valid(text) TO maktabcrm_app;
CREATE FUNCTION public.security_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL;END IF;
 entity:=CASE TG_TABLE_NAME WHEN 'SecurityPolicy' THEN NEW."schoolId" ELSE to_jsonb(NEW)->>'id' END;
 IF TG_TABLE_NAME='SecurityInvite' AND to_jsonb(NEW)->>'state'='ACCEPTED' AND EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."entityId"=entity AND a."actorId"=(to_jsonb(NEW)->>'userId')::uuid AND a.action='SECURITY_INVITE_ACCEPTED' AND finance_audit_current(a.xmin)) THEN RETURN NULL;END IF;
 IF TG_TABLE_NAME IN('SecurityCheckpoint','SecurityAlert') AND current_setting('app.security_worker',true)='1' AND NEW."schoolId"=current_setting('app.security_school',true) AND EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."entityId"=entity AND a."actorId" IS NULL AND a."actorRole"='SYSTEM' AND a.action LIKE 'SECURITY_CHECKPOINT_%' AND a."after"->>'schoolId'=NEW."schoolId" AND finance_audit_current(a.xmin)) THEN RETURN NULL;END IF;
 IF NOT security_context_valid(NEW."schoolId") OR NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."entityId"=entity AND a."actorId"=NULLIF(current_setting('app.security_actor',true),'')::uuid AND a.action LIKE 'SECURITY_%' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Security audit required';END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION security_required_audit() FROM PUBLIC;
ALTER TABLE "SecurityPolicy" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityPolicy" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityPolicy" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityPolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityPolicy" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityRole" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityRole" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityRole" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityRole" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityRole" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityGrant" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityGrant" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityGrant" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityGrant" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityGrant" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityAssignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityAssignment" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityAssignment" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityAssignment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityAssignment" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityChange" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityChange" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityChange" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityChange" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityChange" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityInvite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityInvite" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityInvite" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityInvite" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityInvite" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityProof" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityProof" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityProof" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityProof" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityProof" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityDevice" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityDevice" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityDevice" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityDevice" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityDevice" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityAlert" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityAlert" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityAlert" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityAlert" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityAlert" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityAuditMeta" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityAuditMeta" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
DROP POLICY security_school ON "SecurityAuditMeta"; CREATE POLICY security_meta_read ON "SecurityAuditMeta" FOR SELECT TO maktabcrm_app USING(security_context_valid("schoolId")); CREATE POLICY security_meta_append ON "SecurityAuditMeta" FOR INSERT TO maktabcrm_app WITH CHECK(EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.id="auditId" AND u."schoolId"="SecurityAuditMeta"."schoolId" AND finance_audit_current(a.xmin)));
GRANT SELECT,INSERT ON "SecurityAuditMeta" TO maktabcrm_app;
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityAuditMeta" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER security_immutable BEFORE UPDATE ON "SecurityAuditMeta" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityReveal" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityReveal" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT ON "SecurityReveal" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityReveal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityReveal" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER security_immutable BEFORE UPDATE ON "SecurityReveal" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityReview" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityReview" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT ON "SecurityReview" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityReview" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityReview" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER security_immutable BEFORE UPDATE ON "SecurityReview" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityCheckpoint" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityCheckpoint" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT ON "SecurityCheckpoint" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityCheckpoint" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityCheckpoint" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER security_immutable BEFORE UPDATE ON "SecurityCheckpoint" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityImport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityImport" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityImport" TO maktabcrm_app; CREATE CONSTRAINT TRIGGER security_audit AFTER INSERT OR UPDATE ON "SecurityImport" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityImport" FOR EACH ROW EXECUTE FUNCTION community_immutable();

-- Shared session idle policy: import_student_batch
CREATE OR REPLACE FUNCTION public.import_student_batch(p_school text, p_import uuid, p_actor uuid, p_session uuid, p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE n integer; expected integer; first_number NUMERIC;
BEGIN
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>8388608 THEN
  RAISE EXCEPTION 'IMPORT_INVALID';
 END IF;
 n := jsonb_array_length(p_rows);
 IF n<1 OR n>5000 THEN RAISE EXCEPTION 'IMPORT_INVALID'; END IF;
 -- Same lock order as AcademicService.write, also enforced for direct calls.
 PERFORM "id" FROM public."User" WHERE "id"=p_actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=p_session FOR UPDATE;
 PERFORM "id" FROM public."School" WHERE "id"=p_school FOR UPDATE;
 SELECT j."total" INTO expected FROM public."StudentImport" j
 JOIN public."User" u ON u."id"=j."actorId" AND u."schoolId"=j."schoolId"
 JOIN public."Session" s ON s."id"=j."sessionId" AND s."userId"=u."id"
 JOIN public."AcademicYear" y ON y."id"=j."academicYearId" AND y."schoolId"=j."schoolId"
 WHERE j."id"=p_import AND j."schoolId"=p_school AND j."actorId"=p_actor AND j."sessionId"=p_session
 AND j."status"='READY' AND j."mode"='CREATE' AND j."templateVersion"='maktabcrm:students:v3' AND j."expiresAt">clock_timestamp()
 AND u."active" AND u."role"='DIRECTOR' AND u."securityVersion"=s."securityVersion"
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false)
 AND y."status" NOT IN ('CLOSED','ARCHIVED')
 AND EXISTS(SELECT 1 FROM public."StudentCreationReceipt" r WHERE r."schoolId"=p_school AND r."importId"=j."id")
 AND NOT EXISTS(SELECT 1 FROM public."Student" already WHERE already."schoolId"=p_school AND already."importId"=j."id");
 IF NOT FOUND OR expected<>n THEN RAISE EXCEPTION 'IMPORT_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) e(row) WHERE
  jsonb_typeof(row) IS DISTINCT FROM 'object'
  OR (row - ARRAY['id','lastName','firstName','middleName','birthDate','gender','status'])<>'{}'::jsonb
  OR NOT (row ?& ARRAY['id','lastName','firstName','middleName','gender','status'])
  OR jsonb_typeof(row->'id') IS DISTINCT FROM 'string'
  OR jsonb_typeof(row->'lastName') IS DISTINCT FROM 'string' OR length(row->>'lastName') NOT BETWEEN 1 AND 100
  OR jsonb_typeof(row->'firstName') IS DISTINCT FROM 'string' OR length(row->>'firstName') NOT BETWEEN 1 AND 100
  OR jsonb_typeof(row->'middleName') IS DISTINCT FROM 'string' OR length(row->>'middleName')>100
  OR coalesce(row->>'gender','') NOT IN ('UNKNOWN','MALE','FEMALE')
  OR coalesce(row->>'status','') NOT IN ('READY','ACTIVE')
  OR (row->>'birthDate' IS NOT NULL AND (jsonb_typeof(row->'birthDate') IS DISTINCT FROM 'string' OR row->>'birthDate' !~ '^(19|20)[0-9]{2}-[0-9]{2}-[0-9]{2}(T00:00:00[.]000Z)?$'))
 ) THEN RAISE EXCEPTION 'IMPORT_INVALID'; END IF;
 INSERT INTO public."StudentNumberCounter" ("schoolId") VALUES (p_school) ON CONFLICT DO NOTHING;
 UPDATE public."StudentNumberCounter" SET "nextValue"="nextValue"+n
  WHERE "schoolId"=p_school RETURNING "nextValue"-n INTO first_number;
 INSERT INTO public."Student" ("id","schoolId","studentNo","lastName","firstName","middleName","birthDate","gender","status","importId")
 SELECT (row->>'id')::uuid,p_school,'stud'||repeat('0',GREATEST(0,4-length((first_number+ordinal-1)::text)))||(first_number+ordinal-1)::text,
  row->>'lastName',row->>'firstName',row->>'middleName',(row->>'birthDate')::date,
  (row->>'gender')::public."StudentGender",(row->>'status')::public."StudentStatus",p_import
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(row,ordinal) ORDER BY ordinal;
 RETURN n;
END $function$
;

-- Shared session idle policy: set_academic_account_state
CREATE OR REPLACE FUNCTION public.set_academic_account_state(actor uuid, session_id uuid, target_id uuid, new_state boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false);
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Forbidden account state change'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1
 WHERE "id"=target_id AND "schoolId"=sid AND "role" IN ('TEACHER','PARENT','STUDENT','ASSISTANT') RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Academic account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id;
 DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $function$
;

-- Shared session idle policy: create_finance_account
CREATE OR REPLACE FUNCTION public.create_finance_account(actor uuid, session_id uuid, new_id uuid, login_name text, display_name text, password_hash text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false);
 IF sid IS NULL OR password_hash NOT LIKE '$argon2id$%' OR login_name!~'^[a-zA-Z0-9_.-]{3,64}$' OR login_name<>lower(login_name) OR length(btrim(display_name)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Financial account creation denied'; END IF;
 INSERT INTO public."User"("id","schoolId","login","name","role","passwordHash") VALUES(new_id,sid,login_name,display_name,'ACCOUNTANT',password_hash);
 RETURN new_id;
END $function$
;

-- Shared session idle policy: set_finance_account_state
CREATE OR REPLACE FUNCTION public.set_finance_account_state(actor uuid, session_id uuid, target_id uuid, new_state boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false);
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Financial account change denied'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1 WHERE "id"=target_id AND "schoolId"=sid AND "role"='ACCOUNTANT' RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Financial account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id; DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $function$
;

-- Shared session idle policy: finance_context_guard
CREATE OR REPLACE FUNCTION public.finance_context_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE actor uuid; sess uuid; u "User"; can_write boolean; cashier boolean; approved "FinanceApproval";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE "id"=actor AND "schoolId"=NEW."schoolId" AND "active";
 IF u."id" IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE "id"=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,true)) THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
 cashier:=u.role IN('ASSISTANT','TEACHER') AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=actor AND p.active AND p."staffType"='CASHIER' AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date));
 can_write:=u."role" IN ('DIRECTOR','ACCOUNTANT') OR u."role"='ASSISTANT' AND EXISTS(SELECT 1 FROM "FinancePermission" WHERE "userId"=actor AND "schoolId"=u."schoolId" AND "canRead" AND "canWrite") OR cashier AND EXISTS(SELECT 1 FROM "FinanceWalletGrant" g WHERE g."schoolId"=u."schoolId" AND g."userId"=actor AND g.active);

 IF NOT can_write THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
 IF cashier THEN
  IF TG_TABLE_NAME='FinanceOperation' THEN
   IF NEW.kind NOT IN('PAYMENT','ALLOCATE') OR NOT EXISTS(SELECT 1 FROM "FinanceWalletGrant" g WHERE g."schoolId"=NEW."schoolId" AND g."userId"=actor AND g."walletId"=NEW."walletId" AND g.active) THEN RAISE EXCEPTION 'Cashier wallet scope required'; END IF;
  ELSIF TG_TABLE_NAME='FinanceAllocation' THEN
   IF NOT EXISTS(SELECT 1 FROM "FinanceOperation" o JOIN "FinanceWalletGrant" g ON g."walletId"=o."walletId" AND g."schoolId"=o."schoolId" AND g.active WHERE o.id=NEW."operationId" AND g."userId"=actor AND o."schoolId"=NEW."schoolId") THEN RAISE EXCEPTION 'Cashier allocation scope required'; END IF;
  ELSIF TG_TABLE_NAME='FinanceCounter' THEN IF NEW.kind<>'KV' THEN RAISE EXCEPTION 'Cashier counter scope required'; END IF;
  ELSE RAISE EXCEPTION 'Cashier financial scope required'; END IF;
 END IF;
 IF TG_TABLE_NAME IN ('FinancePolicy','FinancePermission','FinanceService','FinanceTariff','FinanceDiscount','FinancePeriod') AND u."role"<>'DIRECTOR' THEN RAISE EXCEPTION 'Director approval required'; END IF;
 IF TG_TABLE_NAME='FinanceRequest' THEN IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Financial actor mismatch'; END IF; END IF;
 IF TG_TABLE_NAME='FinanceOperation' THEN
  IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Financial actor mismatch'; END IF;
  IF NEW."kind" IN ('ADJUSTMENT','CANCEL_INVOICE','REVERSE','OPENING') AND u."role"<>'DIRECTOR' THEN RAISE EXCEPTION 'Director approval required'; END IF;
  IF NEW."kind"='REFUND' THEN
   SELECT * INTO approved FROM "FinanceApproval" WHERE "id"=NEW."approvalId" AND "schoolId"=NEW."schoolId";
   IF approved."id" IS NULL OR approved."kind"<>'REFUND' OR approved."status"<>'APPROVED' OR approved."decidedById" IS NULL OR (approved."payload"->>'sourceId')::uuid IS DISTINCT FROM NEW."sourceId" OR (approved."payload"->>'amount')::numeric IS DISTINCT FROM NEW."amount" THEN RAISE EXCEPTION 'Director approval required'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='FinanceApproval' AND TG_OP='INSERT' THEN
  IF NEW."status"<>'PENDING' OR NEW."version"<>0 OR NEW."decidedById" IS NOT NULL OR NEW."decidedAt" IS NOT NULL OR NEW."executedAt" IS NOT NULL OR NEW."createdById"<>actor THEN RAISE EXCEPTION 'Invalid initial financial approval'; END IF;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF TG_TABLE_NAME='FinanceApproval' THEN
   IF (to_jsonb(NEW)-ARRAY['status','version','decidedById','decidedAt','executedAt','decisionReason']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','decidedById','decidedAt','executedAt','decisionReason']) OR NEW."version"<>OLD."version"+1 THEN RAISE EXCEPTION 'Approval identity is immutable'; END IF;
   IF OLD."status"='PENDING' AND NEW."status" IN ('APPROVED','REJECTED') THEN
    IF u."role"<>'DIRECTOR' OR NEW."decidedById"<>actor THEN RAISE EXCEPTION 'Director approval required'; END IF;
   ELSIF OLD."status"='APPROVED' AND NEW."status"='EXECUTED' THEN NULL;
   ELSE RAISE EXCEPTION 'Invalid financial approval transition'; END IF;
  ELSIF TG_TABLE_NAME='FinanceInvoice' THEN
   IF NEW."version"<>OLD."version"+1 OR NEW."status"='CANCELLED' AND u."role"<>'DIRECTOR' THEN RAISE EXCEPTION 'Invoice version or approval mismatch'; END IF;
   IF (to_jsonb(NEW)-ARRAY['status','version','total','lines','pricingHash','dueDate','issuedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','total','lines','pricingHash','dueDate','issuedAt']) THEN RAISE EXCEPTION 'Invoice identity is immutable'; END IF;
   IF OLD."status"<>'DRAFT' THEN
   IF (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) OR OLD."status"<>'ISSUED' OR NEW."status"<>'CANCELLED' OR u."role"<>'DIRECTOR' THEN RAISE EXCEPTION 'Issued invoice is immutable'; END IF; END IF;
  ELSIF TG_TABLE_NAME='FinancePaymentDraft' THEN IF OLD."status"<>'DRAFT' THEN RAISE EXCEPTION 'Confirmed payment is immutable'; END IF;
  ELSIF TG_TABLE_NAME='FinanceContract' THEN IF (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) THEN RAISE EXCEPTION 'Contract identity is immutable'; END IF;
  ELSIF TG_TABLE_NAME='FinanceDiscount' THEN IF (to_jsonb(NEW)-ARRAY['kind','value','startMonth','endMonth','active','reason','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['kind','value','startMonth','endMonth','active','reason','version']) THEN RAISE EXCEPTION 'Discount identity is immutable'; END IF;
  ELSIF TG_TABLE_NAME='FinanceCounter' THEN IF (to_jsonb(NEW)-'nextValue') IS DISTINCT FROM (to_jsonb(OLD)-'nextValue') OR NEW."nextValue"<>OLD."nextValue"+1 THEN RAISE EXCEPTION 'Invalid financial counter'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME IN ('FinanceOperation','FinancePeriod') THEN
  IF EXISTS(SELECT 1 FROM "FinancePeriod" WHERE "schoolId"=NEW."schoolId" AND "month">=date_trunc('month',CASE WHEN TG_TABLE_NAME='FinanceOperation' THEN (to_jsonb(NEW)->>'paidAt')::date ELSE (to_jsonb(NEW)->>'month')::date END) AND "closedAt" IS NOT NULL) AND TG_TABLE_NAME='FinanceOperation' THEN RAISE EXCEPTION 'Financial period is closed'; END IF;
 END IF;
 RETURN NEW;
END $function$
;

-- Shared session idle policy: users_admin_school
CREATE OR REPLACE FUNCTION public.users_admin_school(actor uuid, sess uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND NOT u."mustChangePassword" AND s."id"=sess
 AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false);
 IF sid IS NULL THEN RAISE EXCEPTION 'User administration denied'; END IF;
 RETURN sid;
END $function$
;

-- Shared session idle policy: create_academic_account
CREATE OR REPLACE FUNCTION public.create_academic_account(actor uuid, session_id uuid, new_id uuid, login_name text, password_hash text, target_role text, profile_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text; display_name text; linked uuid;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false);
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
END $function$
;

-- Shared session idle policy: users_change_own_password
CREATE OR REPLACE FUNCTION public.users_change_own_password(actor uuid, sess uuid, expected integer, old_hash text, new_hash text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE u public."User"; next_version integer;
BEGIN
 SELECT * INTO u FROM public."User" WHERE "id"=actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 IF u."id" IS NULL OR NOT u."active" OR u."securityVersion" IS DISTINCT FROM expected OR u."passwordHash" IS DISTINCT FROM old_hash OR new_hash IS NULL OR new_hash NOT LIKE '$argon2id$%'
 OR NOT EXISTS(SELECT 1 FROM public."Session" s WHERE s."id"=sess AND s."userId"=actor AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false)) THEN RAISE EXCEPTION 'Password change denied'; END IF;
 UPDATE public."User" SET "passwordHash"=new_hash,"mustChangePassword"=false,"securityVersion"="securityVersion"+1 WHERE "id"=actor RETURNING "securityVersion" INTO next_version;
 DELETE FROM public."Session" WHERE "userId"=actor;DELETE FROM public."Challenge" WHERE "userId"=actor;
 PERFORM set_config('app.users_target',actor::text,true),set_config('app.users_actor',actor::text,true),set_config('app.users_action','USER_PASSWORD_CHANGED',true);
 RETURN next_version;
END $function$
;

-- Shared session idle policy: staff_office_school
CREATE OR REPLACE FUNCTION public.staff_office_school(actor uuid, sess uuid, manage boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u.id WHERE u.id=actor AND u.active AND NOT u."mustChangePassword" AND s.id=sess AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false)
 AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" a JOIN public."StaffProfile" p ON p."userId"=a."userId" AND p."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."canRead" AND (NOT manage OR a."canManage") AND p.active AND p."employmentStatus"<>'LEFT' AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date));
 IF sid IS NULL THEN RAISE EXCEPTION 'Staff office denied'; END IF;RETURN sid;
END $function$
;

-- Shared session idle policy: finance_import_context
CREATE OR REPLACE FUNCTION public.finance_import_context()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$ DECLARE actor uuid;u "User"; BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE id=actor AND "schoolId"=NEW."schoolId" AND active;
 IF u.id IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE id=NULLIF(current_setting('app.finance_session',true),'')::uuid AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,true)) THEN RAISE EXCEPTION 'Finance import session required'; END IF;
 IF TG_TABLE_NAME='FinanceSalaryRate' THEN IF u.role NOT IN('DIRECTOR','ACCOUNTANT') OR NEW."createdById" IS DISTINCT FROM actor THEN RAISE EXCEPTION 'Salary authority required'; END IF;
 ELSE
  IF NEW."actorId"<>actor OR u.role NOT IN('DIRECTOR','ACCOUNTANT') AND (NEW.kind NOT IN('EXPENSES','PAYMENTS') OR NOT EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=actor AND p."schoolId"=u."schoolId" AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date))) THEN RAISE EXCEPTION 'Import owner or authority mismatch'; END IF;
  IF TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['state','result','appliedAt','encrypted']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','result','appliedAt','encrypted']) OR OLD.state='APPLIED' AND (NEW.state<>OLD.state OR NEW.result IS DISTINCT FROM OLD.result OR NEW."appliedAt" IS DISTINCT FROM OLD."appliedAt") OR NEW.encrypted IS DISTINCT FROM OLD.encrypted AND NOT(NEW.encrypted IS NULL AND OLD."createdAt"<now()-interval '24 hours')) THEN RAISE EXCEPTION 'Import receipt immutable'; END IF;
 END IF;RETURN NEW; END $function$
;

-- Shared session idle policy: report_actor_valid
CREATE OR REPLACE FUNCTION public.report_actor_valid(sid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
 SELECT EXISTS(SELECT 1 FROM "User" u JOIN "Session" s ON s."userId"=u.id AND s."securityVersion"=u."securityVersion" WHERE u.id=NULLIF(current_setting('app.report_actor',true),'')::uuid AND u."schoolId"=sid AND u.active AND s.id=NULLIF(current_setting('app.report_session',true),'')::uuid AND s."expiresAt">(now() AT TIME ZONE 'UTC') AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false))
$function$
;

-- Shared session idle policy: bulletin_context_valid
CREATE OR REPLACE FUNCTION public.bulletin_context_valid(sid text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT sid=current_setting('app.bulletin_school',true)
 AND EXISTS(
  SELECT 1 FROM "User" u
  WHERE u.id=NULLIF(current_setting('app.bulletin_actor',true),'')::uuid
   AND u."schoolId"=sid AND u.active
   AND (
    EXISTS(
     SELECT 1 FROM "Session" s
     WHERE s.id=NULLIF(current_setting('app.bulletin_session',true),'')::uuid
      AND s."userId"=u.id
      AND s."securityVersion"=u."securityVersion"
      AND s."expiresAt">(now() AT TIME ZONE 'UTC')
      AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false)
    )
    OR current_setting('app.bulletin_worker',true)='1' AND u.role='DIRECTOR'
   )
 )
$function$
;

-- Shared session idle policy: staff_self_privacy
CREATE OR REPLACE FUNCTION public.staff_self_privacy(actor uuid, sess uuid, hidden boolean, unlink boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE p public."StaffProfile";v integer;
BEGIN
 SELECT sp.* INTO p FROM public."StaffProfile" sp JOIN public."User" u ON u.id=sp."userId" AND u."schoolId"=sp."schoolId" JOIN public."Session" s ON s."userId"=u.id WHERE u.id=actor AND u.active AND NOT u."mustChangePassword" AND sp.active AND sp."employmentStatus"<>'LEFT' AND s.id=sess AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,false) FOR UPDATE OF u,sp;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Staff preference denied';END IF;
 INSERT INTO public."StaffSelfPreference"("staffId","schoolId","userId","birthdayHidden",version) VALUES(p.id,p."schoolId",actor,hidden,1) ON CONFLICT("staffId") DO UPDATE SET "birthdayHidden"=hidden,"telegramChatEncrypted"=CASE WHEN unlink THEN NULL ELSE "StaffSelfPreference"."telegramChatEncrypted" END,"telegramChatHash"=CASE WHEN unlink THEN NULL ELSE "StaffSelfPreference"."telegramChatHash" END,version="StaffSelfPreference".version+1 RETURNING version INTO v;RETURN v;
END $function$
;

-- Shared session idle policy: finance_desk_context
CREATE OR REPLACE FUNCTION public.finance_desk_context()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE actor uuid; sess uuid; u "User";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE id=actor AND "schoolId"=NEW."schoolId" AND active;
 IF u.id IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE id=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-public.security_idle_interval(u.id,true)) THEN RAISE EXCEPTION 'Finance desk session required'; END IF;
 IF TG_TABLE_NAME IN('FinanceWallet','FinanceWalletGrant','FinanceBudget') AND u.role<>'DIRECTOR' THEN RAISE EXCEPTION 'Director approval required'; END IF;
 IF TG_TABLE_NAME IN('FinanceSalary','FinancePayroll','FinanceCashEntry') AND u.role NOT IN('DIRECTOR','ACCOUNTANT') THEN RAISE EXCEPTION 'Private finance authority required'; END IF;
 IF TG_TABLE_NAME IN('FinanceExpense','FinanceAttachment','FinanceDeskRequest') AND u.role NOT IN('DIRECTOR','ACCOUNTANT') AND NOT EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date)) THEN RAISE EXCEPTION 'Active employee required'; END IF;
 IF TG_TABLE_NAME='FinanceDeskRequest' THEN IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Request owner mismatch'; END IF; END IF;
 IF TG_TABLE_NAME='FinanceExpense' THEN
  IF TG_OP='INSERT' AND (NEW."authorId"<>actor OR NEW.status NOT IN('DRAFT','PENDING')) THEN RAISE EXCEPTION 'Expense author or initial state invalid'; END IF;
  IF TG_OP='UPDATE' THEN
   IF OLD.status='PAID' OR OLD."authorId"<>NEW."authorId" OR OLD."schoolId"<>NEW."schoolId" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Expense history immutable'; END IF;
   IF u.role NOT IN('DIRECTOR','ACCOUNTANT') AND (OLD."authorId"<>actor OR OLD.status NOT IN('DRAFT','RETURNED') OR NEW.status NOT IN('DRAFT','PENDING')) THEN RAISE EXCEPTION 'Own request only'; END IF;
   IF NEW.status IN('APPROVED','RETURNED') AND u.role<>'DIRECTOR' THEN RAISE EXCEPTION 'Director decision required'; END IF;
   IF OLD.status IN('PENDING','APPROVED') AND (to_jsonb(NEW)-ARRAY['status','version','decidedById','decisionReason','paidAt','reference']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','decidedById','decisionReason','paidAt','reference']) THEN RAISE EXCEPTION 'Submitted expense content immutable'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='FinancePayroll' AND TG_OP='UPDATE' THEN
  IF NEW.version<>OLD.version+1 OR OLD."schoolId"<>NEW."schoolId" OR OLD.month<>NEW.month THEN RAISE EXCEPTION 'Payroll version mismatch'; END IF;
  IF NEW.status IN('APPROVED','RETURNED','CLOSED') AND u.role<>'DIRECTOR' THEN RAISE EXCEPTION 'Director decision required'; END IF;
  IF OLD.status IN('PENDING','APPROVED','PAID','CLOSED') AND (OLD.rows IS DISTINCT FROM NEW.rows OR OLD.total<>NEW.total OR OLD."adviceIds" IS DISTINCT FROM NEW."adviceIds") THEN RAISE EXCEPTION 'Approved payroll amounts immutable'; END IF;
  IF OLD.status='PAID' AND NEW.status<>'CLOSED' OR OLD.status='CLOSED' AND (NEW.status<>'PAID' OR u.role<>'DIRECTOR') THEN RAISE EXCEPTION 'Paid payroll history immutable'; END IF;
 END IF;
 RETURN NEW;
END $function$
;

CREATE FUNCTION security_session_cap() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE maximum integer;
BEGIN
 PERFORM id FROM "User" WHERE id=NEW."userId" FOR UPDATE;
 IF NEW."expiresAt" <= (clock_timestamp() AT TIME ZONE 'UTC') OR NOT EXISTS(SELECT 1 FROM "User" u WHERE u.id=NEW."userId" AND u.active AND u."securityVersion"=NEW."securityVersion") THEN RETURN NULL; END IF;
 SELECT COALESCE(p."maxSessions",2) INTO maximum FROM "User" u LEFT JOIN "SecurityPolicy" p ON p."schoolId"=u."schoolId" WHERE u.id=NEW."userId";
 DELETE FROM "Session" WHERE "userId"=NEW."userId" AND id<>NEW.id AND id NOT IN(SELECT id FROM "Session" WHERE "userId"=NEW."userId" AND id<>NEW.id ORDER BY "createdAt" DESC,id LIMIT GREATEST(maximum-1,0));
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION security_session_cap() FROM PUBLIC;
CREATE TRIGGER security_session_cap AFTER INSERT ON "Session" FOR EACH ROW EXECUTE FUNCTION security_session_cap();
-- Authentication reads only the bounded login policy. It cannot obtain grants,
-- passwords, tokens, arbitrary user fields, or an authenticated session.
CREATE FUNCTION public.security_login_profile(actor uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('role',COALESCE((SELECT r.base FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.base IN('ADMIN','AUDITOR') ORDER BY a."from" DESC LIMIT 1),CASE WHEN u.role='DIRECTOR' THEN 'DIRECTOR' WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' WHEN u.role='TEACHER' THEN 'TEACHER' ELSE u.role::text END),'mfa',EXISTS(SELECT 1 FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.mfa) OR (u.role NOT IN('PARENT','STUDENT') AND EXISTS(SELECT 1 FROM "SecurityRole" r JOIN "SecurityGrant" g ON g."roleId"=r.id AND g."schoolId"=r."schoolId" WHERE r."schoolId"=u."schoolId" AND g.module='finance' AND g.read AND (r.system AND r.base='LIMITED' AND u.role='ASSISTANT' OR EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')))))),'teacherMfa',COALESCE(policy."teacherMfa",false),'hours',COALESCE(policy."absoluteHours",20),'emergency',COALESCE(policy.emergency,false))
 FROM "User" u LEFT JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" LEFT JOIN "SecurityPolicy" policy ON policy."schoolId"=u."schoolId" WHERE u.id=actor AND u.active
$$;
REVOKE ALL ON FUNCTION security_login_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_login_profile(uuid) TO maktabcrm_app;
-- An opaque, expiring, version-bound invitation may only set the recipient's
-- password. No role, guardian link, account activation or MFA is changed.
CREATE FUNCTION public.security_redeem_invite(h text,new_hash text) RETURNS TABLE(id uuid,name text,role text,login text,version integer,"inviteId" uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE i public."SecurityInvite";u public."User";
BEGIN
 IF h IS NULL OR h!~'^[a-f0-9]{64}$' OR new_hash NOT LIKE '$argon2id$%' THEN RETURN;END IF;
 SELECT * INTO i FROM "SecurityInvite" v WHERE v."tokenHash"=h;
 IF i.id IS NULL THEN RETURN;END IF;
 SELECT * INTO u FROM "User" v WHERE v.id=i."userId" FOR UPDATE;
 SELECT * INTO i FROM "SecurityInvite" v WHERE v.id=i.id FOR UPDATE;
 IF i.state<>'PENDING' OR i."expiresAt"<=(clock_timestamp() AT TIME ZONE 'UTC') OR i."consumedAt" IS NOT NULL OR NOT u.active OR u."securityVersion"<>i."userVersion" OR u.role='DIRECTOR' THEN RETURN;END IF;
 UPDATE "User" v SET "passwordHash"=new_hash,"mustChangePassword"=false,"securityVersion"=v."securityVersion"+1 WHERE v.id=u.id;
 DELETE FROM "Session" s WHERE s."userId"=u.id;DELETE FROM "Challenge" c WHERE c."userId"=u.id;
 UPDATE "SecurityInvite" v SET state='ACCEPTED',"consumedAt"=(clock_timestamp() AT TIME ZONE 'UTC'),version=v.version+1 WHERE v.id=i.id;
 RETURN QUERY SELECT u.id,u.name,u.role::text,u.login,u."securityVersion"+1,i.id;
END $$;
REVOKE ALL ON FUNCTION security_redeem_invite(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION security_redeem_invite(text,text) TO maktabcrm_app;


ALTER TABLE "SecurityChange" ADD COLUMN "firstApproverId" uuid;
ALTER TABLE "SecurityChange" ADD FOREIGN KEY("firstApproverId","schoolId") REFERENCES "User"(id,"schoolId");
COMMIT;

-- Cabinet access requires a separate, explicit school confirmation. Existing
-- contact / financial / contract flags never imply custody or cabinet access.
ALTER TABLE "StudentGuardian" ADD COLUMN "cabinetAccess" boolean NOT NULL DEFAULT false;
GRANT INSERT("cabinetAccess") ON "StudentGuardian" TO maktabcrm_app;
CREATE OR REPLACE FUNCTION public.parent_has_current_child(gid uuid,sid text,at_utc timestamp without time zone DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public."StudentGuardian" l JOIN public."Student" s ON s.id=l."studentId" AND s."schoolId"=l."schoolId" WHERE l."schoolId"=sid AND l."guardianId"=gid AND l."cabinetAccess" AND l."validFrom"<=(at_utc AT TIME ZONE 'UTC') AND (l."validTo" IS NULL OR l."validTo">(at_utc AT TIME ZONE 'UTC')) AND s.status IN ('ACTIVE','PROBATION'))
$$;

CREATE POLICY security_checkpoint_worker ON "SecurityCheckpoint" TO maktabcrm_app USING(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true)) WITH CHECK(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true));
CREATE POLICY security_alert_worker ON "SecurityAlert" TO maktabcrm_app USING(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true)) WITH CHECK(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true));

ALTER TABLE "SecurityPolicy" ADD COLUMN "leaveMode" text NOT NULL DEFAULT 'PROFILE' CHECK("leaveMode" IN('PROFILE','BLOCK'));
CREATE TABLE "SecurityUsage"("schoolId" text NOT NULL REFERENCES "School"(id),"roleKey" text NOT NULL,module text NOT NULL,action text NOT NULL,"firstObservedAt" timestamp(3) NOT NULL DEFAULT(CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),"lastUsedAt" timestamp(3) NOT NULL,count integer NOT NULL DEFAULT 1,PRIMARY KEY("schoolId","roleKey",module,action));
ALTER TABLE "SecurityUsage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY security_school ON "SecurityUsage" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityUsage" TO maktabcrm_app;
CREATE TRIGGER security_no_delete BEFORE DELETE ON "SecurityUsage" FOR EACH ROW EXECUTE FUNCTION community_immutable();
