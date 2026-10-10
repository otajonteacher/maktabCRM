-- Empty cancelled teacher intervals consume no teacher allocation.
BEGIN;
CREATE OR REPLACE FUNCTION internal_group_limits_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE s "GroupScheme"; budget record; teacher record;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='UPDATE' THEN
   IF OLD."deletedAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Deleted group immutable'; END IF;
   IF NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt" THEN
     IF NEW."deletedAt" IS NULL OR NEW."active" OR EXISTS(SELECT 1 FROM "GroupMember" WHERE "groupId"=NEW."id") OR EXISTS(SELECT 1 FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."id" AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Used group cannot be deleted'; END IF;
     RETURN NEW;
   END IF;
 END IF;
 SELECT * INTO s FROM "GroupScheme" WHERE "id"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
 IF s."mode"<>'INTERNAL_GROUP' OR NOT NEW."active" THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' OR (TG_OP='UPDATE' AND (NOT OLD."active" OR NEW."capacity">OLD."capacity")) THEN
   SELECT * INTO budget FROM internal_group_budget(NEW."schemeId",NEW."schoolId",NEW."startDate",NEW."endDate",NEW."id");
   IF NEW."capacity">budget.remaining THEN RAISE EXCEPTION 'Internal group class capacity exceeded'; END IF;
 END IF;
 -- Reactivation also respects the per-scheme teacher rule.
 IF TG_OP='UPDATE' AND NOT OLD."active" THEN
   FOR teacher IN SELECT * FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."id" AND "startDate"<"endDate" LOOP
     IF EXISTS(SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" WHERE g."schemeId"=s."id" AND g."active" AND g."deletedAt" IS NULL AND g."id"<>NEW."id" AND a."teacherId"=teacher."teacherId" AND a."startDate"<a."endDate" AND a."startDate"<teacher."endDate" AND a."endDate">teacher."startDate") THEN RAISE EXCEPTION 'Internal teacher duplicate'; END IF;
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION internal_teacher_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g "TeachingGroup"; s "GroupScheme";
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 SELECT * INTO g FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schoolId"=NEW."schoolId";
 SELECT * INTO s FROM "GroupScheme" WHERE "id"=g."schemeId" AND "schoolId"=NEW."schoolId";
 IF g."deletedAt" IS NOT NULL THEN RAISE EXCEPTION 'Deleted group immutable'; END IF;
 IF TG_OP='INSERT' AND s."mode"='INTERNAL_GROUP' AND EXISTS(
   SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" other ON other."id"=a."groupId" AND other."schoolId"=a."schoolId"
   WHERE a."schoolId"=NEW."schoolId" AND other."schemeId"=s."id" AND other."active" AND other."deletedAt" IS NULL AND other."id"<>g."id" AND a."teacherId"=NEW."teacherId" AND a."startDate"<a."endDate" AND a."startDate"<NEW."endDate" AND a."endDate">NEW."startDate"
 ) THEN RAISE EXCEPTION 'Internal teacher duplicate'; END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION internal_group_limits_guard(),internal_teacher_guard() FROM PUBLIC;
COMMIT;
