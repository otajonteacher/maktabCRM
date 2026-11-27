BEGIN;

-- Preserve an explicit homeroom role for teaching staff while normalizing legacy writes.
CREATE OR REPLACE FUNCTION public.staff_directory_sync() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 NEW."middleNameMissing"=(btrim(NEW."middleName")='');
 IF TG_OP='INSERT' THEN
  IF NEW.kind='TEACHER' AND NEW."staffType" NOT IN('TEACHER','HOMEROOM') THEN NEW."staffType"='TEACHER'; END IF;
  IF NOT NEW.active THEN NEW."employmentStatus"='LEFT'; END IF;
 ELSIF NEW.kind IS DISTINCT FROM OLD.kind AND NEW."staffType" IS NOT DISTINCT FROM OLD."staffType" THEN
  NEW."staffType"=CASE WHEN NEW.kind='TEACHER' THEN 'TEACHER' ELSE 'OTHER' END;
 END IF;
 IF TG_OP='UPDATE' AND NEW.active IS DISTINCT FROM OLD.active AND NEW."employmentStatus" IS NOT DISTINCT FROM OLD."employmentStatus" THEN NEW."employmentStatus"=CASE WHEN NEW.active THEN 'ACTIVE' ELSE 'LEFT' END; END IF;
 IF (NEW."staffType" IN('TEACHER','HOMEROOM'))<>(NEW.kind='TEACHER') OR (NEW."employmentStatus"='LEFT')<>(NOT NEW.active) THEN RAISE check_violation USING MESSAGE='Inconsistent staff state'; END IF;
 IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN
  PERFORM 1 FROM public."School" WHERE id=NEW."schoolId" FOR UPDATE;
  IF NEW.phone<>'' AND EXISTS(SELECT 1 FROM public."StaffProfile" p WHERE p."schoolId"=NEW."schoolId" AND p.phone=NEW.phone AND p.id<>NEW.id) THEN RAISE unique_violation USING MESSAGE='Staff phone is already registered',CONSTRAINT='StaffProfile_schoolId_phoneKey_key'; END IF;
  NEW."phoneKey"=nullif(NEW.phone,'');
 END IF;
 RETURN NEW;
END $$;

-- Permit audited director appointments on HR profiles before an account is linked.
CREATE OR REPLACE FUNCTION public.staff_appointment_required_audit() RETURNS trigger
 LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'maktabcrm_app' THEN RETURN NULL; END IF;
 IF NEW."staffType" NOT IN('HOMEROOM','ADMIN','AUDITOR','RECEPTION') THEN RETURN NULL; END IF;
 IF TG_OP='UPDATE' AND NEW."staffType"=OLD."staffType" THEN RETURN NULL; END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public."AuditEvent" a JOIN public."User" u ON u.id=a."actorId"
  WHERE a."entityId"=NEW.id::text
   AND CASE WHEN TG_OP='INSERT' THEN a.action='STAFF_CREATED'
       ELSE OLD."userId" IS NULL AND NEW."userId" IS NULL
        AND a.action IN('STAFF_UPDATED','STAFF_RESTORED','STAFF_ARCHIVED')
        AND a."before"->>'staffType'=OLD."staffType" END
   AND public.finance_audit_current(a.xmin) AND char_length(a.reason)>=5
   AND a."after"->>'staffType'=NEW."staffType"
   AND u."schoolId"=NEW."schoolId" AND u.role='DIRECTOR' AND u.active
 ) THEN RAISE EXCEPTION 'Director staff appointment audit required' USING ERRCODE='42501'; END IF;
 RETURN NULL;
END $$;

COMMIT;
