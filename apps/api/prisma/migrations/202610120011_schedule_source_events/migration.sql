BEGIN;
-- Membership batches bump group versions per pupil. A version/name change
-- cannot alter lesson validity: validate the final membership statement once,
-- and validate group/scheme updates only when schedule source fields are set.
DROP TRIGGER schedule_sources_check ON "TeachingGroup";
CREATE TRIGGER schedule_sources_check AFTER INSERT OR UPDATE OF "schoolId","schemeId","startDate","endDate","active","deletedAt" ON "TeachingGroup"
FOR EACH STATEMENT EXECUTE FUNCTION schedule_sources_guard();
DROP TRIGGER schedule_sources_check ON "GroupScheme";
CREATE TRIGGER schedule_sources_check AFTER INSERT OR UPDATE OF "schoolId","academicYearId","subjectId","mode","startDate","endDate","active","deletedAt" ON "GroupScheme"
FOR EACH STATEMENT EXECUTE FUNCTION schedule_sources_guard();
COMMIT;
