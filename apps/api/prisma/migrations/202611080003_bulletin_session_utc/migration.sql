BEGIN;

-- Session instants have been UTC timestamp-without-time-zone values since
-- 202610180002_auth_utc. Compare UTC wall clocks explicitly: an implicit
-- timestamp/timestamptz comparison uses the connection TimeZone and can both
-- reject a current session east of UTC and extend an expired one west of UTC.
-- Preserve actor, school, security version, idle/expiry and worker checks.
-- CREATE OR REPLACE preserves the function's owner and existing EXECUTE ACL.
CREATE OR REPLACE FUNCTION public.bulletin_context_valid(sid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT sid=current_setting('app.bulletin_school',true)
 AND EXISTS(
  SELECT 1 FROM "User" u
  WHERE u.id=NULLIF(current_setting('app.bulletin_actor',true),'')::uuid
   AND u."schoolId"=sid AND u.active
   AND (
    EXISTS(
     SELECT 1 FROM "Session" s
     WHERE s.id=NULLIF(current_setting('app.bulletin_session',true),'')::uuid
      AND s."userId"=u.id
      AND s."securityVersion"=u."securityVersion"
      AND s."expiresAt">(now() AT TIME ZONE 'UTC')
      AND s."lastSeenAt">(now() AT TIME ZONE 'UTC')-interval '30 minutes'
    )
    OR current_setting('app.bulletin_worker',true)='1' AND u.role='DIRECTOR'
   )
 )
$$;

COMMIT;
