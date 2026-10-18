BEGIN;
-- Session/challenge DateTimes are UTC values. The installed Prisma pg adapter
-- binds UTC wall-clock text and reads TIMESTAMPTZ as UTC without its offset.
-- Use explicit UTC TIMESTAMP columns for this ephemeral authentication state,
-- independent of the PostgreSQL connection TimeZone. Business/audit timestamps
-- and server/database-wide timezone settings are deliberately untouched.
-- Existing sessions may have ambiguous shifted instants: expire them rather
-- than guessing an offset or extending any authentication lifetime.
DELETE FROM public."Challenge";
DELETE FROM public."Session";
ALTER TABLE public."Session"
 ALTER COLUMN "lastSeenAt" DROP DEFAULT,
 ALTER COLUMN "createdAt" DROP DEFAULT,
 ALTER COLUMN "expiresAt" TYPE timestamp(3) without time zone USING "expiresAt" AT TIME ZONE 'UTC',
 ALTER COLUMN "lastSeenAt" TYPE timestamp(3) without time zone USING "lastSeenAt" AT TIME ZONE 'UTC',
 ALTER COLUMN "createdAt" TYPE timestamp(3) without time zone USING "createdAt" AT TIME ZONE 'UTC',
 ALTER COLUMN "lastSeenAt" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
 ALTER COLUMN "createdAt" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
ALTER TABLE public."Challenge"
 ALTER COLUMN "expiresAt" TYPE timestamp(3) without time zone USING "expiresAt" AT TIME ZONE 'UTC';
-- Replace only the session clock comparisons in the existing guarded functions.
-- Their roles, profile/school/version checks, locks, ACLs and audit remain.

CREATE OR REPLACE FUNCTION import_student_batch(p_school text,p_import uuid,p_actor uuid,p_session uuid,p_rows jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes'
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
 SELECT (row->>'id')::uuid,p_school,'MAKTAB'||(first_number+ordinal-1)::text,
  row->>'lastName',row->>'firstName',row->>'middleName',(row->>'birthDate')::date,
  (row->>'gender')::public."StudentGender",(row->>'status')::public."StudentStatus",p_import
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(row,ordinal) ORDER BY ordinal;
 RETURN n;
END $$;

CREATE OR REPLACE FUNCTION create_academic_account(actor uuid, session_id uuid, new_id uuid, login_name text, password_hash text, target_role text, profile_id uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; display_name text; linked uuid;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes';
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
END $$;

CREATE OR REPLACE FUNCTION set_academic_account_state(actor uuid,session_id uuid,target_id uuid,new_state boolean)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion"
 AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes';
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Forbidden account state change'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1
 WHERE "id"=target_id AND "schoolId"=sid AND "role" IN ('TEACHER','PARENT','STUDENT','ASSISTANT') RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Academic account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id;
 DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $$;

CREATE OR REPLACE FUNCTION finance_context_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid; sess uuid; u "User"; can_write boolean; approved "FinanceApproval";
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 sess:=NULLIF(current_setting('app.finance_session',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE "id"=actor AND "schoolId"=NEW."schoolId" AND "active";
 IF u."id" IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE "id"=sess AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes') THEN RAISE EXCEPTION 'Financial permission denied'; END IF;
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

CREATE OR REPLACE FUNCTION create_finance_account(actor uuid,session_id uuid,new_id uuid,login_name text,display_name text,password_hash text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes';
 IF sid IS NULL OR password_hash NOT LIKE '$argon2id$%' OR login_name!~'^[a-zA-Z0-9_.-]{3,64}$' OR login_name<>lower(login_name) OR length(btrim(display_name)) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'Financial account creation denied'; END IF;
 INSERT INTO public."User"("id","schoolId","login","name","role","passwordHash") VALUES(new_id,sid,login_name,display_name,'ACCOUNTANT',password_hash);
 RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION set_finance_account_state(actor uuid,session_id uuid,target_id uuid,new_state boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; next_version integer;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id" WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND s."id"=session_id AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes';
 IF sid IS NULL OR actor=target_id THEN RAISE EXCEPTION 'Financial account change denied'; END IF;
 UPDATE public."User" SET "active"=new_state,"securityVersion"="securityVersion"+1 WHERE "id"=target_id AND "schoolId"=sid AND "role"='ACCOUNTANT' RETURNING "securityVersion" INTO next_version;
 IF next_version IS NULL THEN RAISE EXCEPTION 'Financial account unavailable'; END IF;
 DELETE FROM public."Session" WHERE "userId"=target_id; DELETE FROM public."Challenge" WHERE "userId"=target_id;
 RETURN next_version;
END $$;

CREATE OR REPLACE FUNCTION users_admin_school(actor uuid,sess uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND NOT u."mustChangePassword" AND s."id"=sess
 AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes';
 IF sid IS NULL THEN RAISE EXCEPTION 'User administration denied'; END IF;
 RETURN sid;
END $$;

CREATE OR REPLACE FUNCTION users_change_own_password(actor uuid,sess uuid,expected integer,old_hash text,new_hash text) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE u public."User"; next_version integer;
BEGIN
 SELECT * INTO u FROM public."User" WHERE "id"=actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 IF u."id" IS NULL OR NOT u."active" OR u."securityVersion" IS DISTINCT FROM expected OR u."passwordHash" IS DISTINCT FROM old_hash OR new_hash IS NULL OR new_hash NOT LIKE '$argon2id$%'
 OR NOT EXISTS(SELECT 1 FROM public."Session" s WHERE s."id"=sess AND s."userId"=actor AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes') THEN RAISE EXCEPTION 'Password change denied'; END IF;
 UPDATE public."User" SET "passwordHash"=new_hash,"mustChangePassword"=false,"securityVersion"="securityVersion"+1 WHERE "id"=actor RETURNING "securityVersion" INTO next_version;
 DELETE FROM public."Session" WHERE "userId"=actor;DELETE FROM public."Challenge" WHERE "userId"=actor;
 PERFORM set_config('app.users_target',actor::text,true),set_config('app.users_actor',actor::text,true),set_config('app.users_action','USER_PASSWORD_CHANGED',true);
 RETURN next_version;
END $$;

COMMIT;
