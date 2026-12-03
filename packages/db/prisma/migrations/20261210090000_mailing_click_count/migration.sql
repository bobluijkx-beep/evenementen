-- Klikken op de meetlinks van een mailing (admin -> Campagnelinks).
ALTER TABLE "email_campaigns" ADD COLUMN "clickCount" INTEGER NOT NULL DEFAULT 0;
