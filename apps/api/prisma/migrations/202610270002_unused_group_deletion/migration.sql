BEGIN;
-- Check the final transaction state, including future/disjoint teaching periods.
-- Existing one-group legacy data is not rewritten. A removal may never turn
-- two overlapping usable class groups into one while its teaching plan is live.
CREATE FUNCTION public.group_deletion_leaves_one(scheme_id uuid,sid text,from_day date,to_day date,excluded uuid[] DEFAULT ARRAY[]::uuid[]) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 WITH s AS(SELECT id FROM public."GroupScheme" WHERE id=scheme_id AND "schoolId"=sid AND mode='INTERNAL_GROUP' AND active AND "deletedAt" IS NULL),
 points AS(SELECT GREATEST(from_day,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) d UNION SELECT "startDate" FROM public."TeachingGroup" WHERE "schemeId"=scheme_id AND "schoolId"=sid UNION SELECT "endDate" FROM public."TeachingGroup" WHERE "schemeId"=scheme_id AND "schoolId"=sid UNION SELECT "startDate" FROM public."ClassTeachingPlan" WHERE "schemeId"=scheme_id AND "schoolId"=sid)
 SELECT EXISTS(SELECT 1 FROM points,s WHERE d>=GREATEST(from_day,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) AND d<to_day AND EXISTS(SELECT 1 FROM public."ClassTeachingPlan" p WHERE p."schemeId"=scheme_id AND p."schoolId"=sid AND p."startDate"<=d AND p."endDate">d) AND (SELECT count(*) FROM public."TeachingGroup" g WHERE g."schemeId"=scheme_id AND g."schoolId"=sid AND g.active AND g."deletedAt" IS NULL AND NOT(g.id=ANY(excluded)) AND g."startDate"<=d AND g."endDate">d)=1)
$$;
REVOKE ALL ON FUNCTION public.group_deletion_leaves_one(uuid,text,date,date,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.group_deletion_leaves_one(uuid,text,date,date,uuid[]) TO maktabcrm_app;
CREATE FUNCTION public.group_deletion_minimum_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE sch public."GroupScheme"; check_it boolean:=false; a date; b date;
BEGIN
 IF TG_TABLE_NAME='TeachingGroup' THEN
  SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  a=NEW."startDate";b=NEW."endDate";
  IF TG_OP='INSERT' THEN check_it=sch."workspaceManaged";
  ELSE check_it=(OLD.active AND OLD."deletedAt" IS NULL AND (NOT NEW.active OR NEW."deletedAt" IS NOT NULL)) OR (sch."workspaceManaged" AND NOT OLD.active AND NEW.active);END IF;
 ELSIF TG_TABLE_NAME='ClassTeachingPlan' THEN
  IF NEW."schemeId" IS NULL THEN RETURN NULL;END IF;
  SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId";
  check_it=sch."workspaceManaged";a=NEW."startDate";b=NEW."endDate";
 ELSE
  sch=NEW;a=NEW."startDate";b=NEW."endDate";
  IF TG_OP='INSERT' THEN check_it=NEW."workspaceManaged";ELSE check_it=NEW."workspaceManaged" AND NEW.active AND NOT OLD.active;END IF;
 END IF;
 IF check_it AND public.group_deletion_leaves_one(sch.id,sch."schoolId",a,b) THEN RAISE EXCEPTION 'CLASS_GROUP_MINIMUM_TWO'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.group_deletion_minimum_guard() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER group_deletion_minimum_two AFTER INSERT OR UPDATE ON public."TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.group_deletion_minimum_guard();
CREATE CONSTRAINT TRIGGER group_plan_minimum_two AFTER INSERT OR UPDATE ON public."ClassTeachingPlan" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.group_deletion_minimum_guard();
CREATE CONSTRAINT TRIGGER group_scheme_minimum_two AFTER INSERT OR UPDATE ON public."GroupScheme" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.group_deletion_minimum_guard();
COMMIT;
