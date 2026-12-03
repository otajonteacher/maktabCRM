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
 cashier:=NOT employee_capability(actor,u."schoolId",'finance','read') AND u.role IN('ASSISTANT','TEACHER') AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=actor AND p.active AND p."staffType"='CASHIER' AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date));
 can_write:=u."role" IN ('DIRECTOR','ACCOUNTANT') OR u."role"='ASSISTANT' AND EXISTS(SELECT 1 FROM "FinancePermission" WHERE "userId"=actor AND "schoolId"=u."schoolId" AND "canRead" AND "canWrite") OR cashier AND EXISTS(SELECT 1 FROM "FinanceWalletGrant" g WHERE g."schoolId"=u."schoolId" AND g."userId"=actor AND g.active);

 can_write:=can_write OR employee_capability(actor,u."schoolId",'finance','create') OR employee_capability(actor,u."schoolId",'finance','update') OR employee_capability(actor,u."schoolId",'finance','approve');
 IF NOT can_write THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
 IF cashier THEN
  IF TG_TABLE_NAME='FinanceOperation' THEN
   IF NEW.kind NOT IN('PAYMENT','ALLOCATE') OR NOT EXISTS(SELECT 1 FROM "FinanceWalletGrant" g WHERE g."schoolId"=NEW."schoolId" AND g."userId"=actor AND g."walletId"=NEW."walletId" AND g.active) THEN RAISE EXCEPTION 'Cashier wallet scope required'; END IF;
  ELSIF TG_TABLE_NAME='FinanceAllocation' THEN
   IF NOT EXISTS(SELECT 1 FROM "FinanceOperation" o JOIN "FinanceWalletGrant" g ON g."walletId"=o."walletId" AND g."schoolId"=o."schoolId" AND g.active WHERE o.id=NEW."operationId" AND g."userId"=actor AND o."schoolId"=NEW."schoolId") THEN RAISE EXCEPTION 'Cashier allocation scope required'; END IF;
  ELSIF TG_TABLE_NAME='FinanceCounter' THEN IF NEW.kind<>'KV' THEN RAISE EXCEPTION 'Cashier counter scope required'; END IF;
  ELSE RAISE EXCEPTION 'Cashier financial scope required'; END IF;
 END IF;
 IF TG_TABLE_NAME IN('FinancePolicy','FinancePermission') AND u.role<>'DIRECTOR' THEN RAISE EXCEPTION 'Director authority required'; END IF;
 IF TG_TABLE_NAME IN ('FinancePolicy','FinancePermission','FinanceService','FinanceTariff','FinanceDiscount','FinancePeriod') AND u."role"<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director approval required'; END IF;
 IF TG_TABLE_NAME='FinanceRequest' THEN IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Financial actor mismatch'; END IF; END IF;
 IF TG_TABLE_NAME='FinanceOperation' THEN
  IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Financial actor mismatch'; END IF;
  IF NEW."kind" IN ('ADJUSTMENT','CANCEL_INVOICE','REVERSE','OPENING') AND u."role"<>'DIRECTOR'
   AND NOT (NEW."kind"='REVERSE' AND u."role"='ACCOUNTANT' AND NEW."approvalId" IS NULL)
   AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director approval required'; END IF;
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
    IF (u."role"<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve')) OR NEW."decidedById"<>actor THEN RAISE EXCEPTION 'Director approval required'; END IF;
   ELSIF OLD."status"='APPROVED' AND NEW."status"='EXECUTED' THEN NULL;
   ELSE RAISE EXCEPTION 'Invalid financial approval transition'; END IF;
  ELSIF TG_TABLE_NAME='FinanceInvoice' THEN
   IF NEW."version"<>OLD."version"+1 OR NEW."status"='CANCELLED' AND u."role"<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Invoice version or approval mismatch'; END IF;
   IF (to_jsonb(NEW)-ARRAY['status','version','total','lines','pricingHash','dueDate','issuedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','total','lines','pricingHash','dueDate','issuedAt']) THEN RAISE EXCEPTION 'Invoice identity is immutable'; END IF;
   IF OLD."status"<>'DRAFT' THEN
   IF (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) OR OLD."status"<>'ISSUED' OR NEW."status"<>'CANCELLED' OR (u."role"<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve')) THEN RAISE EXCEPTION 'Issued invoice is immutable'; END IF; END IF;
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
 IF TG_TABLE_NAME IN('FinanceWallet','FinanceWalletGrant','FinanceBudget') AND u.role<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director approval required'; END IF;
 IF TG_TABLE_NAME IN('FinanceSalary','FinancePayroll','FinanceCashEntry') AND u.role NOT IN('DIRECTOR','ACCOUNTANT') AND NOT employee_capability(actor,u."schoolId",'finance','update') AND NOT employee_capability(actor,u."schoolId",'finance','create') THEN RAISE EXCEPTION 'Private finance authority required'; END IF;
 IF TG_TABLE_NAME IN('FinanceExpense','FinanceAttachment','FinanceDeskRequest') AND u.role NOT IN('DIRECTOR','ACCOUNTANT') AND NOT EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date)) THEN RAISE EXCEPTION 'Active employee required'; END IF;
 IF TG_TABLE_NAME='FinanceCashierReview' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.status<>'PENDING' OR NEW."authorId"<>actor OR u.role NOT IN('ASSISTANT','TEACHER')
     OR NOT EXISTS(SELECT 1 FROM "FinanceWalletGrant" g WHERE g."schoolId"=NEW."schoolId" AND g."userId"=actor AND g."walletId"=NEW."walletId" AND g.active)
     OR NOT EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=actor AND p.active AND p."staffType"='CASHIER'
       AND p."employmentStatus" IN('ACTIVE','PROBATION')
       AND p."startDate"<=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date
       AND (p."endDate" IS NULL OR p."endDate">=(clock_timestamp() AT TIME ZONE 'Asia/Tashkent')::date))
     THEN RAISE EXCEPTION 'Cashier request authority required'; END IF;
  ELSE
   IF u.role<>'ACCOUNTANT' OR NEW."decidedById"<>actor OR OLD.status<>'PENDING' OR NEW.status NOT IN('APPROVED','RETURNED')
     OR (to_jsonb(NEW)-ARRAY['status','decidedById','decisionReason','decidedAt']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','decidedById','decisionReason','decidedAt'])
     THEN RAISE EXCEPTION 'Cashier review authority required'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='FinancePaymentPlan' THEN
  IF u.role<>'ACCOUNTANT' OR NEW."actorId"<>actor THEN RAISE EXCEPTION 'Payment plan authority required'; END IF;
 END IF;
 IF TG_TABLE_NAME='FinanceDeskRequest' THEN IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Request owner mismatch'; END IF; END IF;
 IF TG_TABLE_NAME='FinanceExpense' THEN
  IF TG_OP='INSERT' AND (NEW."authorId"<>actor OR NEW.status NOT IN('DRAFT','PENDING')) THEN RAISE EXCEPTION 'Expense author or initial state invalid'; END IF;
  IF u.role='ACCOUNTANT' AND NEW.status IN('PENDING','PAID') AND NEW."attachmentId" IS NULL THEN RAISE EXCEPTION 'Expense attachment required'; END IF;
  IF TG_OP='UPDATE' AND u.role='ACCOUNTANT' AND NEW.status='PAID' AND
    NOT (OLD.status='APPROVED' OR OLD.status='PENDING' AND OLD.amount<=5000000)
    THEN RAISE EXCEPTION 'Expense approval required'; END IF;
  IF TG_OP='UPDATE' THEN
   IF OLD.status='PAID' OR OLD."authorId"<>NEW."authorId" OR OLD."schoolId"<>NEW."schoolId" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Expense history immutable'; END IF;
   IF u.role NOT IN('DIRECTOR','ACCOUNTANT') AND NOT employee_capability(actor,u."schoolId",'finance','update') AND NOT employee_capability(actor,u."schoolId",'finance','approve') AND (OLD."authorId"<>actor OR OLD.status NOT IN('DRAFT','RETURNED') OR NEW.status NOT IN('DRAFT','PENDING')) THEN RAISE EXCEPTION 'Own request only'; END IF;
   IF NEW.status IN('APPROVED','RETURNED') AND u.role<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director decision required'; END IF;
   IF OLD.status IN('PENDING','APPROVED') AND (to_jsonb(NEW)-ARRAY['status','version','decidedById','decisionReason','paidAt','reference']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','decidedById','decisionReason','paidAt','reference']) THEN RAISE EXCEPTION 'Submitted expense content immutable'; END IF;
  END IF;
 END IF;
 IF TG_TABLE_NAME='FinancePayroll' AND TG_OP='UPDATE' THEN
  IF NEW.version<>OLD.version+1 OR OLD."schoolId"<>NEW."schoolId" OR OLD.month<>NEW.month THEN RAISE EXCEPTION 'Payroll version mismatch'; END IF;
  IF NEW.status IN('APPROVED','RETURNED','CLOSED') AND u.role<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director decision required'; END IF;
  IF OLD.status IN('PENDING','APPROVED','PAID','CLOSED') AND (OLD.rows IS DISTINCT FROM NEW.rows OR OLD.total<>NEW.total OR OLD."adviceIds" IS DISTINCT FROM NEW."adviceIds") THEN RAISE EXCEPTION 'Approved payroll amounts immutable'; END IF;
  IF OLD.status='PAID' AND NEW.status<>'CLOSED' OR OLD.status='CLOSED' AND (NEW.status<>'PAID' OR u.role<>'DIRECTOR') THEN RAISE EXCEPTION 'Paid payroll history immutable'; END IF;
 END IF;
 RETURN NEW;
END $function$
;


CREATE TABLE public."FinancePaymentPlan" (
 id uuid PRIMARY KEY,
 "schoolId" text NOT NULL REFERENCES public."School"(id),
 "studentId" uuid NOT NULL,
 "actorId" uuid NOT NULL,
 installments jsonb NOT NULL CHECK (jsonb_typeof(installments)='array' AND jsonb_array_length(installments) BETWEEN 1 AND 24),
 total numeric(14,2) NOT NULL CHECK (total>0),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 300),
 "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY ("studentId","schoolId") REFERENCES public."Student"(id,"schoolId"),
 FOREIGN KEY ("actorId","schoolId") REFERENCES public."User"(id,"schoolId")
);
CREATE INDEX "FinancePaymentPlan_student_date" ON public."FinancePaymentPlan" ("schoolId","studentId","createdAt" DESC);
GRANT SELECT,INSERT ON public."FinancePaymentPlan" TO maktabcrm_app;
CREATE TRIGGER "finance_payment_plan_context" BEFORE INSERT ON public."FinancePaymentPlan"
 FOR EACH ROW EXECUTE FUNCTION public.finance_desk_context();

CREATE TABLE public."FinanceCashierReview" (
 id uuid PRIMARY KEY,
 "schoolId" text NOT NULL REFERENCES public."School"(id),
 "authorId" uuid NOT NULL,
 "walletId" uuid NOT NULL,
 "sourceId" uuid,
 kind text NOT NULL CHECK (kind IN ('PAYMENT_REVERSAL','CASH_DIFFERENCE')),
 difference numeric(14,2),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 300),
 status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','RETURNED')),
 "decidedById" uuid,
 "decisionReason" text,
 "decidedAt" timestamptz,
 "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY ("authorId","schoolId") REFERENCES public."User"(id,"schoolId"),
 FOREIGN KEY ("decidedById","schoolId") REFERENCES public."User"(id,"schoolId"),
 FOREIGN KEY ("walletId","schoolId") REFERENCES public."FinanceWallet"(id,"schoolId"),
 FOREIGN KEY ("sourceId","schoolId") REFERENCES public."FinanceOperation"(id,"schoolId"),
 CHECK ((kind='PAYMENT_REVERSAL' AND "sourceId" IS NOT NULL AND difference IS NULL)
     OR (kind='CASH_DIFFERENCE' AND "sourceId" IS NULL AND difference IS NOT NULL AND difference<>0)),
 CHECK ((status='PENDING' AND "decidedById" IS NULL AND "decisionReason" IS NULL AND "decidedAt" IS NULL)
     OR (status<>'PENDING' AND "decidedById"<>"authorId" AND "decidedById" IS NOT NULL AND "decidedAt" IS NOT NULL
         AND "decisionReason" IS NOT NULL AND length(btrim("decisionReason")) BETWEEN 5 AND 300))
);
CREATE UNIQUE INDEX "FinanceCashierReview_pending_payment" ON public."FinanceCashierReview" ("sourceId") WHERE status='PENDING';
CREATE INDEX "FinanceCashierReview_school_created" ON public."FinanceCashierReview" ("schoolId","createdAt" DESC);
GRANT SELECT,INSERT,UPDATE ON public."FinanceCashierReview" TO maktabcrm_app;
CREATE TRIGGER "finance_cashier_review_context" BEFORE INSERT OR UPDATE ON public."FinanceCashierReview"
 FOR EACH ROW EXECUTE FUNCTION public.finance_desk_context();

ALTER TABLE public."FinanceApproval" ADD COLUMN "attachmentId" uuid,
  ADD FOREIGN KEY ("attachmentId","schoolId") REFERENCES public."FinanceAttachment"(id,"schoolId"),
  ADD CHECK ("attachmentId" IS NULL OR kind='DISCOUNT');
CREATE INDEX "FinanceApproval_attachment" ON public."FinanceApproval" ("attachmentId","schoolId") WHERE "attachmentId" IS NOT NULL;
