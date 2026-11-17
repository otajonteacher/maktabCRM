CREATE TABLE "HomeroomEntry"(
 id uuid PRIMARY KEY, "schoolId" text NOT NULL,"classId" uuid NOT NULL,"studentId" uuid NOT NULL,
 "authorId" uuid NOT NULL,kind text NOT NULL,"sourceId" uuid,"requestKey" uuid NOT NULL,
 "requestHash" text NOT NULL,encrypted text NOT NULL,"createdAt" timestamptz(3) NOT NULL DEFAULT now(),
 UNIQUE("schoolId","authorId","requestKey"),
 FOREIGN KEY("classId","schoolId") REFERENCES "SchoolClass"(id,"schoolId"),
 FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId"),
 FOREIGN KEY("authorId","schoolId") REFERENCES "User"(id,"schoolId"),
 CHECK(kind IN('NOTE','PLAN','APPEAL','TASK_STEP','TASK_DONE')),
 CHECK(kind IN('NOTE','PLAN') OR "sourceId" IS NOT NULL)
);
CREATE INDEX homeroom_entry_roster ON "HomeroomEntry"("schoolId","classId","studentId","createdAt");
CREATE FUNCTION homeroom_entry_visible(sid text,cid uuid,aid uuid,k text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT security_context_valid(sid) AND (k NOT IN('NOTE','PLAN') OR aid=NULLIF(current_setting('app.security_actor',true),'')::uuid)
 AND EXISTS(SELECT 1 FROM "User" u JOIN "StaffProfile" s ON s."userId"=u.id AND s."schoolId"=u."schoolId"
 JOIN "SchoolClass" c ON c."homeroomTeacherId"=s.id AND c."schoolId"=s."schoolId"
 JOIN "AcademicYear" y ON y.id=c."academicYearId" AND y."schoolId"=c."schoolId"
 WHERE u.id=NULLIF(current_setting('app.security_actor',true),'')::uuid AND u.role='TEACHER' AND u.active
 AND s.active AND s.kind='TEACHER' AND s."employmentStatus" IN('ACTIVE','PROBATION')
 AND s."startDate"<=(now() AT TIME ZONE 'Asia/Tashkent')::date
 AND (s."endDate" IS NULL OR s."endDate">=(now() AT TIME ZONE 'Asia/Tashkent')::date)
 AND c.id=cid AND c."schoolId"=sid AND c.active AND y.status='ACTIVE');
$$;
REVOKE ALL ON FUNCTION homeroom_entry_visible(text,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION homeroom_entry_visible(text,uuid,uuid,text) TO maktabcrm_app;
ALTER TABLE "HomeroomEntry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY homeroom_scope ON "HomeroomEntry" TO maktabcrm_app
 USING(homeroom_entry_visible("schoolId","classId","authorId",kind))
 WITH CHECK("authorId"=NULLIF(current_setting('app.security_actor',true),'')::uuid AND homeroom_entry_visible("schoolId","classId","authorId",kind));
GRANT SELECT,INSERT ON "HomeroomEntry" TO maktabcrm_app;
CREATE TRIGGER homeroom_entry_immutable BEFORE UPDATE OR DELETE ON "HomeroomEntry" FOR EACH ROW EXECUTE FUNCTION community_immutable();
CREATE FUNCTION homeroom_entry_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM "AuditEvent" a WHERE a."entityId"=NEW.id::text AND a."actorId"=NEW."authorId" AND a.action='HOMEROOM_ENTRY_CREATED' AND finance_audit_current(a.xmin)) THEN RAISE EXCEPTION 'Homeroom audit required'; END IF;
 RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER homeroom_entry_audit AFTER INSERT ON "HomeroomEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION homeroom_entry_audit();

ALTER TABLE "DisciplineTask" ADD COLUMN "createdAt" timestamptz(3) NOT NULL DEFAULT now(), ADD COLUMN "dueAt" timestamptz(3);
