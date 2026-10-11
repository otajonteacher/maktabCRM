BEGIN;
ALTER TABLE "GroupScheme" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "GroupScheme" ADD CHECK ("deletedAt" IS NULL OR NOT "active");
GRANT UPDATE ("deletedAt") ON "GroupScheme" TO maktabcrm_app;

CREATE FUNCTION scheme_deletion_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='INSERT' THEN
   IF NEW."deletedAt" IS NOT NULL THEN RAISE EXCEPTION 'Scheme must be created normally'; END IF;
 ELSIF OLD."deletedAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN
   RAISE EXCEPTION 'Deleted scheme immutable';
 ELSIF NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt" THEN
   IF NEW."deletedAt" IS NULL OR NEW."active"
     OR EXISTS (SELECT 1 FROM "TeachingGroup" WHERE "schemeId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "deletedAt" IS NULL AND "active" AND "endDate">d)
     OR EXISTS (SELECT 1 FROM "GroupMember" WHERE "schemeId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate" AND "endDate">d)
     OR EXISTS (SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" AND g."schoolId"=a."schoolId" WHERE g."schemeId"=NEW."id" AND g."schoolId"=NEW."schoolId" AND a."startDate"<a."endDate" AND a."endDate">d)
     OR EXISTS (SELECT 1 FROM "ClassTeachingPlan" WHERE "schemeId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate" AND "endDate">d)
     OR EXISTS (SELECT 1 FROM "GroupImport" WHERE "schemeId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "encryptedPreview" IS NOT NULL)
   THEN RAISE EXCEPTION 'Scheme still has unfinished dependencies'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER scheme_delete_validate BEFORE INSERT OR UPDATE ON "GroupScheme" FOR EACH ROW EXECUTE FUNCTION scheme_deletion_guard();

-- Retain child history after removal; prevent direct writes or reactivation.
CREATE FUNCTION deleted_scheme_child_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE sid uuid;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF TG_TABLE_NAME='GroupTeacherAssignment' THEN
   SELECT "schemeId" INTO sid FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schoolId"=NEW."schoolId";
 ELSE sid := NEW."schemeId";
 END IF;
 IF EXISTS (SELECT 1 FROM "GroupScheme" WHERE "id"=sid AND "schoolId"=NEW."schoolId" AND "deletedAt" IS NOT NULL) THEN RAISE EXCEPTION 'Deleted scheme history immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER scheme_child_group BEFORE INSERT OR UPDATE ON "TeachingGroup" FOR EACH ROW EXECUTE FUNCTION deleted_scheme_child_guard();
CREATE TRIGGER scheme_child_plan BEFORE INSERT OR UPDATE ON "ClassTeachingPlan" FOR EACH ROW EXECUTE FUNCTION deleted_scheme_child_guard();
CREATE TRIGGER scheme_child_teacher BEFORE INSERT OR UPDATE ON "GroupTeacherAssignment" FOR EACH ROW EXECUTE FUNCTION deleted_scheme_child_guard();
CREATE TRIGGER scheme_child_member BEFORE INSERT OR UPDATE ON "GroupMember" FOR EACH ROW EXECUTE FUNCTION deleted_scheme_child_guard();
REVOKE ALL ON FUNCTION scheme_deletion_guard(),deleted_scheme_child_guard() FROM PUBLIC;
COMMIT;
