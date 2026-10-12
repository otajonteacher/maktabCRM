BEGIN;
CREATE UNIQUE INDEX "ClassTeachingPlan_id_schoolId_key" ON "ClassTeachingPlan" ("id","schoolId");
CREATE TABLE "BellSchedule" (
 "id" uuid PRIMARY KEY, "schoolId" text NOT NULL REFERENCES "School"("id") ON DELETE RESTRICT,
 "academicYearId" uuid NOT NULL, "name" text NOT NULL CHECK(length(btrim("name")) BETWEEN 1 AND 100),
 "shift" "ClassShift" NOT NULL, "weekDays" integer NOT NULL CHECK("weekDays" IN (5,6)),
 "startDate" date NOT NULL, "endDate" date NOT NULL CHECK("endDate">="startDate"),
 "version" integer NOT NULL DEFAULT 0, "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("id","schoolId"), FOREIGN KEY("academicYearId","schoolId") REFERENCES "AcademicYear"("id","schoolId") ON DELETE RESTRICT,
 EXCLUDE USING gist("schoolId" WITH =,"academicYearId" WITH =,"shift" WITH =,daterange("startDate","endDate",'[)') WITH &&)
);
CREATE INDEX "BellSchedule_schoolId_academicYearId_shift_startDate_endDate_idx" ON "BellSchedule"("schoolId","academicYearId","shift","startDate","endDate");
CREATE TABLE "BellSlot" (
 "id" uuid PRIMARY KEY, "schoolId" text NOT NULL, "scheduleId" uuid NOT NULL,
 "weekday" integer NOT NULL CHECK("weekday" BETWEEN 1 AND 6), "ordinal" integer NOT NULL CHECK("ordinal" BETWEEN 1 AND 30),
 "startMinute" integer NOT NULL CHECK("startMinute" BETWEEN 0 AND 1439),
 "endMinute" integer NOT NULL CHECK("endMinute" BETWEEN 1 AND 1440 AND "endMinute">"startMinute"),
 UNIQUE("id","schoolId"), UNIQUE("scheduleId","weekday","ordinal"),
 FOREIGN KEY("scheduleId","schoolId") REFERENCES "BellSchedule"("id","schoolId") ON DELETE RESTRICT,
 EXCLUDE USING gist("scheduleId" WITH =,"weekday" WITH =,int4range("startMinute","endMinute",'[)') WITH &&)
);
CREATE TABLE "ScheduleLesson" (
 "id" uuid PRIMARY KEY, "schoolId" text NOT NULL, "slotId" uuid NOT NULL, "planId" uuid, "groupId" uuid,
 "teacherId" uuid NOT NULL, "roomId" uuid NOT NULL, "seriesId" uuid NOT NULL,
 "startDate" date NOT NULL, "endDate" date NOT NULL CHECK("endDate">="startDate"),
 "version" integer NOT NULL DEFAULT 0, "createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 CHECK (("planId" IS NULL) <> ("groupId" IS NULL)),
 FOREIGN KEY("slotId","schoolId") REFERENCES "BellSlot"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("planId","schoolId") REFERENCES "ClassTeachingPlan"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("groupId","schoolId") REFERENCES "TeachingGroup"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("teacherId","schoolId") REFERENCES "StaffProfile"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("roomId","schoolId") REFERENCES "Room"("id","schoolId") ON DELETE RESTRICT
);
CREATE INDEX "ScheduleLesson_schoolId_startDate_endDate_idx" ON "ScheduleLesson"("schoolId","startDate","endDate");
CREATE INDEX "ScheduleLesson_seriesId_idx" ON "ScheduleLesson"("seriesId");
CREATE INDEX "ScheduleLesson_slotId_idx" ON "ScheduleLesson"("slotId");
CREATE INDEX "ScheduleLesson_planId_idx" ON "ScheduleLesson"("planId");
CREATE INDEX "ScheduleLesson_groupId_idx" ON "ScheduleLesson"("groupId");
CREATE INDEX "ScheduleLesson_teacherId_idx" ON "ScheduleLesson"("teacherId");
CREATE INDEX "ScheduleLesson_roomId_idx" ON "ScheduleLesson"("roomId");

CREATE FUNCTION schedule_weekday(f date,t date,w integer) RETURNS boolean LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT f + ((w-extract(isodow FROM f)::integer+7)%7) < t
$$;

-- No student/contact values are returned by validation. Actual dated memberships
-- are used so later pupil transfers cannot silently create timetable collisions.
CREATE VIEW schedule_audience AS
 SELECT l."id" AS lesson, e."studentId" AS student, greatest(l."startDate",e."startDate") AS starts,least(l."endDate",e."endDate") AS ends
 FROM "ScheduleLesson" l JOIN "ClassTeachingPlan" p ON p."id"=l."planId" AND p."schoolId"=l."schoolId"
 JOIN "ClassEnrollment" e ON e."classId"=p."classId" AND e."schoolId"=l."schoolId"
 UNION ALL
 SELECT l."id",m."studentId",greatest(l."startDate",m."startDate"),least(l."endDate",m."endDate")
 FROM "ScheduleLesson" l JOIN "GroupMember" m ON m."groupId"=l."groupId" AND m."schoolId"=l."schoolId";

CREATE FUNCTION schedule_validate(sid text) RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date; problem text;
BEGIN
 IF EXISTS(SELECT 1 FROM "BellSchedule" b JOIN "AcademicYear" y ON y."id"=b."academicYearId" AND y."schoolId"=b."schoolId" WHERE b."schoolId"=sid AND b."startDate"<b."endDate" AND (b."startDate"<y."startDate" OR b."endDate">y."endDate"+1)) THEN RETURN 'SCHEDULE_SOURCE'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "ScheduleLesson" WHERE "schoolId"=sid AND "startDate"<"endDate" AND "endDate">d) THEN RETURN NULL; END IF;
 IF EXISTS(
 SELECT 1 FROM "ScheduleLesson" l JOIN "BellSlot" s ON s."id"=l."slotId" JOIN "BellSchedule" b ON b."id"=s."scheduleId"
 JOIN "AcademicYear" y ON y."id"=b."academicYearId" JOIN "Room" r ON r."id"=l."roomId"
 JOIN "StaffProfile" t ON t."id"=l."teacherId"
 LEFT JOIN "ClassTeachingPlan" p ON p."id"=l."planId" LEFT JOIN "SchoolClass" c ON c."id"=p."classId"
 LEFT JOIN "TeachingGroup" g ON g."id"=l."groupId" LEFT JOIN "GroupScheme" gs ON gs."id"=g."schemeId"
 JOIN "Subject" sub ON sub."id"=coalesce(p."subjectId",gs."subjectId")
 WHERE l."schoolId"=sid AND schedule_weekday(greatest(l."startDate",d),l."endDate",s."weekday") AND (
 l."startDate"<b."startDate" OR l."endDate">b."endDate" OR s."weekday">b."weekDays" OR y."status" IN ('CLOSED','ARCHIVED')
 OR NOT r."active" OR NOT t."active" OR t."kind"<>'TEACHER' OR NOT sub."active"
 OR t."startDate">greatest(l."startDate",d) OR (t."endDate" IS NOT NULL AND t."endDate"+1<l."endDate")
 OR NOT EXISTS(SELECT 1 FROM "StaffSubject" q WHERE q."staffId"=t."id" AND q."subjectId"=sub."id" AND q."active")
 OR (p."id" IS NOT NULL AND (p."mode"<>'WHOLE_CLASS' OR p."teacherId"<>l."teacherId" OR p."startDate">greatest(l."startDate",d) OR p."endDate"<l."endDate" OR NOT c."active" OR c."academicYearId"<>b."academicYearId" OR c."shift"<>b."shift"))
 OR (g."id" IS NOT NULL AND (NOT g."active" OR g."deletedAt" IS NOT NULL OR NOT gs."active" OR gs."deletedAt" IS NOT NULL OR gs."academicYearId"<>b."academicYearId" OR g."startDate">greatest(l."startDate",d) OR g."endDate"<l."endDate"
 OR NOT EXISTS(SELECT 1 FROM "GroupTeacherAssignment" a WHERE a."groupId"=g."id" AND a."teacherId"=l."teacherId" AND a."startDate"<=greatest(l."startDate",d) AND a."endDate">=l."endDate")
 OR NOT EXISTS(SELECT 1 FROM "ClassTeachingPlan" cp WHERE cp."schemeId"=gs."id" AND cp."startDate"<=greatest(l."startDate",d) AND cp."endDate">=l."endDate")
 OR EXISTS(SELECT 1 FROM "ClassTeachingPlan" cp JOIN "SchoolClass" sc ON sc."id"=cp."classId" WHERE cp."schemeId"=gs."id" AND cp."startDate"<l."endDate" AND cp."endDate">greatest(l."startDate",d) AND (NOT sc."active" OR sc."shift"<>b."shift" OR cp."startDate">greatest(l."startDate",d) OR cp."endDate"<l."endDate")))))
 ) THEN RETURN 'SCHEDULE_SOURCE'; END IF;
 SELECT CASE WHEN a."teacherId"=b."teacherId" THEN 'SCHEDULE_TEACHER' WHEN a."roomId"=b."roomId" THEN 'SCHEDULE_ROOM' ELSE 'SCHEDULE_PUPIL' END INTO problem
 FROM "ScheduleLesson" a JOIN "BellSlot" sa ON sa."id"=a."slotId"
 JOIN "ScheduleLesson" b ON b."schoolId"=a."schoolId" AND b."id">a."id"
 JOIN "BellSlot" sb ON sb."id"=b."slotId"
 LEFT JOIN "ClassTeachingPlan" pa ON pa."id"=a."planId" LEFT JOIN "ClassTeachingPlan" pb ON pb."id"=b."planId"
 WHERE a."schoolId"=sid AND sa."weekday"=sb."weekday" AND sa."startMinute"<sb."endMinute" AND sb."startMinute"<sa."endMinute"
 AND schedule_weekday(greatest(a."startDate",b."startDate",d),least(a."endDate",b."endDate"),sa."weekday")
 AND (a."teacherId"=b."teacherId" OR a."roomId"=b."roomId" OR pa."classId"=pb."classId" OR a."groupId"=b."groupId"
 OR EXISTS(SELECT 1 FROM schedule_audience x JOIN schedule_audience z ON z.student=x.student WHERE x.lesson=a."id" AND z.lesson=b."id" AND schedule_weekday(greatest(x.starts,z.starts,d),least(x.ends,z.ends),sa."weekday"))) LIMIT 1;
 RETURN problem;
END $$;

CREATE FUNCTION schedule_row_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date; b "BellSchedule"; y "AcademicYear";
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='UPDATE' THEN
  IF (to_jsonb(NEW)-'endDate'-'version') IS DISTINCT FROM (to_jsonb(OLD)-'endDate'-'version') OR NEW."endDate">OLD."endDate" OR NEW."endDate"<greatest(OLD."startDate",d) OR NEW."version"<>OLD."version"+1 THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='SCHEDULE_HISTORY'; END IF;
 ELSE
  IF TG_TABLE_NAME='BellSlot' THEN
   SELECT * INTO b FROM "BellSchedule" WHERE "id"=NEW."scheduleId" AND "schoolId"=NEW."schoolId";
   IF b."endDate"<=d OR NEW."weekday">b."weekDays" OR EXISTS(SELECT 1 FROM "ScheduleLesson" l JOIN "BellSlot" s ON s."id"=l."slotId" WHERE s."scheduleId"=b."id") THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='SCHEDULE_HISTORY'; END IF;
  ELSE
   IF NEW."startDate"<d OR NEW."endDate"<=NEW."startDate" OR NEW."version"<>0 THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='SCHEDULE_HISTORY'; END IF;
   IF TG_TABLE_NAME='BellSchedule' THEN
    SELECT * INTO y FROM "AcademicYear" WHERE "id"=NEW."academicYearId" AND "schoolId"=NEW."schoolId";
    IF y."status" IN ('CLOSED','ARCHIVED') OR NEW."startDate"<y."startDate" OR NEW."endDate">y."endDate"+1 THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='SCHEDULE_SOURCE'; END IF;
   ELSE
    SELECT x.* INTO b FROM "BellSchedule" x JOIN "BellSlot" s ON s."scheduleId"=x."id" WHERE s."id"=NEW."slotId" AND s."schoolId"=NEW."schoolId";
    IF NEW."startDate"<b."startDate" OR NEW."endDate">b."endDate" THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE='SCHEDULE_SOURCE'; END IF;
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER schedule_bell_guard BEFORE INSERT OR UPDATE ON "BellSchedule" FOR EACH ROW EXECUTE FUNCTION schedule_row_guard();
CREATE TRIGGER schedule_slot_guard BEFORE INSERT ON "BellSlot" FOR EACH ROW EXECUTE FUNCTION schedule_row_guard();
CREATE TRIGGER schedule_lesson_guard BEFORE INSERT OR UPDATE ON "ScheduleLesson" FOR EACH ROW EXECUTE FUNCTION schedule_row_guard();

CREATE FUNCTION schedule_sources_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE sid text; problem text;
BEGIN
 FOR sid IN SELECT "id" FROM "School" ORDER BY "id" FOR UPDATE LOOP
  problem := schedule_validate(sid);
  IF problem IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='23514', MESSAGE=problem; END IF;
 END LOOP;
 RETURN NULL;
END $$;
DO $$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['ScheduleLesson','BellSchedule','ClassTeachingPlan','GroupMember','GroupTeacherAssignment','ClassEnrollment','Room','StaffProfile','StaffSubject','Subject','SchoolClass','GroupScheme','TeachingGroup','AcademicYear'] LOOP
  EXECUTE format('CREATE TRIGGER schedule_sources_check AFTER INSERT OR UPDATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION schedule_sources_guard()',tbl);
 END LOOP;
END $$;
REVOKE ALL ON "BellSchedule","BellSlot","ScheduleLesson",schedule_audience FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "BellSchedule","BellSlot","ScheduleLesson" TO maktabcrm_app;
GRANT SELECT ON schedule_audience TO maktabcrm_app;
GRANT UPDATE("endDate","version") ON "BellSchedule","ScheduleLesson" TO maktabcrm_app;
REVOKE ALL ON FUNCTION schedule_weekday(date,date,integer),schedule_validate(text),schedule_row_guard(),schedule_sources_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schedule_weekday(date,date,integer),schedule_validate(text) TO maktabcrm_app;
COMMIT;
