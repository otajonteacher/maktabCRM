BEGIN;
CREATE TABLE "CatalogImport" (
 id uuid PRIMARY KEY,"schoolId" text NOT NULL,"actorId" uuid NOT NULL,"sessionId" uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('subjects','rooms')),
 status text NOT NULL CHECK(status IN ('READY','INVALID','COMPLETED','CANCELLED')),
 "sourceHash" text NOT NULL CHECK(length("sourceHash")=64),"templateVersion" text NOT NULL CHECK(length("templateVersion")<=50),
 "encryptedPreview" text CHECK(length("encryptedPreview")<=16000000),
 total integer NOT NULL CHECK(total BETWEEN 1 AND 5000),fresh integer NOT NULL CHECK(fresh>=0),existing integer NOT NULL CHECK(existing>=0),errors integer NOT NULL CHECK(errors>=0),
 accepted integer NOT NULL DEFAULT 0 CHECK(accepted>=0 AND accepted<=fresh),version integer NOT NULL DEFAULT 1 CHECK(version>0),
 "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"expiresAt" timestamptz(3) NOT NULL,
 CHECK(total=fresh+existing+errors),CHECK("expiresAt">"createdAt"),
 FOREIGN KEY("schoolId") REFERENCES "School"(id) ON DELETE RESTRICT,
 FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT
);
CREATE INDEX ON "CatalogImport"("expiresAt");
CREATE INDEX ON "CatalogImport"("actorId","sessionId",kind,"createdAt");
REVOKE ALL ON "CatalogImport" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT,DELETE ON "CatalogImport" TO maktabcrm_app;
GRANT UPDATE(status,"encryptedPreview",accepted,version) ON "CatalogImport" TO maktabcrm_app;
COMMIT;
