BEGIN;
-- Preserve every existing group and membership. Room is a default, not a schedule rewrite.
ALTER TABLE "School" ADD COLUMN "groupLoadLow" integer NOT NULL DEFAULT 2,
 ADD COLUMN "groupLoadHigh" integer NOT NULL DEFAULT 5, ADD COLUMN "groupLoadVersion" integer NOT NULL DEFAULT 0,
 ADD CONSTRAINT "School_group_load_check" CHECK("groupLoadLow">=1 AND "groupLoadHigh">"groupLoadLow" AND "groupLoadHigh"<=100);
ALTER TABLE "TeachingGroup" ADD COLUMN "roomId" uuid,
 ADD CONSTRAINT "TeachingGroup_room_school_fkey" FOREIGN KEY("roomId","schoolId") REFERENCES "Room"(id,"schoolId") ON DELETE RESTRICT;
CREATE INDEX "TeachingGroup_roomId_idx" ON "TeachingGroup"("roomId");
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
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=NEW."schoolId" AND (u.role='DIRECTOR' OR (a.action='GROUP_DIRECTORY_CHANGED' AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) AND u.active AND a."entityId" IN(scheme_id::text,NEW.id::text) AND a.action IN('GROUP_DIRECTORY_CHANGED','CLASS_GROUP_CREATED','CLASS_GROUP_CHANGED','CLASS_GROUP_REBALANCED','CLASS_GROUP_ADDED','CLASS_GROUP_MOVED','CLASS_GROUP_ADOPTED','TEACHING_GROUP_CREATED','TEACHING_GROUP_UPDATED','TEACHING_GROUP_DELETED','GROUP_TEACHER_CHANGED')) THEN RAISE EXCEPTION 'Class group audit required'; END IF;
 RETURN NULL;
END $$;

-- Default rooms must remain usable; scheduled lesson rooms keep their own constraints.
CREATE FUNCTION public.group_directory_room_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_TABLE_NAME='TeachingGroup' THEN
  IF NEW.active AND NEW."endDate">GREATEST(NEW."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) AND NEW."roomId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."Room" r WHERE r.id=NEW."roomId" AND r."schoolId"=NEW."schoolId" AND r.active AND r.state='ACTIVE' AND r.capacity>=NEW.capacity) THEN RAISE EXCEPTION 'Group room unavailable'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM public."TeachingGroup" g WHERE g."roomId"=NEW.id AND g."schoolId"=NEW."schoolId" AND g.active AND g."deletedAt" IS NULL AND g."endDate">GREATEST(g."startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) AND (NOT NEW.active OR NEW.state<>'ACTIVE' OR NEW.capacity<g.capacity)) THEN RAISE EXCEPTION 'Room has active group'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.group_directory_room_guard() FROM PUBLIC;
CREATE TRIGGER group_directory_group_room BEFORE INSERT OR UPDATE OF "roomId",capacity,active ON public."TeachingGroup" FOR EACH ROW EXECUTE FUNCTION public.group_directory_room_guard();
CREATE TRIGGER group_directory_room BEFORE UPDATE OF active,state,capacity ON public."Room" FOR EACH ROW EXECUTE FUNCTION public.group_directory_room_guard();
GRANT UPDATE("roomId") ON public."TeachingGroup" TO maktabcrm_app;
GRANT UPDATE("groupLoadLow","groupLoadHigh","groupLoadVersion") ON public."School" TO maktabcrm_app;
COMMIT;
