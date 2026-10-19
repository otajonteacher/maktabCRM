BEGIN;
-- CreateTable
CREATE TABLE "ExamQuestion" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectId" UUID NOT NULL,
    "grade" INTEGER NOT NULL,
    "topic" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "answer" INTEGER,
    "maxPoints" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Exam" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "requestKey" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "academicYearId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "duration" INTEGER NOT NULL,
    "roomId" UUID,
    "invigilatorId" UUID,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "passingPercent" INTEGER NOT NULL DEFAULT 60,
    "maximumAttempts" INTEGER NOT NULL DEFAULT 2,
    "retakeRule" TEXT NOT NULL DEFAULT 'BEST',
    "countInJournal" BOOLEAN NOT NULL DEFAULT false,
    "assessmentKind" TEXT NOT NULL DEFAULT 'CONTROL',
    "conflictReason" TEXT NOT NULL DEFAULT '',
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamScope" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "mode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teacherId" UUID NOT NULL,
    "journalLessonId" UUID,
    "assessmentId" UUID,

    CONSTRAINT "ExamScope_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamVariant" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "maxPoints" INTEGER NOT NULL,

    CONSTRAINT "ExamVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamParticipant" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" UUID NOT NULL,
    "scopeId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "classCode" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "studentNo" TEXT NOT NULL,
    "variantId" UUID NOT NULL,

    CONSTRAINT "ExamParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamAttempt" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "availableFrom" TIMESTAMPTZ(3) NOT NULL,
    "availableUntil" TIMESTAMPTZ(3) NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'CREATED',
    "startedAt" TIMESTAMPTZ(3),
    "deadline" TIMESTAMPTZ(3),
    "submittedAt" TIMESTAMPTZ(3),
    "answers" JSONB NOT NULL,
    "grading" JSONB NOT NULL,
    "rawScore" INTEGER,
    "percent" INTEGER,
    "note" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ExamAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamDecision" (
    "id" UUID NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamQuestion_schoolId_subjectId_grade_active_idx" ON "ExamQuestion"("schoolId", "subjectId", "grade", "active");

-- CreateIndex
CREATE UNIQUE INDEX "ExamQuestion_id_schoolId_key" ON "ExamQuestion"("id", "schoolId");

-- CreateIndex
CREATE INDEX "Exam_schoolId_academicYearId_termId_startsAt_idx" ON "Exam"("schoolId", "academicYearId", "termId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Exam_id_schoolId_key" ON "Exam"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Exam_schoolId_requestKey_key" ON "Exam"("schoolId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "ExamScope_assessmentId_key" ON "ExamScope"("assessmentId");

-- CreateIndex
CREATE INDEX "ExamScope_schoolId_teacherId_examId_idx" ON "ExamScope"("schoolId", "teacherId", "examId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamScope_id_schoolId_key" ON "ExamScope"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamScope_examId_sourceId_key" ON "ExamScope"("examId", "sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamVariant_id_examId_schoolId_key" ON "ExamVariant"("id", "examId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamVariant_examId_name_key" ON "ExamVariant"("examId", "name");

-- CreateIndex
CREATE INDEX "ExamParticipant_schoolId_studentId_examId_idx" ON "ExamParticipant"("schoolId", "studentId", "examId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamParticipant_examId_studentId_schoolId_key" ON "ExamParticipant"("examId", "studentId", "schoolId");

-- CreateIndex
CREATE INDEX "ExamAttempt_schoolId_examId_studentId_idx" ON "ExamAttempt"("schoolId", "examId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamAttempt_id_schoolId_key" ON "ExamAttempt"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "ExamAttempt_examId_studentId_number_key" ON "ExamAttempt"("examId", "studentId", "number");

-- CreateIndex
CREATE INDEX "ExamDecision_schoolId_examId_createdAt_idx" ON "ExamDecision"("schoolId", "examId", "createdAt");

-- AddForeignKey
ALTER TABLE "ExamScope" ADD CONSTRAINT "ExamScope_examId_schoolId_fkey" FOREIGN KEY ("examId", "schoolId") REFERENCES "Exam"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamVariant" ADD CONSTRAINT "ExamVariant_examId_schoolId_fkey" FOREIGN KEY ("examId", "schoolId") REFERENCES "Exam"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamParticipant" ADD CONSTRAINT "ExamParticipant_examId_schoolId_fkey" FOREIGN KEY ("examId", "schoolId") REFERENCES "Exam"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamParticipant" ADD CONSTRAINT "ExamParticipant_scopeId_schoolId_fkey" FOREIGN KEY ("scopeId", "schoolId") REFERENCES "ExamScope"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamAttempt" ADD CONSTRAINT "ExamAttempt_examId_schoolId_fkey" FOREIGN KEY ("examId", "schoolId") REFERENCES "Exam"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamDecision" ADD CONSTRAINT "ExamDecision_examId_schoolId_fkey" FOREIGN KEY ("examId", "schoolId") REFERENCES "Exam"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ExamQuestion" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id), ADD FOREIGN KEY ("subjectId","schoolId") REFERENCES "Subject"(id,"schoolId"), ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"(id,"schoolId"), ADD CHECK (grade BETWEEN 1 AND 11 AND difficulty IN ('EASY','MEDIUM','HARD') AND kind IN ('CHOICE','WRITTEN') AND "maxPoints" BETWEEN 1 AND 1000 AND version>=0 AND length(text) BETWEEN 1 AND 4000 AND jsonb_typeof(options)='array' AND (kind='WRITTEN' AND answer IS NULL AND jsonb_array_length(options)=0 OR kind='CHOICE' AND answer IS NOT NULL AND jsonb_array_length(options) BETWEEN 2 AND 6 AND answer>=0 AND answer<jsonb_array_length(options)));
ALTER TABLE "Exam" ADD FOREIGN KEY ("schoolId") REFERENCES "School"(id), ADD FOREIGN KEY ("academicYearId","schoolId") REFERENCES "AcademicYear"(id,"schoolId"), ADD FOREIGN KEY ("termId","schoolId") REFERENCES "Term"(id,"schoolId"), ADD FOREIGN KEY ("subjectId","schoolId") REFERENCES "Subject"(id,"schoolId"), ADD FOREIGN KEY ("roomId","schoolId") REFERENCES "Room"(id,"schoolId"), ADD FOREIGN KEY ("invigilatorId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"), ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"(id,"schoolId"), ADD CHECK (kind IN ('ENTRY','INTERIM','QUARTER','ANNUAL','OTHER') AND mode IN ('PAPER','ONLINE') AND status IN ('DRAFT','PLANNED','GRADING','APPROVED','PUBLISHED','CANCELLED') AND "startsAt"<"endsAt" AND duration BETWEEN 5 AND 360 AND "passingPercent" BETWEEN 0 AND 100 AND "maximumAttempts" BETWEEN 1 AND 5 AND "retakeRule" IN ('BEST','LAST') AND "assessmentKind" IN ('CURRENT','CONTROL') AND version>=0);
ALTER TABLE "ExamScope" ADD FOREIGN KEY ("teacherId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"), ADD FOREIGN KEY ("journalLessonId","schoolId") REFERENCES "JournalLesson"(id,"schoolId"), ADD FOREIGN KEY ("assessmentId","schoolId") REFERENCES "JournalAssessment"(id,"schoolId"), ADD CHECK (mode IN ('WHOLE_CLASS','INTERNAL_GROUP','LEVEL_GROUP'));
ALTER TABLE "ExamParticipant" ADD FOREIGN KEY ("studentId","schoolId") REFERENCES "Student"(id,"schoolId"), ADD FOREIGN KEY ("classId","schoolId") REFERENCES "SchoolClass"(id,"schoolId"), ADD FOREIGN KEY ("variantId","examId","schoolId") REFERENCES "ExamVariant"(id,"examId","schoolId");
ALTER TABLE "ExamAttempt" ADD FOREIGN KEY ("examId","studentId","schoolId") REFERENCES "ExamParticipant"("examId","studentId","schoolId"), ADD FOREIGN KEY ("variantId","examId","schoolId") REFERENCES "ExamVariant"(id,"examId","schoolId"), ADD CHECK (number BETWEEN 1 AND 5 AND state IN ('CREATED','ACTIVE','SUBMITTED','GRADED','ABSENT') AND "availableFrom"<"availableUntil" AND version>=0 AND ("percent" IS NULL OR percent BETWEEN 0 AND 100) AND ("rawScore" IS NULL OR "rawScore">=0) AND (state<>'ACTIVE' OR "startedAt" IS NOT NULL AND deadline IS NOT NULL) AND (state<>'GRADED' OR "rawScore" IS NOT NULL AND percent IS NOT NULL) AND (state<>'ABSENT' OR "rawScore" IS NULL AND percent IS NULL));
ALTER TABLE "ExamDecision" ADD FOREIGN KEY ("createdById","schoolId") REFERENCES "User"(id,"schoolId"), ADD CHECK (kind IN ('APPROVED','PUBLISHED','REOPENED','CANCELLED'));
CREATE FUNCTION exam_history_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e "Exam";
BEGIN
 IF TG_TABLE_NAME='ExamDecision' OR TG_TABLE_NAME='ExamParticipant' THEN RAISE EXCEPTION 'Exam snapshot is immutable'; END IF;
 IF TG_TABLE_NAME='ExamScope' OR TG_TABLE_NAME='ExamVariant' THEN
  SELECT * INTO e FROM "Exam" WHERE id=OLD."examId" AND "schoolId"=OLD."schoolId";
  IF TG_TABLE_NAME='ExamScope' AND TG_OP='UPDATE' AND (to_jsonb(NEW)-'assessmentId')=(to_jsonb(OLD)-'assessmentId') AND OLD."assessmentId" IS NULL AND e.status='GRADING' THEN RETURN NEW; END IF;
  IF e.status<>'DRAFT' THEN RAISE EXCEPTION 'Planned variants and scopes are immutable'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN IF TG_TABLE_NAME IN ('ExamScope','ExamVariant') THEN RETURN OLD; END IF; RAISE EXCEPTION 'Exam history cannot be deleted'; END IF;
 IF TG_TABLE_NAME='Exam' THEN
  IF NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Exam version required'; END IF;
  IF OLD.status<>'DRAFT' AND (to_jsonb(NEW)-ARRAY['status','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version']) THEN RAISE EXCEPTION 'Planned exam identity is immutable'; END IF;
 END IF;
 IF TG_TABLE_NAME='ExamQuestion' AND (NEW.id<>OLD.id OR NEW."schoolId"<>OLD."schoolId" OR NEW.version<>OLD.version+1) THEN RAISE EXCEPTION 'Question version required'; END IF;
 IF TG_TABLE_NAME='ExamAttempt' THEN
  SELECT * INTO e FROM "Exam" WHERE id=OLD."examId" AND "schoolId"=OLD."schoolId";
  IF e.status IN ('APPROVED','PUBLISHED','CANCELLED') OR NEW.version<>OLD.version+1 OR (to_jsonb(NEW)-ARRAY['state','startedAt','deadline','submittedAt','answers','grading','rawScore','percent','note','version']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','startedAt','deadline','submittedAt','answers','grading','rawScore','percent','note','version']) THEN RAISE EXCEPTION 'Attempt history is protected'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION exam_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE entity text; prefix text;
BEGIN
 entity:=CASE WHEN TG_TABLE_NAME='ExamDecision' THEN to_jsonb(NEW)->>'examId' ELSE to_jsonb(NEW)->>'id' END;
 prefix:=CASE WHEN TG_TABLE_NAME='ExamQuestion' THEN 'EXAM_QUESTION_%' WHEN TG_TABLE_NAME='ExamAttempt' THEN 'EXAM_ATTEMPT_%' ELSE 'EXAM_%' END;
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND ((a."entityId"=entity AND a.action LIKE prefix) OR (TG_TABLE_NAME='ExamAttempt' AND a."entityId"=to_jsonb(NEW)->>'examId' AND a.action='EXAM_GRADING_OPENED' AND u.role='DIRECTOR')) AND u.active AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR TG_TABLE_NAME='ExamAttempt' AND u.role IN ('TEACHER','STUDENT'))) THEN RAISE EXCEPTION 'Required exam audit missing'; END IF;
 RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['ExamQuestion','Exam','ExamScope','ExamVariant','ExamParticipant','ExamAttempt','ExamDecision'] LOOP
  EXECUTE format('CREATE TRIGGER exam_history BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION exam_history_guard()',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO maktabcrm_app',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['ExamQuestion','Exam','ExamAttempt','ExamDecision'] LOOP
  EXECUTE format('CREATE CONSTRAINT TRIGGER exam_audit AFTER INSERT OR UPDATE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_required_audit()',t);
 END LOOP;
END $$;
GRANT UPDATE ON "ExamQuestion","Exam","ExamAttempt" TO maktabcrm_app;
GRANT UPDATE ("assessmentId") ON "ExamScope" TO maktabcrm_app;
GRANT DELETE ON "ExamScope","ExamVariant" TO maktabcrm_app;
REVOKE ALL ON FUNCTION exam_history_guard(),exam_required_audit() FROM PUBLIC;
CREATE FUNCTION exam_journal_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE exam_id uuid;
BEGIN
 SELECT "examId" INTO exam_id FROM "ExamScope" WHERE "assessmentId"=NEW."assessmentId" AND "schoolId"=NEW."schoolId";
 IF exam_id IS NOT NULL AND session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=exam_id::text AND a.action IN ('EXAM_APPROVED','EXAM_CANCELLED') AND u.role='DIRECTOR' AND u.active AND u."schoolId"=NEW."schoolId") THEN RAISE EXCEPTION 'Exam journal marks require approval'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER exam_journal_audit AFTER INSERT OR UPDATE ON "JournalMark" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_journal_guard();
REVOKE ALL ON FUNCTION exam_journal_guard() FROM PUBLIC;
CREATE FUNCTION exam_children_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE data jsonb; exam_id uuid; sid text;
BEGIN
 data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END; exam_id:=(data->>'examId')::uuid; sid:=data->>'schoolId';
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "Exam" e JOIN "AuditEvent" a ON a."entityId"=e.id::text JOIN "User" u ON u.id=a."actorId" WHERE e.id=exam_id AND e."schoolId"=sid AND e.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a.xmin=e.xmin AND a.action LIKE 'EXAM_%' AND u.role='DIRECTOR' AND u.active AND u."schoolId"=sid) THEN RAISE EXCEPTION 'Exam child write requires parent audit'; END IF;
 RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['ExamScope','ExamVariant','ExamParticipant'] LOOP EXECUTE format('CREATE CONSTRAINT TRIGGER exam_parent_audit AFTER INSERT OR UPDATE OR DELETE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exam_children_audit()',t); END LOOP; END $$;
ALTER TABLE "ExamVariant" ADD CHECK (jsonb_typeof(questions)='array' AND jsonb_array_length(questions) BETWEEN 1 AND 100 AND "maxPoints" BETWEEN 1 AND 100000);
CREATE UNIQUE INDEX "ExamScope_id_examId_schoolId_key" ON "ExamScope"(id,"examId","schoolId");
ALTER TABLE "ExamParticipant" ADD FOREIGN KEY ("scopeId","examId","schoolId") REFERENCES "ExamScope"(id,"examId","schoolId");
REVOKE ALL ON FUNCTION exam_children_audit() FROM PUBLIC;
ALTER TABLE "ExamDecision" ADD COLUMN revision integer NOT NULL CHECK(revision>=0);
CREATE UNIQUE INDEX "ExamDecision_examId_revision_key" ON "ExamDecision"("examId",revision);
CREATE FUNCTION exam_scope_source_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE e "Exam";
BEGIN
 SELECT * INTO e FROM "Exam" WHERE id=NEW."examId" AND "schoolId"=NEW."schoolId";
 IF NEW.mode='WHOLE_CLASS' THEN
  IF NOT EXISTS(SELECT 1 FROM "ClassTeachingPlan" p JOIN "SchoolClass" c ON c.id=p."classId" AND c."schoolId"=p."schoolId" WHERE p.id=NEW."sourceId" AND p."schoolId"=NEW."schoolId" AND p."subjectId"=e."subjectId" AND c."academicYearId"=e."academicYearId" AND p.mode='WHOLE_CLASS') THEN RAISE EXCEPTION 'Exam plan source mismatch'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM "TeachingGroup" g JOIN "GroupScheme" s ON s.id=g."schemeId" AND s."schoolId"=g."schoolId" WHERE g.id=NEW."sourceId" AND g."schoolId"=NEW."schoolId" AND s."subjectId"=e."subjectId" AND s."academicYearId"=e."academicYearId" AND s.mode::text=NEW.mode) THEN RAISE EXCEPTION 'Exam group source mismatch'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER exam_scope_source BEFORE INSERT ON "ExamScope" FOR EACH ROW EXECUTE FUNCTION exam_scope_source_guard();
REVOKE ALL ON FUNCTION exam_scope_source_guard() FROM PUBLIC;
CREATE INDEX "ExamAttempt_open_windows_idx" ON "ExamAttempt"("schoolId","availableFrom","availableUntil") WHERE state IN ('CREATED','ACTIVE');
COMMIT;
