BEGIN;

-- Resolve the active assigned role and the account session in the database.
CREATE FUNCTION public.technical_admin_session(actor uuid, sess uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT u."schoolId" FROM "User" u
 JOIN "Session" s ON s.id=sess AND s."userId"=u.id
 JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId"
 WHERE u.id=actor AND u.role='ASSISTANT' AND u.active AND NOT u."mustChangePassword"
 AND u."totpEncrypted" IS NOT NULL AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION')
 AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date
 AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 AND s."securityVersion"=u."securityVersion" AND s."expiresAt">now() AT TIME ZONE 'UTC'
 AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-security_idle_interval(u.id,false)
 AND security_login_profile(u.id)->>'role'='ADMIN'
$$;
REVOKE ALL ON FUNCTION public.technical_admin_session(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.technical_admin_session(uuid,uuid) TO maktabcrm_app;

CREATE FUNCTION public.technical_admin_account_target(actor uuid,sid text,target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(
   SELECT 1 FROM "User" u
   LEFT JOIN "StaffProfile" p ON p."schoolId"=u."schoolId" AND p."userId"=u.id
   WHERE u.id=target AND u.id<>actor AND u."schoolId"=sid
   AND (u.role IN('PARENT','STUDENT') OR
        u.role IN('TEACHER','ASSISTANT') AND p.id IS NOT NULL
        AND p."staffType" NOT IN('DIRECTOR','OIBDO','MMIBDO','ACCOUNTANT','CASHIER'))
   AND NOT EXISTS(
     SELECT 1 FROM "SecurityAssignment" a
     WHERE a."schoolId"=sid AND a."userId"=target AND a."revokedAt" IS NULL
     AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC')))
   AND NOT EXISTS(SELECT 1 FROM "FinancePermission" f WHERE f."userId"=u.id AND f."canRead")
   AND NOT EXISTS(SELECT 1 FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId"=p.id
     AND g.module='finance' AND g.read AND g."revokedAt" IS NULL)
 )
$$;
REVOKE ALL ON FUNCTION public.technical_admin_account_target(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.technical_admin_account_target(uuid,text,uuid) TO maktabcrm_app;



CREATE OR REPLACE FUNCTION public.employee_capability(actor uuid,sid text,mod text,act text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH state AS (SELECT employee_operational_grant(actor,sid,mod) AS g)
 SELECT coalesce(act IN('read','create','update','archive','approve','export')
 AND NOT (coalesce(g->'personal'->'deniedActions','[]'::jsonb) ?| ARRAY['read',act])
 AND CASE WHEN g->>'base'='ADMIN' THEN
  (mod IN('students','parents','points','exams','staff','bulletin') AND act IN('read','create','update')
   OR mod IN('grades','attendance','reports') AND act='read')
 ELSE (
  ((g->'personal'->>'read')::boolean AND g->'personal'->>'scope' IN('ALL','FINANCE') AND (g->'personal'->>act)::boolean)
  OR ((g->'role'->>'operationalDelegation')::boolean AND (g->'role'->>'read')::boolean AND g->'role'->>'scope' IN('ALL','FINANCE') AND (g->'role'->>act)::boolean)
 ) END,false) FROM state
$$;

CREATE OR REPLACE FUNCTION users_change_account(actor uuid,sess uuid,target uuid,expected integer,mode text,password_hash text DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; u public."User"; next_version integer;
BEGIN
 PERFORM "id" FROM public."User" WHERE "id" IN(actor,target) ORDER BY "id" FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 sid=public.technical_admin_session(actor,sess);
 IF sid IS NULL THEN
  sid=public.users_admin_school(actor,sess);
 ELSIF mode IS NULL OR mode NOT IN('BLOCK','UNBLOCK','RESET_PASSWORD','REVOKE_ALL')
    OR NOT public.technical_admin_account_target(actor,sid,target) THEN
  RAISE EXCEPTION 'Account administration denied' USING ERRCODE='42501';
 END IF;
 PERFORM "id" FROM public."School" WHERE "id"=sid FOR UPDATE;
 SELECT * INTO u FROM public."User" WHERE "id"=target AND "schoolId"=sid;
 IF u."id" IS NULL OR u."securityVersion" IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Account stale'; END IF;
 IF mode NOT IN('BLOCK','UNBLOCK','RESET_PASSWORD','RESET_MFA','REVOKE_ALL') OR mode IS NULL THEN RAISE EXCEPTION 'Invalid operation'; END IF;
 IF u."role"='DIRECTOR' AND (mode<>'REVOKE_ALL' OR actor<>target) THEN RAISE EXCEPTION 'Director account protected'; END IF;
 IF mode<>'REVOKE_ALL' AND actor=target THEN RAISE EXCEPTION 'Self modification denied'; END IF;
 IF mode='BLOCK' AND NOT u."active" OR mode='UNBLOCK' AND u."active" THEN RAISE EXCEPTION 'Account stale'; END IF;
 IF mode='UNBLOCK' AND (
  u."role" IN('TEACHER','ASSISTANT') AND NOT EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."schoolId"=sid AND p."userId"=target AND p."active") OR
  u."role"='PARENT' AND NOT EXISTS(SELECT 1 FROM public."Guardian" p WHERE p."schoolId"=sid AND p."userId"=target AND p."active")
 ) THEN RAISE EXCEPTION 'Profile inactive'; END IF;
 IF mode='RESET_PASSWORD' AND (password_hash IS NULL OR password_hash NOT LIKE '$argon2id$%') THEN RAISE EXCEPTION 'Invalid password'; END IF;
 UPDATE public."User" SET "securityVersion"="securityVersion"+1,
  "active"=CASE mode WHEN 'BLOCK' THEN false WHEN 'UNBLOCK' THEN true ELSE "active" END,
  "passwordHash"=CASE WHEN mode='RESET_PASSWORD' THEN password_hash ELSE "passwordHash" END,
  "mustChangePassword"=CASE WHEN mode='RESET_PASSWORD' THEN true ELSE "mustChangePassword" END,
  "totpEncrypted"=CASE WHEN mode='RESET_MFA' THEN NULL ELSE "totpEncrypted" END,
  "totpCounter"=CASE WHEN mode='RESET_MFA' THEN NULL ELSE "totpCounter" END
 WHERE "id"=target RETURNING "securityVersion" INTO next_version;
 DELETE FROM public."Session" WHERE "userId"=target;
 DELETE FROM public."Challenge" WHERE "userId"=target;
 IF mode='RESET_MFA' THEN DELETE FROM public."RecoveryCode" WHERE "userId"=target; END IF;
 UPDATE public."JournalGrant" SET "revokedAt"=clock_timestamp() WHERE "schoolId"=sid AND "userId"=target AND "revokedAt" IS NULL;
 PERFORM set_config('app.users_target',target::text,true),set_config('app.users_actor',actor::text,true),set_config('app.users_action','USER_SECURITY_CHANGED',true);
 RETURN next_version;
END $$;

CREATE OR REPLACE FUNCTION create_managed_account(actor uuid,sess uuid,new_id uuid,target_role text,profile_id uuid,login_name text,display_name text,password_hash text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; linked uuid; profile_name text;
BEGIN
 PERFORM "id" FROM public."User" WHERE "id"=actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 sid=public.technical_admin_session(actor,sess);
 IF sid IS NULL THEN
  sid=public.users_admin_school(actor,sess);
 ELSIF target_role IS NULL OR target_role NOT IN('STUDENT','PARENT') THEN
  RAISE EXCEPTION 'Account creation denied' USING ERRCODE='42501';
 ELSIF target_role='PARENT' AND NOT EXISTS(
  SELECT 1 FROM public."StudentGuardian" g
  JOIN public."Student" s ON s.id=g."studentId" AND s."schoolId"=g."schoolId"
  WHERE g."guardianId"=profile_id AND g."schoolId"=sid AND g."cabinetAccess"
  AND g."validFrom"<=clock_timestamp() AND (g."validTo" IS NULL OR g."validTo">clock_timestamp())
  AND s.status IN('ACTIVE','PROBATION')
 ) THEN
  RAISE EXCEPTION 'Guardian cabinet access denied' USING ERRCODE='42501';
 END IF;
 PERFORM "id" FROM public."School" WHERE "id"=sid FOR UPDATE;
 IF login_name IS NULL OR login_name!~'^[a-z0-9_.-]{3,64}$' OR password_hash IS NULL OR password_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'Invalid account'; END IF;
 IF target_role IN('TEACHER','PARENT','STUDENT') THEN
  PERFORM public.create_academic_account(actor,sess,new_id,login_name,password_hash,target_role,profile_id);
 ELSIF target_role='ACCOUNTANT' THEN
  IF profile_id IS NOT NULL THEN RAISE EXCEPTION 'Unexpected profile'; END IF;
  PERFORM public.create_finance_account(actor,sess,new_id,login_name,display_name,password_hash);
 ELSIF target_role='ASSISTANT' THEN
  SELECT "userId",concat_ws(' ',"lastName","firstName",NULLIF("middleName",'')) INTO linked,profile_name
  FROM public."StaffProfile" WHERE "id"=profile_id AND "schoolId"=sid AND "active" AND "kind"='STAFF' FOR UPDATE;
  IF profile_name IS NULL OR linked IS NOT NULL THEN RAISE EXCEPTION 'Profile unavailable'; END IF;
  INSERT INTO public."User"("id","schoolId","login","name","role","passwordHash") VALUES(new_id,sid,login_name,profile_name,'ASSISTANT',password_hash);
  UPDATE public."StaffProfile" SET "userId"=new_id WHERE "id"=profile_id AND "schoolId"=sid;
 ELSE RAISE EXCEPTION 'Role creation denied'; END IF;
 UPDATE public."User" SET "mustChangePassword"=true WHERE "id"=new_id AND "schoolId"=sid;
 PERFORM set_config('app.users_target',new_id::text,true),set_config('app.users_actor',actor::text,true),set_config('app.users_action','USER_CREATED',true);
 RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION staff_create_cabinet(actor uuid,sess uuid,new_id uuid,profile_id uuid,login_name text,password_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;p public."StaffProfile";target_role text; delegated boolean;
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.technical_admin_session(actor,sess);delegated=sid IS NOT NULL;
 IF NOT delegated THEN sid=public.staff_office_school(actor,sess,true); END IF;
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO p FROM public."StaffProfile" WHERE id=profile_id AND "schoolId"=sid FOR UPDATE;
 IF p.id IS NULL OR NOT p.active OR p."employmentStatus"='LEFT' OR p."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR p."userId" IS NOT NULL OR password_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'Staff unavailable';END IF;
 IF delegated AND (p."staffType" IN('DIRECTOR','OIBDO','MMIBDO','ACCOUNTANT','CASHIER') OR
  p."employmentStatus" NOT IN('ACTIVE','PROBATION') OR (p."endDate" IS NOT NULL AND p."endDate"<(now() AT TIME ZONE 'Asia/Tashkent')::date))
 THEN RAISE EXCEPTION 'Protected staff profile' USING ERRCODE='42501'; END IF;
 target_role=CASE WHEN p.kind='TEACHER' THEN 'TEACHER' WHEN p."staffType"='ACCOUNTANT' THEN 'ACCOUNTANT' ELSE 'ASSISTANT' END;
 IF EXISTS(SELECT 1 FROM public."User" WHERE id=actor AND role='DIRECTOR') THEN
  PERFORM set_config('app.finance_actor',actor::text,true),set_config('app.finance_session',sess::text,true);
  PERFORM public.create_managed_account(actor,sess,new_id,target_role,CASE WHEN target_role='ACCOUNTANT' THEN NULL ELSE profile_id END,login_name,concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')),password_hash);
  IF target_role='ACCOUNTANT' THEN UPDATE public."StaffProfile" SET "userId"=new_id WHERE id=profile_id;END IF;
 ELSE
  INSERT INTO public."User"(id,"schoolId",login,name,role,"passwordHash","mustChangePassword") VALUES(new_id,sid,login_name,concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')),target_role::public."Role",password_hash,true);
  UPDATE public."StaffProfile" SET "userId"=new_id WHERE id=profile_id;
  IF p."staffType" IN('OIBDO','MMIBDO') THEN INSERT INTO public."JournalPermission"("userId","schoolId","canRead","canCorrect","canExport") VALUES(new_id,sid,true,true,true);END IF;
  IF p."staffType"='CASHIER' THEN INSERT INTO public."FinancePermission"("userId","schoolId","canRead","canWrite","canExport") VALUES(new_id,sid,true,true,false);END IF;
 END IF;
 RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION staff_hub_audit_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb; entity text;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 row_data=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF TG_TABLE_NAME='StaffCredentialPackage' AND TG_OP='DELETE' AND (row_data->>'expiresAt')::timestamptz<=clock_timestamp() THEN RETURN NULL; END IF;
 entity=CASE WHEN TG_TABLE_NAME='StaffProfileDetails' THEN row_data->>'staffId' WHEN TG_TABLE_NAME='StaffOrganisation' THEN row_data->>'schoolId' ELSE row_data->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action LIKE 'STAFF_%' AND u.active AND (u.role='DIRECTOR' OR
  TG_TABLE_NAME IN('StaffProfileDetails','StaffCredentialPackage') AND
  a.action IN('STAFF_CABINET_CREATED','STAFF_LOGIN_CARDS_CREATED','STAFF_PACKAGE_CREATED','STAFF_CREATED','STAFF_UPDATED') AND
  public.security_login_profile(u.id)->>'role'='ADMIN' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" sp JOIN public."StaffProfile" p ON p."userId"=sp."userId" AND p."schoolId"=sp."schoolId" WHERE sp."userId"=u.id AND sp."canRead" AND sp."canManage" AND p.active AND p."employmentStatus"<>'LEFT')) AND u."schoolId"=row_data->>'schoolId') THEN RAISE EXCEPTION 'Staff audit required'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION users_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE sensitive boolean; allowed text[];
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 IF TG_OP='INSERT' THEN
  allowed=ARRAY['USER_CREATED','ACADEMIC_ACCOUNT_CREATED','FINANCE_ACCOUNT_CREATED'];
 ELSE
  sensitive=NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" OR NEW."mustChangePassword" IS DISTINCT FROM OLD."mustChangePassword";
  IF NOT sensitive AND NEW."securityVersion"=OLD."securityVersion" AND NEW."active"=OLD."active" THEN RETURN NULL; END IF;
  allowed=CASE WHEN sensitive THEN ARRAY['USER_CREATED','USER_PASSWORD_CHANGED','USER_SECURITY_CHANGED'] ELSE ARRAY['USER_SECURITY_CHANGED','ACADEMIC_ACCOUNT_STATE_CHANGED','FINANCE_ACCOUNT_STATE_CHANGED'] END;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" actor ON actor."id"=a."actorId" AND actor."schoolId"=NEW."schoolId" AND actor."active"
  WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint
   AND ((a."entityId"=NEW."id"::text AND a."action"=ANY(allowed) AND
    (actor."role"='DIRECTOR'
    OR actor.role='ASSISTANT' AND security_login_profile(actor.id)->>'role'='ADMIN'
       AND a.action IN('USER_CREATED','USER_SECURITY_CHANGED')
       AND technical_admin_account_target(actor.id,NEW."schoolId",NEW.id)
    OR actor.role='ASSISTANT' AND NEW.role<>'DIRECTOR' AND a.action IN('USER_CREATED','USER_SECURITY_CHANGED') AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" sp JOIN public."StaffProfile" hp ON hp."userId"=sp."userId" WHERE sp."userId"=actor.id AND sp."schoolId"=NEW."schoolId" AND sp."canRead" AND sp."canManage" AND hp.active) AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."userId"=NEW.id AND p."schoolId"=NEW."schoolId") OR a."action"='USER_PASSWORD_CHANGED' AND a."actorId"=NEW."id"))
    OR (TG_OP='UPDATE' AND NOT COALESCE(sensitive,false) AND NOT NEW."active" AND actor."role"='DIRECTOR' AND a."action"='STAFF_ARCHIVED'
     AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."id"::text=a."entityId" AND p."userId"=NEW."id" AND p."schoolId"=NEW."schoolId" AND NOT p."active"))))
 THEN RAISE EXCEPTION 'Required user audit missing'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION timetable_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text:=CASE WHEN TG_TABLE_NAME='TimetablePolicy' THEN to_jsonb(NEW)->>'academicYearId' WHEN TG_TABLE_NAME='ClassTeachingPlan' THEN COALESCE(to_jsonb(NEW)->>'schemeId',to_jsonb(NEW)->>'id') ELSE to_jsonb(NEW)->>'id' END;
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action IN('TIMETABLE_SAVED','TIMETABLE_RESET','TIMETABLE_PUBLISHED','TIMETABLE_POLICY','TIMETABLE_HOURS') AND u."schoolId"=NEW."schoolId" AND u.active AND (u.role='DIRECTOR' OR
  TG_TABLE_NAME='TimetableDraft' AND a.action IN('TIMETABLE_SAVED','TIMETABLE_RESET')
  AND employee_capability(u.id,u."schoolId",'students','update') AND security_login_profile(u.id)->>'role'='ADMIN'
  OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active AND p."employmentStatus"='ACTIVE' AND p."staffType" IN('OIBDO','MMIBDO') AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) THEN RAISE EXCEPTION 'Timetable audit required'; END IF; RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.student_guardian_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM id FROM "Student" WHERE id=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
  IF (SELECT count(*) FROM "StudentGuardian" WHERE "studentId"=NEW."studentId" AND "validTo" IS NULL)>=2 THEN RAISE EXCEPTION 'Two contacts maximum'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "Guardian" WHERE id=NEW."guardianId" AND "schoolId"=NEW."schoolId" AND active AND "deletedAt" IS NULL AND "mergedIntoId" IS NULL) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."confirmedById" AND "schoolId"=NEW."schoolId" AND active AND (role='DIRECTOR' OR role='ASSISTANT'
   AND NOT NEW."cabinetAccess" AND NOT NEW."financialAccess" AND NOT NEW."contractOwner" AND NOT NEW.notifications
   AND public.technical_admin_session(id,NULLIF(current_setting('app.technical_admin_session',true),'')::uuid)=NEW."schoolId")) THEN RAISE EXCEPTION 'Director confirmed active guardian required'; END IF;
 ELSE
  IF OLD."validTo" IS NOT NULL OR NEW."validTo" IS NULL OR (to_jsonb(NEW)-'validTo')<>(to_jsonb(OLD)-'validTo') THEN RAISE EXCEPTION 'Guardian link immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION kpi_studio_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d jsonb;cid uuid;aid uuid;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL;END IF;d=to_jsonb(NEW);cid=NULLIF(d->>'cycleId','')::uuid;
 IF TG_TABLE_NAME='KpiFinal' AND TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM "KpiCycle" c WHERE c.id=cid AND c."schoolId"=d->>'schoolId' AND c.stage='CLOSED' AND c.revision=(d->>'revision')::int) THEN RAISE EXCEPTION 'KPI final requires closed revision';END IF;
 IF TG_TABLE_NAME='KpiRating' THEN SELECT "cycleId","evaluatorId" INTO cid,aid FROM "KpiAssignment" WHERE id=NEW."assignmentId" AND "schoolId"=NEW."schoolId";END IF;
 IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a LEFT JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND (a."entityId"=d->>'id' OR a."entityId"=cid::text AND (TG_TABLE_NAME IN('KpiParticipant','KpiAssignment') AND a.action IN('KPI_STUDIO_CYCLE_CREATED','KPI_STUDIO_ASSIGNED') OR TG_TABLE_NAME='KpiFinal' AND a.action='KPI_STUDIO_CLOSED')) AND a.action LIKE 'KPI_STUDIO_%' AND (
  u.active AND u."schoolId"=d->>'schoolId' AND (
   u.role='DIRECTOR' OR
   u.role='ASSISTANT' AND security_login_profile(u.id)->>'role'='ADMIN' AND (
    TG_TABLE_NAME='KpiTemplateVersion' AND d->>'status'='DRAFT' AND a.action IN('KPI_STUDIO_TEMPLATE_CREATED','KPI_STUDIO_TEMPLATE_SAVED') OR
    TG_TABLE_NAME='KpiCycle' AND d->>'stage'<>'CLOSED' AND a.action IN('KPI_STUDIO_CYCLE_CREATED','KPI_STUDIO_STAGE_CHANGED','KPI_STUDIO_REFRESH_REQUESTED') OR
    TG_TABLE_NAME IN('KpiParticipant','KpiAssignment') AND a.action IN('KPI_STUDIO_CYCLE_CREATED','KPI_STUDIO_ASSIGNED') OR
    TG_TABLE_NAME='KpiRating' AND u.id=aid AND a.action='KPI_STUDIO_RATING_SAVED'
   ) OR
   TG_TABLE_NAME='KpiRating' AND u.id=aid AND EXISTS(SELECT 1 FROM "CommunityPermission" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p."canKpiRead" AND p."canKpiWrite") OR
   TG_TABLE_NAME IN('KpiCycle','KpiResolution','KpiFinal','KpiParticipant','KpiReminder') AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "CommunityPermission" p JOIN "KpiCycle" c ON c.id=COALESCE(cid,NULLIF(d->>'id','')::uuid) AND c."schoolId"=p."schoolId" WHERE p."userId"=u.id AND p."canKpiRead" AND p."canKpiWrite" AND u.id=ANY(c."approverIds")) OR
   TG_TABLE_NAME='KpiReminder' AND u.id=(d->>'userId')::uuid AND TG_OP='UPDATE' OR
   TG_TABLE_NAME='KpiAppeal' AND TG_OP='INSERT' AND u.id=(d->>'authorId')::uuid AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p.id=(d->>'staffId')::uuid AND p."schoolId"=u."schoolId" AND p."userId"=u.id AND p.active) OR
   TG_TABLE_NAME='KpiPayrollAdvice' AND u.role='ACCOUNTANT' AND TG_OP='UPDATE'
  ) OR a."actorId" IS NULL AND a."actorRole"='SYSTEM' AND TG_TABLE_NAME IN('KpiParticipant','KpiCycle','KpiReminder')
 )) THEN RAISE EXCEPTION 'KPI audit required';END IF;RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.class_group_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE scheme_id uuid;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='GroupScheme' THEN
  IF NOT NEW."workspaceManaged" THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND NEW."workspaceManaged"=OLD."workspaceManaged" THEN RETURN NULL; END IF;
  scheme_id=NEW.id;
 ELSE
  SELECT id INTO scheme_id FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "workspaceManaged";
  IF scheme_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND (NEW.code,NEW.name,NEW.level,NEW.capacity,NEW.active,NEW."deletedAt",NEW."roomId") IS NOT DISTINCT FROM(OLD.code,OLD.name,OLD.level,OLD.capacity,OLD.active,OLD."deletedAt",OLD."roomId") THEN RETURN NULL; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR
  security_login_profile(u.id)->>'role'='ADMIN' AND employee_capability(u.id,u."schoolId",'students','update') OR (a.action='GROUP_DIRECTORY_CHANGED' AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) AND u.active AND a."entityId" IN(scheme_id::text,NEW.id::text) AND a.action IN('GROUP_DIRECTORY_CHANGED','CLASS_GROUP_CREATED','CLASS_GROUP_CHANGED','CLASS_GROUP_REBALANCED','CLASS_GROUP_ADDED','CLASS_GROUP_MOVED','CLASS_GROUP_ADOPTED','TEACHING_GROUP_CREATED','TEACHING_GROUP_UPDATED','TEACHING_GROUP_DELETED','GROUP_TEACHER_CHANGED')) THEN RAISE EXCEPTION 'Class group audit required'; END IF;
 RETURN NULL;
END $$;

COMMIT;
