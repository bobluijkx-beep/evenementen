-- Losse klikken (voor unieke klikken) en uitgesloten eigen apparaten/internetadressen (admin -> Campagnelinks).
CREATE TABLE "campaign_clicks" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "campaignLinkId" TEXT,
    "emailCampaignId" TEXT,
    "visitorId" TEXT NOT NULL,
    "ipHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "campaign_clicks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "campaign_clicks_eventId_idx" ON "campaign_clicks"("eventId");
CREATE INDEX "campaign_clicks_campaignLinkId_idx" ON "campaign_clicks"("campaignLinkId");
CREATE INDEX "campaign_clicks_emailCampaignId_idx" ON "campaign_clicks"("emailCampaignId");
CREATE INDEX "campaign_clicks_visitorId_idx" ON "campaign_clicks"("visitorId");
CREATE INDEX "campaign_clicks_ipHash_idx" ON "campaign_clicks"("ipHash");

CREATE TABLE "tracking_exclusions" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tracking_exclusions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tracking_exclusions_value_key" ON "tracking_exclusions"("value");

-- Tabellen in het public-schema zonder policies: niet bereikbaar via de Supabase-API (zelfde als de rest).
ALTER TABLE "campaign_clicks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tracking_exclusions" ENABLE ROW LEVEL SECURITY;
