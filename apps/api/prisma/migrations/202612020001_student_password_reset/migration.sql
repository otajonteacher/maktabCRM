CREATE FUNCTION public.student_reset_credential(actor uuid, sess uuid, pupil_id uuid, target uuid, expected integer, password_hash text)
RETURNS TABLE ("userId" uuid, version integer, login text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sid text; pupil public."Student"; account public."User";
BEGIN
  PERFORM id FROM public."User" WHERE id=actor FOR UPDATE;
  PERFORM id FROM public."Session" WHERE id=sess FOR UPDATE;
  sid := public.staff_office_school(actor,sess,true);
  IF NOT EXISTS (
    SELECT 1 FROM public."User" u
    WHERE u.id=actor AND u."schoolId"=sid AND u.role='DIRECTOR' AND u.active AND NOT u."mustChangePassword"
  ) OR password_hash IS NULL OR password_hash NOT LIKE '$argon2id$%' THEN
    RAISE insufficient_privilege;
  END IF;

  SELECT * INTO pupil FROM public."Student" p
  WHERE p.id=pupil_id AND p."schoolId"=sid FOR UPDATE;
  IF pupil.id IS NULL OR pupil."userId" IS DISTINCT FROM target OR pupil.status NOT IN ('ACTIVE','PROBATION') THEN
    RETURN;
  END IF;
  SELECT * INTO account FROM public."User" u
  WHERE u.id=target AND u."schoolId"=sid AND u.role='STUDENT' FOR UPDATE;
  IF account.id IS NULL OR NOT account.active OR account."securityVersion" <> expected THEN
    RETURN;
  END IF;

  UPDATE public."User" u SET "passwordHash"=password_hash, "mustChangePassword"=true,
    "securityVersion"=u."securityVersion"+1 WHERE u.id=target;
  DELETE FROM public."Session" s WHERE s."userId"=target;
  DELETE FROM public."Challenge" c WHERE c."userId"=target;
  INSERT INTO public."StaffAccountSecurity" ("userId","schoolId","temporaryIssuedAt","temporaryExpiresAt")
  VALUES(target,sid,clock_timestamp(),clock_timestamp()+interval '72 hours')
  ON CONFLICT ON CONSTRAINT "StaffAccountSecurity_pkey" DO UPDATE SET
    "temporaryIssuedAt"=EXCLUDED."temporaryIssuedAt", "temporaryExpiresAt"=EXCLUDED."temporaryExpiresAt",
    "studentClaimedAt"=NULL, "lockedUntil"=NULL, "failedStreak"=0;
  RETURN QUERY SELECT target, expected+1, account.login;
END $$;
REVOKE ALL ON FUNCTION public.student_reset_credential(uuid,uuid,uuid,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.student_reset_credential(uuid,uuid,uuid,uuid,integer,text) TO maktabcrm_app;
