ALTER TABLE "SecurityGrant" ADD COLUMN "operationalDelegation" boolean NOT NULL DEFAULT false;
GRANT UPDATE("operationalDelegation") ON "SecurityGrant" TO maktabcrm_app;
CREATE TABLE "SecurityGrantBatch" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL REFERENCES "School"(id),"ownerId" uuid NOT NULL,"sessionId" uuid NOT NULL,"requestKey" uuid NOT NULL,
 fingerprint text NOT NULL,mode text NOT NULL CHECK(mode IN('ADD','REVOKE')),targets jsonb NOT NULL,grants jsonb NOT NULL,status text NOT NULL DEFAULT 'PREVIEW' CHECK(status IN('PREVIEW','PENDING','APPLIED')),
 reason text NOT NULL DEFAULT '',"expiresAt" timestamptz(3) NOT NULL,version integer NOT NULL DEFAULT 0,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("schoolId","ownerId","requestKey"),UNIQUE(id,"schoolId"),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"),
 CHECK(version>=0 AND length(fingerprint)=64 AND jsonb_typeof(targets)='array' AND jsonb_array_length(targets) BETWEEN 1 AND 2000 AND jsonb_typeof(grants)='array' AND jsonb_array_length(grants) BETWEEN 1 AND 12)
);
CREATE TABLE "SecurityEmployeeGrant" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL REFERENCES "School"(id),"staffId" uuid NOT NULL,module text NOT NULL,
 read boolean NOT NULL DEFAULT false,"create" boolean NOT NULL DEFAULT false,"update" boolean NOT NULL DEFAULT false,archive boolean NOT NULL DEFAULT false,approve boolean NOT NULL DEFAULT false,export boolean NOT NULL DEFAULT false,
 scope text NOT NULL DEFAULT 'NONE',"batchId" uuid NOT NULL,"revokedAt" timestamptz(3),version integer NOT NULL DEFAULT 0,
 UNIQUE("staffId",module),FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("batchId","schoolId") REFERENCES "SecurityGrantBatch"(id,"schoolId"),
 CHECK(module IN('students','parents','grades','attendance','points','exams','finance','staff','reports','bulletin') AND scope IN('NONE','OWN','ASSIGNED','ALL','FINANCE','OWN_CASH') AND version>=0 AND (read OR NOT("create" OR "update" OR archive OR approve OR export)))
);
CREATE INDEX "SecurityEmployeeGrant_schoolId_staffId_idx" ON "SecurityEmployeeGrant"("schoolId","staffId");
ALTER TABLE "SecurityGrantBatch" ENABLE ROW LEVEL SECURITY;
CREATE POLICY delegation_batch ON "SecurityGrantBatch" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityGrantBatch" TO maktabcrm_app;
CREATE CONSTRAINT TRIGGER delegation_batch_audit AFTER INSERT OR UPDATE ON "SecurityGrantBatch" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION security_required_audit();
CREATE TRIGGER delegation_batch_no_delete BEFORE DELETE ON "SecurityGrantBatch" FOR EACH ROW EXECUTE FUNCTION community_immutable();
ALTER TABLE "SecurityEmployeeGrant" ENABLE ROW LEVEL SECURITY;
CREATE POLICY delegation_grant ON "SecurityEmployeeGrant" TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(security_context_valid("schoolId"));
GRANT SELECT,INSERT,UPDATE ON "SecurityEmployeeGrant" TO maktabcrm_app;
CREATE FUNCTION employee_grant_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL;END IF;
 IF NOT security_context_valid(NEW."schoolId") OR NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."entityId"=NEW."batchId"::text AND a."actorId"=NULLIF(current_setting('app.security_actor',true),'')::uuid AND a.action='SECURITY_USER_GRANTS_APPLIED' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Employee grant audit required';END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION employee_grant_audit() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER employee_grant_audit AFTER INSERT OR UPDATE ON "SecurityEmployeeGrant" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION employee_grant_audit();
CREATE TRIGGER employee_grant_no_delete BEFORE DELETE ON "SecurityEmployeeGrant" FOR EACH ROW EXECUTE FUNCTION community_immutable();

-- SQL financial guards consult the same explicit, active employee additions.
CREATE FUNCTION public.employee_capability(actor uuid,sid text,mod text,act text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH employee AS (
 SELECT u.id,u.role,p.id AS staff_id,CASE WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p.kind='TEACHER' THEN CASE WHEN EXISTS(SELECT 1 FROM "SchoolClass" c WHERE c."schoolId"=sid AND c."homeroomTeacherId"=p.id AND c.active) THEN 'HOMEROOM' ELSE 'TEACHER' END WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' ELSE 'LIMITED' END AS base
 FROM "User" u JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE u.id=actor AND u."schoolId"=sid AND u.active AND u.role NOT IN('DIRECTOR','PARENT','STUDENT') AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 ), active_role AS (
 SELECT r.id FROM employee e JOIN "SecurityRole" r ON r."schoolId"=sid AND (r.key=e.base OR r.base IN(e.base,'ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."schoolId"=sid AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))))
 ORDER BY CASE WHEN r.base IN('ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN -1 WHEN EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN 0 ELSE 1 END,r.id LIMIT 1
 )
 SELECT act IN('read','create','update','archive','approve','export') AND EXISTS(SELECT 1 FROM employee) AND (
 EXISTS(SELECT 1 FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId" IN(SELECT staff_id FROM employee) AND g.module=mod AND g.read AND g."revokedAt" IS NULL AND g.scope IN('ALL','FINANCE') AND (to_jsonb(g)->>act)::boolean)
 OR EXISTS(SELECT 1 FROM "SecurityGrant" g JOIN active_role r ON r.id=g."roleId" WHERE g."schoolId"=sid AND g.module=mod AND g."operationalDelegation" AND g.read AND g.scope IN('ALL','FINANCE') AND (to_jsonb(g)->>act)::boolean)
 )
$$;
REVOKE ALL ON FUNCTION employee_capability(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION employee_capability(uuid,text,text,text) TO maktabcrm_app;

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
  IF NEW."kind" IN ('ADJUSTMENT','CANCEL_INVOICE','REVERSE','OPENING') AND u."role"<>'DIRECTOR' AND NOT employee_capability(actor,u."schoolId",'finance','approve') THEN RAISE EXCEPTION 'Director approval required'; END IF;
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
 IF TG_TABLE_NAME='FinanceDeskRequest' THEN IF NEW."actorId"<>actor THEN RAISE EXCEPTION 'Request owner mismatch'; END IF; END IF;
 IF TG_TABLE_NAME='FinanceExpense' THEN
  IF TG_OP='INSERT' AND (NEW."authorId"<>actor OR NEW.status NOT IN('DRAFT','PENDING')) THEN RAISE EXCEPTION 'Expense author or initial state invalid'; END IF;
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

CREATE OR REPLACE FUNCTION public.security_login_profile(actor uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('role',COALESCE((SELECT r.base FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.base IN('ADMIN','AUDITOR') ORDER BY a."from" DESC LIMIT 1),CASE WHEN u.role='DIRECTOR' THEN 'DIRECTOR' WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' WHEN u.role='TEACHER' THEN 'TEACHER' ELSE u.role::text END),'mfa',employee_capability(u.id,u."schoolId",'finance','read') OR EXISTS(SELECT 1 FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.mfa) OR (u.role NOT IN('PARENT','STUDENT') AND EXISTS(SELECT 1 FROM "SecurityRole" r JOIN "SecurityGrant" g ON g."roleId"=r.id AND g."schoolId"=r."schoolId" WHERE r."schoolId"=u."schoolId" AND g.module='finance' AND g.read AND (r.system AND r.base='LIMITED' AND u.role='ASSISTANT' OR EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')))))),'teacherMfa',COALESCE(policy."teacherMfa",false),'hours',COALESCE(policy."absoluteHours",20),'emergency',COALESCE(policy.emergency,false))
 FROM "User" u LEFT JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" LEFT JOIN "SecurityPolicy" policy ON policy."schoolId"=u."schoolId" WHERE u.id=actor AND u.active
$$;

CREATE FUNCTION public.employee_grant_writer(sid text,batch uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT security_context_valid(sid) AND EXISTS(
 SELECT 1 FROM "User" u JOIN "SecurityGrantBatch" b ON b.id=batch AND b."schoolId"=sid
 WHERE u.id=NULLIF(current_setting('app.security_actor',true),'')::uuid AND u."schoolId"=sid AND u.active
 AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=sid AND p.active AND p."staffType" IN('OIBDO','MMIBDO'))
 AND EXISTS(SELECT 1 FROM "SecurityChange" c JOIN "User" owner ON owner.id=c."ownerId" AND owner.role='DIRECTOR' WHERE c."schoolId"=sid AND c.kind='USER_GRANTS' AND c."targetId"=batch::text AND c.state='PENDING' AND c."ownerId"<>u.id AND c."expiresAt">(now() AT TIME ZONE 'UTC')))
 AND NOT b.targets @> jsonb_build_array(jsonb_build_object('userId',u.id::text)))
$$;
REVOKE ALL ON FUNCTION employee_grant_writer(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION employee_grant_writer(text,uuid) TO maktabcrm_app;
DROP POLICY delegation_batch ON "SecurityGrantBatch";
CREATE POLICY delegation_batch_read ON "SecurityGrantBatch" FOR SELECT TO maktabcrm_app USING(security_context_valid("schoolId"));
CREATE POLICY delegation_batch_create ON "SecurityGrantBatch" FOR INSERT TO maktabcrm_app WITH CHECK(security_context_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.security_actor',true),'')::uuid AND EXISTS(SELECT 1 FROM "User" u WHERE u.id="ownerId" AND u.role='DIRECTOR'));
CREATE POLICY delegation_batch_update ON "SecurityGrantBatch" FOR UPDATE TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(employee_grant_writer("schoolId",id));
DROP POLICY delegation_grant ON "SecurityEmployeeGrant";
CREATE POLICY delegation_grant_read ON "SecurityEmployeeGrant" FOR SELECT TO maktabcrm_app USING(security_context_valid("schoolId"));
CREATE POLICY delegation_grant_create ON "SecurityEmployeeGrant" FOR INSERT TO maktabcrm_app WITH CHECK(employee_grant_writer("schoolId","batchId") AND EXISTS(SELECT 1 FROM "SecurityGrantBatch" b WHERE b.id="batchId" AND b.targets @> jsonb_build_array(jsonb_build_object('id',"staffId"::text))));
CREATE POLICY delegation_grant_update ON "SecurityEmployeeGrant" FOR UPDATE TO maktabcrm_app USING(security_context_valid("schoolId")) WITH CHECK(employee_grant_writer("schoolId","batchId") AND EXISTS(SELECT 1 FROM "SecurityGrantBatch" b WHERE b.id="batchId" AND b.targets @> jsonb_build_array(jsonb_build_object('id',"staffId"::text))));

CREATE OR REPLACE FUNCTION public.create_academic_account(actor uuid, session_id uuid, new_id uuid, login_name text, password_hash text, target_role text, profile_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE sid text; display_name text; linked uuid;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND (u."role"='DIRECTOR' OR target_role IN('PARENT','STUDENT') AND (employee_capability(actor,u."schoolId",'students','create') OR target_role='PARENT' AND employee_capability(actor,u."schoolId",'parents','create'))) AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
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

-- Explicit examination additions retain required audit and journal approval guards.
CREATE OR REPLACE FUNCTION exam_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; prefix text;
BEGIN
 entity:=CASE WHEN TG_TABLE_NAME='ExamDecision' THEN to_jsonb(NEW)->>'examId' ELSE to_jsonb(NEW)->>'id' END;
 prefix:=CASE WHEN TG_TABLE_NAME='ExamQuestion' THEN 'EXAM_QUESTION_%' WHEN TG_TABLE_NAME='ExamAttempt' THEN 'EXAM_ATTEMPT_%' ELSE 'EXAM_%' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND ((a."entityId"=entity AND a.action LIKE prefix) OR (TG_TABLE_NAME='ExamAttempt' AND a."entityId"=to_jsonb(NEW)->>'examId' AND a.action='EXAM_GRADING_OPENED' AND (u.role='DIRECTOR' OR EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE')))) AND u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE') OR u.role='TEACHER' AND (TG_TABLE_NAME IN('ExamQuestion','Exam','ExamAttempt') OR TG_TABLE_NAME='ExamDecision' AND to_jsonb(NEW)->>'kind'='REOPENED') OR TG_TABLE_NAME='ExamAttempt' AND u.role='STUDENT' OR employee_capability(u.id,NEW."schoolId",'exams',CASE WHEN a.action IN('EXAM_APPROVED','EXAM_PUBLISHED','EXAM_GRADING_OPENED') THEN 'approve' WHEN TG_OP='INSERT' THEN 'create' ELSE 'update' END))) THEN RAISE EXCEPTION 'Required exam audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION exam_journal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE exam_id uuid;
BEGIN
 SELECT "examId" INTO exam_id FROM "ExamScope" WHERE "assessmentId"=NEW."assessmentId" AND "schoolId"=NEW."schoolId";
 IF exam_id IS NOT NULL AND session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=exam_id::text AND a.action IN('EXAM_APPROVED','EXAM_CANCELLED') AND u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."staffType"='OIBDO' AND p."employmentStatus"='ACTIVE') OR employee_capability(u.id,NEW."schoolId",'exams','approve'))) THEN RAISE EXCEPTION 'Exam journal marks require approval'; END IF;
 RETURN NULL;
END $$;

-- Preview identities are frozen; an application write cannot swap recipients.
CREATE FUNCTION employee_delegation_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NEW;END IF;
 IF TG_TABLE_NAME='SecurityGrantBatch' THEN
  IF (to_jsonb(NEW)-ARRAY['status','reason','expiresAt','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','reason','expiresAt','version']) OR OLD.status='APPLIED' OR NEW.version NOT BETWEEN OLD.version AND OLD.version+1 OR OLD.status='PENDING' AND NEW.status NOT IN('PENDING','APPLIED') THEN RAISE EXCEPTION 'Delegation preview is immutable';END IF;
 ELSE
  IF NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW."staffId"<>OLD."staffId" OR NEW.module<>OLD.module OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Employee grant identity or version changed';END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION employee_delegation_identity() FROM PUBLIC;
CREATE TRIGGER employee_batch_identity BEFORE UPDATE ON "SecurityGrantBatch" FOR EACH ROW EXECUTE FUNCTION employee_delegation_identity();
CREATE TRIGGER employee_grant_identity BEFORE UPDATE ON "SecurityEmployeeGrant" FOR EACH ROW EXECUTE FUNCTION employee_delegation_identity();

-- Background delivery has no browser session. Return only current operational
-- configuration, never employee data or a fabricated session/security identity.
CREATE FUNCTION public.employee_operational_grant(actor uuid,sid text,mod text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH employee AS (
 SELECT u.id,u.role,p.id AS staff_id,CASE WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p.kind='TEACHER' THEN CASE WHEN EXISTS(SELECT 1 FROM "SchoolClass" c WHERE c."schoolId"=sid AND c."homeroomTeacherId"=p.id AND c.active) THEN 'HOMEROOM' ELSE 'TEACHER' END WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' ELSE 'LIMITED' END AS base
 FROM "User" u JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE u.id=actor AND u."schoolId"=sid AND u.active AND u.role NOT IN('DIRECTOR','PARENT','STUDENT') AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 ), active_role AS (
 SELECT r.id,r.base FROM employee e JOIN "SecurityRole" r ON r."schoolId"=sid AND (r.key=e.base OR r.base IN(e.base,'ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."schoolId"=sid AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))))
 ORDER BY CASE WHEN r.base IN('ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN -1 WHEN EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN 0 ELSE 1 END,r.id LIMIT 1
 )
 SELECT jsonb_build_object('base',coalesce((SELECT base FROM active_role),(SELECT base FROM employee)),
 'role',(SELECT to_jsonb(g)-ARRAY['id','schoolId','roleId'] FROM "SecurityGrant" g JOIN active_role r ON r.id=g."roleId" WHERE g."schoolId"=sid AND g.module=mod),
 'personal',(SELECT to_jsonb(g)-ARRAY['id','schoolId','staffId','batchId'] FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId" IN(SELECT staff_id FROM employee) AND g.module=mod AND g."revokedAt" IS NULL))
 WHERE EXISTS(SELECT 1 FROM employee) AND mod IN('students','parents','grades','attendance','points','exams','finance','staff','reports','bulletin')
$$;
REVOKE ALL ON FUNCTION employee_operational_grant(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION employee_operational_grant(uuid,text,text) TO maktabcrm_app;
