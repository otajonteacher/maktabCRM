BEGIN;
CREATE INDEX "AuditEvent_actorId_action_entityId_idx" ON public."AuditEvent"("actorId",action,"entityId");
ALTER TABLE public."Subject" ADD COLUMN "splitGroups" boolean NOT NULL DEFAULT false;
ALTER TABLE public."GroupScheme" ADD COLUMN "workspaceManaged" boolean NOT NULL DEFAULT false;
UPDATE public."Subject" s SET "splitGroups"=true WHERE EXISTS(SELECT 1 FROM public."GroupScheme" g WHERE g."subjectId"=s.id AND g."schoolId"=s."schoolId" AND g.mode='INTERNAL_GROUP');
-- Existing schemes are adopted on their first edit. Closed/deleted source rows
-- remain untouched; their history is backfilled below without rewriting them.
ALTER TABLE public."GroupScheme" ADD CHECK(NOT "workspaceManaged" OR mode='INTERNAL_GROUP');
GRANT UPDATE("splitGroups") ON public."Subject" TO maktabcrm_app;
GRANT UPDATE("workspaceManaged") ON public."GroupScheme" TO maktabcrm_app;
CREATE TABLE public."GroupCapacityHistory"(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL,"groupId" uuid NOT NULL,
 "startDate" date NOT NULL,"endDate" date NOT NULL,capacity int NOT NULL CHECK(capacity BETWEEN 1 AND 500),
 "createdAt" timestamp(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
 CHECK("startDate"<="endDate"),FOREIGN KEY("groupId","schoolId") REFERENCES public."TeachingGroup"(id,"schoolId") ON DELETE RESTRICT,
 EXCLUDE USING gist("groupId" WITH =,daterange("startDate","endDate",'[)') WITH &&)
);
CREATE INDEX ON public."GroupCapacityHistory"("schoolId","groupId","startDate","endDate");
INSERT INTO public."GroupCapacityHistory"("schoolId","groupId","startDate","endDate",capacity)
 SELECT g."schoolId",g.id,g."startDate",g."endDate",g.capacity FROM public."TeachingGroup" g JOIN public."GroupScheme" s ON s.id=g."schemeId" WHERE s.mode='INTERNAL_GROUP';
CREATE TABLE public."ClassGroupEvent"(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),sequence bigserial UNIQUE,"schoolId" text NOT NULL,"schemeId" uuid NOT NULL,"studentId" uuid NOT NULL,
 "fromGroupId" uuid,"toGroupId" uuid,date date NOT NULL,kind text NOT NULL CHECK(kind IN('ASSIGNED','MOVED','UNASSIGNED','REMOVED','NEW_CLASS','DEPARTED')),
 manual boolean NOT NULL DEFAULT false,"actorId" uuid,"actorName" text NOT NULL,"transactionKey" bigint NOT NULL,
 "createdAt" timestamp(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
 FOREIGN KEY("schemeId","schoolId") REFERENCES public."GroupScheme"(id,"schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("studentId","schoolId") REFERENCES public."Student"(id,"schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("fromGroupId","schemeId","schoolId") REFERENCES public."TeachingGroup"(id,"schemeId","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("toGroupId","schemeId","schoolId") REFERENCES public."TeachingGroup"(id,"schemeId","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY("actorId","schoolId") REFERENCES public."User"(id,"schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON public."ClassGroupEvent"("schoolId","schemeId",date,sequence);
CREATE INDEX ON public."ClassGroupEvent"("schoolId","schemeId","studentId",sequence);
CREATE UNIQUE INDEX class_group_event_transaction ON public."ClassGroupEvent"("transactionKey","schemeId","studentId") WHERE "transactionKey">0;
INSERT INTO public."ClassGroupEvent"("schoolId","schemeId","studentId","toGroupId",date,kind,"actorName","transactionKey")
 SELECT m."schoolId",m."schemeId",m."studentId",m."groupId",m."startDate",'ASSIGNED','Avvalgi yozuv',0 FROM public."GroupMember" m JOIN public."GroupScheme" s ON s.id=m."schemeId" WHERE s.mode='INTERNAL_GROUP' AND m."startDate"<m."endDate";
INSERT INTO public."ClassGroupEvent"("schoolId","schemeId","studentId","fromGroupId",date,kind,"actorName","transactionKey")
 SELECT m."schoolId",m."schemeId",m."studentId",m."groupId",m."endDate",'REMOVED','Avvalgi yozuv',0 FROM public."GroupMember" m JOIN public."GroupScheme" s ON s.id=m."schemeId" WHERE s.mode='INTERNAL_GROUP' AND m."startDate"<m."endDate" AND m."endDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
REVOKE ALL ON public."GroupCapacityHistory",public."ClassGroupEvent" FROM PUBLIC,maktabcrm_app;
GRANT SELECT ON public."GroupCapacityHistory",public."ClassGroupEvent" TO maktabcrm_app;
CREATE FUNCTION public.class_group_history_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$ BEGIN IF TG_OP='TRUNCATE' AND session_user='maktabcrm_migrator' THEN RETURN NULL; END IF; RAISE EXCEPTION 'Class group history immutable'; END $$;
CREATE TRIGGER class_group_event_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public."ClassGroupEvent" FOR EACH STATEMENT EXECUTE FUNCTION public.class_group_history_immutable();
CREATE TRIGGER class_group_capacity_no_delete BEFORE DELETE OR TRUNCATE ON public."GroupCapacityHistory" FOR EACH STATEMENT EXECUTE FUNCTION public.class_group_history_immutable();
CREATE FUNCTION public.class_group_capacity_cut() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF (NEW.id,NEW."schoolId",NEW."groupId",NEW."startDate",NEW.capacity,NEW."createdAt") IS DISTINCT FROM (OLD.id,OLD."schoolId",OLD."groupId",OLD."startDate",OLD.capacity,OLD."createdAt") OR NEW."endDate">OLD."endDate" OR NEW."endDate"<GREATEST(OLD."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) THEN RAISE EXCEPTION 'Capacity history immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER class_group_capacity_cut BEFORE UPDATE ON public."GroupCapacityHistory" FOR EACH ROW EXECUTE FUNCTION public.class_group_capacity_cut();
CREATE FUNCTION public.class_group_capacity_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE cut date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId" AND "workspaceManaged") THEN RETURN NULL; END IF;
 IF TG_OP='INSERT' THEN
  INSERT INTO public."GroupCapacityHistory"("schoolId","groupId","startDate","endDate",capacity) VALUES(NEW."schoolId",NEW.id,NEW."startDate",NEW."endDate",NEW.capacity);
 ELSIF NEW.capacity<>OLD.capacity THEN
  cut=GREATEST(NEW."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date);
  IF cut>=NEW."endDate" THEN RAISE EXCEPTION 'Finished capacity immutable'; END IF;
  UPDATE public."GroupCapacityHistory" SET "endDate"=GREATEST("startDate",cut) WHERE "groupId"=NEW.id AND "endDate">cut;
  INSERT INTO public."GroupCapacityHistory"("schoolId","groupId","startDate","endDate",capacity) VALUES(NEW."schoolId",NEW.id,cut,NEW."endDate",NEW.capacity);
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER class_group_capacity_record AFTER INSERT OR UPDATE OF capacity ON public."TeachingGroup" FOR EACH ROW EXECUTE FUNCTION public.class_group_capacity_record();
ALTER FUNCTION public.internal_group_budget(uuid,text,date,date,uuid) RENAME TO legacy_internal_group_budget;
CREATE FUNCTION public.internal_group_budget(scheme_id uuid,school_id text,first_date date,last_date date,exclude_id uuid DEFAULT NULL)
 RETURNS TABLE(pupils int,reserved int,remaining int) LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE cap int; managed boolean; cut date; used int;
BEGIN
 SELECT c.capacity,s."workspaceManaged" INTO cap,managed FROM public."GroupScheme" s JOIN public."ClassTeachingPlan" p ON p."schemeId"=s.id AND p."schoolId"=s."schoolId" JOIN public."SchoolClass" c ON c.id=p."classId" AND c."schoolId"=s."schoolId" WHERE s.id=scheme_id AND s."schoolId"=school_id AND s.mode='INTERNAL_GROUP' LIMIT 1;
 IF NOT COALESCE(managed,false) THEN RETURN QUERY SELECT * FROM public.legacy_internal_group_budget(scheme_id,school_id,first_date,last_date,exclude_id); RETURN; END IF;
 cut=GREATEST(first_date,LEAST((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date,last_date-1));
 WITH events AS (
 SELECT GREATEST(h."startDate",cut) d,h.capacity delta FROM public."GroupCapacityHistory" h JOIN public."TeachingGroup" g ON g.id=h."groupId" AND g."schoolId"=h."schoolId" WHERE g."schoolId"=school_id AND g."schemeId"=scheme_id AND g.active AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g.id<>exclude_id) AND h."startDate"<last_date AND h."endDate">cut
 UNION ALL SELECT LEAST(h."endDate",last_date),-h.capacity FROM public."GroupCapacityHistory" h JOIN public."TeachingGroup" g ON g.id=h."groupId" AND g."schoolId"=h."schoolId" WHERE g."schoolId"=school_id AND g."schemeId"=scheme_id AND g.active AND g."deletedAt" IS NULL AND (exclude_id IS NULL OR g.id<>exclude_id) AND h."startDate"<last_date AND h."endDate">cut),totals AS(SELECT SUM(SUM(delta)) OVER(ORDER BY d) n FROM events GROUP BY d) SELECT COALESCE(MAX(n),0)::int INTO used FROM totals;
 RETURN QUERY SELECT cap,used,GREATEST(0,cap-used);
END $$;
GRANT EXECUTE ON FUNCTION public.internal_group_budget(uuid,text,date,date,uuid) TO maktabcrm_app;
CREATE OR REPLACE FUNCTION teaching_group_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE s "GroupScheme"; y "AcademicYear"; peak int;
BEGIN
  PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
  -- Version bumps from member/teacher triggers change no business fields.
  IF TG_OP='UPDATE' AND (NEW."id",NEW."schoolId",NEW."schemeId",NEW."code",NEW."name",NEW."level",NEW."capacity",NEW."startDate",NEW."endDate",NEW."active",NEW."createdAt") IS NOT DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."code",OLD."name",OLD."level",OLD."capacity",OLD."startDate",OLD."endDate",OLD."active",OLD."createdAt") THEN RETURN NEW; END IF;
  SELECT * INTO s FROM "GroupScheme" WHERE "id"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  SELECT * INTO y FROM "AcademicYear" WHERE "id"=s."academicYearId";
  IF s."id" IS NULL OR y."status" NOT IN ('DRAFT','ACTIVE') OR NEW."startDate"<s."startDate" OR NEW."endDate">s."endDate" THEN RAISE EXCEPTION 'Group range invalid'; END IF;
  IF TG_OP='INSERT' AND NOT s."active" THEN RAISE EXCEPTION 'Scheme inactive'; END IF;
  IF TG_OP='UPDATE' THEN
    IF (NEW."id",NEW."schoolId",NEW."schemeId",NEW."startDate",NEW."endDate",NEW."createdAt") IS DISTINCT FROM (OLD."id",OLD."schoolId",OLD."schemeId",OLD."startDate",OLD."endDate",OLD."createdAt") THEN RAISE EXCEPTION 'Group identity immutable'; END IF;
    IF NOT NEW."active" AND EXISTS (SELECT 1 FROM "GroupMember" WHERE "groupId"=NEW."id" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND "startDate"<"endDate") THEN RAISE EXCEPTION 'Group has members'; END IF;
    IF s."workspaceManaged" THEN
      SELECT COALESCE(MAX(seats),0) INTO peak FROM(SELECT SUM(SUM(delta)) OVER(ORDER BY d) seats FROM(SELECT GREATEST("startDate",GREATEST(NEW."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)) d,1 delta FROM public."GroupMember" WHERE "groupId"=NEW.id AND "startDate"<"endDate" AND "endDate">GREATEST(NEW."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) UNION ALL SELECT "endDate",-1 FROM public."GroupMember" WHERE "groupId"=NEW.id AND "startDate"<"endDate" AND "endDate">GREATEST(NEW."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)) e GROUP BY d) t;
    ELSE
    SELECT COALESCE(MAX(seats),0) INTO peak FROM (SELECT SUM(SUM(delta)) OVER (ORDER BY "eventDate") seats FROM (SELECT "startDate" "eventDate",1 delta FROM "GroupMember" WHERE "groupId"=NEW."id" AND "startDate"<"endDate" UNION ALL SELECT "endDate",-1 FROM "GroupMember" WHERE "groupId"=NEW."id" AND "startDate"<"endDate") e GROUP BY "eventDate") p;
    END IF;
    IF peak>NEW."capacity" THEN RAISE EXCEPTION 'Group capacity below history'; END IF;
  END IF;
  RETURN NEW;
END $$;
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
  IF s."status" NOT IN ('ACTIVE','PROBATION') OR NOT g."active" OR NOT EXISTS (SELECT 1 FROM "GroupScheme" gs JOIN "AcademicYear" y ON y."id"=gs."academicYearId" WHERE gs."id"=NEW."schemeId" AND gs."active" AND y."status" IN ('DRAFT','ACTIVE')) OR (NEW."startDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (NOT EXISTS(SELECT 1 FROM public."GroupScheme" gs WHERE gs.id=NEW."schemeId" AND gs."workspaceManaged") OR NEW."startDate">g."startDate")) OR NEW."startDate">=NEW."endDate" THEN RAISE EXCEPTION 'Member inactive/date invalid'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public."GroupScheme" gs WHERE gs.id=NEW."schemeId" AND gs."workspaceManaged") AND NOT COALESCE((SELECT range_agg(daterange("startDate","endDate",'[)')) @> daterange(NEW."startDate",NEW."endDate",'[)') FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."groupId" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate"),false) THEN RAISE EXCEPTION 'Member teacher coverage required'; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION internal_group_limits_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE s "GroupScheme"; budget record; teacher record;
BEGIN
 PERFORM "id" FROM "School" WHERE "id"=NEW."schoolId" FOR UPDATE;
 IF TG_OP='UPDATE' THEN
   IF OLD."deletedAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Deleted group immutable'; END IF;
   IF NEW."deletedAt" IS DISTINCT FROM OLD."deletedAt" THEN
     IF NEW."deletedAt" IS NULL OR NEW."active" OR EXISTS(SELECT 1 FROM "GroupMember" WHERE "groupId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) OR EXISTS(SELECT 1 FROM "GroupTeacherAssignment" WHERE "groupId"=NEW."id" AND "schoolId"=NEW."schoolId" AND "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) THEN RAISE EXCEPTION 'Group still has current or future assignments'; END IF;
     RETURN NEW;
   END IF;
 END IF;
 SELECT * INTO s FROM "GroupScheme" WHERE "id"=NEW."schemeId" AND "schoolId"=NEW."schoolId";
 IF s."mode"<>'INTERNAL_GROUP' OR NOT NEW."active" THEN RETURN NEW; END IF;
 IF s."workspaceManaged" AND (TG_OP='INSERT' OR (TG_OP='UPDATE' AND NEW.active AND NOT OLD.active)) AND (SELECT count(*) FROM public."TeachingGroup" WHERE "schemeId"=s.id AND "schoolId"=NEW."schoolId" AND active AND "deletedAt" IS NULL AND id<>NEW.id AND "startDate"<NEW."endDate" AND "endDate">NEW."startDate")>=4 THEN RAISE EXCEPTION 'Four class groups maximum'; END IF;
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
CREATE OR REPLACE FUNCTION group_member_statement_capacity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF EXISTS(
 WITH bounds AS (SELECT "groupId",MIN("startDate") first,MAX("endDate") last,range_agg(daterange("startDate","endDate",'[)')) touched FROM inserted_members GROUP BY "groupId"),events AS (
  SELECT m."groupId",greatest(m."startDate",b.first) AS event_date,1 delta FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"
  UNION ALL SELECT m."groupId",least(m."endDate",b.last),-1 FROM "GroupMember" m JOIN bounds b ON b."groupId"=m."groupId" WHERE m."startDate"<b.last AND m."endDate">b.first AND m."startDate"<m."endDate"
 UNION ALL SELECT h."groupId",h."startDate",0 FROM public."GroupCapacityHistory" h JOIN bounds b ON b."groupId"=h."groupId" WHERE h."startDate">=b.first AND h."startDate"<b.last
 ),totals AS (SELECT "groupId",event_date,SUM(SUM(delta)) OVER(PARTITION BY "groupId" ORDER BY event_date) seats FROM events GROUP BY "groupId",event_date)
 SELECT 1 FROM totals t JOIN bounds b ON b."groupId"=t."groupId" JOIN "TeachingGroup" g ON g."id"=t."groupId" WHERE b.touched @> t.event_date AND t.seats>COALESCE((SELECT h.capacity FROM public."GroupCapacityHistory" h WHERE h."groupId"=g.id AND h."startDate"<=t.event_date AND h."endDate">t.event_date),g."capacity")
 ) THEN RAISE EXCEPTION 'Member capacity exceeded'; END IF;
 RETURN NULL;
END $$;

-- Adoption keeps original groups, codes, member IDs, journal scopes and dates.
CREATE FUNCTION public.class_group_adopt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF OLD."workspaceManaged" AND NOT NEW."workspaceManaged" THEN RAISE EXCEPTION 'Class group mode immutable'; END IF;
 IF NEW."workspaceManaged" AND NOT OLD."workspaceManaged" THEN
  INSERT INTO public."GroupCapacityHistory"("schoolId","groupId","startDate","endDate",capacity) SELECT g."schoolId",g.id,g."startDate",g."endDate",g.capacity FROM public."TeachingGroup" g WHERE g."schemeId"=NEW.id AND NOT EXISTS(SELECT 1 FROM public."GroupCapacityHistory" h WHERE h."groupId"=g.id);
  INSERT INTO public."ClassGroupEvent"("schoolId","schemeId","studentId","toGroupId",date,kind,"actorName","transactionKey") SELECT m."schoolId",m."schemeId",m."studentId",m."groupId",m."startDate",'ASSIGNED','Avvalgi yozuv',0 FROM public."GroupMember" m WHERE m."schemeId"=NEW.id AND m."startDate"<m."endDate" AND NOT EXISTS(SELECT 1 FROM public."ClassGroupEvent" e WHERE e."schemeId"=NEW.id AND e."studentId"=m."studentId" AND e."toGroupId"=m."groupId" AND e.date=m."startDate" AND e.kind='ASSIGNED');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER class_group_adopt BEFORE UPDATE OF "workspaceManaged" ON public."GroupScheme" FOR EACH ROW EXECUTE FUNCTION public.class_group_adopt();
CREATE FUNCTION public.class_group_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE scheme_id uuid;
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 IF TG_TABLE_NAME='GroupScheme' THEN
  IF NOT NEW."workspaceManaged" THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND NEW."workspaceManaged"=OLD."workspaceManaged" THEN RETURN NULL; END IF;
  scheme_id=NEW.id;
 ELSE
  SELECT id INTO scheme_id FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "workspaceManaged";
  IF scheme_id IS NULL THEN RETURN NULL; END IF;
  IF TG_OP='UPDATE' AND (NEW.code,NEW.name,NEW.level,NEW.capacity,NEW.active,NEW."deletedAt") IS NOT DISTINCT FROM(OLD.code,OLD.name,OLD.level,OLD.capacity,OLD.active,OLD."deletedAt") THEN RETURN NULL; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=NEW."schoolId" AND u.role='DIRECTOR' AND u.active AND a."entityId" IN(scheme_id::text,NEW.id::text) AND a.action IN('CLASS_GROUP_CREATED','CLASS_GROUP_CHANGED','CLASS_GROUP_REBALANCED','CLASS_GROUP_ADDED','CLASS_GROUP_MOVED','CLASS_GROUP_ADOPTED','TEACHING_GROUP_CREATED','TEACHING_GROUP_UPDATED','TEACHING_GROUP_DELETED','GROUP_TEACHER_CHANGED')) THEN RAISE EXCEPTION 'Class group audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER class_group_scheme_audit AFTER INSERT OR UPDATE ON public."GroupScheme" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.class_group_required_audit();
CREATE CONSTRAINT TRIGGER class_group_definition_audit AFTER INSERT OR UPDATE ON public."TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.class_group_required_audit();
CREATE FUNCTION public.class_group_record_event(sid text,sch uuid,pupil uuid,old_group uuid,new_group uuid,day date,action_kind text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor record; op text; pinned boolean; import_id uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."GroupScheme" WHERE id=sch AND "schoolId"=sid AND "workspaceManaged") THEN RETURN; END IF;
 SELECT "importId" INTO import_id FROM public."Student" WHERE id=pupil AND "schoolId"=sid;
 SELECT a."actorId",a."actorName",a.action,a.after INTO actor FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId"
 WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=sid AND u.role='DIRECTOR' AND u.active
 AND (a."entityId" IN(sch::text,pupil::text,old_group::text,new_group::text,import_id::text) OR a."entityId" IN(SELECT "planId"::text FROM public."GroupMember" WHERE "schemeId"=sch AND "studentId"=pupil AND "schoolId"=sid) OR (a.action='GROUP_IMPORT_COMPLETED' AND a."entityId" IN(SELECT gi.id::text FROM public."GroupImport" gi WHERE gi."schemeId"=sch AND gi."schoolId"=sid AND gi."actorId"=a."actorId"))) ORDER BY a.sequence DESC LIMIT 1;
 IF actor."actorId" IS NULL AND session_user='maktabcrm_app' THEN RAISE EXCEPTION 'Class group event audit required'; END IF;
 pinned=COALESCE((actor.after->>'manual')::boolean,false) OR actor.action IN('GROUP_MEMBERS_MOVED','GROUP_MEMBERS_ADDED','GROUP_MEMBERS_ENDED');
 op=action_kind;
 IF new_group IS NULL AND op IN('REMOVED','UNASSIGNED') AND actor.after->>'kind' IN('REMOVED','UNASSIGNED') THEN op=actor.after->>'kind'; END IF;
 INSERT INTO public."ClassGroupEvent"("schoolId","schemeId","studentId","fromGroupId","toGroupId",date,kind,manual,"actorId","actorName","transactionKey") VALUES(sid,sch,pupil,old_group,new_group,day,op,COALESCE(pinned,false),actor."actorId",COALESCE(actor."actorName",'Tizim'),pg_current_xact_id()::text::bigint) ON CONFLICT DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.class_group_record_event(text,uuid,uuid,uuid,uuid,date,text) FROM PUBLIC,maktabcrm_app;
CREATE FUNCTION public.class_group_member_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE old_group uuid; new_group uuid; cut date; op text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "workspaceManaged") THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW."endDate"=OLD."endDate" OR OLD."startDate">=OLD."endDate" THEN RETURN NULL; END IF;
  cut=NEW."endDate";old_group=OLD."groupId";
  SELECT "groupId" INTO new_group FROM public."GroupMember" WHERE "schemeId"=NEW."schemeId" AND "studentId"=NEW."studentId" AND "schoolId"=NEW."schoolId" AND id<>NEW.id AND "startDate"<=cut AND "endDate">cut LIMIT 1;
 ELSE
  cut=NEW."startDate";new_group=NEW."groupId";
  SELECT "groupId" INTO old_group FROM public."GroupMember" WHERE "schemeId"=NEW."schemeId" AND "studentId"=NEW."studentId" AND "schoolId"=NEW."schoolId" AND id<>NEW.id AND "endDate"=cut AND xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint LIMIT 1;
 END IF;
 op=CASE WHEN new_group IS NOT NULL AND old_group IS NOT NULL THEN 'MOVED' WHEN new_group IS NOT NULL THEN 'ASSIGNED' WHEN EXISTS(SELECT 1 FROM public."Student" WHERE id=NEW."studentId" AND status='WITHDRAWN') THEN 'DEPARTED' WHEN EXISTS(SELECT 1 FROM public."ClassEnrollment" WHERE id=NEW."enrollmentId" AND "endDate"<=cut) THEN 'NEW_CLASS' ELSE 'UNASSIGNED' END;
 PERFORM public.class_group_record_event(NEW."schoolId",NEW."schemeId",NEW."studentId",old_group,new_group,cut,op);
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER class_group_member_event AFTER INSERT OR UPDATE ON public."GroupMember" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.class_group_member_event();
CREATE FUNCTION public.class_group_enrollment_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE p record;
BEGIN
 FOR p IN SELECT plan."schemeId",GREATEST(plan."startDate",NEW."startDate") cut FROM public."ClassTeachingPlan" plan JOIN public."GroupScheme" s ON s.id=plan."schemeId" AND s."schoolId"=plan."schoolId" WHERE plan."classId"=NEW."classId" AND plan."schoolId"=NEW."schoolId" AND s."workspaceManaged" AND s.active AND plan."startDate"<NEW."endDate" AND plan."endDate">NEW."startDate" LOOP
  PERFORM public.class_group_record_event(NEW."schoolId",p."schemeId",NEW."studentId",NULL,NULL,p.cut,'NEW_CLASS');
 END LOOP;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER class_group_enrollment_event AFTER INSERT ON public."ClassEnrollment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.class_group_enrollment_event();
REVOKE ALL ON FUNCTION public.class_group_history_immutable(),public.class_group_capacity_cut(),public.class_group_capacity_record(),public.class_group_adopt(),public.class_group_required_audit(),public.class_group_member_event(),public.class_group_enrollment_event(),public.internal_group_budget(uuid,text,date,date,uuid) FROM PUBLIC;
-- A later class edit cannot silently invalidate the group seat budget.
CREATE FUNCTION public.class_group_class_capacity_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s record; b record;
BEGIN
 IF NEW.capacity>=OLD.capacity THEN RETURN NEW; END IF;
 FOR s IN SELECT gs.id,gs."startDate",gs."endDate" FROM public."GroupScheme" gs JOIN public."ClassTeachingPlan" p ON p."schemeId"=gs.id AND p."schoolId"=gs."schoolId" WHERE p."classId"=NEW.id AND p."schoolId"=NEW."schoolId" AND gs."workspaceManaged" AND gs.active AND gs."deletedAt" IS NULL AND p."endDate">GREATEST(p."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) LOOP
  SELECT * INTO b FROM public.internal_group_budget(s.id,NEW."schoolId",s."startDate",s."endDate");
  IF b.reserved>NEW.capacity THEN RAISE EXCEPTION 'Class capacity below group reservations'; END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER class_group_class_capacity_guard BEFORE UPDATE OF capacity ON public."SchoolClass" FOR EACH ROW EXECUTE FUNCTION public.class_group_class_capacity_guard();
REVOKE ALL ON FUNCTION public.class_group_class_capacity_guard() FROM PUBLIC;
COMMIT;
