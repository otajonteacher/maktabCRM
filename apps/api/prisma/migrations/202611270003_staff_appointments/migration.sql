BEGIN;

ALTER TABLE "StaffProfile" DROP CONSTRAINT "StaffProfile_directory_fields";
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_directory_fields"
 CHECK ("staffType" IN ('TEACHER','HOMEROOM','MMIBDO','OIBDO','ACCOUNTANT','CASHIER','RECEPTION','ADMIN','AUDITOR','LIMITED','OTHER')
 AND "employmentStatus" IN ('ACTIVE','ON_LEAVE','PROBATION','LEFT'));

CREATE INDEX "SchoolClass_active_homeroom_lookup" ON "SchoolClass" ("schoolId","homeroomTeacherId")
 WHERE active AND "homeroomTeacherId" IS NOT NULL;

-- Require a director’s transaction audit when a new privileged HR type is written.
CREATE FUNCTION public.staff_appointment_required_audit() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 IF NEW."staffType" NOT IN('HOMEROOM','ADMIN','AUDITOR','RECEPTION') THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NEW."staffType"=OLD."staffType" THEN RETURN NULL; END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId"
  WHERE a."entityId"=NEW.id::text AND a.action='STAFF_CREATED'
   AND public.finance_audit_current(a.xmin) AND char_length(a.reason)>=5
   AND a."after"->>'staffType'=NEW."staffType"
   AND u."schoolId"=NEW."schoolId" AND u.role='DIRECTOR' AND u.active
 ) THEN RAISE EXCEPTION 'Director staff appointment audit required' USING ERRCODE='42501'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.staff_appointment_required_audit() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER staff_appointment_required_audit AFTER INSERT OR UPDATE OF "staffType" ON "StaffProfile"
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.staff_appointment_required_audit();

CREATE OR REPLACE FUNCTION public.employee_operational_grant(actor uuid,sid text,mod text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH employee AS (
 SELECT u.id,u.role,p.id AS staff_id,CASE WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p.kind='TEACHER' THEN CASE WHEN EXISTS(SELECT 1 FROM "SchoolClass" c WHERE c."schoolId"=sid AND c."homeroomTeacherId"=p.id AND c.active) THEN 'HOMEROOM' ELSE 'TEACHER' END WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' ELSE 'LIMITED' END AS base
 FROM "User" u JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE u.id=actor AND u."schoolId"=sid AND u.active AND u.role NOT IN('DIRECTOR','PARENT','STUDENT') AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 ), active_role AS (
 SELECT r.id,r.base,r.system FROM employee e JOIN "SecurityRole" r ON r."schoolId"=sid AND (r.key=e.base OR r.base IN(e.base,'ADMIN','AUDITOR','RECEPTION') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."schoolId"=sid AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))))
 ORDER BY CASE WHEN r.base IN('ADMIN','AUDITOR','RECEPTION') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN -1 WHEN EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN 0 ELSE 1 END,r.id LIMIT 1
 )
 SELECT jsonb_build_object('base',coalesce((SELECT base FROM active_role),(SELECT base FROM employee)),
 'custom',coalesce((SELECT NOT system FROM active_role),false),
 'role',(SELECT to_jsonb(g)-ARRAY['id','schoolId','roleId'] FROM "SecurityGrant" g JOIN active_role r ON r.id=g."roleId" WHERE g."schoolId"=sid AND g.module=mod),
 'personal',(SELECT to_jsonb(g)-ARRAY['id','schoolId','staffId','batchId'] FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId" IN(SELECT staff_id FROM employee) AND g.module=mod AND g."revokedAt" IS NULL))
 WHERE EXISTS(SELECT 1 FROM employee) AND mod IN('students','parents','grades','attendance','points','exams','finance','staff','reports','bulletin')
$$;

CREATE OR REPLACE FUNCTION public.security_login_profile(actor uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object('role',COALESCE((SELECT r.base FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.base IN('ADMIN','AUDITOR','RECEPTION') ORDER BY a."from" DESC LIMIT 1),CASE WHEN u.role='DIRECTOR' THEN 'DIRECTOR' WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' WHEN p."staffType"='LIMITED' AND u.role='ASSISTANT' THEN 'LIMITED' WHEN u.role='TEACHER' THEN CASE WHEN EXISTS(SELECT 1 FROM "SchoolClass" c WHERE c."schoolId"=u."schoolId" AND c."homeroomTeacherId"=p.id AND c.active) THEN 'HOMEROOM' ELSE 'TEACHER' END ELSE u.role::text END),'mfa',employee_capability(u.id,u."schoolId",'finance','read') OR EXISTS(SELECT 1 FROM "SecurityAssignment" a JOIN "SecurityRole" r ON r.id=a."roleId" AND r."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')) AND r.mfa) OR (u.role NOT IN('PARENT','STUDENT') AND EXISTS(SELECT 1 FROM "SecurityRole" r JOIN "SecurityGrant" g ON g."roleId"=r.id AND g."schoolId"=r."schoolId" WHERE r."schoolId"=u."schoolId" AND g.module='finance' AND g.read AND (r.system AND r.base='LIMITED' AND u.role='ASSISTANT' OR EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a."until" IS NULL OR a."until">(now() AT TIME ZONE 'UTC')))))),'teacherMfa',COALESCE(policy."teacherMfa",false),'hours',COALESCE(policy."absoluteHours",20),'emergency',COALESCE(policy.emergency,false))
 FROM "User" u LEFT JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" LEFT JOIN "SecurityPolicy" policy ON policy."schoolId"=u."schoolId" WHERE u.id=actor AND u.active
$$;

CREATE OR REPLACE FUNCTION public.technical_admin_account_target(actor uuid,sid text,target uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(
   SELECT 1 FROM "User" u
   LEFT JOIN "StaffProfile" p ON p."schoolId"=u."schoolId" AND p."userId"=u.id
   WHERE u.id=target AND u.id<>actor AND u."schoolId"=sid
   AND (u.role IN('PARENT','STUDENT') OR
        u.role IN('TEACHER','ASSISTANT') AND p.id IS NOT NULL
        AND p."staffType" NOT IN('DIRECTOR','OIBDO','MMIBDO','ACCOUNTANT','CASHIER','ADMIN','AUDITOR','RECEPTION','HOMEROOM'))
   AND NOT EXISTS(
     SELECT 1 FROM "SecurityAssignment" a
     WHERE a."schoolId"=sid AND a."userId"=target AND a."revokedAt" IS NULL
     AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC')))
   AND NOT EXISTS(SELECT 1 FROM "FinancePermission" f WHERE f."userId"=u.id AND f."canRead")
   AND NOT EXISTS(SELECT 1 FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId"=p.id
     AND g.module='finance' AND g.read AND g."revokedAt" IS NULL)
 )
$$;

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
 IF delegated AND (p."staffType" IN('DIRECTOR','OIBDO','MMIBDO','ACCOUNTANT','CASHIER','ADMIN','AUDITOR','RECEPTION','HOMEROOM') OR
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

COMMIT;
