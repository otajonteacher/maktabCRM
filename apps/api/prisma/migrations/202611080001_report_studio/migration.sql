BEGIN;
CREATE TABLE "ReportArchive"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"ownerId" uuid NOT NULL,"queryHash" text NOT NULL,"scopeHash" text NOT NULL,"sourceHash" text NOT NULL,query jsonb NOT NULL,encrypted text NOT NULL,revision integer NOT NULL CHECK(revision>0),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),UNIQUE("schoolId","ownerId","queryHash","scopeHash",revision),FOREIGN KEY("schoolId") REFERENCES "School"(id),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE TABLE "ReportSaved"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"ownerId" uuid NOT NULL,title text NOT NULL CHECK(length(title) BETWEEN 1 AND 80),query jsonb NOT NULL,masked boolean NOT NULL DEFAULT true,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),FOREIGN KEY("schoolId") REFERENCES "School"(id),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE INDEX ON "ReportSaved"("schoolId","ownerId","createdAt");
CREATE TABLE "ReportShare"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"ownerId" uuid NOT NULL,"savedId" uuid NOT NULL,"recipientId" uuid NOT NULL,"tokenHash" text NOT NULL,"expiresAt" timestamptz(3) NOT NULL,"revokedAt" timestamptz(3),"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),FOREIGN KEY("savedId","schoolId") REFERENCES "ReportSaved"(id,"schoolId"),FOREIGN KEY("ownerId","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("recipientId","schoolId") REFERENCES "User"(id,"schoolId"),CHECK("ownerId"<>"recipientId"));
CREATE INDEX ON "ReportShare"("schoolId","recipientId","expiresAt");
CREATE TABLE "ReportExportJob"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"actorId" uuid NOT NULL,"sessionId" uuid NOT NULL,"securityVersion" integer NOT NULL,"scopeHash" text NOT NULL,query jsonb NOT NULL,format text NOT NULL CHECK(format IN('xlsx','pdf','print')),masked boolean NOT NULL,status text NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','RUNNING','READY','FAILED')),encrypted text,failure text,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"expiresAt" timestamptz(3) NOT NULL,UNIQUE(id,"schoolId"),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"),FOREIGN KEY("sessionId") REFERENCES "Session"(id) ON DELETE CASCADE);
CREATE INDEX ON "ReportExportJob"("schoolId","actorId","createdAt");
CREATE UNIQUE INDEX report_one_export ON "ReportExportJob"("schoolId","actorId") WHERE status IN('PENDING','RUNNING');

CREATE FUNCTION report_actor_valid(sid text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM "User" u JOIN "Session" s ON s."userId"=u.id AND s."securityVersion"=u."securityVersion" WHERE u.id=NULLIF(current_setting('app.report_actor',true),'')::uuid AND u."schoolId"=sid AND u.active AND s.id=NULLIF(current_setting('app.report_session',true),'')::uuid AND s."expiresAt">(now() AT TIME ZONE 'UTC') AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-interval '30 minutes')
$$;
REVOKE ALL ON FUNCTION report_actor_valid(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION report_actor_valid(text) TO maktabcrm_app;

ALTER TABLE "ReportArchive" ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_archive_owner ON "ReportArchive" TO maktabcrm_app USING(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid) WITH CHECK(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid);
ALTER TABLE "ReportShare" ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_share_read ON "ReportShare" FOR SELECT TO maktabcrm_app USING(report_actor_valid("schoolId") AND ("ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid OR "recipientId"=NULLIF(current_setting('app.report_actor',true),'')::uuid));
CREATE POLICY report_share_write ON "ReportShare" FOR ALL TO maktabcrm_app USING(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid) WITH CHECK(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid);
ALTER TABLE "ReportSaved" ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_saved_read ON "ReportSaved" FOR SELECT TO maktabcrm_app USING(report_actor_valid("schoolId") AND ("ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid OR EXISTS(SELECT 1 FROM "ReportShare" s WHERE s."schoolId"="ReportSaved"."schoolId" AND s."savedId"="ReportSaved".id AND s."recipientId"=NULLIF(current_setting('app.report_actor',true),'')::uuid AND s."revokedAt" IS NULL AND s."expiresAt">now())));
CREATE POLICY report_saved_write ON "ReportSaved" FOR ALL TO maktabcrm_app USING(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid) WITH CHECK(report_actor_valid("schoolId") AND "ownerId"=NULLIF(current_setting('app.report_actor',true),'')::uuid);
ALTER TABLE "ReportExportJob" ENABLE ROW LEVEL SECURITY;
CREATE POLICY report_export_owner ON "ReportExportJob" TO maktabcrm_app USING(report_actor_valid("schoolId") AND "actorId"=NULLIF(current_setting('app.report_actor',true),'')::uuid) WITH CHECK(report_actor_valid("schoolId") AND "actorId"=NULLIF(current_setting('app.report_actor',true),'')::uuid);

CREATE FUNCTION report_metadata_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor uuid:=NULLIF(current_setting('app.report_actor',true),'')::uuid;
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 IF NOT report_actor_valid(NEW."schoolId") THEN RAISE EXCEPTION 'Report session required'; END IF;
 IF TG_TABLE_NAME='ReportExportJob' THEN
  IF NEW."actorId"<>actor OR NOT EXISTS(SELECT 1 FROM "Session" s WHERE s.id=NEW."sessionId" AND s."userId"=actor AND s."securityVersion"=NEW."securityVersion") THEN RAISE EXCEPTION 'Report export actor mismatch'; END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['status','encrypted','failure']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','encrypted','failure']) THEN RAISE EXCEPTION 'Report export scope immutable'; END IF;
 ELSIF NEW."ownerId"<>actor THEN RAISE EXCEPTION 'Report owner mismatch';
 END IF;
 IF TG_TABLE_NAME='ReportShare' THEN
  IF NOT EXISTS(SELECT 1 FROM "ReportSaved" s WHERE s.id=NEW."savedId" AND s."schoolId"=NEW."schoolId" AND s."ownerId"=actor) THEN RAISE EXCEPTION 'Share owner mismatch'; END IF;
  IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'revokedAt') IS DISTINCT FROM (to_jsonb(OLD)-'revokedAt') THEN RAISE EXCEPTION 'Share immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION report_metadata_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NULLIF(current_setting('app.report_actor',true),'')::uuid AND a."entityId"=NEW.id::text AND a.action LIKE 'REPORT_%' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Report audit required'; END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER report_archive_immutable BEFORE UPDATE OR DELETE ON "ReportArchive" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER report_saved_immutable BEFORE UPDATE OR DELETE ON "ReportSaved" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE TRIGGER report_metadata_guard BEFORE INSERT ON "ReportArchive" FOR EACH ROW EXECUTE FUNCTION report_metadata_guard();
CREATE TRIGGER report_metadata_guard BEFORE INSERT ON "ReportSaved" FOR EACH ROW EXECUTE FUNCTION report_metadata_guard();
CREATE TRIGGER report_metadata_guard BEFORE INSERT OR UPDATE ON "ReportShare" FOR EACH ROW EXECUTE FUNCTION report_metadata_guard();
CREATE TRIGGER report_metadata_guard BEFORE INSERT OR UPDATE ON "ReportExportJob" FOR EACH ROW EXECUTE FUNCTION report_metadata_guard();
CREATE CONSTRAINT TRIGGER report_metadata_audit AFTER INSERT ON "ReportArchive" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION report_metadata_audit();
CREATE CONSTRAINT TRIGGER report_metadata_audit AFTER INSERT ON "ReportSaved" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION report_metadata_audit();
CREATE CONSTRAINT TRIGGER report_metadata_audit AFTER INSERT OR UPDATE ON "ReportShare" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION report_metadata_audit();
CREATE CONSTRAINT TRIGGER report_metadata_audit AFTER INSERT OR UPDATE ON "ReportExportJob" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION report_metadata_audit();
GRANT SELECT,INSERT ON "ReportArchive","ReportSaved" TO maktabcrm_app;
GRANT SELECT,INSERT,UPDATE ON "ReportShare","ReportExportJob" TO maktabcrm_app;
-- The worker sees queue identifiers only. Content stays behind owner RLS and
-- is read only after the original live session and current scope are rechecked.
CREATE FUNCTION report_pending_jobs() RETURNS TABLE(id uuid,"actorId" uuid,"sessionId" uuid,"schoolId" text) LANGUAGE sql SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT j.id,j."actorId",j."sessionId",j."schoolId" FROM "ReportExportJob" j WHERE j.status IN('PENDING','RUNNING') AND j."expiresAt">now() ORDER BY j."createdAt" LIMIT 3
$$;
REVOKE ALL ON FUNCTION report_pending_jobs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION report_pending_jobs() TO maktabcrm_app;
COMMIT;
