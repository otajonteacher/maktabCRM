-- Additive migration: existing group history and existing over-budget groups remain intact.
BEGIN;
ALTER TABLE "TeachingGroup" ADD COLUMN "deletedAt" TIMESTAMPTZ(3);
ALTER TABLE "TeachingGroup" ADD CHECK ("deletedAt" IS NULL OR NOT "active");
GRANT UPDATE ("deletedAt") ON "TeachingGroup" TO maktabcrm_app;

-- Budget uses actual active pupils, never the room/class capacity. Existing groups
-- reserve seats during their own periods. Releasing/archiving seats is always allowed.
CREATE FUNCTION internal_group_budget(scheme_id uuid, school_id text, first_date date, last_date date, exclude_id uuid DEFAULT NULL)
RETURNS TABLE(pupils int,reserved int,remaining int) LANGUAGE sql VOLATILE SET search_path=pg_catalog,public AS $$
 WITH scope AS (
   SELECT p."classId",GREATEST(first_date,LEAST((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date,last_date-1)) AS d
   FROM "GroupScheme" s JOIN "ClassTeachingPlan" p ON p."schemeId"=s."id" AND p."schoolId"=s."schoolId"
   WHERE s."id"=scheme_id AND s."schoolId"=school_id AND s."mode"='INTERNAL_GROUP' LIMIT 1
 ), count_pupils AS (
   SELECT COUNT(*)::int n FROM "ClassEnrollment" e JOIN "Student" s ON s."id"=e."studentId" AND s."schoolId"=e."schoolId",scope
   WHERE e."schoolId"=school_id AND e."classId"=scope."classId" AND s."status"='ACTIVE' AND e."startDate"<=scope.d AND e."endDate">scope.d
 ), events AS (
   SELECT GREATEST(g."startDate",first_date) d,g."capacity" delta FROM "TeachingGroup" g
   WHERE g."schemeId"=scheme_id AND g."schoolId"=school_id AND g."active" AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g."id"<>exclude_id) AND g."startDate"<last_date AND g."endDate">first_date
   UNION ALL
   SELECT LEAST(g."endDate",last_date),-g."capacity" FROM "TeachingGroup" g
   WHERE g."schemeId"=scheme_id AND g."schoolId"=school_id AND g."active" AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g."id"<>exclude_id) AND g."startDate"<last_date AND g."endDate">first_date
 ), totals AS (SELECT SUM(SUM(delta)) OVER (ORDER BY d) n FROM events GROUP BY d), reserved AS (SELECT COALESCE(MAX(n),0)::int n FROM totals)
 SELECT count_pupils.n,reserved.n,GREATEST(0,count_pupils.n-reserved.n) FROM count_pupils,reserved;
$$;

CREATE FUNCTION internal_group_limits_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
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
     IF EXISTS(SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" g ON g."id"=a."groupId" WHERE g."schemeId"=s."id" AND g."active" AND g."deletedAt" IS NULL AND g."id"<>NEW."id" AND a."teacherId"=teacher."teacherId" AND a."startDate"<teacher."endDate" AND a."endDate">teacher."startDate") THEN RAISE EXCEPTION 'Internal teacher duplicate'; END IF;
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER internal_group_limits BEFORE INSERT OR UPDATE ON "TeachingGroup" FOR EACH ROW EXECUTE FUNCTION internal_group_limits_guard();

CREATE FUNCTION internal_teacher_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE g "TeachingGroup"; s "GroupScheme";
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 SELECT * INTO g FROM "TeachingGroup" WHERE "id"=NEW."groupId" AND "schoolId"=NEW."schoolId";
 SELECT * INTO s FROM "GroupScheme" WHERE "id"=g."schemeId" AND "schoolId"=NEW."schoolId";
 IF g."deletedAt" IS NOT NULL THEN RAISE EXCEPTION 'Deleted group immutable'; END IF;
 IF TG_OP='INSERT' AND s."mode"='INTERNAL_GROUP' AND EXISTS(
   SELECT 1 FROM "GroupTeacherAssignment" a JOIN "TeachingGroup" other ON other."id"=a."groupId" AND other."schoolId"=a."schoolId"
   WHERE a."schoolId"=NEW."schoolId" AND other."schemeId"=s."id" AND other."active" AND other."deletedAt" IS NULL AND other."id"<>g."id" AND a."teacherId"=NEW."teacherId" AND a."startDate"<NEW."endDate" AND a."endDate">NEW."startDate"
 ) THEN RAISE EXCEPTION 'Internal teacher duplicate'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER internal_group_teacher BEFORE INSERT OR UPDATE ON "GroupTeacherAssignment" FOR EACH ROW EXECUTE FUNCTION internal_teacher_guard();
REVOKE ALL ON FUNCTION internal_group_budget(uuid,text,date,date,uuid),internal_group_limits_guard(),internal_teacher_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION internal_group_budget(uuid,text,date,date,uuid) TO maktabcrm_app;
COMMIT;
