BEGIN;
-- Same source/history/teacher checks per row; calculate the capacity of the
-- completed statement once. School row locks serialize raw concurrent inserts.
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
  IF s."status"<>'ACTIVE' OR NOT g."active" OR NOT EXISTS (SELECT 1 FROM "GroupScheme" gs JOIN "AcademicYear" y ON y."id"=gs."academicYearId" WHERE gs."id"=NEW."schemeId" AND gs."active" AND y."status" IN ('DRAFT','ACTIVE')) OR NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date OR NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'Member inactive/date invalid'; END IF;
  IF NOT COALESCE((SELECT range_agg(daterange("startDate","endDate",'[)')) @> daterange(NEW."startDate",NEW."endDate",'[)') FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."groupId" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate"),false) THEN RAISE EXCEPTION 'Member teacher coverage required'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION group_member_statement_capacity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(
 WITH bounds AS (SELECT "groupId",MIN("startDate") first,MAX("endDate") last,range_agg(daterange("startDate","endDate",'[)')) touched FROM inserted_members GROUP BY "groupId"),events AS (
  SELECT m."groupId",greatest(m."startDate",b.first) AS event_date,1 delta FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"
  UNION ALL SELECT m."groupId",least(m."endDate",b.last),-1 FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"
 ),totals AS (SELECT "groupId",event_date,SUM(SUM(delta)) OVER(PARTITION BY "groupId" ORDER BY event_date) seats FROM events GROUP BY "groupId",event_date)
 SELECT 1 FROM totals t JOIN bounds b ON b."groupId"=t."groupId" JOIN "TeachingGroup" g ON g."id"=t."groupId" WHERE b.touched @> t.event_date AND t.seats>g."capacity"
 ) THEN RAISE EXCEPTION 'Member capacity exceeded'; END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER group_member_capacity_statement AFTER INSERT ON "GroupMember" REFERENCING NEW TABLE AS inserted_members FOR EACH STATEMENT EXECUTE FUNCTION group_member_statement_capacity();
REVOKE ALL ON FUNCTION group_member_guard(),group_member_statement_capacity() FROM PUBLIC;
COMMIT;
