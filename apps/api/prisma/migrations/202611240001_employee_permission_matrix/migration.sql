BEGIN;
ALTER TABLE "SecurityEmployeeGrant" ADD COLUMN "deniedActions" text[] NOT NULL DEFAULT '{}';
ALTER TABLE "SecurityEmployeeGrant" ADD CONSTRAINT "SecurityEmployeeGrant_denied_actions"
 CHECK (cardinality("deniedActions") <= 6 AND "deniedActions" <@ ARRAY['read','create','update','archive','approve','export']::text[]);
ALTER TABLE "SecurityGrantBatch" DROP CONSTRAINT "SecurityGrantBatch_mode_check";
ALTER TABLE "SecurityGrantBatch" ADD CONSTRAINT "SecurityGrantBatch_mode_check" CHECK (mode IN ('ADD','REVOKE','PATCH'));

CREATE OR REPLACE FUNCTION public.employee_operational_grant(actor uuid,sid text,mod text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH employee AS (
 SELECT u.id,u.role,p.id AS staff_id,CASE WHEN u.role='ACCOUNTANT' THEN 'ACCOUNTANT' WHEN p.kind='TEACHER' THEN CASE WHEN EXISTS(SELECT 1 FROM "SchoolClass" c WHERE c."schoolId"=sid AND c."homeroomTeacherId"=p.id AND c.active) THEN 'HOMEROOM' ELSE 'TEACHER' END WHEN p."staffType" IN('OIBDO','MMIBDO') THEN 'DEPUTY' WHEN p."staffType"='CASHIER' THEN 'CASHIER' ELSE 'LIMITED' END AS base
 FROM "User" u JOIN "StaffProfile" p ON p."userId"=u.id AND p."schoolId"=u."schoolId" WHERE u.id=actor AND u."schoolId"=sid AND u.active AND u.role NOT IN('DIRECTOR','PARENT','STUDENT') AND p.active AND p."employmentStatus" IN('ACTIVE','PROBATION') AND p."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date AND (p."endDate" IS NULL OR p."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 ), active_role AS (
 SELECT r.id,r.base,r.system FROM employee e JOIN "SecurityRole" r ON r."schoolId"=sid AND (r.key=e.base OR r.base IN(e.base,'ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."schoolId"=sid AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))))
 ORDER BY CASE WHEN r.base IN('ADMIN','AUDITOR') AND EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN -1 WHEN EXISTS(SELECT 1 FROM "SecurityAssignment" a WHERE a."roleId"=r.id AND a."userId"=actor AND a."revokedAt" IS NULL AND a."from"<=(now() AT TIME ZONE 'UTC') AND (a.until IS NULL OR a.until>(now() AT TIME ZONE 'UTC'))) THEN 0 ELSE 1 END,r.id LIMIT 1
 )
 SELECT jsonb_build_object('base',coalesce((SELECT base FROM active_role),(SELECT base FROM employee)),
 'custom',coalesce((SELECT NOT system FROM active_role),false),
 'role',(SELECT to_jsonb(g)-ARRAY['id','schoolId','roleId'] FROM "SecurityGrant" g JOIN active_role r ON r.id=g."roleId" WHERE g."schoolId"=sid AND g.module=mod),
 'personal',(SELECT to_jsonb(g)-ARRAY['id','schoolId','staffId','batchId'] FROM "SecurityEmployeeGrant" g WHERE g."schoolId"=sid AND g."staffId" IN(SELECT staff_id FROM employee) AND g.module=mod AND g."revokedAt" IS NULL))
 WHERE EXISTS(SELECT 1 FROM employee) AND mod IN('students','parents','grades','attendance','points','exams','finance','staff','reports','bulletin')
$$;
REVOKE ALL ON FUNCTION employee_operational_grant(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION employee_operational_grant(uuid,text,text) TO maktabcrm_app;

-- Background work and database guards use the same explicit denials as the API.
CREATE OR REPLACE FUNCTION public.employee_capability(actor uuid,sid text,mod text,act text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH state AS (SELECT employee_operational_grant(actor,sid,mod) AS g)
 SELECT coalesce(act IN('read','create','update','archive','approve','export')
 AND NOT (coalesce(g->'personal'->'deniedActions','[]'::jsonb) ?| ARRAY['read',act])
 AND (
  ((g->'personal'->>'read')::boolean AND g->'personal'->>'scope' IN('ALL','FINANCE') AND (g->'personal'->>act)::boolean)
  OR ((g->'role'->>'operationalDelegation')::boolean AND (g->'role'->>'read')::boolean AND g->'role'->>'scope' IN('ALL','FINANCE') AND (g->'role'->>act)::boolean)
 ),false) FROM state
$$;

COMMIT;
