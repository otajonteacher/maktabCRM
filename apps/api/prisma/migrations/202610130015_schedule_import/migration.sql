-- Additive private preview storage. Existing schedule/history is untouched.
CREATE TABLE "ScheduleImport" (
 "id" uuid PRIMARY KEY, "schoolId" text NOT NULL DEFAULT 'school',
 "actorId" uuid NOT NULL, "sessionId" uuid NOT NULL,
 "termId" uuid NOT NULL, "classId" uuid NOT NULL,
 "status" "TeacherImportStatus" NOT NULL DEFAULT 'VALIDATING',
 "sourceHash" text NOT NULL, "templateVersion" text NOT NULL,
 "encryptedPreview" text, "total" integer NOT NULL DEFAULT 0,
 "errors" integer NOT NULL DEFAULT 0, "accepted" integer NOT NULL DEFAULT 0,
 "unchanged" integer NOT NULL DEFAULT 0,
 "createdAt" timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" timestamptz(3) NOT NULL,
 FOREIGN KEY ("actorId","schoolId") REFERENCES "User"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY ("termId","schoolId") REFERENCES "Term"("id","schoolId") ON DELETE RESTRICT,
 FOREIGN KEY ("classId","schoolId") REFERENCES "SchoolClass"("id","schoolId") ON DELETE RESTRICT,
 CHECK ("total" BETWEEN 0 AND 180 AND "errors" BETWEEN 0 AND 1000),
 CHECK ("accepted" BETWEEN 0 AND 5000 AND "unchanged" BETWEEN 0 AND 5000),
 CHECK ("status" NOT IN ('COMPLETED','CANCELLED') OR "encryptedPreview" IS NULL)
);
CREATE INDEX "ScheduleImport_expiresAt_idx" ON "ScheduleImport"("expiresAt");
CREATE INDEX "ScheduleImport_schoolId_actorId_sessionId_classId_termId_createdAt_idx" ON "ScheduleImport"("schoolId","actorId","sessionId","classId","termId","createdAt");
REVOKE ALL ON "ScheduleImport" FROM PUBLIC;
GRANT SELECT,INSERT,DELETE ON "ScheduleImport" TO maktabcrm_app;
GRANT UPDATE ("status","encryptedPreview","errors","accepted","unchanged") ON "ScheduleImport" TO maktabcrm_app;
