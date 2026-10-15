-- Preserve the counter, its value, every identity and all runtime column grants.
-- This invoker trigger checks the INSERT's effective role before the allocator
-- (which is a definer trigger). Runtime still cannot supply studentNo directly.
CREATE FUNCTION student_number_input_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW."studentNo" IS NOT NULL AND current_user <> 'maktabcrm_migrator' THEN
  RAISE EXCEPTION 'Student number is server assigned';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER student_number_input_validate BEFORE INSERT ON "Student"
FOR EACH ROW EXECUTE FUNCTION student_number_input_guard();
REVOKE ALL ON FUNCTION student_number_input_guard() FROM PUBLIC;

CREATE OR REPLACE FUNCTION student_number_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allocated NUMERIC;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW."studentNo" IS DISTINCT FROM OLD."studentNo" OR NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
   RAISE EXCEPTION 'Student identity is immutable';
  END IF;
  RETURN NEW;
 END IF;
 INSERT INTO public."StudentNumberCounter" ("schoolId") VALUES (NEW."schoolId") ON CONFLICT DO NOTHING;
 IF NEW."studentNo" IS NOT NULL THEN
  -- student_number_input_validate independently requires the trusted INSERT
  -- role; neither runtime column privileges nor immutability are loosened.
  allocated := substring(NEW."studentNo" FROM '^MAKTAB([0-9]+)$')::numeric;
  IF allocated IS NOT NULL THEN
   UPDATE public."StudentNumberCounter" SET "nextValue"=allocated+1
    WHERE "schoolId"=NEW."schoolId" AND "nextValue"<=allocated;
  END IF;
 ELSE
  UPDATE public."StudentNumberCounter" SET "nextValue"="nextValue"+1
   WHERE "schoolId"=NEW."schoolId" RETURNING "nextValue"-1 INTO allocated;
  NEW."studentNo" := 'MAKTAB' || allocated::text;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION student_number_guard() FROM PUBLIC;

-- The only definer entry point for runtime batch allocation. Its payload has
-- no studentNo, userId, version, school/actor/session or privilege fields.
CREATE FUNCTION import_student_batch(p_school text,p_import uuid,p_actor uuid,p_session uuid,p_rows jsonb)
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
 AND s."expiresAt">clock_timestamp() AND s."lastSeenAt">clock_timestamp()-interval '30 minutes'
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
REVOKE ALL ON FUNCTION import_student_batch(text,uuid,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION import_student_batch(text,uuid,uuid,uuid,jsonb) TO maktabcrm_app;
