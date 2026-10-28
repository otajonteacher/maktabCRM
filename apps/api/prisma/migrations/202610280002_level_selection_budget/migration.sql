BEGIN;
ALTER TABLE public."GroupScheme" ADD COLUMN "levelBudgetManaged" boolean NOT NULL DEFAULT false,
 ADD COLUMN "levelClassIds" uuid[] NOT NULL DEFAULT '{}', ADD COLUMN "levelPool" integer NOT NULL DEFAULT 0 CHECK("levelPool" BETWEEN 0 AND 5000),
 ADD CHECK(NOT "levelBudgetManaged" OR "levelManaged");
ALTER TABLE public."GroupLevel" ADD COLUMN active boolean NOT NULL DEFAULT true,
 ADD COLUMN "cancelledAt" timestamptz(3), ADD COLUMN "cancellationReason" text,
 ADD COLUMN seats integer NOT NULL DEFAULT 0 CHECK(seats BETWEEN 0 AND 5000),
 ADD CHECK(active OR "cancelledAt" IS NOT NULL),
 ADD CHECK("cancelledAt" IS NULL OR (NOT active AND length(btrim("cancellationReason")) BETWEEN 5 AND 300));
UPDATE public."GroupScheme" s SET "levelClassIds"=COALESCE((SELECT array_agg(DISTINCT p."classId" ORDER BY p."classId") FROM public."ClassTeachingPlan" p WHERE p."schemeId"=s.id AND p."schoolId"=s."schoolId"),'{}') WHERE s."levelManaged";
UPDATE public."GroupLevel" l SET seats=LEAST(5000,COALESCE((SELECT sum(g.capacity) FROM public."TeachingGroup" g WHERE g."levelId"=l.id AND g.active AND g."deletedAt" IS NULL),0));
ALTER TABLE public."TeachingGroup" DROP CONSTRAINT "TeachingGroup_capacity_check", ADD CHECK(capacity BETWEEN 0 AND 500);
ALTER TABLE public."GroupCapacityHistory" DROP CONSTRAINT "GroupCapacityHistory_capacity_check", ADD CHECK(capacity BETWEEN 0 AND 500);
GRANT UPDATE("levelBudgetManaged","levelClassIds","levelPool") ON public."GroupScheme" TO maktabcrm_app;
GRANT UPDATE(active,"cancelledAt","cancellationReason",seats) ON public."GroupLevel" TO maktabcrm_app;
-- The authoritative population is school- and class-scoped, never a client count.
CREATE FUNCTION public.level_scheme_pool(sid text,sch uuid) RETURNS integer LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT count(DISTINCT e."studentId")::int FROM public."GroupScheme" s
 JOIN public."ClassTeachingPlan" p ON p."schemeId"=s.id AND p."schoolId"=s."schoolId"
 JOIN public."ClassEnrollment" e ON e."classId"=p."classId" AND e."schoolId"=s."schoolId"
 JOIN public."Student" u ON u.id=e."studentId" AND u."schoolId"=s."schoolId"
 WHERE s.id=sch AND s."schoolId"=sid AND p."classId"=ANY(s."levelClassIds")
 AND p."startDate"<=GREATEST(s."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
 AND p."endDate">GREATEST(s."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
 AND e."startDate"<=GREATEST(s."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
 AND e."endDate">GREATEST(s."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
 AND u.status IN('ACTIVE','PROBATION')
$$;
REVOKE ALL ON FUNCTION public.level_scheme_pool(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.level_scheme_pool(text,uuid) TO maktabcrm_app;
CREATE FUNCTION public.level_budget_identity() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s public."GroupScheme";
BEGIN
 IF TG_TABLE_NAME='GroupScheme' THEN
  IF TG_OP='UPDATE' AND OLD."levelBudgetManaged" AND (NEW."levelBudgetManaged",NEW."levelClassIds") IS DISTINCT FROM(OLD."levelBudgetManaged",OLD."levelClassIds") THEN RAISE EXCEPTION 'LEVEL_SCOPE_IMMUTABLE'; END IF;
 ELSIF TG_TABLE_NAME='GroupLevel' THEN
  IF TG_OP='UPDATE' AND OLD."cancelledAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'LEVEL_CANCELLED_IMMUTABLE'; END IF;
 ELSE
  SELECT * INTO s FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  IF TG_TABLE_NAME='ClassTeachingPlan' THEN
   IF s."levelBudgetManaged" AND NOT NEW."classId"=ANY(s."levelClassIds") THEN RAISE EXCEPTION 'LEVEL_CLASS_SCOPE'; END IF;
  ELSE
   IF NEW.capacity=0 AND NOT s."levelBudgetManaged" THEN RAISE EXCEPTION 'LEVEL_ZERO_CAPACITY'; END IF;
  END IF;

 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER level_budget_identity BEFORE INSERT OR UPDATE ON public."GroupScheme" FOR EACH ROW EXECUTE FUNCTION public.level_budget_identity();
CREATE TRIGGER level_budget_level_identity BEFORE UPDATE ON public."GroupLevel" FOR EACH ROW EXECUTE FUNCTION public.level_budget_identity();
CREATE TRIGGER level_budget_plan_identity BEFORE INSERT OR UPDATE ON public."ClassTeachingPlan" FOR EACH ROW EXECUTE FUNCTION public.level_budget_identity();
CREATE TRIGGER level_budget_group_identity BEFORE INSERT OR UPDATE ON public."TeachingGroup" FOR EACH ROW EXECUTE FUNCTION public.level_budget_identity();
-- Deferred checks see the final, atomic state, including simultaneous cancellation
-- of the last two levels and movements before capacity reductions.
CREATE OR REPLACE FUNCTION public.level_final_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE sch public."GroupScheme"; n integer; previous integer:=-1; item record;
BEGIN
 IF TG_TABLE_NAME='GroupScheme' THEN SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW.id;
 ELSE SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId"; END IF;
 IF NOT COALESCE(sch."levelManaged",false) THEN RETURN NULL; END IF;
 IF sch.active AND sch."deletedAt" IS NULL AND sch."endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date THEN
  SELECT count(*) INTO n FROM public."GroupLevel" WHERE "schemeId"=sch.id AND active;
  IF n NOT BETWEEN 2 AND 6 THEN RAISE EXCEPTION 'LEVEL_MINIMUM_TWO'; END IF;
  FOR item IN SELECT ordinal,minimum,maximum FROM public."GroupLevel" WHERE "schemeId"=sch.id AND active ORDER BY ordinal LOOP
   IF item.minimum<>previous+1 THEN RAISE EXCEPTION 'Level score ranges invalid'; END IF;
   previous=item.maximum;
  END LOOP;
  IF previous<>100 THEN RAISE EXCEPTION 'Level score ranges invalid'; END IF;
  IF EXISTS(SELECT 1 FROM public."GroupLevel" l WHERE l."schemeId"=sch.id AND l.active AND NOT EXISTS(SELECT 1 FROM public."TeachingGroup" g WHERE g."levelId"=l.id AND g.active AND g."deletedAt" IS NULL AND g."cancelledAt" IS NULL))
   OR EXISTS(SELECT 1 FROM public."TeachingGroup" g JOIN public."GroupLevel" l ON l.id=g."levelId" WHERE g."schemeId"=sch.id AND g.active AND g."deletedAt" IS NULL AND NOT l.active) THEN RAISE EXCEPTION 'LEVEL_LAST_CHILD'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public."ClassTeachingPlan" p JOIN public."SchoolClass" c ON c.id=p."classId" AND c."schoolId"=p."schoolId" WHERE p."schemeId"=sch.id AND (c.grade<sch."gradeFrom" OR c.grade>sch."gradeTo" OR (sch."levelBudgetManaged" AND NOT p."classId"=ANY(sch."levelClassIds")))) THEN RAISE EXCEPTION 'LEVEL_CLASS_SCOPE'; END IF;
 IF session_user='maktabcrm_app' AND TG_TABLE_NAME='GroupLevel' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=sch.id::text AND a.action='GROUP_DIRECTORY_CHANGED' AND u."schoolId"=sch."schoolId" AND u.active AND (u.role='DIRECTOR' OR (u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))))) THEN RAISE EXCEPTION 'Level audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER level_final_child AFTER INSERT OR UPDATE ON public."TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_final_guard();
CREATE FUNCTION public.level_budget_check(sid text) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public."GroupScheme" s WHERE s."schoolId"=sid AND s."levelBudgetManaged" AND s.active AND s."deletedAt" IS NULL AND s."endDate">GREATEST(s."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
 AND ((SELECT COALESCE(sum(l.seats),0) FROM public."GroupLevel" l WHERE l."schemeId"=s.id AND l.active)>public.level_scheme_pool(sid,s.id)
 OR EXISTS(SELECT 1 FROM public."GroupLevel" l WHERE l."schemeId"=s.id AND l.active AND l.seats<>(SELECT COALESCE(sum(g.capacity),0) FROM public."TeachingGroup" g WHERE g."levelId"=l.id AND g.active AND g."deletedAt" IS NULL AND g."cancelledAt" IS NULL)))) THEN RAISE EXCEPTION 'LEVEL_SEAT_BUDGET'; END IF;
END $$;
CREATE FUNCTION public.level_budget_final() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN PERFORM public.level_budget_check(NEW."schoolId"); RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER level_budget_scheme AFTER INSERT OR UPDATE ON public."GroupScheme" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
CREATE CONSTRAINT TRIGGER level_budget_level AFTER INSERT OR UPDATE ON public."GroupLevel" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
CREATE CONSTRAINT TRIGGER level_budget_child AFTER INSERT OR UPDATE ON public."TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
CREATE CONSTRAINT TRIGGER level_budget_enrollment AFTER INSERT OR UPDATE ON public."ClassEnrollment" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
CREATE CONSTRAINT TRIGGER level_budget_student AFTER UPDATE ON public."Student" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
CREATE CONSTRAINT TRIGGER level_budget_plan AFTER INSERT OR UPDATE ON public."ClassTeachingPlan" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_budget_final();
REVOKE ALL ON FUNCTION public.level_budget_identity(),public.level_budget_check(text),public.level_budget_final() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.level_budget_check(text) TO maktabcrm_app;
COMMIT;
