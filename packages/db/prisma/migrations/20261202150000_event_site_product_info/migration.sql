-- AlterTable
ALTER TABLE "events" ADD COLUMN "site" JSONB;

-- AlterTable
ALTER TABLE "products" ADD COLUMN "infoTitle" TEXT,
ADD COLUMN "infoText" TEXT;
