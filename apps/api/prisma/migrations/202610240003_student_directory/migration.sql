BEGIN;
ALTER TABLE "Student" ADD COLUMN "departureDate" date, ADD COLUMN "departureNote" text NOT NULL DEFAULT '';
ALTER TABLE "Student" ADD CONSTRAINT "Student_departure_note" CHECK (length("departureNote")<=300);
GRANT INSERT ("departureDate","departureNote"), UPDATE ("departureDate","departureNote") ON "Student" TO maktabcrm_app;
-- Keep all existing codes and the same monotonic numeric allocator. Only future
-- automatic numbers change format. No runtime permission to supply an identity.
ALTER TABLE "Student" DROP CONSTRAINT "Student_fields";
ALTER TABLE "Student" ADD CONSTRAINT "Student_fields" CHECK ("studentNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' AND length(btrim("firstName")) BETWEEN 1 AND 100 AND length(btrim("lastName")) BETWEEN 1 AND 100 AND length("middleName")<=100 AND "version">=0 AND ("birthDate" IS NULL OR "birthDate" BETWEEN DATE '1900-01-01' AND (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date));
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
 IF NEW."studentNo" IS NOT NULL THEN
  -- The invoker trigger still restricts supplied numbers to trusted inserts.
  allocated := substring(NEW."studentNo" FROM '^(?:MAKTAB|stud)([0-9]+)$')::numeric;
  INSERT INTO public."StudentNumberCounter" ("schoolId","nextValue")
  SELECT NEW."schoolId",coalesce(allocated,0)+1
  WHERE NOT EXISTS (SELECT 1 FROM public."StudentNumberCounter"
    WHERE "schoolId"=NEW."schoolId" AND "nextValue">coalesce(allocated,0))
  ON CONFLICT ("schoolId") DO UPDATE SET "nextValue"=EXCLUDED."nextValue"
   WHERE public."StudentNumberCounter"."nextValue"<EXCLUDED."nextValue";
 ELSE
  -- One atomic upsert handles both the first manual pupil and concurrent
  -- allocations, sharing the existing NUMERIC counter with imports.
  INSERT INTO public."StudentNumberCounter" ("schoolId","nextValue") VALUES (NEW."schoolId",2)
  ON CONFLICT ("schoolId") DO UPDATE SET "nextValue"=public."StudentNumberCounter"."nextValue"+1
  RETURNING "nextValue"-1 INTO allocated;
  NEW."studentNo" := 'stud' || repeat('0',GREATEST(0,4-length(allocated::text))) || allocated::text;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION student_number_guard() FROM PUBLIC;

CREATE OR REPLACE FUNCTION student_enrollment_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE child "Student"%ROWTYPE; target "SchoolClass"%ROWTYPE; year "AcademicYear"%ROWTYPE; peak INTEGER;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO child FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO target FROM "SchoolClass" WHERE "id"=NEW."classId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO year FROM "AcademicYear" WHERE "id"=target."academicYearId";
  IF TG_OP='UPDATE' THEN
    IF NEW."startDate"<>OLD."startDate" OR NEW."classId"<>OLD."classId" OR NEW."studentId"<>OLD."studentId" OR NEW."schoolId"<>OLD."schoolId" OR NEW."endDate">OLD."endDate" OR OLD."endDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date THEN RAISE EXCEPTION 'Enrollment history immutable'; END IF;
  ELSE
    IF NOT target."active" OR year."status" NOT IN ('DRAFT','ACTIVE') OR child."status" NOT IN ('ACTIVE','PROBATION') THEN RAISE EXCEPTION 'Active student class required'; END IF;
  END IF;
  IF child."birthDate" IS NULL OR NEW."startDate"<child."birthDate" OR NEW."startDate"<year."startDate" OR NEW."endDate">year."endDate"+1 OR NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date THEN RAISE EXCEPTION 'Enrollment dates invalid'; END IF;
  WITH events AS (
    SELECT GREATEST("startDate",NEW."startDate") AS day,1 AS delta FROM "ClassEnrollment" WHERE "classId"=target."id" AND "id"<>NEW."id" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate"
    UNION ALL SELECT LEAST("endDate",NEW."endDate"),-1 FROM "ClassEnrollment" WHERE "classId"=target."id" AND "id"<>NEW."id" AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate"
    UNION ALL SELECT NEW."startDate",1 UNION ALL SELECT NEW."endDate",-1
  ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY day) AS seats FROM events GROUP BY day)
  SELECT COALESCE(MAX(seats),0) INTO peak FROM totals;
  IF peak>target."capacity" THEN RAISE EXCEPTION 'Class capacity exceeded'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION group_member_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g "TeachingGroup"; p "ClassTeachingPlan"; e "ClassEnrollment"; s "Student"; peak int;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  SELECT * INTO g FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schemeId"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO p FROM "ClassTeachingPlan" WHERE "id"=NEW."planId" AND "schemeId"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO e FROM "ClassEnrollment" WHERE "id"=NEW."enrollmentId" AND "schoolId"=NEW."schoolId";
  IF g."id" IS NULL OR p."id" IS NULL OR e."id" IS NULL OR e."studentId"<>NEW."studentId" OR e."classId"<>p."classId" OR (NEW."startDate"<NEW."endDate" AND (NEW."startDate"<GREATEST(g."startDate",p."startDate",e."startDate") OR NEW."endDate">LEAST(g."endDate",p."endDate",e."endDate"))) THEN RAISE EXCEPTION 'Member source/range invalid'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."schemeId",NEW."groupId",NEW."planId",NEW."studentId",NEW."enrollmentId",NEW."startDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."groupId",OLD."planId",OLD."studentId",OLD."enrollmentId",OLD."startDate",OLD."createdAt") OR NEW."endDate">OLD."endDate" THEN RAISE EXCEPTION 'Member history immutable'; END IF;
    -- Closing a source enrollment/plan before the member began retains a zero-length cancelled row.
    RETURN NEW;
  END IF;
  SELECT * INTO s FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId";
  IF s."status" NOT IN ('ACTIVE','PROBATION') OR NOT g."active" OR NOT EXISTS (SELECT 1 FROM "GroupScheme" gs JOIN "AcademicYear" y ON y."id"=gs."academicYearId" WHERE gs."id"=NEW."schemeId" AND gs."active" AND y."status" IN ('DRAFT','ACTIVE')) OR NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'Member inactive/date invalid'; END IF;
  IF NOT COALESCE((SELECT range_agg(daterange("startDate","endDate",'[)')) @> daterange(NEW."startDate",NEW."endDate",'[)') FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."groupId" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate"),false) THEN RAISE EXCEPTION 'Member teacher coverage required'; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION internal_group_budget(scheme_id uuid, school_id text, first_date date, last_date date, exclude_id uuid DEFAULT NULL)
RETURNS TABLE(pupils int,reserved int,remaining int) LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
 WITH scope AS (
   SELECT p."classId",GREATEST(first_date,LEAST((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date,last_date-1)) AS d
   FROM "GroupScheme" s JOIN "ClassTeachingPlan" p ON p."schemeId"=s."id" AND p."schoolId"=s."schoolId"
   WHERE s."id"=scheme_id AND s."schoolId"=school_id AND s."mode"='INTERNAL_GROUP' LIMIT 1
 ), count_pupils AS (
   SELECT COUNT(*)::int n FROM "ClassEnrollment" e JOIN "Student" s ON s."id"=e."studentId" AND s."schoolId"=e."schoolId",scope
   WHERE e."schoolId"=school_id AND e."classId"=scope."classId" AND s."status" IN ('ACTIVE','PROBATION') AND e."startDate"<=scope.d AND e."endDate">scope.d
 ), events AS (
   SELECT GREATEST(g."startDate",first_date) d,g."capacity" delta FROM "TeachingGroup" g
   WHERE g."schemeId"=scheme_id AND g."schoolId"=school_id AND g."active" AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g."id"<>exclude_id) AND g."startDate"<last_date AND g."endDate">first_date
   UNION ALL
   SELECT LEAST(g."endDate",last_date),-g."capacity" FROM "TeachingGroup" g
   WHERE g."schemeId"=scheme_id AND g."schoolId"=school_id AND g."active" AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g."id"<>exclude_id) AND g."startDate"<last_date AND g."endDate">first_date
 ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY d) n FROM events GROUP BY d), reserved AS (SELECT COALESCE(MAX(n),0)::int n FROM totals)
 SELECT count_pupils.n,reserved.n,GREATEST(0,count_pupils.n-reserved.n) FROM count_pupils,reserved;
$$;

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
 SELECT (row->>'id')::uuid,p_school,'stud'||repeat('0',GREATEST(0,4-length((first_number+ordinal-1)::text)))||(first_number+ordinal-1)::text,
  row->>'lastName',row->>'firstName',row->>'middleName',(row->>'birthDate')::date,
  (row->>'gender')::public."StudentGender",(row->>'status')::public."StudentStatus",p_import
 FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(row,ordinal) ORDER BY ordinal;
 RETURN n;
END $$;

-- Revocation follows every withdrawal, including legacy and direct runtime writes.
-- User.active is deliberately untouched: an administrator block survives return.
CREATE FUNCTION student_departure_sessions() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW."status" IN ('WITHDRAWN','GRADUATED') AND (TG_OP='INSERT' OR OLD."status" IS DISTINCT FROM NEW."status") AND NEW."userId" IS NOT NULL THEN
  PERFORM id FROM public."User" WHERE id=NEW."userId" FOR UPDATE;
  DELETE FROM public."Session" WHERE "userId"=NEW."userId";
  DELETE FROM public."Challenge" WHERE "userId"=NEW."userId";
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER student_departure_revoke AFTER INSERT OR UPDATE OF "status" ON "Student" FOR EACH ROW EXECUTE FUNCTION student_departure_sessions();
REVOKE ALL ON FUNCTION student_departure_sessions() FROM PUBLIC;
-- Up to two contacts, exactly one primary, no automatic access or notification grants.
CREATE OR REPLACE FUNCTION student_guardian_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 PERFORM "id" FROM "Student" WHERE "id"=NEW."studentId" AND "schoolId"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
  IF (SELECT count(*) FROM "StudentGuardian" WHERE "studentId"=NEW."studentId" AND "validTo" IS NULL)>=2 THEN RAISE EXCEPTION 'Two contacts maximum'; END IF;
  IF NOT EXISTS (SELECT 1 FROM "Guardian" WHERE "id"=NEW."guardianId" AND "schoolId"=NEW."schoolId" AND "active") OR NOT EXISTS (SELECT 1 FROM "User" WHERE "id"=NEW."confirmedById" AND "schoolId"=NEW."schoolId" AND "role"='DIRECTOR' AND "active") THEN RAISE EXCEPTION 'Director confirmed active guardian required'; END IF;
 ELSE
  IF OLD."validTo" IS NOT NULL OR NEW."validTo" IS NULL OR NEW."studentId"<>OLD."studentId" OR NEW."guardianId"<>OLD."guardianId" OR NEW."schoolId"<>OLD."schoolId" OR NEW."relationship"<>OLD."relationship" OR NEW."primaryContact"<>OLD."primaryContact" OR NEW."financialAccess"<>OLD."financialAccess" OR NEW."notifications"<>OLD."notifications" OR NEW."confirmedById"<>OLD."confirmedById" OR NEW."validFrom"<>OLD."validFrom" THEN RAISE EXCEPTION 'Guardian link immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
-- Narrow delete permits only a mistaken trial card with a single untouched
-- admission and no taught class or personal history. All FK guards remain.
CREATE FUNCTION student_delete_unused(actor uuid,sess uuid,pupil uuid,expected int) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text; s public."Student"; e public."ClassEnrollment";
BEGIN
 sid=public.users_admin_school(actor,sess);
 PERFORM "id" FROM public."School" WHERE "id"=sid FOR UPDATE;
 SELECT * INTO s FROM public."Student" WHERE id=pupil AND "schoolId"=sid FOR UPDATE;
 IF s.id IS NULL OR s.version<>expected THEN RETURN 0; END IF;
 IF s.status<>'PROBATION' OR s."userId" IS NOT NULL THEN RETURN -1; END IF;
 IF (SELECT count(*) FROM public."ClassEnrollment" WHERE "studentId"=pupil)<>1 THEN RETURN -1; END IF;
 SELECT * INTO e FROM public."ClassEnrollment" WHERE "studentId"=pupil;
 IF e."endDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR EXISTS(SELECT 1 FROM public."ClassTeachingPlan" WHERE "classId"=e."classId") OR EXISTS(SELECT 1 FROM public."JournalLesson" WHERE "scopeId"=e."classId") OR EXISTS(SELECT 1 FROM public."CommunicationRecipient" WHERE pupil=ANY("studentIds") OR ("profileKind"='STUDENT' AND "profileId"=pupil)) OR EXISTS(SELECT 1 FROM public."GroupMember" WHERE "studentId"=pupil) OR EXISTS(SELECT 1 FROM public."StudentGuardian" WHERE "studentId"=pupil AND ("validTo" IS NOT NULL OR "financialAccess" OR "notifications")) THEN RETURN -1; END IF;
 -- Deletion of contact links and the sole mistaken admission is allowed only
 -- inside this function. Any other FK reference aborts the whole subtransaction.
 BEGIN
  DELETE FROM public."StudentGuardian" WHERE "studentId"=pupil;
  DELETE FROM public."ClassEnrollment" WHERE "studentId"=pupil;
  DELETE FROM public."Student" WHERE id=pupil;
 EXCEPTION WHEN foreign_key_violation THEN RETURN -1;
 END;
 RETURN 1;
END $$;
REVOKE ALL ON FUNCTION student_delete_unused(uuid,uuid,uuid,int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION student_delete_unused(uuid,uuid,uuid,int) TO maktabcrm_app;

-- Bounded managed import. No supplied identity, role, user or guardian access.
CREATE FUNCTION import_pupil_directory(actor uuid,sess uuid,job uuid,p_rows jsonb) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text; j public."TeacherImport"; n int; first_number numeric; y public."AcademicYear";
BEGIN
 PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;
 PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
 sid=public.users_admin_school(actor,sess);
 PERFORM id FROM public."School" WHERE id=sid FOR UPDATE;
 SELECT * INTO j FROM public."TeacherImport" WHERE id=job AND "schoolId"=sid AND "actorId"=actor AND "sessionId"=sess FOR UPDATE;
 IF j.id IS NULL OR j.status<>'READY' OR j."templateVersion"<>'maktabcrm:pupils:v1' OR j."expiresAt"<=clock_timestamp() OR j."encryptedPreview" IS NULL THEN RAISE EXCEPTION 'Import unavailable'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' OR octet_length(p_rows::text)>4194304 THEN RAISE EXCEPTION 'Invalid import rows'; END IF;
 n=jsonb_array_length(p_rows);
 IF n<1 OR n>500 OR n>j.total THEN RAISE EXCEPTION 'Invalid import size'; END IF;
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
 INSERT INTO public."StudentNumberCounter"("schoolId") VALUES(sid) ON CONFLICT DO NOTHING;
 UPDATE public."StudentNumberCounter" SET "nextValue"="nextValue"+n WHERE "schoolId"=sid RETURNING "nextValue"-n INTO first_number;
 INSERT INTO public."Student"(id,"schoolId","studentNo","firstName","lastName","middleName","birthDate",gender,status,"importId")
 SELECT (b->>'id')::uuid,sid,'stud'||repeat('0',GREATEST(0,4-length((first_number+ordinal-1)::text)))||(first_number+ordinal-1)::text,b->>'firstName',b->>'lastName',b->>'middleName',(b->>'birthDate')::date,(b->>'gender')::public."StudentGender",'ACTIVE',job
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

CREATE FUNCTION student_delete_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=OLD.id::text AND a.action='STUDENT_DELETED' AND u.role='DIRECTOR' AND u.active AND u."schoolId"=OLD."schoolId") THEN RAISE EXCEPTION 'Required pupil deletion audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER student_delete_audit AFTER DELETE ON "Student" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION student_delete_required_audit();
REVOKE ALL ON FUNCTION student_delete_required_audit() FROM PUBLIC;

-- Saved lesson snapshots remain immutable history, but cannot authorize a new
-- mark/attendance after the pupil's attending interval was closed.
CREATE FUNCTION student_journal_membership_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE day date; class_id uuid;
BEGIN
 SELECT date INTO day FROM public."JournalLesson" WHERE id=NEW."lessonId" AND "schoolId"=NEW."schoolId";
 IF TG_TABLE_NAME='JournalParticipant' THEN class_id=NEW."classId";
 ELSE SELECT "classId" INTO class_id FROM public."JournalParticipant" WHERE "lessonId"=NEW."lessonId" AND "studentId"=NEW."studentId" AND "schoolId"=NEW."schoolId"; END IF;
 IF NOT EXISTS(SELECT 1 FROM public."ClassEnrollment" WHERE "studentId"=NEW."studentId" AND "schoolId"=NEW."schoolId" AND "classId"=class_id AND "startDate"<=day AND "endDate">day) THEN RAISE EXCEPTION 'Pupil not attending on lesson date'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER student_journal_mark_attending BEFORE INSERT OR UPDATE ON "JournalMark" FOR EACH ROW EXECUTE FUNCTION student_journal_membership_guard();
CREATE TRIGGER student_journal_attendance_attending BEFORE INSERT OR UPDATE ON "JournalParticipant" FOR EACH ROW EXECUTE FUNCTION student_journal_membership_guard();
REVOKE ALL ON FUNCTION student_journal_membership_guard() FROM PUBLIC;

CREATE FUNCTION pupil_import_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user='maktabcrm_app' AND EXISTS(SELECT 1 FROM public."TeacherImport" j WHERE j.id=NEW."importId" AND j."templateVersion"='maktabcrm:pupils:v1') AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW."importId"::text AND a.action='PUPIL_IMPORT_COMPLETED' AND u.role='DIRECTOR' AND u.active AND u."schoolId"=NEW."schoolId") THEN RAISE EXCEPTION 'Required pupil import audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER pupil_import_audit AFTER INSERT ON "Student" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN(NEW."importId" IS NOT NULL) EXECUTE FUNCTION pupil_import_required_audit();
REVOKE ALL ON FUNCTION pupil_import_required_audit() FROM PUBLIC;

COMMIT;
