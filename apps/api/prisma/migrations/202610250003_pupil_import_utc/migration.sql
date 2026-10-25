-- Ephemeral import instants are UTC wall-clock values. The pg adapter sends
-- offset-free DateTimes and ignores offsets while reading timestamptz results.
-- Limit this repair to import state; audit/business history and database/role
-- timezone settings stay intact. Never guess or extend an old preview deadline.
BEGIN;
UPDATE public."TeacherImport" SET status='CANCELLED',"encryptedPreview"=NULL
 WHERE status IN ('VALIDATING','READY','INVALID');
ALTER TABLE public."TeacherImport" DROP CONSTRAINT "TeacherImport_limits";
ALTER TABLE public."TeacherImport"
 ALTER COLUMN "createdAt" DROP DEFAULT,
 ALTER COLUMN "createdAt" TYPE timestamp(3) without time zone USING "createdAt" AT TIME ZONE 'UTC',
 ALTER COLUMN "expiresAt" TYPE timestamp(3) without time zone USING "expiresAt" AT TIME ZONE 'UTC',
 ALTER COLUMN "createdAt" SET DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC');
ALTER TABLE public."TeacherImport" ADD CONSTRAINT "TeacherImport_limits" CHECK ("total" BETWEEN 0 AND 5000 AND "errors" BETWEEN 0 AND 40000 AND "accepted" BETWEEN 0 AND "total" AND "expiresAt" > "createdAt" AND length("sourceHash") = 64 AND length("templateVersion") <= 50 AND length("encryptedPreview") <= 16000000);

-- Preserve the protected allocator, owner, ACLs, actor/session/school checks,
-- bounded payload, active-year/date validation and mandatory deferred audit.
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
 INSERT INTO public."Guardian"(id,"schoolId","firstName","lastName","middleName",phone,email,telegram)
 SELECT (b->>'guardianId')::uuid,sid,b->'contacts'->0->>'firstName',b->'contacts'->0->>'lastName',b->'contacts'->0->>'middleName',b->'contacts'->0->>'phone',b->'contacts'->0->>'email',b->'contacts'->0->>'telegram' FROM jsonb_array_elements(p_rows) v(b);
 INSERT INTO public."StudentGuardian"(id,"schoolId","studentId","guardianId",relationship,"primaryContact","financialAccess",notifications,"confirmedById")
 SELECT gen_random_uuid(),sid,(b->>'id')::uuid,(b->>'guardianId')::uuid,(b->'contacts'->0->>'relationship')::public."GuardianRelationship",true,false,false,actor FROM jsonb_array_elements(p_rows) v(b);
 INSERT INTO public."ClassEnrollment"(id,"schoolId","studentId","classId","startDate","endDate")
 SELECT gen_random_uuid(),sid,(b->>'id')::uuid,(b->>'classId')::uuid,(b->>'admissionDate')::date,CASE WHEN b->>'status'='WITHDRAWN' THEN (b->>'departureDate')::date ELSE y."endDate"+1 END FROM jsonb_array_elements(p_rows) v(b);
 UPDATE public."Student" s SET status=(b->>'status')::public."StudentStatus","departureDate"=CASE WHEN b->>'status'='WITHDRAWN' THEN (b->>'departureDate')::date END,"departureNote"=COALESCE(b->>'departureNote','') FROM jsonb_array_elements(p_rows) v(b) WHERE s.id=(b->>'id')::uuid AND s."schoolId"=sid;
 RETURN n;
END $$;

REVOKE ALL ON FUNCTION import_pupil_directory(uuid,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION import_pupil_directory(uuid,uuid,uuid,jsonb) TO maktabcrm_app;
COMMIT;
