-- Parent cabinet payment visibility is a school-wide director setting.
-- Existing financial write/audit guards continue to protect FinancePolicy.
-- This does not grant payer rights or rewrite guardian link history.
ALTER TABLE "FinancePolicy" ADD COLUMN "parentPaymentsVisible" boolean NOT NULL DEFAULT true;
-- Visibility changes must not stale existing draft invoice pricing hashes.
ALTER TABLE "FinancePolicy" ADD COLUMN "dueDayVersion" integer NOT NULL DEFAULT 0 CHECK ("dueDayVersion" >= 0);
UPDATE "FinancePolicy" SET "dueDayVersion" = version;
