BEGIN;
ALTER TABLE "Student" ADD COLUMN "photoBytes" bytea, ADD COLUMN "photoVersion" integer NOT NULL DEFAULT 0;
ALTER TABLE "Student" ADD CONSTRAINT "Student_private_photo" CHECK ("photoVersion">=0 AND (("photoBytes" IS NULL)=("photoVersion"=0)) AND ("photoBytes" IS NULL OR (octet_length("photoBytes")<=1048576 AND substring("photoBytes" FROM 1 FOR 8)=decode('89504e470d0a1a0a','hex'))));
-- Prisma materializes the scalar default on inserts. The image itself still
-- cannot be supplied on INSERT and managed DTOs reject both private fields.
GRANT INSERT ("photoVersion") ON "Student" TO maktabcrm_app;
GRANT UPDATE ("photoBytes","photoVersion") ON "Student" TO maktabcrm_app;
COMMIT;
