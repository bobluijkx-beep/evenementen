-- Eigen WhatsApp-bericht per campagnelink (admin → Campagnelinks → WhatsApp-bericht).
ALTER TABLE "campaign_links" ADD COLUMN "whatsappMessage" TEXT NOT NULL DEFAULT '';
