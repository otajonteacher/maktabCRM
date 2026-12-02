BEGIN;

CREATE TABLE "StudentTermGoal" (
 "schoolId" text NOT NULL,
 "userId" uuid NOT NULL,
 "termId" uuid NOT NULL,
 target integer NOT NULL CHECK (target BETWEEN 1 AND 100),
 PRIMARY KEY ("userId","termId"),
 FOREIGN KEY ("userId","schoolId") REFERENCES "User"(id,"schoolId"),
 FOREIGN KEY ("termId","schoolId") REFERENCES "Term"(id,"schoolId") ON DELETE CASCADE
);
ALTER TABLE "StudentTermGoal" ENABLE ROW LEVEL SECURITY;
CREATE POLICY student_goal_self ON "StudentTermGoal" TO maktabcrm_app
 USING (public.security_context_valid("schoolId") AND "userId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
  AND EXISTS (SELECT 1 FROM "User" u WHERE u.id="userId" AND u."schoolId"="StudentTermGoal"."schoolId" AND u.role='STUDENT'))
 WITH CHECK (public.security_context_valid("schoolId") AND "userId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
  AND EXISTS (SELECT 1 FROM "User" u WHERE u.id="userId" AND u."schoolId"="StudentTermGoal"."schoolId" AND u.role='STUDENT'));
GRANT SELECT,INSERT,UPDATE ON "StudentTermGoal" TO maktabcrm_app;

CREATE TABLE "StudentCredentialPackage" (
 id uuid PRIMARY KEY,
 "schoolId" text NOT NULL,
 "ownerId" uuid NOT NULL,
 "ownerVersion" integer NOT NULL,
 "sessionId" uuid NOT NULL,
 "requestKey" uuid NOT NULL,
 encrypted text NOT NULL,
 "expiresAt" timestamptz NOT NULL,
 UNIQUE ("schoolId","ownerId","requestKey"),
 FOREIGN KEY ("ownerId","schoolId") REFERENCES "User"(id,"schoolId")
);
CREATE INDEX "StudentCredentialPackage_expiry" ON "StudentCredentialPackage" ("expiresAt");
ALTER TABLE "StudentCredentialPackage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY student_package_owner ON "StudentCredentialPackage" TO maktabcrm_app
 USING (public.security_context_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
  AND "sessionId"=NULLIF(current_setting('app.security_session',true),'')::uuid
  AND EXISTS (SELECT 1 FROM "User" u WHERE u.id="ownerId" AND u."schoolId"="StudentCredentialPackage"."schoolId" AND u.role='DIRECTOR' AND u."securityVersion"="ownerVersion"))
 WITH CHECK (public.security_context_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
  AND "sessionId"=NULLIF(current_setting('app.security_session',true),'')::uuid
  AND EXISTS (SELECT 1 FROM "User" u WHERE u.id="ownerId" AND u."schoolId"="StudentCredentialPackage"."schoolId" AND u.role='DIRECTOR' AND u."securityVersion"="ownerVersion"));
CREATE POLICY student_package_cleanup ON "StudentCredentialPackage" FOR DELETE TO maktabcrm_app
 USING ("expiresAt"<=clock_timestamp());
GRANT SELECT,INSERT,DELETE ON "StudentCredentialPackage" TO maktabcrm_app;

ALTER TABLE "StaffAccountSecurity" ADD COLUMN "studentClaimedAt" timestamptz;
GRANT SELECT ("studentClaimedAt") ON "StaffAccountSecurity" TO maktabcrm_app;

CREATE FUNCTION public.student_issue_credential(actor uuid,sess uuid,target uuid,new_id uuid,password_hash text)
 RETURNS TABLE ("userId" uuid,version integer)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text;p public."Student";current_user_row public."User";temporary public."StaffAccountSecurity";v integer;
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;
 PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.staff_office_school(actor,sess,true);
 IF NOT EXISTS(SELECT 1 FROM public."User" u WHERE u.id=actor AND u."schoolId"=sid AND u.role='DIRECTOR' AND u.active)
   OR password_hash IS NULL OR password_hash NOT LIKE '$argon2id$%' THEN RAISE insufficient_privilege; END IF;
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO p FROM public."Student" WHERE id=target AND "schoolId"=sid FOR UPDATE;
 IF p.id IS NULL OR p.status NOT IN('ACTIVE','PROBATION') THEN RAISE insufficient_privilege; END IF;
 IF p."userId" IS NULL THEN
  INSERT INTO public."User"(id,"schoolId",login,name,role,"passwordHash","mustChangePassword")
   VALUES(new_id,sid,lower(p."studentNo"),concat_ws(' ',p."lastName",p."firstName",nullif(p."middleName",'')),'STUDENT',password_hash,true);
  UPDATE public."Student" SET "userId"=new_id WHERE id=p.id;
  v=0;
 ELSE
  SELECT * INTO current_user_row FROM public."User" WHERE id=p."userId" AND "schoolId"=sid FOR UPDATE;
  SELECT * INTO temporary FROM public."StaffAccountSecurity" s WHERE s."userId"=p."userId" AND s."schoolId"=sid;
  IF current_user_row.role<>'STUDENT' OR NOT current_user_row.active OR NOT current_user_row."mustChangePassword"
   OR temporary."temporaryExpiresAt" IS NULL OR (temporary."studentClaimedAt" IS NULL AND temporary."temporaryExpiresAt">clock_timestamp())
   OR current_user_row.login<>lower(p."studentNo") THEN RAISE insufficient_privilege; END IF;
  new_id=p."userId";
  UPDATE public."User" SET "passwordHash"=password_hash,"securityVersion"="securityVersion"+1 WHERE id=new_id RETURNING "securityVersion" INTO v;
  DELETE FROM public."Session" WHERE "userId"=new_id;
  DELETE FROM public."Challenge" WHERE "userId"=new_id;
 END IF;
 INSERT INTO public."StaffAccountSecurity" AS s ("userId","schoolId","temporaryIssuedAt","temporaryExpiresAt")
 VALUES(new_id,sid,clock_timestamp(),clock_timestamp()+interval '72 hours')
 ON CONFLICT ON CONSTRAINT "StaffAccountSecurity_pkey" DO UPDATE
 SET "temporaryIssuedAt"=EXCLUDED."temporaryIssuedAt","temporaryExpiresAt"=EXCLUDED."temporaryExpiresAt",
  "studentClaimedAt"=NULL,"lockedUntil"=NULL,"failedStreak"=0;
 RETURN QUERY SELECT new_id,v;
END $$;
REVOKE ALL ON FUNCTION public.student_issue_credential(uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_issue_credential(uuid,uuid,uuid,uuid,text) TO maktabcrm_app;

CREATE FUNCTION public.student_claim_credential(actor uuid,expected integer,verified_hash text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s public."StaffAccountSecurity";
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."User" u WHERE u.id=actor AND u.role='STUDENT' AND u.active
   AND u."securityVersion"=expected AND u."passwordHash"=verified_hash) THEN RETURN false; END IF;
 SELECT * INTO s FROM public."StaffAccountSecurity" WHERE "userId"=actor FOR UPDATE;
 IF s."temporaryExpiresAt" IS NULL THEN RETURN true; END IF;
 IF s."studentClaimedAt" IS NOT NULL OR s."temporaryExpiresAt"<=clock_timestamp() THEN RETURN false; END IF;
 UPDATE public."StaffAccountSecurity" SET "studentClaimedAt"=clock_timestamp() WHERE "userId"=actor;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.student_claim_credential(uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_claim_credential(uuid,integer,text) TO maktabcrm_app;

CREATE FUNCTION public.student_purge_packages() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DELETE FROM public."StudentCredentialPackage" WHERE "expiresAt"<=clock_timestamp()
$$;
REVOKE ALL ON FUNCTION public.student_purge_packages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_purge_packages() TO maktabcrm_app;

COMMIT;
