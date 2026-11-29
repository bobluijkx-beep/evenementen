-- AlterTable
ALTER TABLE "events" ADD COLUMN "domain" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "events_domain_key" ON "events"("domain");
