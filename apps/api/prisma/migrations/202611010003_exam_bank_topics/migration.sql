BEGIN;
CREATE TABLE "ExamBankTopic" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "schoolId" text NOT NULL,
  "subjectId" uuid NOT NULL,
  grade integer NOT NULL CHECK (grade BETWEEN 1 AND 11),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100 AND name=btrim(name) AND name !~ '[[:cntrl:]]'),
  "createdById" uuid NOT NULL,
  "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
  FOREIGN KEY ("subjectId","schoolId") REFERENCES "Subject"(id,"schoolId") ON DELETE RESTRICT,
  FOREIGN KEY ("createdById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT,
  UNIQUE ("schoolId","subjectId",grade,name)
);
GRANT SELECT,INSERT ON "ExamBankTopic" TO maktabcrm_app;
CREATE FUNCTION exam_bank_topic_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(
  SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" AND u."schoolId"=NEW."schoolId"
  WHERE a."entityId"=NEW.id::text AND a.action='EXAM_TOPIC_CREATED' AND u.id=NEW."createdById" AND u.active
  AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint
  AND (u.role='DIRECTOR' OR EXISTS(
    SELECT 1 FROM "StaffProfile" s WHERE s."userId"=u.id AND s."schoolId"=u."schoolId" AND s.active
    AND s."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date
    AND (s."endDate" IS NULL OR s."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
    AND ((u.role='ASSISTANT' AND s."staffType"='OIBDO' AND s."employmentStatus"='ACTIVE')
     OR (u.role='TEACHER' AND s.kind='TEACHER' AND s."employmentStatus" IN('ACTIVE','PROBATION') AND EXISTS(
      SELECT 1 FROM "StaffSubject" ss WHERE ss."schoolId"=NEW."schoolId" AND ss."staffId"=s.id AND ss."subjectId"=NEW."subjectId" AND ss.active)))))
 ) THEN RAISE EXCEPTION 'Required exam topic audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER exam_bank_topic_audit AFTER INSERT ON "ExamBankTopic" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_bank_topic_audit();
REVOKE ALL ON FUNCTION exam_bank_topic_audit() FROM PUBLIC;
COMMIT;
