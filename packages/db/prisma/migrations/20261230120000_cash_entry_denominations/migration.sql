-- Aantallen per munt-/biljetsoort bij een kasregel (nieuwe, optionele kolom).
ALTER TABLE "cash_entries" ADD COLUMN "denominations" JSONB;
