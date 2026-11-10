-- A level placement preview is an expiring, session-owned draft. It must not
-- prevent session-cap eviction, logout, revocation or account blocking. Only
-- this temporary preview is removed; committed groups and audit are independent.
BEGIN;
ALTER TABLE public."LevelGroupPreview"
  DROP CONSTRAINT "LevelGroupPreview_sessionId_fkey",
  ADD CONSTRAINT "LevelGroupPreview_sessionId_fkey"
    FOREIGN KEY ("sessionId") REFERENCES public."Session"(id) ON DELETE CASCADE;
COMMIT;
