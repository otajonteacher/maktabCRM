BEGIN;
ALTER TABLE "StaffProfileDetails" ADD COLUMN "birthdayHidden" boolean NOT NULL DEFAULT false;
CREATE TABLE "StaffAccountSecurity"("userId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"temporaryIssuedAt" timestamptz(3),"temporaryExpiresAt" timestamptz(3),"passwordChangedAt" timestamptz(3),"lastLoginAt" timestamptz(3),"failedStreak" integer NOT NULL DEFAULT 0,"lockedUntil" timestamptz(3),"employmentBlocked" boolean NOT NULL DEFAULT false,FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"),CHECK("failedStreak" BETWEEN 0 AND 5));
CREATE INDEX ON "StaffAccountSecurity"("schoolId","temporaryExpiresAt");
CREATE TABLE "StaffBirthdayPolicy"("schoolId" text PRIMARY KEY REFERENCES "School"(id),enabled boolean NOT NULL DEFAULT false,channel text NOT NULL DEFAULT 'SMS',minute integer NOT NULL DEFAULT 480,scope text NOT NULL DEFAULT 'ALL',"staffTypes" jsonb NOT NULL DEFAULT '[]',template text NOT NULL,"jubileeEnabled" boolean NOT NULL DEFAULT true,"jubileeTemplate" text NOT NULL,"skipHidden" boolean NOT NULL DEFAULT true,"retirementEnabled" boolean NOT NULL DEFAULT false,"retirementAge" integer,"blockOnLeave" boolean NOT NULL DEFAULT false,"passwordReminder" boolean NOT NULL DEFAULT true,"createdById" uuid,version integer NOT NULL DEFAULT 0,
 FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId"),CHECK(channel IN('SMS','TELEGRAM','BOTH') AND scope IN('ALL','TEACHERS','TYPES') AND minute BETWEEN 0 AND 1439 AND (NOT "retirementEnabled" OR "retirementAge" IS NOT NULL AND "retirementAge" BETWEEN 18 AND 100) AND "skipHidden"));
CREATE TABLE "StaffNotification"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"batchId" uuid NOT NULL,"staffId" uuid NOT NULL,"ownerId" uuid NOT NULL,"ownerVersion" integer NOT NULL,"requestKey" text NOT NULL,kind text NOT NULL,channel text NOT NULL,"contentEncrypted" text NOT NULL,"scheduledAt" timestamptz(3) NOT NULL,state text NOT NULL DEFAULT 'PENDING',"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"finishedAt" timestamptz(3),"policyVersion" integer,
 FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"),UNIQUE("schoolId","requestKey","staffId",channel),CHECK(channel IN('SMS','TELEGRAM') AND kind IN('BIRTHDAY','BIRTHDAY_AUTO','PASSWORD_REMINDER') AND state IN('PENDING','SENDING','ACCEPTED','FAILED','UNKNOWN','NO_PHONE','NO_TELEGRAM','SKIPPED','NO_BUDGET','PROVIDER_OFFLINE','CANCELLED')));
CREATE INDEX ON "StaffNotification"(state,"scheduledAt");CREATE INDEX ON "StaffNotification"("schoolId","staffId","createdAt");
CREATE TABLE "StaffTelegramInvite"("tokenHash" text PRIMARY KEY,"schoolId" text NOT NULL,"staffId" uuid NOT NULL,"userId" uuid NOT NULL,"expiresAt" timestamptz(3) NOT NULL,"consumedAt" timestamptz(3),FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE INDEX ON "StaffTelegramInvite"("expiresAt");
CREATE TABLE "StaffBotCursor"(id text PRIMARY KEY,"offset" bigint NOT NULL DEFAULT 0);
GRANT SELECT ON "StaffAccountSecurity" TO maktabcrm_app;
GRANT SELECT,INSERT,UPDATE ON "StaffBirthdayPolicy","StaffNotification","StaffTelegramInvite","StaffBotCursor" TO maktabcrm_app;
GRANT DELETE ON "StaffTelegramInvite" TO maktabcrm_app;
-- Runtime has no direct credential/security metadata write privilege.
CREATE FUNCTION staff_track_credentials() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.role NOT IN('TEACHER','ASSISTANT','ACCOUNTANT') THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  INSERT INTO public."StaffAccountSecurity"("userId","schoolId","temporaryIssuedAt","temporaryExpiresAt","passwordChangedAt") VALUES(NEW.id,NEW."schoolId",CASE WHEN NEW."mustChangePassword" THEN clock_timestamp() END,CASE WHEN NEW."mustChangePassword" THEN clock_timestamp()+interval '7 days' END,CASE WHEN NOT NEW."mustChangePassword" THEN clock_timestamp() END) ON CONFLICT DO NOTHING;
 ELSIF NEW."passwordHash" IS DISTINCT FROM OLD."passwordHash" OR NEW."mustChangePassword" IS DISTINCT FROM OLD."mustChangePassword" THEN
  INSERT INTO public."StaffAccountSecurity"("userId","schoolId","temporaryIssuedAt","temporaryExpiresAt","passwordChangedAt") VALUES(NEW.id,NEW."schoolId",CASE WHEN NEW."mustChangePassword" THEN clock_timestamp() END,CASE WHEN NEW."mustChangePassword" THEN clock_timestamp()+interval '7 days' END,CASE WHEN NOT NEW."mustChangePassword" THEN clock_timestamp() END)
  ON CONFLICT("userId") DO UPDATE SET "temporaryIssuedAt"=CASE WHEN NEW."mustChangePassword" THEN clock_timestamp() ELSE "StaffAccountSecurity"."temporaryIssuedAt" END,"temporaryExpiresAt"=CASE WHEN NEW."mustChangePassword" THEN clock_timestamp()+interval '7 days' END,"passwordChangedAt"=CASE WHEN NOT NEW."mustChangePassword" THEN clock_timestamp() ELSE "StaffAccountSecurity"."passwordChangedAt" END,"failedStreak"=0,"lockedUntil"=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER staff_credentials_metadata AFTER INSERT OR UPDATE OF "passwordHash","mustChangePassword" ON "User" FOR EACH ROW EXECUTE FUNCTION staff_track_credentials();
INSERT INTO "StaffAccountSecurity"("userId","schoolId","temporaryIssuedAt","temporaryExpiresAt","passwordChangedAt","lastLoginAt")
SELECT u.id,u."schoolId",CASE WHEN u."mustChangePassword" THEN issued.date END,CASE WHEN u."mustChangePassword" THEN issued.date+interval '7 days' END,
CASE WHEN NOT u."mustChangePassword" THEN (SELECT max(a."createdAt") FROM "AuditEvent" a WHERE a."entityId"=u.id::text AND a.action='USER_PASSWORD_CHANGED') END,
(SELECT max(a."createdAt") FROM "AuditEvent" a WHERE a."actorId"=u.id AND a.action IN('LOGIN','MFA_ENABLED','RECOVERY_LOGIN'))
FROM "User" u CROSS JOIN LATERAL(SELECT COALESCE((SELECT max(a."createdAt") FROM "AuditEvent" a WHERE a."entityId"=u.id::text AND (a.action='USER_CREATED' OR a.action='USER_SECURITY_CHANGED' AND a.after->>'operation'='RESET_PASSWORD')),u."createdAt") AS date) issued
WHERE role IN('TEACHER','ASSISTANT','ACCOUNTANT');
CREATE FUNCTION staff_login_result(target uuid,success boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF success THEN UPDATE public."StaffAccountSecurity" SET "lastLoginAt"=clock_timestamp(),"failedStreak"=0,"lockedUntil"=NULL WHERE "userId"=target;
 ELSE UPDATE public."StaffAccountSecurity" SET "failedStreak"=CASE WHEN "lockedUntil"<=clock_timestamp() THEN 1 ELSE LEAST(5,"failedStreak"+1) END,"lockedUntil"=CASE WHEN "lockedUntil">clock_timestamp() THEN "lockedUntil" WHEN "lockedUntil"<=clock_timestamp() THEN NULL WHEN "failedStreak">=4 THEN clock_timestamp()+interval '15 minutes' ELSE NULL END WHERE "userId"=target;END IF;
END $$;
REVOKE ALL ON FUNCTION staff_track_credentials(),staff_login_result(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_login_result(uuid,boolean) TO maktabcrm_app;
-- Automatic staff state changes preserve manual blocks and only restore blocks
-- created by employment/leave policy; every action is audited by the API transaction.
CREATE OR REPLACE FUNCTION staff_archive_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE should_block boolean; was_active boolean;
BEGIN
 IF NEW."userId" IS NULL THEN RETURN NEW; END IF;
 should_block=NOT NEW.active OR NEW."employmentStatus"='LEFT' OR NEW."employmentStatus"='ON_LEAVE' AND COALESCE((SELECT "blockOnLeave" FROM public."StaffBirthdayPolicy" WHERE "schoolId"=NEW."schoolId"),false);
 IF should_block AND (OLD.active OR OLD."employmentStatus" IS DISTINCT FROM NEW."employmentStatus") THEN
  SELECT active INTO was_active FROM public."User" WHERE id=NEW."userId" AND role IN('TEACHER','ASSISTANT','ACCOUNTANT');
  UPDATE public."StaffAccountSecurity" SET "employmentBlocked"=COALESCE(was_active,false) OR "employmentBlocked" WHERE "userId"=NEW."userId";
  IF was_active THEN UPDATE public."User" SET active=false,"securityVersion"="securityVersion"+1 WHERE id=NEW."userId";DELETE FROM public."Session" WHERE "userId"=NEW."userId";DELETE FROM public."Challenge" WHERE "userId"=NEW."userId";END IF;
 ELSIF NOT should_block AND EXISTS(SELECT 1 FROM public."StaffAccountSecurity" WHERE "userId"=NEW."userId" AND "employmentBlocked") THEN
  UPDATE public."User" SET active=true,"securityVersion"="securityVersion"+1 WHERE id=NEW."userId" AND role IN('TEACHER','ASSISTANT','ACCOUNTANT');UPDATE public."StaffAccountSecurity" SET "employmentBlocked"=false WHERE "userId"=NEW."userId";
 END IF;RETURN NEW;
END $$;
ALTER TABLE "StaffAccessPermission" ADD COLUMN "canManage" boolean NOT NULL DEFAULT false,ADD CHECK("canRead" OR NOT "canManage");
CREATE FUNCTION staff_office_school(actor uuid,sess uuid,manage boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 SELECT u."schoolId" INTO sid FROM public."User" u JOIN public."Session" s ON s."userId"=u.id WHERE u.id=actor AND u.active AND NOT u."mustChangePassword" AND s.id=sess AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes'
 AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" a JOIN public."StaffProfile" p ON p."userId"=a."userId" AND p."schoolId"=a."schoolId" WHERE a."userId"=u.id AND a."schoolId"=u."schoolId" AND a."canRead" AND (NOT manage OR a."canManage") AND p.active AND p."employmentStatus"<>'LEFT' AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date));
 IF sid IS NULL THEN RAISE EXCEPTION 'Staff office denied'; END IF;RETURN sid;
END $$;
CREATE FUNCTION set_staff_management(actor uuid,sess uuid,target uuid,allow_manage boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;
BEGIN
 sid=public.users_admin_school(actor,sess);
 UPDATE public."StaffAccessPermission" SET "canManage"=allow_manage WHERE "userId"=target AND "schoolId"=sid AND (NOT allow_manage OR "canRead");IF NOT FOUND THEN RAISE EXCEPTION 'Staff permission unavailable';END IF;
END $$;
CREATE FUNCTION staff_change_account_scoped(actor uuid,sess uuid,target uuid,expected integer,mode text,password_hash text DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;u public."User";
BEGIN
 IF EXISTS(SELECT 1 FROM public."User" WHERE id=actor AND role='DIRECTOR') THEN RETURN public.users_change_account(actor,sess,target,expected,mode,password_hash);END IF;
 PERFORM id FROM public."User" WHERE id IN(actor,target) ORDER BY id FOR UPDATE;PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;sid=public.staff_office_school(actor,sess,true);PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT a.* INTO u FROM public."User" a JOIN public."StaffProfile" p ON p."userId"=a.id AND p."schoolId"=a."schoolId" WHERE a.id=target AND a."schoolId"=sid AND a.role IN('TEACHER','ASSISTANT','ACCOUNTANT');
 IF u.id IS NULL OR target=actor OR u."securityVersion"<>expected OR mode NOT IN('RESET_PASSWORD','BLOCK','UNBLOCK','REVOKE_ALL') OR mode IS NULL THEN RAISE EXCEPTION 'Staff target denied';END IF;
 IF mode='UNBLOCK' AND NOT EXISTS(SELECT 1 FROM public."StaffProfile" WHERE "userId"=target AND active AND "employmentStatus"<>'LEFT') THEN RAISE EXCEPTION 'Staff inactive';END IF;
 IF mode='RESET_PASSWORD' AND (password_hash IS NULL OR password_hash NOT LIKE '$argon2id$%') THEN RAISE EXCEPTION 'Invalid password';END IF;
 UPDATE public."User" SET "securityVersion"="securityVersion"+1,active=CASE mode WHEN 'BLOCK' THEN false WHEN 'UNBLOCK' THEN true ELSE active END,"passwordHash"=CASE WHEN mode='RESET_PASSWORD' THEN password_hash ELSE "passwordHash" END,"mustChangePassword"=CASE WHEN mode='RESET_PASSWORD' THEN true ELSE "mustChangePassword" END WHERE id=target;
 DELETE FROM public."Session" WHERE "userId"=target;DELETE FROM public."Challenge" WHERE "userId"=target;UPDATE public."JournalGrant" SET "revokedAt"=clock_timestamp() WHERE "schoolId"=sid AND "userId"=target AND "revokedAt" IS NULL;
 RETURN expected+1;
END $$;
CREATE FUNCTION staff_office_audit_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d jsonb;entity text;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL;END IF;d=to_jsonb(NEW);entity=CASE WHEN TG_TABLE_NAME='StaffBirthdayPolicy' THEN d->>'schoolId' ELSE d->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a LEFT JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action LIKE 'STAFF_%' AND ((u.active AND u."schoolId"=d->>'schoolId' AND (u.role='DIRECTOR' OR TG_TABLE_NAME IN('StaffNotification','StaffOfficeOperation') AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" p WHERE p."userId"=u.id AND p."canRead" AND p."canManage"))) OR TG_TABLE_NAME='StaffNotification' AND a."actorId" IS NULL AND a."actorRole"='SYSTEM')) THEN RAISE EXCEPTION 'Staff office audit required';END IF;RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER staff_birthday_policy_audit AFTER INSERT OR UPDATE ON "StaffBirthdayPolicy" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_office_audit_required();
CREATE CONSTRAINT TRIGGER staff_notification_audit AFTER INSERT OR UPDATE ON "StaffNotification" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_office_audit_required();
REVOKE ALL ON FUNCTION staff_office_school(uuid,uuid,boolean),set_staff_management(uuid,uuid,uuid,boolean),staff_change_account_scoped(uuid,uuid,uuid,integer,text,text),staff_office_audit_required() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_office_school(uuid,uuid,boolean),set_staff_management(uuid,uuid,uuid,boolean),staff_change_account_scoped(uuid,uuid,uuid,integer,text,text) TO maktabcrm_app;

CREATE OR REPLACE FUNCTION users_required_audit() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (actor."role"='DIRECTOR' OR actor.role='ASSISTANT' AND NEW.role<>'DIRECTOR' AND a.action IN('USER_CREATED','USER_SECURITY_CHANGED') AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" sp JOIN public."StaffProfile" hp ON hp."userId"=sp."userId" WHERE sp."userId"=actor.id AND sp."schoolId"=NEW."schoolId" AND sp."canRead" AND sp."canManage" AND hp.active) AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."userId"=NEW.id AND p."schoolId"=NEW."schoolId") OR a."action"='USER_PASSWORD_CHANGED' AND a."actorId"=NEW."id"))
    OR (TG_OP='UPDATE' AND NOT COALESCE(sensitive,false) AND NOT NEW."active" AND actor."role"='DIRECTOR' AND a."action"='STAFF_ARCHIVED'
     AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."id"::text=a."entityId" AND p."userId"=NEW."id" AND p."schoolId"=NEW."schoolId" AND NOT p."active"))))
 THEN RAISE EXCEPTION 'Required user audit missing'; END IF;
 RETURN NULL;
END $$;

CREATE TABLE "StaffOfficeOperation"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"ownerId" uuid NOT NULL,"requestKey" uuid NOT NULL,fingerprint text NOT NULL,result jsonb NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"),UNIQUE("schoolId","ownerId","requestKey"));
GRANT SELECT,INSERT ON "StaffOfficeOperation" TO maktabcrm_app;
CREATE CONSTRAINT TRIGGER staff_office_operation_audit AFTER INSERT ON "StaffOfficeOperation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_office_audit_required();
CREATE TABLE "StaffSelfPreference"("staffId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"userId" uuid NOT NULL UNIQUE,"birthdayHidden" boolean NOT NULL DEFAULT false,"telegramChatEncrypted" text,"telegramChatHash" text UNIQUE,version integer NOT NULL DEFAULT 0,FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("userId","schoolId") REFERENCES "User"(id,"schoolId"));
GRANT SELECT ON "StaffSelfPreference" TO maktabcrm_app;
CREATE FUNCTION staff_self_privacy(actor uuid,sess uuid,hidden boolean,unlink boolean) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE p public."StaffProfile";v integer;
BEGIN
 SELECT sp.* INTO p FROM public."StaffProfile" sp JOIN public."User" u ON u.id=sp."userId" AND u."schoolId"=sp."schoolId" JOIN public."Session" s ON s."userId"=u.id WHERE u.id=actor AND u.active AND NOT u."mustChangePassword" AND sp.active AND sp."employmentStatus"<>'LEFT' AND s.id=sess AND s."securityVersion"=u."securityVersion" AND s."expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND s."lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes' FOR UPDATE OF u,sp;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Staff preference denied';END IF;
 INSERT INTO public."StaffSelfPreference"("staffId","schoolId","userId","birthdayHidden",version) VALUES(p.id,p."schoolId",actor,hidden,1) ON CONFLICT("staffId") DO UPDATE SET "birthdayHidden"=hidden,"telegramChatEncrypted"=CASE WHEN unlink THEN NULL ELSE "StaffSelfPreference"."telegramChatEncrypted" END,"telegramChatHash"=CASE WHEN unlink THEN NULL ELSE "StaffSelfPreference"."telegramChatHash" END,version="StaffSelfPreference".version+1 RETURNING version INTO v;RETURN v;
END $$;
CREATE FUNCTION staff_bind_telegram(invite text,chat_hash text,chat_encrypted text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE i public."StaffTelegramInvite";
BEGIN
 SELECT * INTO i FROM public."StaffTelegramInvite" WHERE "tokenHash"=invite AND "expiresAt">clock_timestamp() AND "consumedAt" IS NULL FOR UPDATE;
 IF i."userId" IS NULL OR NOT EXISTS(SELECT 1 FROM public."User" u JOIN public."StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE u.id=i."userId" AND u.active AND NOT u."mustChangePassword" AND p.id=i."staffId" AND p.active) THEN RETURN NULL;END IF;
 IF EXISTS(SELECT 1 FROM public."StaffSelfPreference" WHERE "telegramChatHash"=chat_hash AND "staffId"<>i."staffId") THEN RETURN NULL;END IF;
 INSERT INTO public."StaffSelfPreference"("staffId","schoolId","userId","telegramChatEncrypted","telegramChatHash",version) VALUES(i."staffId",i."schoolId",i."userId",chat_encrypted,chat_hash,1) ON CONFLICT("staffId") DO UPDATE SET "telegramChatEncrypted"=chat_encrypted,"telegramChatHash"=chat_hash,version="StaffSelfPreference".version+1;
 UPDATE public."StaffTelegramInvite" SET "consumedAt"=clock_timestamp() WHERE "tokenHash"=invite;RETURN i."staffId";
END $$;
REVOKE ALL ON FUNCTION staff_self_privacy(uuid,uuid,boolean,boolean),staff_bind_telegram(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_self_privacy(uuid,uuid,boolean,boolean),staff_bind_telegram(text,text,text) TO maktabcrm_app;

CREATE FUNCTION staff_self_audit_required() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW."staffId"::text AND ((a."actorId"=NEW."userId" AND a.action IN('STAFF_SELF_PRIVACY_UPDATED','STAFF_TELEGRAM_UNLINKED')) OR (a."actorId" IS NULL AND a."actorRole"='SYSTEM' AND a.action='STAFF_TELEGRAM_LINKED'))) THEN RAISE EXCEPTION 'Staff preference audit required';END IF;RETURN NULL;END $$;
CREATE CONSTRAINT TRIGGER staff_self_audit AFTER INSERT OR UPDATE ON "StaffSelfPreference" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_self_audit_required();
REVOKE ALL ON FUNCTION staff_self_audit_required() FROM PUBLIC;
CREATE OR REPLACE FUNCTION staff_hub_audit_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb; entity text;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 row_data=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF TG_TABLE_NAME='StaffCredentialPackage' AND TG_OP='DELETE' AND (row_data->>'expiresAt')::timestamptz<=clock_timestamp() THEN RETURN NULL; END IF;
 entity=CASE WHEN TG_TABLE_NAME='StaffProfileDetails' THEN row_data->>'staffId' WHEN TG_TABLE_NAME='StaffOrganisation' THEN row_data->>'schoolId' ELSE row_data->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action LIKE 'STAFF_%' AND u.active AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffAccessPermission" sp JOIN public."StaffProfile" p ON p."userId"=sp."userId" AND p."schoolId"=sp."schoolId" WHERE sp."userId"=u.id AND sp."canRead" AND sp."canManage" AND p.active AND p."employmentStatus"<>'LEFT')) AND u."schoolId"=row_data->>'schoolId') THEN RAISE EXCEPTION 'Staff audit required'; END IF;
 RETURN NULL;
END $$;

-- HR can create only a cabinet derived from an existing, active staff profile.
CREATE OR REPLACE FUNCTION staff_create_cabinet(actor uuid,sess uuid,new_id uuid,profile_id uuid,login_name text,password_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text;p public."StaffProfile";target_role text;
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.staff_office_school(actor,sess,true);PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO p FROM public."StaffProfile" WHERE id=profile_id AND "schoolId"=sid FOR UPDATE;
 IF p.id IS NULL OR NOT p.active OR p."employmentStatus"='LEFT' OR p."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR p."userId" IS NOT NULL OR password_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'Staff unavailable';END IF;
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
