BEGIN;
-- Import snapshots expire; the business link retains its server-assigned job ID
-- so the immutable completion audit can still identify every affected pupil.
ALTER TABLE "StudentGuardian" ADD COLUMN "importId" UUID;
CREATE INDEX "StudentGuardian_importId_idx" ON "StudentGuardian"("importId");
GRANT INSERT ("importId") ON "StudentGuardian" TO maktabcrm_app;
COMMIT;
