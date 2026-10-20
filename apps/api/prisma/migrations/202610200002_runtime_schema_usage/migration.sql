BEGIN;

-- A reset recreates the schema and removes its grants. Table privileges alone
-- do not allow the runtime role to access objects inside that schema.
-- Keep this in migration history so fresh/reset databases need no manual grant.
GRANT USAGE ON SCHEMA public TO maktabcrm_app;

COMMIT;
