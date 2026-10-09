BEGIN;

-- Only the two catalogs have a director-only deletion workflow. All other deletion grants remain unchanged.
-- Existing ON DELETE RESTRICT constraints protect current and historical room references.
GRANT DELETE ON "Subject", "Room" TO maktabcrm_app;

COMMIT;
