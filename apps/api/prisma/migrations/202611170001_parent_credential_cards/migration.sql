-- Short-lived encrypted delivery copies; User stores only Argon2id hashes.
CREATE TABLE "ParentCredentialPackage" (
 id uuid PRIMARY KEY, "schoolId" text NOT NULL REFERENCES "School"(id) ON DELETE RESTRICT,
 "ownerId" uuid NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT, "ownerVersion" integer NOT NULL,
 "requestKey" uuid NOT NULL, fingerprint text NOT NULL, encrypted text,
 count integer NOT NULL CHECK(count BETWEEN 0 AND 25), result jsonb NOT NULL,
 "createdAt" timestamptz(3) NOT NULL DEFAULT clock_timestamp(), "expiresAt" timestamptz(3) NOT NULL,
 UNIQUE("schoolId","ownerId","requestKey"), CHECK("expiresAt">"createdAt"), CHECK(length(fingerprint)=64)
);
CREATE INDEX ON "ParentCredentialPackage"("schoolId","ownerId","createdAt");
CREATE INDEX ON "ParentCredentialPackage"("expiresAt");
ALTER TABLE "ParentCredentialPackage" ENABLE ROW LEVEL SECURITY;
CREATE POLICY parent_credential_owner ON "ParentCredentialPackage" FOR SELECT TO maktabcrm_app USING(
 security_context_valid("schoolId") AND "ownerId"=nullif(current_setting('app.security_actor',true),'')::uuid
 AND EXISTS(SELECT 1 FROM "User" u WHERE u.id="ownerId" AND u."schoolId"="ParentCredentialPackage"."schoolId" AND u.role='DIRECTOR' AND u.active AND u."securityVersion"="ownerVersion")
);
CREATE POLICY parent_credential_insert ON "ParentCredentialPackage" FOR INSERT TO maktabcrm_app WITH CHECK(
 security_context_valid("schoolId") AND "ownerId"=nullif(current_setting('app.security_actor',true),'')::uuid
 AND EXISTS(SELECT 1 FROM "User" u WHERE u.id="ownerId" AND u."schoolId"="ParentCredentialPackage"."schoolId" AND u.role='DIRECTOR' AND u.active AND u."securityVersion"="ownerVersion")
);
CREATE POLICY parent_credential_cleanup ON "ParentCredentialPackage" FOR ALL TO maktabcrm_app USING(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true) AND "expiresAt"<=clock_timestamp()) WITH CHECK(current_setting('app.security_worker',true)='1' AND "schoolId"=current_setting('app.security_school',true) AND "expiresAt"<=clock_timestamp() AND encrypted IS NULL);
GRANT SELECT,INSERT,UPDATE(encrypted) ON "ParentCredentialPackage" TO maktabcrm_app;
CREATE FUNCTION parent_credential_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF (to_jsonb(NEW)-'encrypted') IS DISTINCT FROM (to_jsonb(OLD)-'encrypted') OR NEW.encrypted IS NOT NULL OR OLD."expiresAt">clock_timestamp() THEN RAISE EXCEPTION 'Credential package immutable';END IF;RETURN NEW;END $$;
CREATE TRIGGER parent_credential_immutable BEFORE UPDATE ON "ParentCredentialPackage" FOR EACH ROW EXECUTE FUNCTION parent_credential_immutable();
CREATE FUNCTION parent_credential_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NEW."ownerId" AND a."entityId"=NEW.id::text AND a.action='PARENT_CREDENTIALS_ISSUED' AND a.xmin::text::bigint=mod(pg_current_xact_id()::text::numeric,4294967296)::bigint) THEN RAISE EXCEPTION 'Credential delivery audit required';END IF;RETURN NULL;END $$;
CREATE CONSTRAINT TRIGGER parent_credential_audit AFTER INSERT ON "ParentCredentialPackage" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION parent_credential_audit();
REVOKE ALL ON FUNCTION parent_credential_immutable(),parent_credential_audit() FROM PUBLIC;
