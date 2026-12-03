-- Campagnelinks per kanaal/bericht en de herkomst van bestellingen.
CREATE TYPE "CampaignChannel" AS ENUM ('INSTAGRAM', 'FACEBOOK', 'WHATSAPP', 'NEWSLETTER', 'EMAIL', 'FLYER', 'OTHER');

CREATE TABLE "campaign_links" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "channel" "CampaignChannel" NOT NULL,
    "name" TEXT NOT NULL,
    "postedOn" DATE,
    "destination" TEXT NOT NULL DEFAULT '/producten',
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "campaign_links_code_key" ON "campaign_links"("code");
CREATE INDEX "campaign_links_eventId_idx" ON "campaign_links"("eventId");
ALTER TABLE "campaign_links" ADD CONSTRAINT "campaign_links_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "orders" ADD COLUMN "campaignLinkId" TEXT;
ALTER TABLE "orders" ADD COLUMN "referrerHost" TEXT;
CREATE INDEX "orders_campaignLinkId_idx" ON "orders"("campaignLinkId");
ALTER TABLE "orders" ADD CONSTRAINT "orders_campaignLinkId_fkey" FOREIGN KEY ("campaignLinkId") REFERENCES "campaign_links"("id") ON DELETE SET NULL ON UPDATE CASCADE;
