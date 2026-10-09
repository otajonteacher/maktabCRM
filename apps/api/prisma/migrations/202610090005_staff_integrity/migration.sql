BEGIN;
ALTER TABLE "StaffProfile" ADD COLUMN "importId" UUID;
CREATE INDEX "StaffProfile_importId_idx" ON "StaffProfile" ("importId");
GRANT INSERT ("importId") ON "StaffProfile" TO maktabcrm_app;
ALTER TABLE "StaffProfile" DROP CONSTRAINT "StaffProfile_dates";
ALTER TABLE "StaffProfile" ADD CONSTRAINT "StaffProfile_dates" CHECK ("startDate" BETWEEN DATE '2000-01-01' AND DATE '2099-12-31' AND (("active" AND "endDate" IS NULL) OR (NOT "active" AND "endDate" IS NOT NULL AND "endDate" BETWEEN "startDate" AND DATE '2099-12-31')));
ALTER TABLE "StaffSubject" DROP CONSTRAINT "StaffSubject_dates";
ALTER TABLE "StaffSubject" ADD CONSTRAINT "StaffSubject_dates" CHECK (("active" AND "endedAt" IS NULL) OR (NOT "active" AND "endedAt" IS NOT NULL AND "endedAt" >= "createdAt"));
COMMIT;
