BEGIN;
CREATE SEQUENCE finance_wallet_codes;
ALTER TABLE "FinanceWallet" ADD COLUMN code text NOT NULL DEFAULT ('H-'||nextval('finance_wallet_codes'));
CREATE UNIQUE INDEX ON "FinanceWallet"("schoolId",code);
GRANT USAGE ON SEQUENCE finance_wallet_codes TO maktabcrm_app;
CREATE TABLE "FinanceSalaryRate"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"staffId" uuid NOT NULL,month date NOT NULL,base numeric(14,2) NOT NULL CHECK(base>=0),revision integer NOT NULL DEFAULT 1 CHECK(revision>0),reason text NOT NULL,"createdById" uuid,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),UNIQUE(id,"schoolId"),UNIQUE("schoolId","staffId",month,revision),FOREIGN KEY("staffId","schoolId") REFERENCES "StaffProfile"(id,"schoolId"),FOREIGN KEY("createdById","schoolId") REFERENCES "User"(id,"schoolId"),CHECK(date_trunc('month',month)::date=month));
CREATE INDEX ON "FinanceSalaryRate"("schoolId","staffId",month);
-- Carry forward the most recent explicit base; monthly additions/deductions are not inherited.
INSERT INTO "FinanceSalaryRate"(id,"schoolId","staffId",month,base,reason) SELECT gen_random_uuid(),x."schoolId",x."staffId",x.month,x.base,'Avvalgi oylik stavkasidan ko‘chirildi' FROM (SELECT DISTINCT ON("schoolId","staffId") * FROM "FinanceSalary" ORDER BY "schoolId","staffId",month DESC) x;
ALTER TABLE "FinanceSalary" ADD COLUMN "sourceRateId" uuid,ADD FOREIGN KEY("sourceRateId","schoolId") REFERENCES "FinanceSalaryRate"(id,"schoolId");
CREATE TABLE "FinanceImport"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"actorId" uuid NOT NULL,kind text NOT NULL,state text NOT NULL DEFAULT 'PREVIEW' CHECK(state IN('PREVIEW','APPLIED')),encrypted text,fingerprint text NOT NULL,"contentHash" text NOT NULL,options jsonb NOT NULL,"walletIds" uuid[] NOT NULL DEFAULT '{}',"rowCount" integer NOT NULL CHECK("rowCount" BETWEEN 1 AND 100),result jsonb,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),"appliedAt" timestamptz(3),"expiresAt" timestamptz(3) NOT NULL,UNIQUE(id,"schoolId"),FOREIGN KEY("schoolId") REFERENCES "School"(id),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE INDEX ON "FinanceImport"("schoolId","actorId","createdAt");
CREATE INDEX ON "FinanceImport"("schoolId","contentHash",state);
CREATE FUNCTION finance_import_context() RETURNS trigger LANGUAGE plpgsql AS $$ DECLARE actor uuid;u "User"; BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NEW; END IF;
 actor:=NULLIF(current_setting('app.finance_actor',true),'')::uuid;
 SELECT * INTO u FROM "User" WHERE id=actor AND "schoolId"=NEW."schoolId" AND active;
 IF u.id IS NULL OR NOT EXISTS(SELECT 1 FROM "Session" WHERE id=NULLIF(current_setting('app.finance_session',true),'')::uuid AND "userId"=actor AND "securityVersion"=u."securityVersion" AND "expiresAt">(clock_timestamp() AT TIME ZONE 'UTC') AND "lastSeenAt">(clock_timestamp() AT TIME ZONE 'UTC')-interval '30 minutes') THEN RAISE EXCEPTION 'Finance import session required'; END IF;
 IF TG_TABLE_NAME='FinanceSalaryRate' THEN IF u.role NOT IN('DIRECTOR','ACCOUNTANT') OR NEW."createdById" IS DISTINCT FROM actor THEN RAISE EXCEPTION 'Salary authority required'; END IF;
 ELSE
  IF NEW."actorId"<>actor OR u.role NOT IN('DIRECTOR','ACCOUNTANT') AND (NEW.kind NOT IN('EXPENSES','PAYMENTS') OR NOT EXISTS(SELECT 1 FROM "StaffProfile" p WHERE p."userId"=actor AND p."schoolId"=u."schoolId" AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date))) THEN RAISE EXCEPTION 'Import owner or authority mismatch'; END IF;
  IF TG_OP='UPDATE' AND ((to_jsonb(NEW)-ARRAY['state','result','appliedAt','encrypted']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['state','result','appliedAt','encrypted']) OR OLD.state='APPLIED' AND (NEW.state<>OLD.state OR NEW.result IS DISTINCT FROM OLD.result OR NEW."appliedAt" IS DISTINCT FROM OLD."appliedAt") OR NEW.encrypted IS DISTINCT FROM OLD.encrypted AND NOT(NEW.encrypted IS NULL AND OLD."createdAt"<now()-interval '24 hours')) THEN RAISE EXCEPTION 'Import receipt immutable'; END IF;
 END IF;RETURN NEW; END $$;
CREATE TRIGGER finance_import_context BEFORE INSERT OR UPDATE ON "FinanceImport" FOR EACH ROW EXECUTE FUNCTION finance_import_context();
CREATE TRIGGER finance_rate_context BEFORE INSERT ON "FinanceSalaryRate" FOR EACH ROW EXECUTE FUNCTION finance_import_context();
CREATE TRIGGER finance_rate_immutable BEFORE UPDATE OR DELETE ON "FinanceSalaryRate" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT ON "FinanceSalaryRate" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
CREATE CONSTRAINT TRIGGER finance_desk_audit AFTER INSERT OR UPDATE ON "FinanceImport" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION finance_desk_audit();
GRANT SELECT,INSERT ON "FinanceSalaryRate" TO maktabcrm_app;
GRANT SELECT,INSERT,UPDATE ON "FinanceImport" TO maktabcrm_app;
-- A visible, uncommitted audit row is ours under PostgreSQL MVCC. Include
-- child transaction IDs so import SAVEPOINTs retain the same atomic audit rule.
-- Old/committed audit events cannot satisfy a new mutation.
-- Do not compare application timestamps: clocks can differ, whereas MVCC and
-- transaction status identify the actual database transaction.
CREATE FUNCTION finance_audit_current(x xid) RETURNS boolean LANGUAGE plpgsql VOLATILE AS $$
DECLARE parent numeric:=pg_current_xact_id()::text::numeric; candidate numeric;
BEGIN
 candidate:=parent-mod(parent,4294967296)+x::text::numeric;
 IF candidate-parent>2147483647 THEN candidate:=candidate-4294967296; ELSIF parent-candidate>2147483647 THEN candidate:=candidate+4294967296; END IF;
 IF candidate<3 THEN RETURN false; END IF;
 RETURN pg_xact_status(candidate::text::xid8)='in progress';
END $$;
CREATE OR REPLACE FUNCTION finance_required_audit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE entity text;
BEGIN
 IF current_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 entity:=CASE TG_TABLE_NAME WHEN 'FinanceContractVersion' THEN to_jsonb(NEW)->>'contractId' WHEN 'FinancePolicy' THEN NEW."schoolId" WHEN 'FinancePermission' THEN to_jsonb(NEW)->>'userId' WHEN 'FinancePeriod' THEN to_jsonb(NEW)->>'month' ELSE to_jsonb(NEW)->>'id' END;
 IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."actorId"=NULLIF(current_setting('app.finance_actor',true),'')::uuid AND a."entityId"=entity AND a."action" LIKE 'FINANCE_%' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Required financial audit missing'; END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION finance_desk_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF session_user='maktabcrm_app' AND NOT EXISTS(SELECT 1 FROM "AuditEvent" a JOIN "User" u ON u.id=a."actorId" WHERE finance_audit_current(a.xmin) AND a."actorId"=NULLIF(current_setting('app.finance_actor',true),'')::uuid AND a."entityId"=NEW.id::text AND a.action LIKE 'FINANCE_DESK_%' AND u."schoolId"=NEW."schoolId" AND u.active) THEN RAISE EXCEPTION 'Finance desk audit required'; END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION finance_audit_current(xid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION finance_audit_current(xid) TO maktabcrm_app;
COMMIT;
