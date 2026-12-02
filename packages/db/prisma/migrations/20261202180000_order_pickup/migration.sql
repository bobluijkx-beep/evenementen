-- AlterTable
ALTER TABLE "orders" ADD COLUMN "pickedUpAt" TIMESTAMP(3),
ADD COLUMN "pickedUpBy" TEXT;
