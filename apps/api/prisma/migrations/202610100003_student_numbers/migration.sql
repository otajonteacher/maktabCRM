-- Preserve every existing identity, including withdrawn/graduated pupils.
-- The counter has no runtime grants; only this bounded trigger can allocate.
CREATE TABLE "StudentNumberCounter" (
  "schoolId" TEXT PRIMARY KEY REFERENCES "School"("id") ON DELETE RESTRICT,
  "nextValue" NUMERIC(35,0) NOT NULL DEFAULT 1,
  CONSTRAINT "StudentNumberCounter_range" CHECK ("nextValue" BETWEEN 1 AND 10000000000000000000000000000000000)
);
INSERT INTO "StudentNumberCounter" ("schoolId","nextValue")
SELECT sc."id", COALESCE(MAX(substring(s."studentNo" FROM '^MAKTAB([0-9]+)$')::numeric),0)+1
FROM "School" sc LEFT JOIN "Student" s ON s."schoolId"=sc."id"
GROUP BY sc."id";
ALTER TABLE "Student" ALTER COLUMN "studentNo" SET DEFAULT NULL::text;
REVOKE INSERT ("studentNo"), UPDATE ("studentNo") ON "Student" FROM maktabcrm_app;

CREATE FUNCTION student_number_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allocated NUMERIC;
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW."studentNo" IS DISTINCT FROM OLD."studentNo" OR NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
      RAISE EXCEPTION 'Student identity is immutable';
    END IF;
    RETURN NEW;
  END IF;
  INSERT INTO public."StudentNumberCounter" ("schoolId") VALUES (NEW."schoolId") ON CONFLICT DO NOTHING;
  IF NEW."studentNo" IS NOT NULL THEN
    -- Only the trusted migrator may restore/import historical identities.
    -- API/runtime INSERT grants cannot supply studentNo, even via direct SQL.
    IF session_user <> 'maktabcrm_migrator' THEN RAISE EXCEPTION 'Student number is server assigned'; END IF;
    allocated := substring(NEW."studentNo" FROM '^MAKTAB([0-9]+)$')::numeric;
    IF allocated IS NOT NULL THEN
      UPDATE public."StudentNumberCounter" SET "nextValue"=GREATEST("nextValue",allocated+1) WHERE "schoolId"=NEW."schoolId";
    END IF;
  ELSE
    UPDATE public."StudentNumberCounter" SET "nextValue"="nextValue"+1
      WHERE "schoolId"=NEW."schoolId" RETURNING "nextValue"-1 INTO allocated;
    NEW."studentNo" := 'MAKTAB' || allocated::text;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER student_number_validate BEFORE INSERT OR UPDATE ON "Student"
FOR EACH ROW EXECUTE FUNCTION student_number_guard();
REVOKE ALL ON FUNCTION student_number_guard() FROM PUBLIC;
REVOKE ALL ON "StudentNumberCounter" FROM PUBLIC, maktabcrm_app;

-- Replaying an automatic-number import must not create another set of pupils.
-- This keyed digest contains no contact values and outlives the preview TTL.
CREATE TABLE "StudentCreationReceipt" (
  "schoolId" TEXT NOT NULL REFERENCES "School"("id") ON DELETE RESTRICT,
  "contentHash" TEXT NOT NULL CHECK ("contentHash" ~ '^[a-f0-9]{64}$'),
  "importId" UUID NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("schoolId","contentHash")
);
REVOKE ALL ON "StudentCreationReceipt" FROM PUBLIC, maktabcrm_app;
GRANT SELECT ON "StudentCreationReceipt" TO maktabcrm_app;
GRANT INSERT ("schoolId","contentHash","importId") ON "StudentCreationReceipt" TO maktabcrm_app;
