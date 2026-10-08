BEGIN;

CREATE TYPE "Role" AS ENUM ('DIRECTOR','ASSISTANT','TEACHER','ACCOUNTANT','PARENT','STUDENT');
CREATE TABLE "School" (
  "id" TEXT PRIMARY KEY DEFAULT 'school',
  "name" TEXT NOT NULL DEFAULT 'MaktabCRM', "shortName" TEXT NOT NULL DEFAULT '',
  "slogan" TEXT NOT NULL DEFAULT '', "color" TEXT NOT NULL DEFAULT '#7049df', "version" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "School_singleton" CHECK ("id" = 'school'),
  CONSTRAINT "School_name_valid" CHECK (length(btrim("name")) BETWEEN 1 AND 200),
  CONSTRAINT "School_short_valid" CHECK (length("shortName") <= 40),
  CONSTRAINT "School_slogan_valid" CHECK (length("slogan") <= 300),
  CONSTRAINT "School_color_valid" CHECK ("color" ~ '^#[0-9a-fA-F]{6}$')
);
CREATE TABLE "User" (
  "id" UUID PRIMARY KEY, "schoolId" TEXT NOT NULL DEFAULT 'school', "login" TEXT NOT NULL,
  "name" TEXT NOT NULL, "role" "Role" NOT NULL, "active" BOOLEAN NOT NULL DEFAULT true,
  "passwordHash" TEXT NOT NULL, "totpEncrypted" TEXT, "totpCounter" BIGINT,
  "securityVersion" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "User_login_normalized" CHECK ("login" ~ '^[a-z0-9_.-]{3,64}$')
);
CREATE UNIQUE INDEX "User_login_key" ON "User"("login");
CREATE UNIQUE INDEX "User_one_active_director" ON "User"("role") WHERE "role" = 'DIRECTOR' AND "active" = true;
CREATE TABLE "Session" (
  "id" UUID PRIMARY KEY, "tokenHash" TEXT NOT NULL, "userId" UUID NOT NULL, "securityVersion" INTEGER NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL, "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
CREATE TABLE "Challenge" (
  "id" UUID PRIMARY KEY, "tokenHash" TEXT NOT NULL, "userId" UUID NOT NULL, "pendingEncrypted" TEXT,
  "securityVersion" INTEGER NOT NULL, "expiresAt" TIMESTAMPTZ(3) NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "Challenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Challenge_tokenHash_key" ON "Challenge"("tokenHash");
CREATE TABLE "RecoveryCode" (
  "id" UUID PRIMARY KEY, "hash" TEXT NOT NULL, "userId" UUID NOT NULL, "usedAt" TIMESTAMPTZ(3),
  CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RecoveryCode_hash_key" ON "RecoveryCode"("hash");
CREATE TABLE "RateLimit" ("key" TEXT PRIMARY KEY, "hits" INTEGER NOT NULL, "expiresAt" TIMESTAMPTZ(3) NOT NULL);
CREATE TABLE "AuditEvent" (
  "sequence" BIGSERIAL PRIMARY KEY, "id" UUID NOT NULL, "actorId" UUID,
  "actorName" TEXT NOT NULL, "actorRole" TEXT NOT NULL, "action" TEXT NOT NULL, "entityId" TEXT NOT NULL,
  "before" JSONB, "after" JSONB, "reason" TEXT, "correlationId" UUID NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "previousHash" TEXT NOT NULL, "hash" TEXT NOT NULL
);
CREATE UNIQUE INDEX "AuditEvent_id_key" ON "AuditEvent"("id");
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- Runtime and migration accounts are deliberately separate. No public grants.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, maktabcrm_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, maktabcrm_app;
GRANT SELECT ON "User" TO maktabcrm_app;
GRANT UPDATE ("totpEncrypted", "totpCounter") ON "User" TO maktabcrm_app;
GRANT SELECT, UPDATE ON "School" TO maktabcrm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Session", "Challenge", "RecoveryCode", "RateLimit" TO maktabcrm_app;
GRANT SELECT, INSERT ON "AuditEvent" TO maktabcrm_app;
GRANT USAGE ON SEQUENCE "AuditEvent_sequence_seq" TO maktabcrm_app;

CREATE FUNCTION reject_audit_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Audit records cannot be changed or removed';
END $$;
REVOKE ALL ON FUNCTION reject_audit_change() FROM PUBLIC;
CREATE TRIGGER audit_no_mutation BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION reject_audit_change();
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_change();

COMMIT;
