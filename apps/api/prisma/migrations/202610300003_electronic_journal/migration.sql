BEGIN;
ALTER TABLE "JournalAssessment" ADD COLUMN "typeCode" text CHECK(length("typeCode") BETWEEN 1 AND 8);
DROP INDEX "JournalAssessment_daily";
CREATE UNIQUE INDEX "JournalAssessment_daily" ON "JournalAssessment"("lessonId") WHERE kind='CURRENT' AND "rootId" IS NULL AND name='Joriy baholash';
ALTER TABLE "JournalAssessment" DROP CONSTRAINT "JournalAssessment_kind_check";
ALTER TABLE "JournalAssessment" ADD CHECK (kind IN ('CURRENT','CONTROL','FINAL'));
ALTER TABLE "Subject" ADD COLUMN graded boolean NOT NULL DEFAULT true;
ALTER TABLE "GradingPolicy" ALTER COLUMN "subjectId" DROP NOT NULL;
ALTER TABLE "GradingPolicy" ADD COLUMN settings jsonb;
ALTER TABLE "GradingPolicy" ADD CHECK ("subjectId" IS NOT NULL OR ("classId" IS NULL AND settings IS NOT NULL));
ALTER TABLE "JournalLesson" ADD COLUMN homework text NOT NULL DEFAULT '' CHECK(length(homework)<=1000);
CREATE OR REPLACE FUNCTION journal_snapshot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='JournalLesson' AND
  (to_jsonb(NEW)-ARRAY['topic','homework','privateNote','cancelled','version']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['topic','homework','privateNote','cancelled','version']) THEN RAISE EXCEPTION 'Journal snapshot is immutable'; END IF;
 IF TG_TABLE_NAME='JournalParticipant' AND
  (to_jsonb(NEW)-ARRAY['attendance','attendanceNote']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['attendance','attendanceNote']) THEN RAISE EXCEPTION 'Journal roster is immutable'; END IF;
 IF TG_TABLE_NAME='JournalMark' AND
  (to_jsonb(NEW)-ARRAY['score','status','comment','visibleComment','version','updatedAt']) IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['score','status','comment','visibleComment','version','updatedAt']) THEN RAISE EXCEPTION 'Grade identity is immutable'; END IF;
 RETURN NEW;
END $$;

GRANT UPDATE(homework) ON "JournalLesson" TO maktabcrm_app;
GRANT UPDATE(graded) ON "Subject" TO maktabcrm_app;
COMMIT;
