BEGIN;
ALTER TABLE "ClassTeachingPlan" ADD COLUMN "splitKey" uuid;
ALTER TABLE "ClassTeachingPlan" ADD CHECK("splitKey" IS NULL OR mode='WHOLE_CLASS');
CREATE TABLE "TeachingRequirement"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"classId" uuid NOT NULL,"subjectId" uuid NOT NULL,"weeklyHours" int NOT NULL CHECK("weeklyHours" BETWEEN 0 AND 30),version int NOT NULL DEFAULT 0,UNIQUE("schoolId","classId","subjectId"),FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("subjectId","schoolId") REFERENCES "Subject"(id,"schoolId") ON DELETE RESTRICT);
INSERT INTO "TeachingRequirement"(id,"schoolId","classId","subjectId","weeklyHours") SELECT gen_random_uuid(),p."schoolId",p."classId",p."subjectId",p."weeklyHours" FROM (SELECT DISTINCT ON("schoolId","classId","subjectId") * FROM "ClassTeachingPlan" WHERE "startDate"<"endDate" ORDER BY "schoolId","classId","subjectId","endDate" DESC,"startDate" DESC) p;
CREATE TABLE "TeachingAssignmentJob"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"actorId" uuid NOT NULL,"academicYearId" uuid NOT NULL,fingerprint text NOT NULL CHECK(length(fingerprint)=64),payload jsonb NOT NULL CHECK(octet_length(payload::text)<=1048576),result jsonb,"expiresAt" timestamptz NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT,FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"(id,"schoolId") ON DELETE RESTRICT);
CREATE INDEX "TeachingAssignmentJob_schoolId_actorId_createdAt_idx" ON "TeachingAssignmentJob"("schoolId","actorId","createdAt");
-- Ordinary plans still cannot overlap. Only two deliberately linked allocations
-- of the same whole-class lesson may share dates, with distinct teachers.
ALTER TABLE "ClassTeachingPlan" DROP CONSTRAINT teaching_plan_no_overlap;
CREATE FUNCTION teaching_split_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."splitKey" IS DISTINCT FROM OLD."splitKey" THEN RAISE EXCEPTION 'Split identity immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER teaching_split_identity BEFORE UPDATE ON "ClassTeachingPlan" FOR EACH ROW EXECUTE FUNCTION teaching_split_identity();
CREATE FUNCTION teaching_split_final() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM "ClassTeachingPlan" a JOIN "ClassTeachingPlan" b ON a.id<b.id AND a."classId"=b."classId" AND a."subjectId"=b."subjectId" AND a."startDate"<b."endDate" AND b."startDate"<a."endDate" AND a."startDate"<a."endDate" AND b."startDate"<b."endDate" WHERE a."classId"=NEW."classId" AND a."subjectId"=NEW."subjectId" AND (a."splitKey" IS NULL OR b."splitKey" IS NULL OR a."splitKey"<>b."splitKey" OR a.mode<>'WHOLE_CLASS' OR b.mode<>'WHOLE_CLASS' OR a."teacherId"=b."teacherId")) THEN RAISE EXCEPTION 'TEACHING_PLAN_OVERLAP'; END IF;
 IF EXISTS(SELECT 1 FROM "ClassTeachingPlan" a JOIN "ClassTeachingPlan" b ON b."classId"=a."classId" AND b."subjectId"=a."subjectId" AND b."startDate"<=a."startDate" AND b."endDate">a."startDate" WHERE a."classId"=NEW."classId" AND a."subjectId"=NEW."subjectId" AND a."startDate"<a."endDate" GROUP BY a.id HAVING count(*)>2 OR sum(b."weeklyHours")>30) THEN RAISE EXCEPTION 'TEACHING_SPLIT_LIMIT'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER teaching_split_overlap AFTER INSERT OR UPDATE ON "ClassTeachingPlan" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION teaching_split_final();
CREATE FUNCTION teaching_requirement_identity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF (NEW.id,NEW."schoolId",NEW."classId",NEW."subjectId") IS DISTINCT FROM(OLD.id,OLD."schoolId",OLD."classId",OLD."subjectId") OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Teaching requirement identity/version'; END IF; RETURN NEW; END $$;
CREATE TRIGGER teaching_requirement_identity BEFORE UPDATE ON "TeachingRequirement" FOR EACH ROW EXECUTE FUNCTION teaching_requirement_identity();
CREATE FUNCTION teaching_assignment_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$ BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action='TEACHING_REQUIREMENT_SAVED' AND u."schoolId"=NEW."schoolId" AND u.active AND (u.role='DIRECTOR' OR u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=u.id AND p."schoolId"=u."schoolId" AND p.active AND p."employmentStatus"='ACTIVE' AND p."staffType" IN('OIBDO','MMIBDO') AND p."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) THEN RAISE EXCEPTION 'Teaching requirement audit required'; END IF; RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER teaching_requirement_audit AFTER INSERT OR UPDATE ON "TeachingRequirement" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION teaching_assignment_audit();
REVOKE ALL ON "TeachingRequirement","TeachingAssignmentJob" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "TeachingRequirement","TeachingAssignmentJob" TO maktabcrm_app;
GRANT UPDATE("weeklyHours",version) ON "TeachingRequirement" TO maktabcrm_app;
GRANT UPDATE(result) ON "TeachingAssignmentJob" TO maktabcrm_app;
REVOKE ALL ON FUNCTION teaching_split_identity(),teaching_split_final(),teaching_requirement_identity(),teaching_assignment_audit() FROM PUBLIC;
COMMIT;
