BEGIN;
ALTER TABLE "SecurityGrant"
  ADD COLUMN "financePermissions" jsonb,
  ADD CHECK ("financePermissions" IS NULL OR (module='finance' AND jsonb_typeof("financePermissions")='array'));
ALTER TABLE "SecurityEmployeeGrant"
  ADD COLUMN "financePermissions" jsonb,
  ADD CHECK ("financePermissions" IS NULL OR (module='finance' AND jsonb_typeof("financePermissions")='array'));
COMMIT;
