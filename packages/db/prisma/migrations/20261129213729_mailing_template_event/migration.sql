-- AlterTable
ALTER TABLE "mailing_templates" ADD COLUMN     "eventId" TEXT;

-- CreateIndex
CREATE INDEX "mailing_templates_eventId_idx" ON "mailing_templates"("eventId");

-- AddForeignKey
ALTER TABLE "mailing_templates" ADD CONSTRAINT "mailing_templates_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
