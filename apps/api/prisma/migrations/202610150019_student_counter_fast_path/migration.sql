BEGIN;
-- Batch allocation already reserved every number under the school/counter
-- locks. Do not attempt another INSERT and UPDATE for each reserved number.
-- Keep the separate invoker input guard, immutable identity and all ACLs.
CREATE OR REPLACE FUNCTION student_number_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE allocated NUMERIC;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW."studentNo" IS DISTINCT FROM OLD."studentNo" OR NEW."schoolId" IS DISTINCT FROM OLD."schoolId" THEN
   RAISE EXCEPTION 'Student identity is immutable';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW."studentNo" IS NOT NULL THEN
  -- The invoker trigger still restricts supplied numbers to trusted inserts.
  allocated := substring(NEW."studentNo" FROM '^MAKTAB([0-9]+)$')::numeric;
  INSERT INTO public."StudentNumberCounter" ("schoolId","nextValue")
  SELECT NEW."schoolId",coalesce(allocated,0)+1
  WHERE NOT EXISTS (SELECT 1 FROM public."StudentNumberCounter"
    WHERE "schoolId"=NEW."schoolId" AND "nextValue">coalesce(allocated,0))
  ON CONFLICT ("schoolId") DO UPDATE SET "nextValue"=EXCLUDED."nextValue"
   WHERE public."StudentNumberCounter"."nextValue"<EXCLUDED."nextValue";
 ELSE
  -- One atomic upsert handles both the first manual pupil and concurrent
  -- allocations, sharing the existing NUMERIC counter with imports.
  INSERT INTO public."StudentNumberCounter" ("schoolId","nextValue") VALUES (NEW."schoolId",2)
  ON CONFLICT ("schoolId") DO UPDATE SET "nextValue"=public."StudentNumberCounter"."nextValue"+1
  RETURNING "nextValue"-1 INTO allocated;
  NEW."studentNo" := 'MAKTAB' || allocated::text;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION student_number_guard() FROM PUBLIC;
COMMIT;
