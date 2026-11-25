BEGIN;

CREATE OR REPLACE FUNCTION public.employee_grant_writer(sid text, batch uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT security_context_valid(sid) AND EXISTS (
   SELECT 1 FROM "User" u
   JOIN "SecurityGrantBatch" b ON b.id=batch AND b."schoolId"=sid AND b."ownerId"=u.id
   JOIN "Session" s ON s.id=NULLIF(current_setting('app.security_session',true),'')::uuid
     AND s."userId"=u.id AND security_session_live(s.id)
   WHERE u.id=NULLIF(current_setting('app.security_actor',true),'')::uuid
     AND u."schoolId"=sid AND u.active AND u.role='DIRECTOR'
     AND NOT b.targets @> jsonb_build_array(jsonb_build_object('userId',u.id::text))
 )
$$;

ALTER TABLE "SecurityChange" DROP CONSTRAINT "SecurityChange_check";
ALTER TABLE "SecurityChange" ADD CONSTRAINT "SecurityChange_check" CHECK (
 state IN ('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED')
 AND (kind='USER_GRANTS' OR "reviewerId" IS DISTINCT FROM "ownerId")
 AND length(reason) BETWEEN 5 AND 300
);

CREATE POLICY employee_change_director ON "SecurityChange"
 AS RESTRICTIVE FOR UPDATE TO maktabcrm_app
 USING (CASE WHEN kind='USER_GRANTS' THEN
   "ownerId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
   AND employee_grant_writer("schoolId","targetId"::uuid)
   ELSE true END)
 WITH CHECK (CASE WHEN kind='USER_GRANTS' THEN
   "ownerId"=NULLIF(current_setting('app.security_actor',true),'')::uuid
   AND "reviewerId"="ownerId"
   AND employee_grant_writer("schoolId","targetId"::uuid)
   ELSE true END);

COMMIT;
