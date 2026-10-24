BEGIN;
ALTER TABLE "StaffProfile"
 ADD COLUMN "phoneKey" text,
 ADD COLUMN "employeeSequence" bigint,
 ADD COLUMN "middleNameMissing" boolean NOT NULL DEFAULT false,
 ADD COLUMN "staffType" text NOT NULL DEFAULT 'OTHER',
 ADD COLUMN "employmentStatus" text NOT NULL DEFAULT 'ACTIVE';
-- Preserve every existing identity, contact and relationship, including legacy
-- duplicate/empty phones. No new insertion or changed phone may repeat them.
UPDATE "StaffProfile" SET "staffType"=CASE WHEN kind='TEACHER' THEN 'TEACHER' ELSE 'OTHER' END,
 "employmentStatus"=CASE WHEN active THEN 'ACTIVE' ELSE 'LEFT' END,
 "middleNameMissing"=(btrim("middleName")='');
UPDATE "StaffProfile" p SET "phoneKey"=p.phone FROM
 (SELECT "schoolId",phone FROM "StaffProfile" WHERE phone<>'' GROUP BY "schoolId",phone HAVING count(*)=1) u
 WHERE p."schoolId"=u."schoolId" AND p.phone=u.phone;
ALTER TABLE "StaffProfile" DROP CONSTRAINT "StaffProfile_fields";
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_fields" CHECK ("employeeNo" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$' AND length(btrim("firstName")) BETWEEN 1 AND 100 AND length(btrim("lastName")) BETWEEN 1 AND 100 AND length("middleName")<=100 AND length(btrim(position)) BETWEEN 1 AND 100 AND (phone='' OR phone ~ '^\+[1-9][0-9]{7,14}$') AND version>=0),
 ADD CONSTRAINT "StaffProfile_directory_fields" CHECK ("staffType" IN ('TEACHER','MMIBDO','OIBDO','ACCOUNTANT','CASHIER','OTHER') AND "employmentStatus" IN ('ACTIVE','ON_LEAVE','PROBATION','LEFT'));
CREATE UNIQUE INDEX "StaffProfile_schoolId_phoneKey_key" ON "StaffProfile"("schoolId","phoneKey");
CREATE UNIQUE INDEX "StaffProfile_schoolId_employeeSequence_key" ON "StaffProfile"("schoolId","employeeSequence");
CREATE UNIQUE INDEX "StaffProfile_code_case_key" ON "StaffProfile"("schoolId",lower("employeeNo"));
CREATE INDEX "StaffProfile_schoolId_phone_idx" ON "StaffProfile"("schoolId",phone);
CREATE TABLE "StaffNumberCounter" ("schoolId" text PRIMARY KEY REFERENCES "School"(id) ON DELETE RESTRICT,"nextValue" bigint NOT NULL DEFAULT 1 CHECK("nextValue">0));
INSERT INTO "StaffNumberCounter" ("schoolId","nextValue") SELECT "schoolId",coalesce(max(substring("employeeNo" from 6)::bigint),0)+1 FROM "StaffProfile" WHERE "employeeNo" ~* '^ustoz[0-9]{1,18}$' GROUP BY "schoolId";
UPDATE "StaffProfile" p SET "employeeSequence"=u.n FROM
 (SELECT "schoolId",substring("employeeNo" from 6)::bigint n FROM "StaffProfile" WHERE "employeeNo" ~* '^ustoz[0-9]{1,18}$' GROUP BY "schoolId",n HAVING count(*)=1) u
 WHERE p."schoolId"=u."schoolId" AND p."employeeNo" ~* '^ustoz[0-9]{1,18}$' AND substring(p."employeeNo" from 6)::bigint=u.n;
CREATE FUNCTION staff_allocate_numbers(school text, amount integer) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE first_number bigint; minimum_number bigint;
BEGIN
 IF amount<1 OR amount>5000 THEN RAISE invalid_parameter_value USING MESSAGE='Invalid allocation size'; END IF;
 PERFORM 1 FROM public."School" WHERE id=school FOR UPDATE;
 IF NOT FOUND THEN RAISE foreign_key_violation USING MESSAGE='Unknown school'; END IF;
 SELECT coalesce(max(substring("employeeNo" from 6)::bigint),0)+1 INTO minimum_number FROM public."StaffProfile" WHERE "schoolId"=school AND "employeeNo" ~* '^ustoz[0-9]{1,18}$';
 INSERT INTO public."StaffNumberCounter"("schoolId","nextValue") VALUES(school,minimum_number+amount)
 ON CONFLICT("schoolId") DO UPDATE SET "nextValue"=greatest(public."StaffNumberCounter"."nextValue",minimum_number)+amount RETURNING "nextValue"-amount INTO first_number;
 RETURN first_number;
END $$;
REVOKE ALL ON "StaffNumberCounter" FROM PUBLIC,maktabcrm_app;
REVOKE ALL ON FUNCTION staff_allocate_numbers(text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_allocate_numbers(text,integer) TO maktabcrm_app;
CREATE FUNCTION staff_directory_sync() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 NEW."middleNameMissing"=(btrim(NEW."middleName")='');
 IF TG_OP='INSERT' THEN
  IF NEW.kind='TEACHER' THEN NEW."staffType"='TEACHER'; END IF;
  IF NOT NEW.active THEN NEW."employmentStatus"='LEFT'; END IF;
 ELSIF NEW.kind IS DISTINCT FROM OLD.kind AND NEW."staffType" IS NOT DISTINCT FROM OLD."staffType" THEN
  NEW."staffType"=CASE WHEN NEW.kind='TEACHER' THEN 'TEACHER' ELSE 'OTHER' END;
 END IF;
 IF TG_OP='UPDATE' AND NEW.active IS DISTINCT FROM OLD.active AND NEW."employmentStatus" IS NOT DISTINCT FROM OLD."employmentStatus" THEN NEW."employmentStatus"=CASE WHEN NEW.active THEN 'ACTIVE' ELSE 'LEFT' END; END IF;
 IF (NEW."staffType"='TEACHER')<>(NEW.kind='TEACHER') OR (NEW."employmentStatus"='LEFT')<>(NOT NEW.active) THEN RAISE check_violation USING MESSAGE='Inconsistent staff state'; END IF;
 IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN
  PERFORM 1 FROM public."School" WHERE id=NEW."schoolId" FOR UPDATE;
  IF NEW.phone<>'' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."schoolId"=NEW."schoolId" AND p.phone=NEW.phone AND p.id<>NEW.id) THEN RAISE unique_violation USING MESSAGE='Staff phone is already registered',CONSTRAINT='StaffProfile_schoolId_phoneKey_key'; END IF;
  NEW."phoneKey"=nullif(NEW.phone,'');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER aa_staff_directory_sync BEFORE INSERT OR UPDATE ON "StaffProfile" FOR EACH ROW EXECUTE FUNCTION staff_directory_sync();
REVOKE ALL ON FUNCTION staff_directory_sync() FROM PUBLIC;
GRANT INSERT("employeeSequence","middleNameMissing","staffType","employmentStatus"),UPDATE("middleNameMissing","staffType","employmentStatus") ON "StaffProfile" TO maktabcrm_app;
CREATE FUNCTION staff_delete_unused(target uuid, school text, expected_version integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE row_profile public."StaffProfile"%ROWTYPE; affected integer;
BEGIN
 SELECT * INTO row_profile FROM public."StaffProfile" WHERE id=target AND "schoolId"=school AND version=expected_version FOR UPDATE;
 IF NOT FOUND THEN RETURN 0; END IF;
 IF EXISTS(SELECT 1 FROM public."StaffSubject" WHERE "staffId"=target AND "schoolId"=school AND NOT active) THEN RETURN -1; END IF;
 IF row_profile."userId" IS NOT NULL OR EXISTS(SELECT 1 FROM public."CommunicationRecipient" WHERE "schoolId"=school AND "profileKind"='STAFF' AND "profileId"=target) THEN RETURN -1; END IF;
 -- Qualifications belong to an unused card. FK failures roll both deletions
 -- back; no plan, class, journal, exam, account or message history is detached.
 DELETE FROM public."StaffSubject" WHERE "staffId"=target AND "schoolId"=school;
 DELETE FROM public."StaffProfile" WHERE id=target AND "schoolId"=school AND version=expected_version;
 GET DIAGNOSTICS affected=ROW_COUNT; RETURN affected;
EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN RETURN -1;
END $$;
REVOKE ALL ON FUNCTION staff_delete_unused(uuid,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION staff_delete_unused(uuid,text,integer) TO maktabcrm_app;
COMMIT;
