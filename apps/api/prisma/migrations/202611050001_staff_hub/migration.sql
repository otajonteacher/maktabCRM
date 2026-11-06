BEGIN;
ALTER TABLE "Session" ADD COLUMN device text NOT NULL DEFAULT 'Qurilma qayd etilmagan';
GRANT INSERT(device) ON "Session" TO maktabcrm_app;
CREATE TABLE "StaffProfileDetails" (
 "staffId" uuid PRIMARY KEY,"schoolId" text NOT NULL,"birthDate" date,"gender" text NOT NULL DEFAULT 'UNKNOWN',
 "address" text NOT NULL DEFAULT '',"secondaryPhone" text NOT NULL DEFAULT '',"email" text NOT NULL DEFAULT '',"telegram" text NOT NULL DEFAULT '',
 "emergencyName" text NOT NULL DEFAULT '',"emergencyPhone" text NOT NULL DEFAULT '',"education" text NOT NULL DEFAULT '',"qualification" text NOT NULL DEFAULT '',
 "attestationDate" date,"weeklyLimit" integer NOT NULL DEFAULT 18,"cabinetRole" text NOT NULL DEFAULT '',"photoEncrypted" text,"version" integer NOT NULL DEFAULT 0,
 FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId") ON DELETE RESTRICT,
 CHECK("weeklyLimit" BETWEEN 1 AND 60 AND version>=0 AND gender IN('UNKNOWN','MALE','FEMALE'))
);
CREATE INDEX ON "StaffProfileDetails"("schoolId","birthDate");
CREATE TABLE "StaffCredentialPackage" (
 id uuid PRIMARY KEY,"schoolId" text NOT NULL REFERENCES "School"(id),"ownerId" uuid NOT NULL,"ownerVersion" integer NOT NULL,"requestKey" uuid NOT NULL,
 kind text NOT NULL DEFAULT 'CREDENTIALS',encrypted text NOT NULL,count integer NOT NULL,"smsState" jsonb NOT NULL DEFAULT '{}',
 "createdAt" timestamptz(3) NOT NULL DEFAULT now(),"expiresAt" timestamptz(3) NOT NULL,
 FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"), UNIQUE("schoolId","ownerId","requestKey"),
 CHECK(count BETWEEN 0 AND 500 AND kind IN('CREDENTIALS','MESSAGE') AND "expiresAt">"createdAt" AND "expiresAt"<="createdAt"+interval '24 hours')
);
CREATE INDEX ON "StaffCredentialPackage"("expiresAt");
CREATE TABLE "StaffPrivateDocument" (
 id uuid PRIMARY KEY,"schoolId" text NOT NULL,"staffId" uuid NOT NULL,title text NOT NULL,mime text NOT NULL,encrypted text NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId") ON DELETE RESTRICT,
 CHECK(length(title) BETWEEN 1 AND 120 AND mime IN('application/pdf','image/png'))
);
CREATE INDEX ON "StaffPrivateDocument"("schoolId","staffId");
CREATE TABLE "StaffOrganisation"("schoolId" text PRIMARY KEY REFERENCES "School"(id),address text NOT NULL DEFAULT '',phone text NOT NULL DEFAULT '',version integer NOT NULL DEFAULT 0);
GRANT SELECT,INSERT,UPDATE ON "StaffProfileDetails","StaffCredentialPackage","StaffPrivateDocument","StaffOrganisation" TO maktabcrm_app;
GRANT DELETE ON "StaffCredentialPackage","StaffPrivateDocument" TO maktabcrm_app;
CREATE FUNCTION staff_hub_audit_required() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb; entity text;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 row_data=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF TG_TABLE_NAME='StaffCredentialPackage' AND TG_OP='DELETE' AND (row_data->>'expiresAt')::timestamptz<=clock_timestamp() THEN RETURN NULL; END IF;
 entity=CASE WHEN TG_TABLE_NAME='StaffProfileDetails' THEN row_data->>'staffId' WHEN TG_TABLE_NAME='StaffOrganisation' THEN row_data->>'schoolId' ELSE row_data->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND a.action LIKE 'STAFF_%' AND u.active AND u.role='DIRECTOR' AND u."schoolId"=row_data->>'schoolId') THEN RAISE EXCEPTION 'Staff audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER staff_hub_details_audit AFTER INSERT OR UPDATE ON "StaffProfileDetails" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_hub_audit_required();
CREATE CONSTRAINT TRIGGER staff_hub_package_audit AFTER INSERT OR UPDATE OR DELETE ON "StaffCredentialPackage" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_hub_audit_required();
CREATE CONSTRAINT TRIGGER staff_hub_document_audit AFTER INSERT OR UPDATE OR DELETE ON "StaffPrivateDocument" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_hub_audit_required();
CREATE CONSTRAINT TRIGGER staff_hub_organisation_audit AFTER INSERT OR UPDATE ON "StaffOrganisation" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_hub_audit_required();

-- Account creation and role changes remain behind narrowly scoped director routines.
CREATE FUNCTION staff_create_cabinet(actor uuid,sess uuid,new_id uuid,profile_id uuid,login_name text,password_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; p public."StaffProfile"; target_role text;
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;
 PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO p FROM public."StaffProfile" WHERE id=profile_id AND "schoolId"=sid FOR UPDATE;
 IF p.id IS NULL OR NOT p.active OR p."employmentStatus"='LEFT' OR p."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR p."userId" IS NOT NULL THEN RAISE EXCEPTION 'Staff unavailable'; END IF;
 target_role=CASE WHEN p.kind='TEACHER' THEN 'TEACHER' WHEN p."staffType"='ACCOUNTANT' THEN 'ACCOUNTANT' ELSE 'ASSISTANT' END;
 PERFORM set_config('app.finance_actor',actor::text,true),set_config('app.finance_session',sess::text,true);
 PERFORM public.create_managed_account(actor,sess,new_id,target_role,CASE WHEN target_role='ACCOUNTANT' THEN NULL ELSE profile_id END,login_name,concat_ws(' ',p."lastName",p."firstName",NULLIF(p."middleName",'')),password_hash);
 IF target_role='ACCOUNTANT' THEN UPDATE public."StaffProfile" SET "userId"=new_id WHERE id=profile_id AND "schoolId"=sid; END IF;
 RETURN new_id;
END $$;
CREATE FUNCTION staff_change_cabinet_role(actor uuid,sess uuid,profile_id uuid,expected integer,target_role text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; p public."StaffProfile"; u public."User";
BEGIN
 sid=public.users_admin_school(actor,sess);
 SELECT * INTO p FROM public."StaffProfile" WHERE id=profile_id AND "schoolId"=sid;
 IF p.id IS NULL OR NOT p.active OR p."employmentStatus"='LEFT' OR p."userId" IS NULL THEN RAISE EXCEPTION 'Staff unavailable'; END IF;
 PERFORM id FROM public."User" WHERE id IN(actor,p."userId") ORDER BY id FOR UPDATE;
 PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 PERFORM id FROM public."StaffProfile" WHERE id=profile_id AND "userId"=p."userId" AND active AND "employmentStatus"<>'LEFT' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Staff changed'; END IF;
 SELECT * INTO u FROM public."User" WHERE id=p."userId" AND "schoolId"=sid;
 IF u.id=actor OR u.role NOT IN('TEACHER','ASSISTANT','ACCOUNTANT') OR u."securityVersion"<>expected OR target_role IS NULL OR target_role NOT IN('TEACHER','ASSISTANT','ACCOUNTANT') OR target_role='TEACHER' AND p.kind<>'TEACHER' THEN RAISE EXCEPTION 'Role change denied'; END IF;
 PERFORM set_config('app.finance_actor',actor::text,true),set_config('app.finance_session',sess::text,true);
 UPDATE public."User" SET role=target_role::public."Role","securityVersion"="securityVersion"+1 WHERE id=u.id;
 DELETE FROM public."Session" WHERE "userId"=u.id;
 DELETE FROM public."Challenge" WHERE "userId"=u.id;
 RETURN expected+1;
END $$;
REVOKE ALL ON FUNCTION staff_create_cabinet(uuid,uuid,uuid,uuid,text,text),staff_change_cabinet_role(uuid,uuid,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_create_cabinet(uuid,uuid,uuid,uuid,text,text),staff_change_cabinet_role(uuid,uuid,uuid,integer,text) TO maktabcrm_app;
CREATE TABLE "StaffPointEvent"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"staffId" uuid NOT NULL,"requestKey" uuid NOT NULL,kind text NOT NULL,points integer NOT NULL,date date NOT NULL,note text NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),UNIQUE("schoolId","requestKey"),CHECK(kind IN('REWARD','PENALTY') AND points BETWEEN 1 AND 1000 AND length(note) BETWEEN 5 AND 500));
CREATE INDEX ON "StaffPointEvent"("schoolId","staffId",date);
GRANT SELECT,INSERT ON "StaffPointEvent" TO maktabcrm_app;
CREATE CONSTRAINT TRIGGER staff_hub_point_audit AFTER INSERT ON "StaffPointEvent" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION staff_hub_audit_required();
COMMIT;
