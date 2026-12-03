-- Minimaal bestelbedrag voor online bestellingen.
ALTER TABLE "events" ADD COLUMN "minOrderCents" INTEGER;
