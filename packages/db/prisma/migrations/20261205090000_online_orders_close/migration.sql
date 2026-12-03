-- Online bestellen sluiten op een ingesteld moment, met eigen bericht en optionele aftelklok.
ALTER TABLE "events" ADD COLUMN "onlineOrdersCloseAt" TIMESTAMP(3);
ALTER TABLE "events" ADD COLUMN "onlineOrdersClosedMessage" TEXT;
ALTER TABLE "events" ADD COLUMN "showOrderCountdown" BOOLEAN NOT NULL DEFAULT true;
