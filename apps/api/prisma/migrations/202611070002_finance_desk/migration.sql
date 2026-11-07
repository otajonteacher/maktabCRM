BEGIN;
-- AlterTable
ALTER TABLE "FinanceTariff" ADD COLUMN     "endMonth" DATE,
ADD COLUMN     "grades" INTEGER[] DEFAULT ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]::INTEGER[];

-- AlterTable
ALTER TABLE "FinanceOperation" ADD COLUMN     "walletId" UUID;

-- CreateTable
CREATE TABLE "FinanceWallet" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'UZS',
    "opening" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "openingDate" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinanceWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceWalletGrant" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "walletId" UUID NOT NULL,

    CONSTRAINT "FinanceWalletGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceCashEntry" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "walletId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceCashEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceBudget" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinanceBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceExpense" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "walletId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "attachmentId" UUID,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "decisionReason" TEXT NOT NULL DEFAULT '',
    "authorId" UUID NOT NULL,
    "decidedById" UUID,
    "paidAt" DATE,
    "reference" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceSalary" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffId" UUID NOT NULL,
    "month" DATE NOT NULL,
    "base" DECIMAL(14,2) NOT NULL,
    "extra" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deduction" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinanceSalary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancePayroll" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "rows" JSONB NOT NULL,
    "adviceIds" UUID[],
    "total" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason" TEXT NOT NULL,
    "decisionReason" TEXT NOT NULL DEFAULT '',
    "authorId" UUID NOT NULL,
    "decidedById" UUID,
    "walletId" UUID,
    "paidAt" DATE,
    "reference" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancePayroll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceAttachment" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "authorId" UUID NOT NULL,
    "encrypted" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinanceDeskRequest" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "key" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceDeskRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinanceWallet_id_schoolId_key" ON "FinanceWallet"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceWalletGrant_schoolId_userId_walletId_key" ON "FinanceWalletGrant"("schoolId", "userId", "walletId");

-- CreateIndex
CREATE INDEX "FinanceCashEntry_schoolId_date_idx" ON "FinanceCashEntry"("schoolId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceCashEntry_schoolId_kind_sourceId_walletId_key" ON "FinanceCashEntry"("schoolId", "kind", "sourceId", "walletId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceBudget_schoolId_month_category_key" ON "FinanceBudget"("schoolId", "month", "category");

-- CreateIndex
CREATE INDEX "FinanceExpense_schoolId_date_status_idx" ON "FinanceExpense"("schoolId", "date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceExpense_id_schoolId_key" ON "FinanceExpense"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceExpense_schoolId_number_key" ON "FinanceExpense"("schoolId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceSalary_schoolId_staffId_month_key" ON "FinanceSalary"("schoolId", "staffId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePayroll_id_schoolId_key" ON "FinancePayroll"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancePayroll_schoolId_month_key" ON "FinancePayroll"("schoolId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceAttachment_id_schoolId_key" ON "FinanceAttachment"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "FinanceDeskRequest_schoolId_actorId_key_key" ON "FinanceDeskRequest"("schoolId", "actorId", "key");


ALTER TABLE "FinanceWallet" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceWalletGrant" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceCashEntry" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceBudget" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceExpense" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceSalary" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinancePayroll" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceAttachment" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT;
ALTER TABLE "FinanceWalletGrant" ADD FOREIGN KEY ("userId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceWalletGrant" ADD FOREIGN KEY ("walletId","schoolId") REFERENCES "FinanceWallet"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceCashEntry" ADD FOREIGN KEY ("walletId","schoolId") REFERENCES "FinanceWallet"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceCashEntry" ADD FOREIGN KEY ("actorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceExpense" ADD FOREIGN KEY ("walletId","schoolId") REFERENCES "FinanceWallet"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceExpense" ADD FOREIGN KEY ("authorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceExpense" ADD FOREIGN KEY ("decidedById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceExpense" ADD FOREIGN KEY ("attachmentId","schoolId") REFERENCES "FinanceAttachment"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceSalary" ADD FOREIGN KEY ("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinancePayroll" ADD FOREIGN KEY ("walletId","schoolId") REFERENCES "FinanceWallet"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinancePayroll" ADD FOREIGN KEY ("authorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinancePayroll" ADD FOREIGN KEY ("decidedById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceAttachment" ADD FOREIGN KEY ("authorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceOperation" ADD FOREIGN KEY ("walletId","schoolId") REFERENCES "FinanceWallet"(id,"schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinanceWallet" ADD CHECK(kind IN('CASH','BANK')),ADD CHECK(currency='UZS'),ADD CHECK(opening>=0);
ALTER TABLE "FinanceExpense" ADD CHECK(amount>0),ADD CHECK(status IN('DRAFT','PENDING','APPROVED','RETURNED','PAID'));
ALTER TABLE "FinanceBudget" ADD CHECK(amount>=0);
ALTER TABLE "FinanceSalary" ADD CHECK(base>=0 AND extra>=0 AND deduction>=0);
ALTER TABLE "FinancePayroll" ADD CHECK(total>=0),ADD CHECK(status IN('DRAFT','PENDING','APPROVED','RETURNED','PAID','CLOSED'));
CREATE TRIGGER desk_entry_immutable BEFORE UPDATE OR DELETE ON "FinanceCashEntry" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE FUNCTION finance_desk_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action LIKE 'FINANCE_DESK_%' AND u."schoolId"=NEW."schoolId" AND u.active) THEN RAISE EXCEPTION 'Finance desk audit required'; END IF; RETURN NEW; END $$;
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceWallet" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceWalletGrant" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceCashEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceBudget" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceExpense" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceSalary" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinancePayroll" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceAttachment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
REVOKE DELETE ON "FinanceWallet","FinanceWalletGrant","FinanceCashEntry","FinanceBudget","FinanceExpense","FinanceSalary","FinancePayroll","FinanceAttachment" FROM maktabcrm_app;

ALTER TABLE "FinanceDeskRequest" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id),ADD FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId");
CREATE TRIGGER desk_request_immutable BEFORE UPDATE OR DELETE ON "FinanceDeskRequest" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT ON "FinanceDeskRequest" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
REVOKE DELETE ON "FinanceDeskRequest" FROM maktabcrm_app;
ALTER TABLE "FinanceTariff" ADD CHECK(cardinality(grades) BETWEEN 1 AND 11 AND grades <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11]),ADD CHECK("endMonth" IS NULL OR "endMonth">"startMonth");
GRANT SELECT,INSERT,UPDATE ON "FinanceWallet","FinanceWalletGrant","FinanceBudget","FinanceExpense","FinanceSalary","FinancePayroll","FinanceAttachment" TO maktabcrm_app;
GRANT SELECT,INSERT ON "FinanceCashEntry","FinanceDeskRequest" TO maktabcrm_app;

ALTER TABLE "FinanceWalletGrant" ADD COLUMN active boolean NOT NULL DEFAULT true,ADD COLUMN version integer NOT NULL DEFAULT 0;
CREATE FUNCTION finance_desk_context() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; sess uuid; u "User";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE id=actor AND "schoolId"=NEW."schoolId" AND active;
 IF u.id IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE id=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes') THEN RAISE EXCEPTION 'Finance desk session required'; END IF;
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
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['FinanceWallet','FinanceWalletGrant','FinanceCashEntry','FinanceBudget','FinanceExpense','FinanceSalary','FinancePayroll','FinanceAttachment','FinanceDeskRequest'] LOOP
  EXECUTE format('CREATE TRIGGER finance_desk_context BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION finance_desk_context()',t);
 END LOOP;
END $$;
CREATE FUNCTION finance_desk_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NEW.kind='EXPENSE' AND NOT EXISTS(SELECT 1 FROM "FinanceExpense" x WHERE x.id=NEW."sourceId" AND x."schoolId"=NEW."schoolId" AND x.status='PAID' AND x."walletId"=NEW."walletId" AND x.amount=-NEW.amount AND x."paidAt"=NEW.date) THEN RAISE EXCEPTION 'Paid expense entry mismatch'; END IF;
 IF NEW.kind='PAYROLL' AND NOT EXISTS(SELECT 1 FROM "FinancePayroll" x WHERE x.id=NEW."sourceId" AND x."schoolId"=NEW."schoolId" AND x.status IN('PAID','CLOSED') AND x."walletId"=NEW."walletId" AND x.total=-NEW.amount AND x."paidAt"=NEW.date) THEN RAISE EXCEPTION 'Paid payroll entry mismatch'; END IF;
 IF NEW.kind='TRANSFER' AND (SELECT COALESCE(sum(amount),0) FROM "FinanceCashEntry" x WHERE x."schoolId"=NEW."schoolId" AND x.kind='TRANSFER' AND x."sourceId"=NEW."sourceId")<>0 THEN RAISE EXCEPTION 'Transfer must balance'; END IF;
 IF NEW.kind NOT IN('EXPENSE','PAYROLL','TRANSFER') THEN RAISE EXCEPTION 'Unknown cash entry kind'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER finance_desk_entry_guard AFTER INSERT ON "FinanceCashEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_entry_guard();
CREATE FUNCTION finance_attachment_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD."createdAt">clock_timestamp()-interval '24 hours' OR EXISTS(SELECT 1 FROM "FinanceExpense" e WHERE e."attachmentId"=OLD.id) THEN RAISE EXCEPTION 'Linked or fresh attachment cannot be deleted'; END IF; RETURN OLD;
END $$;
CREATE TRIGGER finance_attachment_delete BEFORE DELETE ON "FinanceAttachment" FOR EACH ROW EXECUTE FUNCTION finance_attachment_delete();
GRANT DELETE ON "FinanceAttachment" TO maktabcrm_app;
CREATE INDEX "FinanceAttachment_retention" ON "FinanceAttachment"("createdAt");
CREATE OR REPLACE FUNCTION finance_context_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; sess uuid; u "User"; can_write boolean; cashier boolean; approved "FinanceApproval";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE "id"=actor AND "schoolId"=NEW."schoolId" AND "active";
 IF u."id" IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE "id"=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes') THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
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
END $$;
COMMIT;
