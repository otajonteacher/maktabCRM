BEGIN;
ALTER TABLE "SecurityGrant"
  ADD COLUMN "pagePermissions" jsonb,
  ADD CHECK ("pagePermissions" IS NULL OR (module IN ('students','parents','grades','attendance','points','exams','staff','reports','bulletin') AND jsonb_typeof("pagePermissions") = 'array'));
ALTER TABLE "SecurityEmployeeGrant"
  ADD COLUMN "pagePermissions" jsonb,
  ADD CHECK ("pagePermissions" IS NULL OR (module IN ('students','parents','grades','attendance','points','exams','staff','reports','bulletin') AND jsonb_typeof("pagePermissions") = 'array'));

CREATE FUNCTION public.protect_director_account() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.role = 'DIRECTOR' THEN
      RAISE EXCEPTION 'Director account is protected' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;
  IF (OLD.role = 'DIRECTOR' OR NEW.role = 'DIRECTOR') AND
     (OLD.role, OLD.active, OLD."schoolId", OLD.id) IS DISTINCT FROM
     (NEW.role, NEW.active, NEW."schoolId", NEW.id) THEN
    RAISE EXCEPTION 'Director account is protected' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER director_account_protection
BEFORE UPDATE OF role, active, "schoolId", id OR DELETE ON "User"
FOR EACH ROW EXECUTE FUNCTION public.protect_director_account();

CREATE FUNCTION public.protect_director_assignment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE id = NEW."userId" AND role = 'DIRECTOR')
     OR EXISTS (SELECT 1 FROM "SecurityRole" WHERE id = NEW."roleId" AND base = 'DIRECTOR') THEN
    RAISE EXCEPTION 'Director role is protected' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER director_assignment_protection
BEFORE INSERT OR UPDATE OF "userId", "roleId" ON "SecurityAssignment"
FOR EACH ROW EXECUTE FUNCTION public.protect_director_assignment();
CREATE FUNCTION public.protect_director_staff_link() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE id = OLD."userId" AND role = 'DIRECTOR') THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Director staff link is protected' USING ERRCODE = '42501';
    ELSIF (OLD."userId", OLD.active, OLD."employmentStatus", OLD."startDate", OLD."endDate")
      IS DISTINCT FROM (NEW."userId", NEW.active, NEW."employmentStatus", NEW."startDate", NEW."endDate") THEN
      RAISE EXCEPTION 'Director staff link is protected' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER director_staff_link_protection
BEFORE UPDATE OF "userId", active, "employmentStatus", "startDate", "endDate" OR DELETE ON "StaffProfile"
FOR EACH ROW EXECUTE FUNCTION public.protect_director_staff_link();
COMMIT;
