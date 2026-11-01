-- Preserve previously applied excuses; new requests explicitly start PENDING.
ALTER TABLE "StudentExcuse"
 ADD COLUMN status text NOT NULL DEFAULT 'APPROVED' CHECK(status IN('PENDING','APPROVED','REJECTED','ENDED','CANCELLED','MERGED')),
 ADD COLUMN ordinals integer[] NOT NULL DEFAULT '{}',
 ADD COLUMN document text,
 ADD COLUMN "documentMime" text,
 ADD COLUMN "approvedById" uuid,
 ADD COLUMN "approvedAt" timestamptz(3),
 ADD COLUMN "endedOn" date,
 ADD COLUMN "endedOrdinal" integer CHECK("endedOrdinal" BETWEEN 1 AND 12),
 ADD COLUMN "decisionReason" text NOT NULL DEFAULT '',
 ADD COLUMN "notifyParents" boolean NOT NULL DEFAULT true,
 ADD COLUMN "requestKey" uuid;
ALTER TABLE "StudentExcuse" DROP CONSTRAINT "StudentExcuse_reason_check";
ALTER TABLE "StudentExcuse" ADD CONSTRAINT "StudentExcuse_reason_check" CHECK(reason IN('ILLNESS','FAMILY','MEDICAL','COMPETITION','OTHER'));
ALTER TABLE "StudentExcuse" ADD CONSTRAINT "StudentExcuse_approver_fk" FOREIGN KEY("approvedById","schoolId") REFERENCES "User"(id,"schoolId") ON DELETE RESTRICT;
CREATE UNIQUE INDEX "StudentExcuse_schoolId_requestKey_key" ON "StudentExcuse"("schoolId","requestKey");
CREATE TABLE "StudentExcuseEvent"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"excuseId" uuid NOT NULL REFERENCES "StudentExcuse"(id),"actorId" uuid NOT NULL,"actorName" text NOT NULL,action text NOT NULL,reason text NOT NULL DEFAULT '',"createdAt" timestamptz(3) NOT NULL DEFAULT now(),FOREIGN KEY("actorId","schoolId") REFERENCES "User"(id,"schoolId"));
CREATE INDEX "StudentExcuseEvent_schoolId_excuseId_createdAt_idx" ON "StudentExcuseEvent"("schoolId","excuseId","createdAt");
CREATE TABLE "StudentExcuseChange"(id uuid PRIMARY KEY,"schoolId" text NOT NULL,"excuseId" uuid NOT NULL REFERENCES "StudentExcuse"(id),"lessonId" uuid NOT NULL REFERENCES "JournalLesson"(id),"studentId" uuid NOT NULL,attendance text NOT NULL,"attendanceNote" text NOT NULL,FOREIGN KEY("studentId","schoolId") REFERENCES "Student"(id,"schoolId"));
CREATE UNIQUE INDEX "StudentExcuseChange_excuseId_lessonId_studentId_key" ON "StudentExcuseChange"("excuseId","lessonId","studentId");
REVOKE ALL ON "StudentExcuseEvent","StudentExcuseChange" FROM PUBLIC,maktabcrm_app;
GRANT SELECT,INSERT ON "StudentExcuseEvent","StudentExcuseChange" TO maktabcrm_app;
GRANT UPDATE("startDate","endDate",reason,note,application,status,ordinals,document,"documentMime","approvedById","approvedAt","endedOn","endedOrdinal","decisionReason","notifyParents") ON "StudentExcuse" TO maktabcrm_app;
-- Pending requests may overlap an existing approved interval until reviewed.
DO $$ DECLARE c text; BEGIN FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='"StudentExcuse"'::regclass AND contype='x' LOOP EXECUTE format('ALTER TABLE "StudentExcuse" DROP CONSTRAINT %I',c); END LOOP; END $$;
-- One private outbox supports both timetable events and excuse workflow events.
CREATE UNIQUE INDEX "StudentExcuse_id_schoolId_key" ON "StudentExcuse"(id,"schoolId");
DO $$ DECLARE c text; BEGIN FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='"AttendanceNotice"'::regclass AND confrelid='"ScheduleLesson"'::regclass LOOP EXECUTE format('ALTER TABLE "AttendanceNotice" DROP CONSTRAINT %I',c); END LOOP; END $$;
ALTER TABLE "AttendanceNotice" ADD COLUMN "scheduleSourceId" uuid GENERATED ALWAYS AS (CASE WHEN event LIKE 'EXCUSE_%' THEN NULL ELSE "sourceId" END) STORED,
 ADD COLUMN "excuseSourceId" uuid GENERATED ALWAYS AS (CASE WHEN event LIKE 'EXCUSE_%' THEN "sourceId" ELSE NULL END) STORED;
ALTER TABLE "AttendanceNotice" ADD FOREIGN KEY("scheduleSourceId","schoolId") REFERENCES "ScheduleLesson"(id,"schoolId") ON DELETE RESTRICT,
 ADD FOREIGN KEY("excuseSourceId","schoolId") REFERENCES "StudentExcuse"(id,"schoolId") ON DELETE RESTRICT;
