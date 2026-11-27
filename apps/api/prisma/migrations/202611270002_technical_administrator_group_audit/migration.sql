BEGIN;

-- Resolve application helpers explicitly while keeping the audit trigger search path restricted.
CREATE OR REPLACE FUNCTION public.class_group_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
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
  IF TG_OP='UPDATE' AND (NEW.code,NEW.name,NEW.level,NEW.capacity,NEW.active,NEW."deletedAt",NEW."roomId") IS NOT DISTINCT FROM(OLD.code,OLD.name,OLD.level,OLD.capacity,OLD.active,OLD."deletedAt",OLD."roomId") THEN RETURN NULL; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR
  public.security_login_profile(u.id)->>'role'='ADMIN' AND public.employee_capability(u.id,u."schoolId",'students','update') OR (a.action='GROUP_DIRECTORY_CHANGED' AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) AND u.active AND a."entityId" IN(scheme_id::text,NEW.id::text) AND a.action IN('GROUP_DIRECTORY_CHANGED','CLASS_GROUP_CREATED','CLASS_GROUP_CHANGED','CLASS_GROUP_REBALANCED','CLASS_GROUP_ADDED','CLASS_GROUP_MOVED','CLASS_GROUP_ADOPTED','TEACHING_GROUP_CREATED','TEACHING_GROUP_UPDATED','TEACHING_GROUP_DELETED','GROUP_TEACHER_CHANGED')) THEN RAISE EXCEPTION 'Class group audit required'; END IF;
 RETURN NULL;
END $$;

COMMIT;
