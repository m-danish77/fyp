-- AlterTable
ALTER TABLE "users" ADD COLUMN "is_verified" BOOLEAN NOT NULL DEFAULT false;

-- Grandfather accounts created before email verification was introduced.
UPDATE "users" SET "is_verified" = true;
