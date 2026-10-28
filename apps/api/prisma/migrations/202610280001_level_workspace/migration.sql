BEGIN;
ALTER TABLE "Subject" ADD COLUMN "levelGroups" boolean NOT NULL DEFAULT false;
ALTER TABLE "GroupScheme" ADD COLUMN "levelManaged" boolean NOT NULL DEFAULT false,
 ADD COLUMN "gradeFrom" integer, ADD COLUMN "gradeTo" integer, ADD COLUMN "levelCapacity" integer NOT NULL DEFAULT 15,
 ADD CHECK (NOT "levelManaged" OR (mode='LEVEL_GROUP' AND "workspaceManaged" AND "gradeFrom" IS NOT NULL AND "gradeTo" IS NOT NULL AND "gradeFrom" BETWEEN 1 AND 11 AND "gradeTo" BETWEEN "gradeFrom" AND 11 AND "levelCapacity" BETWEEN 1 AND 500));
ALTER TABLE "GroupScheme" DROP CONSTRAINT "GroupScheme_check2", ADD CONSTRAINT "GroupScheme_workspace_mode" CHECK (NOT "workspaceManaged" OR mode='INTERNAL_GROUP' OR (mode='LEVEL_GROUP' AND "levelManaged"));
ALTER TABLE "TeachingGroup" ADD COLUMN "cancelledAt" timestamptz(3), ADD COLUMN "cancellationReason" text, ADD COLUMN "levelId" uuid,
 ADD CHECK("cancelledAt" IS NULL OR (NOT active AND "cancellationReason" IS NOT NULL AND length(btrim("cancellationReason")) BETWEEN 5 AND 300));
CREATE TABLE "GroupLevel"(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL,"schemeId" uuid NOT NULL,ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 6),name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 60),code text NOT NULL,minimum integer NOT NULL,maximum integer NOT NULL,version integer NOT NULL DEFAULT 0,
 CHECK(minimum BETWEEN 0 AND 100 AND maximum BETWEEN minimum AND 100),UNIQUE(id,"schemeId","schoolId"),UNIQUE("schemeId",ordinal),UNIQUE("schemeId",code),FOREIGN KEY("schemeId","schoolId") REFERENCES "GroupScheme"(id,"schoolId"));
ALTER TABLE "TeachingGroup" ADD FOREIGN KEY("levelId","schemeId","schoolId") REFERENCES "GroupLevel"(id,"schemeId","schoolId");
CREATE UNIQUE INDEX "TeachingGroup_level_code_unique" ON "TeachingGroup"("schoolId",code) WHERE "levelId" IS NOT NULL;
CREATE TABLE "LevelGroupPreview"(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"schoolId" text NOT NULL,"actorId" uuid NOT NULL,"sessionId" uuid NOT NULL,"encryptedPayload" text,"expiresAt" timestamptz(3) NOT NULL,"completedAt" timestamptz(3),"resultId" uuid,
 FOREIGN KEY("schoolId") REFERENCES "School"(id),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("sessionId") REFERENCES "Session"(id));
CREATE INDEX ON "LevelGroupPreview"("expiresAt");
GRANT SELECT,INSERT ON "GroupLevel","LevelGroupPreview" TO maktabcrm_app;
GRANT UPDATE(name,minimum,maximum,version) ON "GroupLevel" TO maktabcrm_app;
GRANT UPDATE("encryptedPayload","completedAt","resultId") ON "LevelGroupPreview" TO maktabcrm_app;
GRANT UPDATE("levelGroups") ON "Subject" TO maktabcrm_app;
GRANT UPDATE("cancelledAt","cancellationReason") ON "TeachingGroup" TO maktabcrm_app;
-- Immutable cancellation, independent of every UI and legacy editing endpoint.
CREATE FUNCTION public.group_cancellation_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD."cancelledAt" IS NOT NULL AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Cancelled group immutable'; END IF;
 IF NEW."cancelledAt" IS NOT NULL AND (TG_OP='INSERT' OR OLD."cancelledAt" IS NULL) THEN
  IF EXISTS(SELECT 1 FROM public."GroupMember" WHERE "groupId"=NEW.id AND "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
   OR EXISTS(SELECT 1 FROM public."GroupTeacherAssignment" WHERE "groupId"=NEW.id AND "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
   OR EXISTS(SELECT 1 FROM public."ScheduleLesson" WHERE "groupId"=NEW.id AND "startDate"<"endDate" AND "endDate">(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)
   OR EXISTS(SELECT 1 FROM public."JournalLesson" WHERE "scopeId"=NEW.id OR "groupId"=NEW.id)
   OR EXISTS(SELECT 1 FROM public."ExamScope" WHERE "sourceId"=NEW.id)
   OR EXISTS(SELECT 1 FROM public."FinanceOperation" WHERE "sourceId"=NEW.id) THEN RAISE EXCEPTION 'Group cancellation blocked'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER group_cancellation BEFORE INSERT OR UPDATE ON "TeachingGroup" FOR EACH ROW EXECUTE FUNCTION public.group_cancellation_guard();
CREATE FUNCTION public.level_definition_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE s public."GroupScheme";
BEGIN
 SELECT * INTO s FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId";
 IF TG_TABLE_NAME='GroupLevel' THEN
  IF NOT s."levelManaged" THEN RAISE EXCEPTION 'Level scheme required'; END IF;
  IF TG_OP='UPDATE' AND (NEW.id,NEW."schoolId",NEW."schemeId",NEW.ordinal,NEW.code) IS DISTINCT FROM(OLD.id,OLD."schoolId",OLD."schemeId",OLD.ordinal,OLD.code) THEN RAISE EXCEPTION 'Level identity immutable'; END IF;
 ELSE
  IF s."levelManaged" AND (NEW."levelId" IS NULL OR NOT EXISTS(SELECT 1 FROM public."GroupLevel" l WHERE l.id=NEW."levelId" AND l."schemeId"=s.id AND l."schoolId"=s."schoolId")) THEN RAISE EXCEPTION 'Level group required'; END IF;
  IF TG_OP='UPDATE' AND s."levelManaged" AND (NEW.code,NEW."levelId") IS DISTINCT FROM(OLD.code,OLD."levelId") THEN RAISE EXCEPTION 'Level group identity immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER level_definition BEFORE INSERT OR UPDATE ON "GroupLevel" FOR EACH ROW EXECUTE FUNCTION public.level_definition_guard();
CREATE TRIGGER level_group_definition BEFORE INSERT OR UPDATE ON "TeachingGroup" FOR EACH ROW EXECUTE FUNCTION public.level_definition_guard();
CREATE FUNCTION public.level_scheme_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD."levelManaged" AND (NEW."levelManaged",NEW."gradeFrom",NEW."gradeTo",NEW.code,NEW."workspaceManaged") IS DISTINCT FROM(OLD."levelManaged",OLD."gradeFrom",OLD."gradeTo",OLD.code,OLD."workspaceManaged") THEN RAISE EXCEPTION 'Level scope immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER level_scheme_definition BEFORE INSERT OR UPDATE ON "GroupScheme" FOR EACH ROW EXECUTE FUNCTION public.level_scheme_guard();
-- One lesson time for all parallel level groups. A scheme's first scheduled
-- group defines its weekly slots; every other group must use those same times.
CREATE FUNCTION public.level_schedule_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE sch uuid;
BEGIN
 SELECT s.id INTO sch FROM public."TeachingGroup" g JOIN public."GroupScheme" s ON s.id=g."schemeId" AND s."schoolId"=g."schoolId" WHERE g.id=NEW."groupId" AND s."levelManaged";
 IF sch IS NULL THEN RETURN NULL; END IF;
 IF EXISTS(
 WITH rules AS(SELECT a."groupId",a."startDate",a."endDate",g."createdAt",g.id,x.weekday,x."startMinute",x."endMinute" FROM public."ScheduleLesson" a JOIN public."TeachingGroup" g ON g.id=a."groupId" AND g."schoolId"=a."schoolId" JOIN public."BellSlot" x ON x.id=a."slotId" WHERE g."schemeId"=sch AND a."startDate"<a."endDate"),
 points AS(SELECT GREATEST("startDate",(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date) d FROM rules UNION SELECT "endDate" FROM rules),
 anchors AS(SELECT DISTINCT ON(p.d) p.d,r."groupId" FROM points p JOIN rules r ON r."startDate"<=p.d AND r."endDate">p.d ORDER BY p.d,r."createdAt",r.id)
 SELECT 1 FROM anchors a JOIN rules r ON r."startDate"<=a.d AND r."endDate">a.d WHERE r."groupId"<>a."groupId" AND NOT EXISTS(SELECT 1 FROM rules x WHERE x."groupId"=a."groupId" AND x."startDate"<=a.d AND x."endDate">a.d AND (x.weekday,x."startMinute",x."endMinute")=(r.weekday,r."startMinute",r."endMinute"))
 ) THEN RAISE EXCEPTION 'SCHEDULE_LEVEL_SYNC'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER level_schedule_sync AFTER INSERT OR UPDATE ON "ScheduleLesson" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_schedule_guard();
REVOKE ALL ON FUNCTION public.group_cancellation_guard(),public.level_definition_guard(),public.level_scheme_guard(),public.level_schedule_guard() FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.class_group_record_event(sid text,sch uuid,pupil uuid,old_group uuid,new_group uuid,day date,action_kind text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor record; op text; pinned boolean; import_id uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public."GroupScheme" WHERE id=sch AND "schoolId"=sid AND "workspaceManaged") THEN RETURN; END IF;
 SELECT "importId" INTO import_id FROM public."Student" WHERE id=pupil AND "schoolId"=sid;
 SELECT a."actorId",a."actorName",a.action,a.after INTO actor FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId"
 WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND u."schoolId"=sid AND (u.role='DIRECTOR' OR (a.action='GROUP_DIRECTORY_CHANGED' AND u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=sid AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date)))) AND u.active
 AND (a."entityId" IN(sch::text,pupil::text,old_group::text,new_group::text,import_id::text) OR a."entityId" IN(SELECT "planId"::text FROM public."GroupMember" WHERE "schemeId"=sch AND "studentId"=pupil AND "schoolId"=sid) OR (a.action='GROUP_IMPORT_COMPLETED' AND a."entityId" IN(SELECT gi.id::text FROM public."GroupImport" gi WHERE gi."schemeId"=sch AND gi."schoolId"=sid AND gi."actorId"=a."actorId"))) ORDER BY a.sequence DESC LIMIT 1;
 IF actor."actorId" IS NULL AND session_user='maktabcrm_app' THEN RAISE EXCEPTION 'Class group event audit required'; END IF;
 pinned=COALESCE((actor.after->>'manual')::boolean,false) OR actor.action IN('GROUP_MEMBERS_MOVED','GROUP_MEMBERS_ADDED','GROUP_MEMBERS_ENDED');
 op=action_kind;
 IF new_group IS NULL AND op IN('REMOVED','UNASSIGNED') AND actor.after->>'kind' IN('REMOVED','UNASSIGNED') THEN op=actor.after->>'kind'; END IF;
 INSERT INTO public."ClassGroupEvent"("schoolId","schemeId","studentId","fromGroupId","toGroupId",date,kind,manual,"actorId","actorName","transactionKey") VALUES(sid,sch,pupil,old_group,new_group,day,op,COALESCE(pinned,false),actor."actorId",COALESCE(actor."actorName",'Tizim'),pg_current_xact_id()::text::bigint) ON CONFLICT DO NOTHING;
END $$;


-- Validate the final level definition, not intermediate edits of score bands.
CREATE FUNCTION public.level_final_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE sch public."GroupScheme"; n integer; position integer:=0; previous integer:=-1; item record;
BEGIN
 IF TG_TABLE_NAME='GroupScheme' THEN SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW.id;
 ELSE SELECT * INTO sch FROM public."GroupScheme" WHERE id=NEW."schemeId" AND "schoolId"=NEW."schoolId"; END IF;
 IF NOT COALESCE(sch."levelManaged",false) THEN RETURN NULL; END IF;
 SELECT count(*) INTO n FROM public."GroupLevel" WHERE "schemeId"=sch.id AND "schoolId"=sch."schoolId";
 IF n NOT BETWEEN 2 AND 6 THEN RAISE EXCEPTION 'Level count invalid'; END IF;
 FOR item IN SELECT ordinal,minimum,maximum FROM public."GroupLevel" WHERE "schemeId"=sch.id ORDER BY ordinal LOOP
  position=position+1; IF item.ordinal<>position THEN RAISE EXCEPTION 'Level ordinal invalid'; END IF;
  IF item.minimum<>previous+1 THEN RAISE EXCEPTION 'Level score ranges invalid'; END IF;
  previous=item.maximum;
 END LOOP;
 IF previous<>100 THEN RAISE EXCEPTION 'Level score ranges invalid'; END IF;
 IF EXISTS(SELECT 1 FROM public."ClassTeachingPlan" p JOIN public."SchoolClass" c ON c.id=p."classId" AND c."schoolId"=p."schoolId" WHERE p."schemeId"=sch.id AND (c.grade<sch."gradeFrom" OR c.grade>sch."gradeTo")) THEN RAISE EXCEPTION 'Level class outside range'; END IF;
 IF session_user='maktabcrm_app' AND TG_TABLE_NAME='GroupLevel' AND NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=sch.id::text AND a.action='GROUP_DIRECTORY_CHANGED' AND u."schoolId"=sch."schoolId" AND u.active AND (u.role='DIRECTOR' OR (u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))))) THEN RAISE EXCEPTION 'Level audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER level_final_scheme AFTER INSERT OR UPDATE ON public."GroupScheme" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_final_guard();
CREATE CONSTRAINT TRIGGER level_final_definition AFTER INSERT OR UPDATE ON public."GroupLevel" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_final_guard();
CREATE CONSTRAINT TRIGGER level_final_plan AFTER INSERT OR UPDATE ON public."ClassTeachingPlan" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.level_final_guard();
REVOKE ALL ON FUNCTION public.level_final_guard() FROM PUBLIC;

CREATE FUNCTION public.group_cancellation_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'maktabcrm_app' OR OLD."cancelledAt" IS NOT NULL OR NEW."cancelledAt" IS NULL THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId" WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW.id::text AND a.action='GROUP_DIRECTORY_CHANGED' AND a.reason=NEW."cancellationReason" AND u."schoolId"=NEW."schoolId" AND u.active AND (u.role='DIRECTOR' OR (u.role='ASSISTANT' AND EXISTS(SELECT 1 FROM public."StaffProfile" sp WHERE sp."userId"=u.id AND sp."schoolId"=u."schoolId" AND sp.active AND sp."employmentStatus"='ACTIVE' AND sp."staffType" IN('MMIBDO','OIBDO') AND sp."startDate"<=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date AND (sp."endDate" IS NULL OR sp."endDate">=(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tashkent')::date))))) THEN RAISE EXCEPTION 'Group cancellation audit required'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER group_cancellation_audit AFTER UPDATE ON public."TeachingGroup" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.group_cancellation_audit();
REVOKE ALL ON FUNCTION public.group_cancellation_audit() FROM PUBLIC;
COMMIT;
