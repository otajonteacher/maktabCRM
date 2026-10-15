BEGIN;
-- Keep every member/source/overlap/capacity/schedule guard and the exact
-- per-row version delta, but update each affected group once per statement.
-- Teacher assignments retain their existing row trigger.
CREATE FUNCTION group_member_statement_versions() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM changed_members) THEN RETURN NULL; END IF;
 UPDATE public."TeachingGroup" g SET "version"=g."version"+c.amount
 FROM (SELECT "schoolId","groupId",count(*) amount FROM changed_members GROUP BY "schoolId","groupId") c
 WHERE g."id"=c."groupId" AND g."schoolId"=c."schoolId";
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION group_member_statement_versions() FROM PUBLIC;

DROP TRIGGER group_member_version ON "GroupMember";
CREATE TRIGGER group_member_versions_insert AFTER INSERT ON "GroupMember"
REFERENCING NEW TABLE AS changed_members
FOR EACH STATEMENT EXECUTE FUNCTION group_member_statement_versions();
CREATE TRIGGER group_member_versions_update AFTER UPDATE ON "GroupMember"
REFERENCING NEW TABLE AS changed_members
FOR EACH STATEMENT EXECUTE FUNCTION group_member_statement_versions();
COMMIT;
