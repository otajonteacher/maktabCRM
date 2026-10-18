BEGIN;
ALTER TABLE "User" ADD COLUMN "mustChangePassword" boolean NOT NULL DEFAULT false;
ALTER TABLE "JournalPermission" ADD COLUMN "canExport" boolean NOT NULL DEFAULT false;
-- Preserve existing grants; new assistant grants default to no export.
UPDATE "JournalPermission" SET "canExport"="canRead";
ALTER TABLE "JournalPermission" ADD CHECK ("canRead" OR NOT "canExport");
GRANT INSERT ("canExport"), UPDATE ("canExport") ON "JournalPermission" TO maktabcrm_app;

CREATE FUNCTION users_admin_school(actor uuid,sess uuid) RETURNS text
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u."id"
 WHERE u."id"=actor AND u."role"='DIRECTOR' AND u."active" AND NOT u."mustChangePassword" AND s."id"=sess
 AND s."securityVersion"=u."securityVersion" AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes';
 IF sid IS NULL THEN RAISE EXCEPTION 'User administration denied'; END IF;
 RETURN sid;
END $$;
CREATE FUNCTION create_managed_account(actor uuid,sess uuid,new_id uuid,target_role text,profile_id uuid,login_name text,display_name text,password_hash text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; linked uuid; profile_name text;
BEGIN
 PERFORM "id" FROM public."User" WHERE "id"=actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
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
CREATE FUNCTION users_change_account(actor uuid,sess uuid,target uuid,expected integer,mode text,password_hash text DEFAULT NULL) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; u public."User"; next_version integer;
BEGIN
 PERFORM "id" FROM public."User" WHERE "id" IN(actor,target) ORDER BY "id" FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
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
CREATE FUNCTION users_change_own_password(actor uuid,sess uuid,expected integer,old_hash text,new_hash text) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE u public."User"; next_version integer;
BEGIN
 SELECT * INTO u FROM public."User" WHERE "id"=actor FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 IF u."id" IS NULL OR NOT u."active" OR u."securityVersion" IS DISTINCT FROM expected OR u."passwordHash" IS DISTINCT FROM old_hash OR new_hash IS NULL OR new_hash NOT LIKE '$argon2id$%'
 OR NOT EXISTS(SELECT 1 FROM public."Session" s WHERE s."id"=sess AND s."userId"=actor AND s."securityVersion"=u."securityVersion" AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes') THEN RAISE EXCEPTION 'Password change denied'; END IF;
 UPDATE public."User" SET "passwordHash"=new_hash,"mustChangePassword"=false,"securityVersion"="securityVersion"+1 WHERE "id"=actor RETURNING "securityVersion" INTO next_version;
 DELETE FROM public."Session" WHERE "userId"=actor;DELETE FROM public."Challenge" WHERE "userId"=actor;
 PERFORM set_config('app.users_target',actor::text,true),set_config('app.users_actor',actor::text,true),set_config('app.users_action','USER_PASSWORD_CHANGED',true);
 RETURN next_version;
END $$;
-- All runtime user creation / credential / version / state changes require a
-- same-transaction audit, including writes originating in SECURITY DEFINER functions.
-- session_user is deliberate: deferred trigger execution may retain the function owner.
-- No general password/role/securityVersion UPDATE privilege is granted to runtime.
CREATE FUNCTION users_required_audit() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (actor."role"='DIRECTOR' OR a."action"='USER_PASSWORD_CHANGED' AND a."actorId"=NEW."id"))
    OR (TG_OP='UPDATE' AND NOT COALESCE(sensitive,false) AND NOT NEW."active" AND actor."role"='DIRECTOR' AND a."action"='STAFF_ARCHIVED'
     AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."id"::text=a."entityId" AND p."userId"=NEW."id" AND p."schoolId"=NEW."schoolId" AND NOT p."active"))))
 THEN RAISE EXCEPTION 'Required user audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER users_security_audit AFTER INSERT OR UPDATE ON "User" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION users_required_audit();
REVOKE ALL ON FUNCTION users_admin_school(uuid,uuid),create_managed_account(uuid,uuid,uuid,text,uuid,text,text,text),users_change_account(uuid,uuid,uuid,integer,text,text),users_change_own_password(uuid,uuid,integer,text,text),users_required_audit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_managed_account(uuid,uuid,uuid,text,uuid,text,text,text),users_change_account(uuid,uuid,uuid,integer,text,text),users_change_own_password(uuid,uuid,integer,text,text) TO maktabcrm_app;
COMMIT;
