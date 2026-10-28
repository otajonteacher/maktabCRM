BEGIN;
ALTER TABLE public."Guardian"
 ADD COLUMN "guardianNo" text,
 ADD COLUMN "phoneKey" text,
 ADD COLUMN language text NOT NULL DEFAULT 'UZ',
 ADD COLUMN "cabinetBlocked" boolean NOT NULL DEFAULT false,
 ADD COLUMN "lastLoginAt" timestamp(3),
 ADD COLUMN "notifyAttendance" boolean NOT NULL DEFAULT true,
 ADD COLUMN "notifyGrades" boolean NOT NULL DEFAULT true,
 ADD COLUMN "notifyPayments" boolean NOT NULL DEFAULT true,
 ADD COLUMN "notifyAnnouncements" boolean NOT NULL DEFAULT true,
 ADD COLUMN "notifyMarketing" boolean NOT NULL DEFAULT true,
 ADD COLUMN "mergedIntoId" uuid,
 ADD COLUMN "deletedAt" timestamptz(3);
ALTER TABLE public."StudentGuardian" ADD COLUMN "contractOwner" boolean NOT NULL DEFAULT false;
-- Preserve every legacy contact and membership. A duplicate telephone is NOT
-- evidence that two people have the same authority over the same children.
WITH numbered AS (SELECT id,row_number() OVER(PARTITION BY "schoolId" ORDER BY "createdAt",id) n FROM public."Guardian")
 UPDATE public."Guardian" g SET "guardianNo"='par'||lpad(n::text,GREATEST(4,length(n::text)),'0') FROM numbered WHERE g.id=numbered.id;
WITH first_contact AS (SELECT DISTINCT ON ("schoolId",phone) id,phone FROM public."Guardian" WHERE phone<>'' ORDER BY "schoolId",phone,"createdAt",id)
 UPDATE public."Guardian" g SET "phoneKey"=f.phone FROM first_contact f WHERE g.id=f.id;
ALTER TABLE public."Guardian" ALTER COLUMN "guardianNo" SET NOT NULL, ALTER COLUMN "guardianNo" SET DEFAULT NULL;
CREATE UNIQUE INDEX "Guardian_schoolId_guardianNo_key" ON public."Guardian"("schoolId","guardianNo");
CREATE UNIQUE INDEX "Guardian_schoolId_phoneKey_key" ON public."Guardian"("schoolId","phoneKey");
CREATE INDEX "Guardian_phone_school_directory_idx" ON public."Guardian"(phone,"schoolId") WHERE "mergedIntoId" IS NULL AND "deletedAt" IS NULL;
ALTER TABLE public."Guardian" ADD CONSTRAINT "Guardian_directory_fields" CHECK("guardianNo" ~ '^par[0-9]{4,35}$' AND language IN ('UZ','RU') AND ("mergedIntoId" IS NULL OR "mergedIntoId"<>id));
ALTER TABLE public."Guardian" ADD FOREIGN KEY("mergedIntoId","schoolId") REFERENCES public."Guardian"(id,"schoolId") ON DELETE RESTRICT;
CREATE TABLE public."GuardianNumberCounter"("schoolId" text PRIMARY KEY REFERENCES public."School"(id) ON DELETE RESTRICT,"nextValue" bigint NOT NULL DEFAULT 1 CHECK("nextValue">0));
INSERT INTO public."GuardianNumberCounter" SELECT "schoolId",count(*)+1 FROM public."Guardian" GROUP BY "schoolId";
CREATE TABLE public."ParentOtp"(id uuid PRIMARY KEY,"guardianId" uuid NOT NULL,"schoolId" text NOT NULL,"phoneHash" text NOT NULL,"codeHash" text NOT NULL,"securityVersion" integer NOT NULL,attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),"expiresAt" timestamp(3) NOT NULL,"consumedAt" timestamp(3),"createdAt" timestamp(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),FOREIGN KEY("guardianId","schoolId") REFERENCES public."Guardian"(id,"schoolId") ON DELETE RESTRICT,CHECK(length("phoneHash")=64 AND length("codeHash")=64));
CREATE INDEX "ParentOtp_phoneHash_createdAt_idx" ON public."ParentOtp"("phoneHash","createdAt");
CREATE INDEX "ParentOtp_guardianId_createdAt_idx" ON public."ParentOtp"("guardianId","createdAt");
CREATE TABLE public."ParentActivity"(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL,"guardianId" uuid NOT NULL,action text NOT NULL,"actorName" text NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),FOREIGN KEY("guardianId","schoolId") REFERENCES public."Guardian"(id,"schoolId") ON DELETE RESTRICT);
CREATE INDEX "ParentActivity_schoolId_guardianId_createdAt_idx" ON public."ParentActivity"("schoolId","guardianId","createdAt");

-- Existing relationship history contains real timestamptz instants. Evaluate
-- access at a server-derived UTC instant, never a timezone-dependent timestamptz parameter.
CREATE FUNCTION public.parent_has_current_child(gid uuid,sid text,at_utc timestamp without time zone DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public."StudentGuardian" l JOIN public."Student" s ON s.id=l."studentId" AND s."schoolId"=l."schoolId" WHERE l."schoolId"=sid AND l."guardianId"=gid AND l."validFrom"<=(at_utc AT TIME ZONE 'UTC') AND (l."validTo" IS NULL OR l."validTo">(at_utc AT TIME ZONE 'UTC')) AND s.status IN ('ACTIVE','PROBATION'))
$$;
REVOKE ALL ON FUNCTION public.parent_has_current_child(uuid,text,timestamp without time zone) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.parent_has_current_child(uuid,text,timestamp without time zone) TO maktabcrm_app;

CREATE FUNCTION public.parent_identity_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE n bigint;
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW."guardianNo" IS NOT NULL THEN RAISE EXCEPTION 'PARENT_CODE_IMMUTABLE'; END IF;
  INSERT INTO public."GuardianNumberCounter"("schoolId","nextValue") VALUES(NEW."schoolId",2) ON CONFLICT("schoolId") DO UPDATE SET "nextValue"="GuardianNumberCounter"."nextValue"+1 RETURNING "nextValue"-1 INTO n;
  NEW."guardianNo"='par'||lpad(n::text,GREATEST(4,length(n::text)),'0');
 ELSIF NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW."guardianNo"<>OLD."guardianNo" OR (OLD."mergedIntoId" IS NOT NULL AND NEW."mergedIntoId" IS DISTINCT FROM OLD."mergedIntoId") OR (OLD."deletedAt" IS NOT NULL AND NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt") THEN RAISE EXCEPTION 'PARENT_IDENTITY_IMMUTABLE'; END IF;
 IF NEW."mergedIntoId" IS NOT NULL OR NEW."deletedAt" IS NOT NULL OR NEW.phone='' THEN NEW."phoneKey"=NULL;
 ELSIF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN
  IF EXISTS(SELECT 1 FROM public."Guardian" WHERE "schoolId"=NEW."schoolId" AND phone=NEW.phone AND id<>NEW.id AND "mergedIntoId" IS NULL AND "deletedAt" IS NULL) THEN RAISE EXCEPTION 'PARENT_PHONE_DUPLICATE'; END IF;
  NEW."phoneKey"=NEW.phone;
 ELSIF NOT EXISTS(SELECT 1 FROM public."Guardian" WHERE "schoolId"=NEW."schoolId" AND phone=NEW.phone AND id<>NEW.id AND "mergedIntoId" IS NULL AND "deletedAt" IS NULL) THEN NEW."phoneKey"=NEW.phone;
 ELSE NEW."phoneKey"=OLD."phoneKey"; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER parent_identity_validate BEFORE INSERT OR UPDATE ON public."Guardian" FOR EACH ROW EXECUTE FUNCTION public.parent_identity_guard();
-- An untouched contact can be soft deleted; histories, payers and identifiers
-- are never physically deleted or reassigned by the parent directory.
CREATE FUNCTION public.parent_archive_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW."deletedAt" IS NOT NULL AND OLD."deletedAt" IS NULL AND (EXISTS(SELECT 1 FROM "StudentGuardian" WHERE "guardianId"=NEW.id) OR EXISTS(SELECT 1 FROM "FinanceContractVersion" WHERE "payerId"=NEW.id) OR NEW."userId" IS NOT NULL) THEN RAISE EXCEPTION 'PARENT_HAS_HISTORY'; END IF;
 IF (NEW."deletedAt" IS NOT NULL OR NEW."mergedIntoId" IS NOT NULL) AND EXISTS(SELECT 1 FROM "StudentGuardian" WHERE "guardianId"=NEW.id AND "validTo" IS NULL) THEN RAISE EXCEPTION 'PARENT_HAS_CURRENT_LINKS'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER parent_archive_validate BEFORE UPDATE ON public."Guardian" FOR EACH ROW EXECUTE FUNCTION public.parent_archive_guard();
-- Closing a link is still the ONLY update to an existing membership.
CREATE OR REPLACE FUNCTION public.student_guardian_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM id FROM "Student" WHERE id=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
  IF (SELECT count(*) FROM "StudentGuardian" WHERE "studentId"=NEW."studentId" AND "validTo" IS NULL)>=2 THEN RAISE EXCEPTION 'Two contacts maximum'; END IF;
  IF NOT EXISTS(SELECT 1 FROM "Guardian" WHERE id=NEW."guardianId" AND "schoolId"=NEW."schoolId" AND active AND "deletedAt" IS NULL AND "mergedIntoId" IS NULL) OR NOT EXISTS(SELECT 1 FROM "User" WHERE id=NEW."confirmedById" AND "schoolId"=NEW."schoolId" AND role='DIRECTOR' AND active) THEN RAISE EXCEPTION 'Director confirmed active guardian required'; END IF;
 ELSE
  IF OLD."validTo" IS NOT NULL OR NEW."validTo" IS NULL OR (to_jsonb(NEW)-'validTo')<>(to_jsonb(OLD)-'validTo') THEN RAISE EXCEPTION 'Guardian link immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE UNIQUE INDEX "StudentGuardian_one_contract_owner" ON public."StudentGuardian"("studentId") WHERE "validTo" IS NULL AND "contractOwner";
CREATE FUNCTION public.parent_revoke_after_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF OLD.phone IS DISTINCT FROM NEW.phone OR OLD."cabinetBlocked" IS DISTINCT FROM NEW."cabinetBlocked" OR NEW."mergedIntoId" IS DISTINCT FROM OLD."mergedIntoId" OR NEW.active IS DISTINCT FROM OLD.active OR NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt" THEN
  DELETE FROM public."Session" WHERE "userId"=NEW."userId";
  DELETE FROM public."Challenge" WHERE "userId"=NEW."userId";
  UPDATE public."ParentOtp" SET "consumedAt"=clock_timestamp() AT TIME ZONE 'UTC' WHERE "guardianId"=NEW.id AND "consumedAt" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER parent_contact_revoke AFTER UPDATE ON public."Guardian" FOR EACH ROW EXECUTE FUNCTION public.parent_revoke_after_contact();
CREATE FUNCTION public.parent_departure_links() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF NEW.status IN ('WITHDRAWN','GRADUATED') AND OLD.status IS DISTINCT FROM NEW.status THEN
  UPDATE public."StudentGuardian" SET "validTo"=GREATEST("validFrom",clock_timestamp()) WHERE "studentId"=NEW.id AND "schoolId"=NEW."schoolId" AND "validTo" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER parent_student_departure AFTER UPDATE OF status ON public."Student" FOR EACH ROW EXECUTE FUNCTION public.parent_departure_links();
CREATE FUNCTION public.parent_link_activity() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE uid uuid;
BEGIN
 INSERT INTO public."ParentActivity"("schoolId","guardianId",action,"actorName") VALUES(NEW."schoolId",NEW."guardianId",CASE WHEN TG_OP='INSERT' THEN 'Farzand biriktirildi' ELSE 'Farzand bog‘lanishi yopildi' END,'Tizim');
 SELECT "userId" INTO uid FROM public."Guardian" WHERE id=NEW."guardianId";
 IF uid IS NULL THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public."StudentGuardian" l JOIN public."Student" s ON s.id=l."studentId" AND s."schoolId"=l."schoolId" WHERE l."guardianId"=NEW."guardianId" AND l."validFrom"<=clock_timestamp() AND (l."validTo" IS NULL OR l."validTo">clock_timestamp()) AND s.status IN ('ACTIVE','PROBATION')) THEN
  DELETE FROM public."Session" WHERE "userId"=uid;
  DELETE FROM public."Challenge" WHERE "userId"=uid;
  UPDATE public."ParentOtp" SET "consumedAt"=clock_timestamp() AT TIME ZONE 'UTC' WHERE "guardianId"=NEW."guardianId" AND "consumedAt" IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER parent_membership_activity AFTER INSERT OR UPDATE ON public."StudentGuardian" FOR EACH ROW EXECUTE FUNCTION public.parent_link_activity();
CREATE FUNCTION public.parent_activity_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Parent history is immutable'; END $$;
CREATE TRIGGER parent_activity_protect BEFORE UPDATE OR DELETE ON public."ParentActivity" FOR EACH ROW EXECUTE FUNCTION public.parent_activity_immutable();
GRANT SELECT ON public."ParentOtp",public."ParentActivity" TO maktabcrm_app;
GRANT INSERT("id","guardianId","schoolId","phoneHash","codeHash","securityVersion","expiresAt",attempts) ON public."ParentOtp" TO maktabcrm_app;
GRANT UPDATE("attempts","consumedAt") ON public."ParentOtp" TO maktabcrm_app;
GRANT INSERT("id","schoolId","guardianId","action","actorName","createdAt") ON public."ParentActivity" TO maktabcrm_app;
GRANT INSERT("contractOwner") ON public."StudentGuardian" TO maktabcrm_app;
GRANT INSERT(language,"cabinetBlocked","notifyAttendance","notifyGrades","notifyPayments","notifyAnnouncements","notifyMarketing") ON public."Guardian" TO maktabcrm_app;
GRANT UPDATE(language,"cabinetBlocked","lastLoginAt","notifyAttendance","notifyGrades","notifyPayments","notifyAnnouncements","notifyMarketing","mergedIntoId","deletedAt") ON public."Guardian" TO maktabcrm_app;
REVOKE ALL ON public."GuardianNumberCounter" FROM PUBLIC,maktabcrm_app;
REVOKE ALL ON FUNCTION public.parent_identity_guard(),public.parent_archive_guard(),public.parent_revoke_after_contact(),public.parent_departure_links(),public.parent_link_activity(),public.parent_activity_immutable() FROM PUBLIC;

CREATE OR REPLACE FUNCTION import_pupil_directory(actor uuid,sess uuid,job uuid,p_rows jsonb) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text; j public."TeacherImport"; n int; y public."AcademicYear";
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;
 PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO j FROM public."TeacherImport" WHERE id=job AND "schoolId"=sid AND "actorId"=actor AND "sessionId"=sess FOR UPDATE;
 IF j.id IS NULL OR j.status<>'READY' OR j."templateVersion"<>'maktabcrm:pupils:v1' OR j."expiresAt"<=(clock_timestamp() AT TIME ZONE 'UTC') OR j."encryptedPreview" IS NULL THEN RAISE EXCEPTION 'Import unavailable'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>4194304 THEN RAISE EXCEPTION 'Invalid import rows'; END IF;
 n=jsonb_array_length(p_rows);
 IF n<1 OR n>1000 OR n>j.total THEN RAISE EXCEPTION 'Invalid import size'; END IF;
 SELECT * INTO y FROM public."AcademicYear" WHERE "schoolId"=sid AND status='ACTIVE';
 IF y.id IS NULL THEN RAISE EXCEPTION 'Active year required'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_rows) AS v(b) WHERE
  jsonb_typeof(b) IS DISTINCT FROM 'object' OR (b-ARRAY['id','guardianId','firstName','lastName','middleName','birthDate','gender','classId','admissionDate','status','departureDate','departureNote','contacts'])<>'{}'::jsonb
  OR NOT(b ?& ARRAY['id','guardianId','firstName','lastName','middleName','birthDate','gender','classId','admissionDate','status','contacts'])
  OR b->>'status' NOT IN ('ACTIVE','PROBATION','WITHDRAWN') OR b->>'gender' NOT IN ('MALE','FEMALE')
  OR (b->>'admissionDate')::date NOT BETWEEN y."startDate" AND LEAST(y."endDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
  OR (b->>'birthDate')::date>(b->>'admissionDate')::date
  OR jsonb_array_length(b->'contacts')<>1
  OR ((b->'contacts'->0)-ARRAY['firstName','lastName','middleName','phone','email','telegram','relationship'])<>'{}'::jsonb
  OR b->'contacts'->0->>'relationship' NOT IN ('FATHER','MOTHER','GUARDIAN')
  OR b->'contacts'->0->>'phone' !~ '^\+[1-9][0-9]{7,14}$'
  OR NOT EXISTS(SELECT 1 FROM public."SchoolClass" c WHERE c.id=(b->>'classId')::uuid AND c."schoolId"=sid AND c."academicYearId"=y.id AND c.active)
  OR (b->>'status'='WITHDRAWN' AND (b->>'departureDate' IS NULL OR (b->>'departureDate')::date NOT BETWEEN (b->>'admissionDate')::date AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))
 ) THEN RAISE EXCEPTION 'Invalid import data'; END IF;
 -- Omit studentNo: the existing protected trigger is the single allocator.
 -- Supplying a preallocated number depended on the definer's exact owner name
 -- and failed when a trusted administrator owned this function.
 INSERT INTO public."Student"(id,"schoolId","firstName","lastName","middleName","birthDate",gender,status,"importId")
 SELECT (b->>'id')::uuid,sid,b->>'firstName',b->>'lastName',b->>'middleName',(b->>'birthDate')::date,(b->>'gender')::public."StudentGender",'ACTIVE',job
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY v(b,ordinal) ORDER BY ordinal;
 -- Reserve one contact per phone, including siblings in this same batch.
 IF EXISTS(SELECT 1 FROM public."Guardian" g JOIN (SELECT DISTINCT b->'contacts'->0->>'phone' phone FROM jsonb_array_elements(p_rows) v(b)) p ON p.phone=g.phone WHERE g."schoolId"=sid AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL GROUP BY g.phone HAVING count(*)>1) THEN RAISE EXCEPTION 'PARENT_PHONE_AMBIGUOUS'; END IF;
 INSERT INTO public."Guardian"(id,"schoolId","firstName","lastName","middleName",phone,email,telegram)
 SELECT DISTINCT ON (b->'contacts'->0->>'phone') (b->>'guardianId')::uuid,sid,b->'contacts'->0->>'firstName',b->'contacts'->0->>'lastName',b->'contacts'->0->>'middleName',b->'contacts'->0->>'phone',b->'contacts'->0->>'email',b->'contacts'->0->>'telegram' FROM jsonb_array_elements(p_rows) v(b)
 WHERE NOT EXISTS(SELECT 1 FROM public."Guardian" g WHERE g."schoolId"=sid AND g.phone=b->'contacts'->0->>'phone' AND g."mergedIntoId" IS NULL AND g."deletedAt" IS NULL);
 INSERT INTO public."StudentGuardian"(id,"schoolId","studentId","guardianId",relationship,"primaryContact","financialAccess",notifications,"confirmedById")
 SELECT gen_random_uuid(),sid,(b->>'id')::uuid,g.id,(b->'contacts'->0->>'relationship')::public."GuardianRelationship",true,false,false,actor FROM jsonb_array_elements(p_rows) v(b) JOIN public."Guardian" g ON g."schoolId"=sid AND g.phone=b->'contacts'->0->>'phone' AND g."mergedIntoId" IS NULL AND g."deletedAt" IS NULL;
 INSERT INTO public."ClassEnrollment"(id,"schoolId","studentId","classId","startDate","endDate")
 SELECT gen_random_uuid(),sid,(b->>'id')::uuid,(b->>'classId')::uuid,(b->>'admissionDate')::date,CASE WHEN b->>'status'='WITHDRAWN' THEN (b->>'departureDate')::date ELSE y."endDate"+1 END FROM jsonb_array_elements(p_rows) v(b);
 UPDATE public."Student" s SET status=(b->>'status')::public."StudentStatus","departureDate"=CASE WHEN b->>'status'='WITHDRAWN' THEN (b->>'departureDate')::date END,"departureNote"=COALESCE(b->>'departureNote','') FROM jsonb_array_elements(p_rows) v(b) WHERE s.id=(b->>'id')::uuid AND s."schoolId"=sid;
 RETURN n;
END $$;

CREATE OR REPLACE FUNCTION community_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; actions text[];
BEGIN

 -- A public login-code request has no authenticated human actor. Only a two-
 -- segment reservation backed by an eligible, newly created OTP may use an
 -- anonymous service audit. Limit changes and all other actions keep the
 -- existing live-user audit requirement below.
 IF TG_TABLE_NAME='SmsBudget' AND TG_OP='UPDATE' THEN
  IF NEW."limit"=OLD."limit" AND NEW.reserved=OLD.reserved+2 AND NEW.version=OLD.version+1 AND NEW.month=OLD.month AND NEW."schoolId"=OLD."schoolId"
   AND EXISTS(SELECT 1 FROM public."ParentOtp" p JOIN public."Guardian" g ON g.id=p."guardianId" AND g."schoolId"=p."schoolId" JOIN public."User" u ON u.id=g."userId" AND u."schoolId"=g."schoolId"
    WHERE p."schoolId"=NEW."schoolId" AND p.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u.active AND u.role='PARENT' AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND public.parent_has_current_child(g.id,g."schoolId",p."createdAt"))
   AND EXISTS(SELECT 1 FROM public."AuditEvent" a WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."actorId" IS NULL AND a."actorRole"='ANONYMOUS' AND a.action='SMS_BUDGET_CHANGED' AND a."entityId"=NEW."schoolId"||':'||NEW.month AND a.after->>'purpose'='PARENT_LOGIN')
  THEN RETURN NULL; END IF;
 END IF;
 entity:=CASE WHEN TG_TABLE_NAME='CommunityPermission' THEN (to_jsonb(NEW)->>'userId') WHEN TG_TABLE_NAME='SmsBudget' THEN NEW."schoolId"||':'||(to_jsonb(NEW)->>'month') WHEN TG_TABLE_NAME='JournalCompletion' THEN (to_jsonb(NEW)->>'lessonId') ELSE (to_jsonb(NEW)->>'id') END;
 actions:=CASE TG_TABLE_NAME WHEN 'CommunityPermission' THEN ARRAY['COMMUNITY_PERMISSION_CHANGED'] WHEN 'Communication' THEN ARRAY['COMMUNICATION_CREATED','COMMUNICATION_PUBLISHED','COMMUNICATION_WITHDRAWN','COMMUNICATION_SMS_STARTED'] WHEN 'SmsBudget' THEN ARRAY['SMS_BUDGET_CHANGED'] WHEN 'StudentPointCriterion' THEN ARRAY['POINT_CRITERION_SAVED'] WHEN 'StudentPoint' THEN ARRAY['STUDENT_POINT_GIVEN','STUDENT_POINT_VOIDED'] WHEN 'JournalCompletion' THEN ARRAY['JOURNAL_SAVED'] WHEN 'KpiPolicy' THEN ARRAY['KPI_POLICY_CREATED'] WHEN 'KpiResult' THEN ARRAY['KPI_RESULT_SAVED','KPI_RESULT_APPROVED','KPI_RESULT_VOIDED'] END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=entity AND u."schoolId"=NEW."schoolId" AND a.action=ANY(actions) AND u.active AND (TG_TABLE_NAME NOT IN ('CommunityPermission','StudentPointCriterion','KpiPolicy') OR u.role='DIRECTOR') AND (a.action NOT IN ('KPI_RESULT_APPROVED','KPI_RESULT_VOIDED') OR u.role='DIRECTOR')) THEN RAISE EXCEPTION 'Required community audit missing'; END IF;
 RETURN NULL;
END $$;
COMMIT;
