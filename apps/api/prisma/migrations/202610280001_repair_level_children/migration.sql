BEGIN;
-- Intentionally ordered between level_workspace and level_selection_budget.
-- Do not rewrite an already published migration or relax its final-state guard.
-- An old UI could remove every child of a level while leaving the scheme live.
CREATE TABLE public."LevelGroupRepair" (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "schoolId" text NOT NULL,
 "schemeId" uuid NOT NULL, "levelId" uuid NOT NULL, "groupId" uuid NOT NULL UNIQUE,
 "migration" text NOT NULL, "actor" text NOT NULL DEFAULT current_user,
 "reason" text NOT NULL, "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Like audit entity IDs, these historical references deliberately survive parent
-- lifecycle changes. They do not grant any access to the referenced entities.
REVOKE ALL ON public."LevelGroupRepair" FROM PUBLIC,maktabcrm_app;
GRANT SELECT ON public."LevelGroupRepair" TO maktabcrm_app;
CREATE FUNCTION public.level_repair_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Level repair history immutable'; END $$;
CREATE TRIGGER level_repair_no_change BEFORE UPDATE OR DELETE ON public."LevelGroupRepair" FOR EACH ROW EXECUTE FUNCTION public.level_repair_immutable();
CREATE TRIGGER level_repair_no_truncate BEFORE TRUNCATE ON public."LevelGroupRepair" FOR EACH STATEMENT EXECUTE FUNCTION public.level_repair_immutable();
REVOKE ALL ON FUNCTION public.level_repair_immutable() FROM PUBLIC;
DO $repair$
DECLARE item record; group_id uuid; group_code text; number integer; day date:=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date;
BEGIN
 -- Serialize with ordinary school writes. This migration runs as the existing
 -- migrator, without adding any runtime INSERT/DDL privilege.
 PERFORM id FROM public."School" ORDER BY id FOR UPDATE;
 FOR item IN
  SELECT s.id scheme_id,s."schoolId" school_id,s."startDate" first_day,s."endDate" last_day,s."levelCapacity" capacity,
   l.id level_id,l.ordinal,l.name level_name,sub.code subject_code,y.status year_status
  FROM public."GroupScheme" s
  JOIN public."GroupLevel" l ON l."schemeId"=s.id AND l."schoolId"=s."schoolId"
  JOIN public."Subject" sub ON sub.id=s."subjectId" AND sub."schoolId"=s."schoolId"
  JOIN public."AcademicYear" y ON y.id=s."academicYearId" AND y."schoolId"=s."schoolId"
  WHERE s."levelManaged" AND s.active AND s."deletedAt" IS NULL AND s."endDate">day
   AND COALESCE((to_jsonb(l)->>'active')::boolean,true)
   AND NOT EXISTS(SELECT 1 FROM public."TeachingGroup" g WHERE g."schoolId"=s."schoolId" AND g."levelId"=l.id AND g.active AND g."deletedAt" IS NULL AND g."cancelledAt" IS NULL)
  ORDER BY s.id,l.ordinal
 LOOP
  -- An inconsistent archived year needs explicit review; never reopen it or
  -- silently erase the scheme to get past a deployment check.
  IF item.year_status NOT IN('ACTIVE','DRAFT') THEN RAISE EXCEPTION 'LEVEL_REPAIR_YEAR_REVIEW_REQUIRED'; END IF;
  SELECT count(*)+1 INTO number FROM public."TeachingGroup" WHERE "schoolId"=item.school_id AND "levelId"=item.level_id;
  group_id=gen_random_uuid();
  group_code=left(upper(item.subject_code),15)||'-D'||item.ordinal||'-R'||upper(replace(group_id::text,'-',''));
  group_code=left(group_code,40);
  WHILE EXISTS(SELECT 1 FROM public."TeachingGroup" WHERE "schoolId"=item.school_id AND code=group_code) LOOP
   group_id=gen_random_uuid();group_code=left(left(upper(item.subject_code),15)||'-D'||item.ordinal||'-R'||upper(replace(group_id::text,'-','')),40);
  END LOOP;
  INSERT INTO public."TeachingGroup"(id,"schoolId","schemeId","levelId",level,code,name,capacity,"startDate","endDate")
   VALUES(group_id,item.school_id,item.scheme_id,item.level_id,item.level_name,group_code,left(item.level_name||' · '||number||'-guruh',100),item.capacity,GREATEST(item.first_day,day),item.last_day);
  INSERT INTO public."LevelGroupRepair"("schoolId","schemeId","levelId","groupId",migration,reason)
   VALUES(item.school_id,item.scheme_id,item.level_id,group_id,'202610280001_repair_level_children','Eski sxemadagi yetishmayotgan bo‘sh ichki guruh tiklandi. Avvalgi guruh va a’zolik tarixi o‘zgarmadi.');
 END LOOP;
END $repair$;
COMMIT;
