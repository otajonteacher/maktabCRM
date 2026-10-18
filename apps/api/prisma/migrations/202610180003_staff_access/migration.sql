BEGIN;
CREATE TABLE public."StaffAccessPermission" (
 "userId" uuid PRIMARY KEY,
 "schoolId" text NOT NULL,
 "canRead" boolean NOT NULL DEFAULT false,
 "canExport" boolean NOT NULL DEFAULT false,
 "version" integer NOT NULL DEFAULT 0 CHECK ("version">=0),
 FOREIGN KEY ("userId","schoolId") REFERENCES public."User"("id","schoolId") ON DELETE RESTRICT,
 CHECK ("canRead" OR NOT "canExport")
);
GRANT SELECT ON public."StaffAccessPermission" TO maktabcrm_app;
CREATE FUNCTION set_staff_access(actor uuid,sess uuid,target uuid,expected integer,allow_read boolean,allow_export boolean) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE sid text; previous integer; result integer;
BEGIN
 PERFORM "id" FROM public."User" WHERE "id" IN(actor,target) ORDER BY "id" FOR UPDATE;
 PERFORM "id" FROM public."Session" WHERE "id"=sess FOR UPDATE;
 sid:=public.users_admin_school(actor,sess);
 IF NOT EXISTS(SELECT 1 FROM public."User" WHERE "id"=target AND "schoolId"=sid AND "role"='ASSISTANT') OR allow_read IS NULL OR allow_export IS NULL OR (allow_export AND NOT allow_read) THEN RAISE EXCEPTION 'Staff permission denied'; END IF;
 SELECT "version" INTO previous FROM public."StaffAccessPermission" WHERE "userId"=target AND "schoolId"=sid FOR UPDATE;
 IF coalesce(previous,0) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Staff permission stale'; END IF;
 INSERT INTO public."StaffAccessPermission"("userId","schoolId","canRead","canExport","version") VALUES(target,sid,allow_read,allow_export,1)
 ON CONFLICT ("userId") DO UPDATE SET "canRead"=EXCLUDED."canRead","canExport"=EXCLUDED."canExport","version"="StaffAccessPermission"."version"+1 RETURNING "version" INTO result;
 RETURN result;
END $$;
CREATE FUNCTION staff_access_required_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(
  SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u."id"=a."actorId"
  WHERE a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint AND a."entityId"=NEW."userId"::text AND a."action"='STAFF_ACCESS_PERMISSION_CHANGED'
  AND u."schoolId"=NEW."schoolId" AND u."role"='DIRECTOR' AND u."active"
 ) THEN RAISE EXCEPTION 'Required staff permission audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER staff_access_audit AFTER INSERT OR UPDATE ON public."StaffAccessPermission" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.staff_access_required_audit();
REVOKE ALL ON FUNCTION set_staff_access(uuid,uuid,uuid,integer,boolean,boolean),staff_access_required_audit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_staff_access(uuid,uuid,uuid,integer,boolean,boolean) TO maktabcrm_app;
COMMIT;
