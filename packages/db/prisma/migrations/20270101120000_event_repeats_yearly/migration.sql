-- "Zet <jaar> klaar" (admin → Instellingen): welk evenement elk jaar terugkomt en van welk evenement een kopie
-- is gemaakt. Alleen nieuwe kolommen, standaard uit/leeg.
ALTER TABLE "events" ADD COLUMN "repeatsYearly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "events" ADD COLUMN "previousEventId" TEXT;
CREATE INDEX "events_previousEventId_idx" ON "events"("previousEventId");
