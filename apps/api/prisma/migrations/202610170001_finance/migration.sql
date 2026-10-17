BEGIN;
CREATE TABLE "FinancePolicy" (
    "schoolId" TEXT NOT NULL,
    "dueDay" INTEGER NOT NULL DEFAULT 5,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinancePolicy_pkey" PRIMARY KEY ("schoolId")
);

CREATE TABLE "FinancePermission" (
    "userId" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "canRead" BOOLEAN NOT NULL DEFAULT false,
    "canWrite" BOOLEAN NOT NULL DEFAULT false,
    "canExport" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinancePermission_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "FinanceCounter" (
    "schoolId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "nextValue" BIGINT NOT NULL DEFAULT 1,

    CONSTRAINT "FinanceCounter_pkey" PRIMARY KEY ("schoolId","kind")
);

CREATE TABLE "FinanceService" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "FinanceService_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceTariff" (
    "revision" INTEGER NOT NULL DEFAULT 1 CHECK("revision">0),
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "serviceId" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "startMonth" DATE NOT NULL,
    "createdById" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceTariff_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceContract" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "studentId" UUID NOT NULL,
    "academicYearId" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceContract_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceContractVersion" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "contractId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "payerId" UUID NOT NULL,
    "billMonths" TEXT[],
    "serviceIds" UUID[],
    "dueDay" INTEGER,
    "reason" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceContractVersion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceDiscount" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "contractId" UUID NOT NULL,
    "serviceId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "startMonth" DATE NOT NULL,
    "endMonth" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceDiscount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceInvoice" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" UUID NOT NULL,
    "contractId" UUID,
    "period" DATE NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'MONTHLY',
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "dueDate" DATE NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "lines" JSONB NOT NULL,
    "pricingHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceApproval" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "targetId" UUID,
    "studentId" UUID,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "decisionReason" TEXT NOT NULL DEFAULT '',
    "createdById" UUID NOT NULL,
    "decidedById" UUID,
    "decidedAt" TIMESTAMPTZ(3),
    "executedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceApproval_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceOperation" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "invoiceDelta" DECIMAL(14,2) NOT NULL,
    "cashDelta" DECIMAL(14,2) NOT NULL,
    "debtDelta" DECIMAL(14,2) NOT NULL,
    "advanceDelta" DECIMAL(14,2) NOT NULL,
    "invoiceId" UUID,
    "sourceId" UUID,
    "approvalId" UUID,
    "receiptNumber" TEXT,
    "paidAt" DATE NOT NULL,
    "method" TEXT,
    "reference" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceOperation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinanceAllocation" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "fundingId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "reversalOfId" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceAllocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FinancePeriod" (
    "schoolId" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" UUID,
    "version" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,

    CONSTRAINT "FinancePeriod_pkey" PRIMARY KEY ("schoolId","month")
);

CREATE TABLE "FinanceRequest" (
    "schoolId" TEXT NOT NULL,
    "actorId" UUID NOT NULL,
    "key" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinanceRequest_pkey" PRIMARY KEY ("schoolId","actorId","key")
);

CREATE TABLE "FinancePaymentDraft" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" UUID NOT NULL,
    "payerName" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "paidAt" DATE NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "operationId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancePaymentDraft_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FinanceService_schoolId_code_key" ON "FinanceService"("schoolId", "code");

CREATE UNIQUE INDEX "FinanceService_id_schoolId_key" ON "FinanceService"("id", "schoolId");

CREATE UNIQUE INDEX "FinanceTariff_schoolId_serviceId_startMonth_revision_key" ON "FinanceTariff"("schoolId", "serviceId", "startMonth", "revision");

CREATE UNIQUE INDEX "FinanceTariff_id_schoolId_key" ON "FinanceTariff"("id", "schoolId");

CREATE INDEX "FinanceContract_schoolId_studentId_academicYearId_idx" ON "FinanceContract"("schoolId", "studentId", "academicYearId");

CREATE UNIQUE INDEX "FinanceContract_schoolId_number_key" ON "FinanceContract"("schoolId", "number");

CREATE UNIQUE INDEX "FinanceContract_id_schoolId_key" ON "FinanceContract"("id", "schoolId");

CREATE INDEX "FinanceContractVersion_schoolId_contractId_idx" ON "FinanceContractVersion"("schoolId", "contractId");

CREATE UNIQUE INDEX "FinanceContractVersion_contractId_revision_key" ON "FinanceContractVersion"("contractId", "revision");

CREATE INDEX "FinanceDiscount_schoolId_contractId_serviceId_idx" ON "FinanceDiscount"("schoolId", "contractId", "serviceId");

CREATE UNIQUE INDEX "FinanceDiscount_id_schoolId_key" ON "FinanceDiscount"("id", "schoolId");

CREATE INDEX "FinanceInvoice_schoolId_period_status_idx" ON "FinanceInvoice"("schoolId", "period", "status");

CREATE INDEX "FinanceInvoice_schoolId_studentId_dueDate_idx" ON "FinanceInvoice"("schoolId", "studentId", "dueDate");

CREATE UNIQUE INDEX "FinanceInvoice_schoolId_number_key" ON "FinanceInvoice"("schoolId", "number");

CREATE UNIQUE INDEX "FinanceInvoice_id_schoolId_key" ON "FinanceInvoice"("id", "schoolId");

CREATE UNIQUE INDEX "FinanceInvoice_id_studentId_schoolId_key" ON "FinanceInvoice"("id", "studentId", "schoolId");

CREATE INDEX "FinanceApproval_schoolId_status_createdAt_idx" ON "FinanceApproval"("schoolId", "status", "createdAt");

CREATE UNIQUE INDEX "FinanceApproval_id_schoolId_key" ON "FinanceApproval"("id", "schoolId");

CREATE UNIQUE INDEX "FinanceOperation_approvalId_key" ON "FinanceOperation"("approvalId");

CREATE INDEX "FinanceOperation_schoolId_studentId_paidAt_idx" ON "FinanceOperation"("schoolId", "studentId", "paidAt");

CREATE INDEX "FinanceOperation_schoolId_kind_paidAt_idx" ON "FinanceOperation"("schoolId", "kind", "paidAt");

CREATE INDEX "FinanceOperation_sourceId_idx" ON "FinanceOperation"("sourceId");

CREATE INDEX "FinanceOperation_invoiceId_idx" ON "FinanceOperation"("invoiceId");

CREATE UNIQUE INDEX "FinanceOperation_schoolId_receiptNumber_key" ON "FinanceOperation"("schoolId", "receiptNumber");

CREATE UNIQUE INDEX "FinanceOperation_id_schoolId_key" ON "FinanceOperation"("id", "schoolId");

CREATE UNIQUE INDEX "FinanceOperation_id_studentId_schoolId_key" ON "FinanceOperation"("id", "studentId", "schoolId");

CREATE INDEX "FinanceAllocation_invoiceId_idx" ON "FinanceAllocation"("invoiceId");

CREATE INDEX "FinanceAllocation_fundingId_idx" ON "FinanceAllocation"("fundingId");

CREATE INDEX "FinanceAllocation_operationId_idx" ON "FinanceAllocation"("operationId");

CREATE INDEX "FinanceAllocation_reversalOfId_idx" ON "FinanceAllocation"("reversalOfId");

CREATE UNIQUE INDEX "FinanceAllocation_id_studentId_schoolId_key" ON "FinanceAllocation"("id", "studentId", "schoolId");

CREATE UNIQUE INDEX "FinancePaymentDraft_operationId_key" ON "FinancePaymentDraft"("operationId");

CREATE INDEX "FinancePaymentDraft_schoolId_studentId_status_idx" ON "FinancePaymentDraft"("schoolId", "studentId", "status");

CREATE UNIQUE INDEX "FinancePaymentDraft_id_schoolId_key" ON "FinancePaymentDraft"("id", "schoolId");
ALTER TABLE "FinancePolicy" ADD FOREIGN KEY("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT, ADD CHECK("dueDay" BETWEEN 1 AND 31);
ALTER TABLE "FinancePermission" ADD FOREIGN KEY("userId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("canRead" OR NOT("canWrite" OR "canExport"));
ALTER TABLE "FinanceCounter" ADD FOREIGN KEY("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT, ADD CHECK("nextValue">0);
ALTER TABLE "FinanceService" ADD FOREIGN KEY("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT, ADD CHECK(length("name") BETWEEN 1 AND 100), ADD CHECK("code" ~ '^[A-Z][A-Z0-9_]{1,29}$');
ALTER TABLE "FinanceTariff" ADD FOREIGN KEY("serviceId","schoolId") REFERENCES "FinanceService"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("amount">=0), ADD CHECK(extract(day FROM "startMonth")=1);
ALTER TABLE "FinanceContract" ADD FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("status" IN ('ACTIVE','ENDED'));
ALTER TABLE "FinanceContractVersion" ADD FOREIGN KEY("contractId","schoolId") REFERENCES "FinanceContract"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("payerId","schoolId") REFERENCES "Guardian"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK(cardinality("billMonths") BETWEEN 1 AND 24), ADD CHECK(cardinality("serviceIds") BETWEEN 1 AND 10), ADD CHECK("dueDay" IS NULL OR "dueDay" BETWEEN 1 AND 31), ADD CHECK("revision">0);
ALTER TABLE "FinanceDiscount" ADD FOREIGN KEY("contractId","schoolId") REFERENCES "FinanceContract"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("serviceId","schoolId") REFERENCES "FinanceService"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("value">=0 AND ("kind"='FIXED' OR "kind"='PERCENT' AND "value"<=100)), ADD CHECK("startMonth"<"endMonth" AND extract(day FROM "startMonth")=1 AND extract(day FROM "endMonth")=1);
ALTER TABLE "FinanceDiscount" ADD CONSTRAINT finance_single_discount EXCLUDE USING gist ("schoolId" WITH =,"contractId" WITH =,"serviceId" WITH =,daterange("startMonth","endMonth",'[)') WITH &&) WHERE ("active");
ALTER TABLE "FinanceInvoice" ADD FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("contractId","schoolId") REFERENCES "FinanceContract"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("kind" IN ('MONTHLY','OPENING')), ADD CHECK("status" IN ('DRAFT','ISSUED','CANCELLED')), ADD CHECK("total">=0), ADD CHECK(extract(day FROM "period")=1), ADD CHECK(("kind"='MONTHLY')=("contractId" IS NOT NULL)), ADD CHECK("status"<>'ISSUED' OR "issuedAt" IS NOT NULL);
CREATE UNIQUE INDEX finance_invoice_month ON "FinanceInvoice"("contractId","period") WHERE "kind"='MONTHLY' AND "status"<>'CANCELLED';
CREATE UNIQUE INDEX finance_invoice_opening ON "FinanceInvoice"("studentId") WHERE "kind"='OPENING';
ALTER TABLE "FinanceApproval" ADD FOREIGN KEY("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT, ADD FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("decidedById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("kind" IN ('TARIFF','DISCOUNT','CONTRACT','ADJUSTMENT','CANCEL_INVOICE','REVERSE','REFUND','OPENING')), ADD CHECK("status" IN ('PENDING','APPROVED','REJECTED','EXECUTED')), ADD CHECK(("status"='PENDING')=("decidedById" IS NULL));
ALTER TABLE "FinanceOperation" ADD COLUMN "payerName" text NOT NULL DEFAULT '';
ALTER TABLE "FinanceOperation" ADD FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("actorId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("invoiceId","studentId","schoolId") REFERENCES "FinanceInvoice"("id","studentId","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("sourceId","studentId","schoolId") REFERENCES "FinanceOperation"("id","studentId","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("approvalId","schoolId") REFERENCES "FinanceApproval"("id","schoolId") ON DELETE RESTRICT,
 ADD CHECK("kind" IN ('INVOICE','PAYMENT','ALLOCATE','ADJUSTMENT','CANCEL_INVOICE','REVERSE','REFUND','OPENING')), ADD CHECK("amount">=0),
 ADD CHECK("kind"='OPENING' OR "debtDelta"-"advanceDelta"="invoiceDelta"-"cashDelta"),
 ADD CHECK("kind"<>'PAYMENT' OR ("amount">0 AND "cashDelta"="amount" AND "advanceDelta"="amount" AND "debtDelta"=0 AND "invoiceDelta"=0 AND "sourceId" IS NULL AND "receiptNumber" IS NOT NULL)),
 ADD CHECK("kind"<>'INVOICE' OR ("invoiceId" IS NOT NULL AND "invoiceDelta"="amount" AND "debtDelta"="amount" AND "advanceDelta"=0 AND "cashDelta"=0)),
 ADD CHECK("kind"<>'ALLOCATE' OR ("invoiceDelta"=0 AND "cashDelta"=0 AND "debtDelta"=-"amount" AND "advanceDelta"=-"amount" AND "sourceId" IS NOT NULL)),
 ADD CHECK("kind" NOT IN ('REFUND','REVERSE') OR ("amount">0 AND "sourceId" IS NOT NULL AND "cashDelta"=-"amount" AND "invoiceDelta"=0)),
 ADD CHECK("kind"<>'OPENING' OR ("cashDelta"=0 AND "invoiceDelta"=0 AND "debtDelta">=0 AND "advanceDelta">=0 AND "amount"="debtDelta"+"advanceDelta")),
 ADD CHECK("method" IS NULL OR "method" IN ('CASH','BANK','TERMINAL')),
 ADD CHECK(length("reference")<=150 AND length("note")<=500);
CREATE UNIQUE INDEX finance_one_reverse ON "FinanceOperation"("sourceId") WHERE "kind"='REVERSE';
CREATE UNIQUE INDEX finance_one_opening ON "FinanceOperation"("studentId") WHERE "kind"='OPENING';
CREATE UNIQUE INDEX finance_bank_reference ON "FinanceOperation"("schoolId","method","reference") WHERE "kind"='PAYMENT' AND "method" IN ('BANK','TERMINAL') AND "reference"<>'';
ALTER TABLE "FinanceAllocation" ADD FOREIGN KEY("invoiceId","studentId","schoolId") REFERENCES "FinanceInvoice"("id","studentId","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("fundingId","studentId","schoolId") REFERENCES "FinanceOperation"("id","studentId","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("operationId","studentId","schoolId") REFERENCES "FinanceOperation"("id","studentId","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("reversalOfId","studentId","schoolId") REFERENCES "FinanceAllocation"("id","studentId","schoolId") ON DELETE RESTRICT, ADD CHECK("amount"<>0 AND ("amount">0)=("reversalOfId" IS NULL));
ALTER TABLE "FinancePeriod" ADD COLUMN "snapshot" jsonb NOT NULL DEFAULT '{}';
ALTER TABLE "FinancePeriod" ADD FOREIGN KEY("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT, ADD FOREIGN KEY("closedById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD CHECK(extract(day FROM "month")=1);
ALTER TABLE "FinanceRequest" ADD FOREIGN KEY("actorId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT;
ALTER TABLE "FinancePaymentDraft" ADD FOREIGN KEY("studentId","schoolId") REFERENCES "Student"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("createdById","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT, ADD FOREIGN KEY("operationId","schoolId") REFERENCES "FinanceOperation"("id","schoolId") ON DELETE RESTRICT, ADD CHECK("amount">0), ADD CHECK("status" IN ('DRAFT','CONFIRMED','CANCELLED')), ADD CHECK(("status"='CONFIRMED')=("operationId" IS NOT NULL)), ADD CHECK("method" IN ('CASH','BANK','TERMINAL'));

-- The application role cannot rewrite posted money, allocation history, tariff
-- versions, contract versions, idempotency results or the audit chain.
CREATE FUNCTION finance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Financial history is immutable'; END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['FinanceOperation','FinanceAllocation','FinanceTariff','FinanceContractVersion','FinanceRequest'] LOOP
  EXECUTE format('CREATE TRIGGER finance_immutable BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION finance_immutable()',t);
 END LOOP;
END $$;
CREATE FUNCTION finance_context_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; sess uuid; u "User"; can_write boolean; approved "FinanceApproval";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE "id"=actor AND "schoolId"=NEW."schoolId" AND "active";
 IF u."id" IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE "id"=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">clock_timestamp() AND "lastSeenAt">clock_timestamp()-interval '30 minutes') THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
 can_write:=u."role" IN ('DIRECTOR','ACCOUNTANT') OR u."role"='ASSISTANT' AND EXISTS(SELECT 1 FROM "FinancePermission" WHERE "userId"=actor AND "schoolId"=u."schoolId" AND "canRead" AND "canWrite");
 IF NOT can_write THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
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
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['FinancePolicy','FinancePermission','FinanceCounter','FinanceService','FinanceTariff','FinanceContract','FinanceContractVersion','FinanceDiscount','FinanceInvoice','FinanceApproval','FinanceOperation','FinanceAllocation','FinancePeriod','FinanceRequest','FinancePaymentDraft'] LOOP
  EXECUTE format('CREATE TRIGGER finance_context BEFORE INSERT OR UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION finance_context_guard()',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO maktabcrm_app',t);
 END LOOP;
END $$;
GRANT UPDATE ON "FinancePolicy","FinancePermission","FinanceCounter","FinanceService","FinanceContract","FinanceDiscount","FinanceInvoice","FinanceApproval","FinancePeriod","FinancePaymentDraft" TO maktabcrm_app;

CREATE FUNCTION finance_allocation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE f "FinanceOperation"; original "FinanceAllocation"; op "FinanceOperation";
BEGIN
 SELECT * INTO f FROM "FinanceOperation" WHERE "id"=NEW."fundingId";
 SELECT * INTO op FROM "FinanceOperation" WHERE "id"=NEW."operationId";
 IF f."kind" NOT IN ('PAYMENT','OPENING') OR op."paidAt"<f."paidAt" THEN RAISE EXCEPTION 'Invalid funding source'; END IF;
 IF NEW."amount"<0 THEN
  SELECT * INTO original FROM "FinanceAllocation" WHERE "id"=NEW."reversalOfId";
  IF original."amount"<=0 OR original."invoiceId"<>NEW."invoiceId" OR original."fundingId"<>NEW."fundingId" THEN RAISE EXCEPTION 'Invalid allocation reversal'; END IF;
  IF original."amount"+COALESCE((SELECT sum("amount") FROM "FinanceAllocation" WHERE "reversalOfId"=original."id"),0)+NEW."amount"<0 THEN RAISE EXCEPTION 'Allocation reversal exceeds balance'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER finance_allocation_reference BEFORE INSERT ON "FinanceAllocation" FOR EACH ROW EXECUTE FUNCTION finance_allocation_guard();

CREATE FUNCTION finance_reconcile_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE sid text; pupil uuid; debt numeric; advance numeric; invoice_balance numeric; available numeric; bad boolean;
BEGIN
 sid:=NEW."schoolId"; pupil:=NEW."studentId";
 PERFORM 1 FROM "School" WHERE "id"=sid FOR UPDATE;
 SELECT COALESCE(sum("debtDelta"),0),COALESCE(sum("advanceDelta"),0) INTO debt,advance FROM "FinanceOperation" WHERE "schoolId"=sid AND "studentId"=pupil;
 SELECT COALESCE(sum(balance),0),COALESCE(bool_or(balance<0),false) INTO invoice_balance,bad FROM (
  SELECT i."id",CASE WHEN i."status"='ISSUED' THEN i."total"+COALESCE((SELECT sum(o."invoiceDelta") FROM "FinanceOperation" o WHERE o."invoiceId"=i."id" AND o."kind"='ADJUSTMENT'),0) ELSE 0 END-COALESCE((SELECT sum(a."amount") FROM "FinanceAllocation" a WHERE a."invoiceId"=i."id"),0) balance
  FROM "FinanceInvoice" i WHERE i."schoolId"=sid AND i."studentId"=pupil AND i."status"<>'DRAFT'
 ) x;
 IF bad OR debt<0 OR advance<0 OR debt<>invoice_balance THEN RAISE EXCEPTION 'Financial reconciliation failed'; END IF;
 SELECT COALESCE(sum(balance),0),COALESCE(bool_or(balance<0),false) INTO available,bad FROM (
  SELECT f."id",CASE WHEN f."kind"='PAYMENT' THEN f."amount" ELSE f."advanceDelta" END-COALESCE((SELECT sum(a."amount") FROM "FinanceAllocation" a WHERE a."fundingId"=f."id"),0)-COALESCE((SELECT sum(o."amount") FROM "FinanceOperation" o WHERE o."sourceId"=f."id" AND o."kind" IN ('REFUND','REVERSE')),0) balance
  FROM "FinanceOperation" f WHERE f."schoolId"=sid AND f."studentId"=pupil AND f."kind" IN ('PAYMENT','OPENING')
 ) x;
 IF bad OR available<>advance THEN RAISE EXCEPTION 'Financial reconciliation failed'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER finance_operation_balance AFTER INSERT ON "FinanceOperation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_reconcile_guard();
CREATE CONSTRAINT TRIGGER finance_allocation_balance AFTER INSERT ON "FinanceAllocation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_reconcile_guard();
CREATE CONSTRAINT TRIGGER finance_invoice_balance AFTER INSERT OR UPDATE ON "FinanceInvoice" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_reconcile_guard();

CREATE FUNCTION finance_required_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entity text;
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 entity:=CASE TG_TABLE_NAME WHEN 'FinanceContractVersion' THEN to_jsonb(NEW)->>'contractId' WHEN 'FinancePolicy' THEN NEW."schoolId" WHEN 'FinancePermission' THEN to_jsonb(NEW)->>'userId' WHEN 'FinancePeriod' THEN to_jsonb(NEW)->>'month' ELSE to_jsonb(NEW)->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NULLIF(current_setting('app.finance_actor',true),'')::uuid AND a."entityId"=entity AND a."action" LIKE 'FINANCE_%' AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint) THEN RAISE EXCEPTION 'Required financial audit missing'; END IF;
 RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['FinancePolicy','FinancePermission','FinanceService','FinanceTariff','FinanceContract','FinanceContractVersion','FinanceDiscount','FinanceInvoice','FinanceApproval','FinanceOperation','FinancePeriod','FinancePaymentDraft'] LOOP
  EXECUTE format('CREATE CONSTRAINT TRIGGER finance_audit AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_required_audit()',t);
 END LOOP;
END $$;
CREATE FUNCTION create_finance_account(actor uuid,session_id uuid,new_id uuid,login_name text,display_name text,password_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes';
 IF sid IS NULL OR password_hash NOT LIKE '$argon2id$%' OR login_name!~'^[a-zA-Z0-9_.-]{3,64}$' OR login_name<>lower(login_name) OR length(btrim(display_name)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Financial account creation denied'; END IF;
 INSERT INTO public."User"("id","schoolId","login","name","role","passwordHash") VALUES(new_id,sid,login_name,display_name,'ACCOUNTANT',password_hash);
 RETURN new_id;
END $$;
CREATE FUNCTION set_finance_account_state(actor uuid,session_id uuid,target_id uuid,new_state boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes';
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Financial account change denied'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1 WHERE "id"=target_id AND "schoolId"=sid AND "role"='ACCOUNTANT' RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Financial account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id; DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $$;
REVOKE ALL ON FUNCTION create_finance_account(uuid,uuid,uuid,text,text,text),set_finance_account_state(uuid,uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_finance_account(uuid,uuid,uuid,text,text,text),set_finance_account_state(uuid,uuid,uuid,boolean) TO maktabcrm_app;
REVOKE ALL ON FUNCTION finance_context_guard(),finance_allocation_guard(),finance_reconcile_guard(),finance_required_audit(),finance_immutable() FROM PUBLIC;
CREATE FUNCTION finance_account_required_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF current_user='maktabcrm_app' AND NEW."role"='ACCOUNTANT' THEN
  IF TG_OP='INSERT' THEN
   IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NULLIF(current_setting('app.finance_actor',true),'')::uuid AND a."entityId"=NEW."id"::text AND a."action"='FINANCE_ACCOUNT_CREATED' AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint) THEN RAISE EXCEPTION 'Required account audit missing'; END IF;
  ELSIF NEW."active" IS DISTINCT FROM OLD."active" THEN
   IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NULLIF(current_setting('app.finance_actor',true),'')::uuid AND a."entityId"=NEW."id"::text AND a."action"='FINANCE_ACCOUNT_STATE_CHANGED' AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint) THEN RAISE EXCEPTION 'Required account audit missing'; END IF;
  END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER finance_account_audit AFTER INSERT OR UPDATE ON "User" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_account_required_audit();
REVOKE ALL ON FUNCTION finance_account_required_audit() FROM PUBLIC;
COMMIT;
