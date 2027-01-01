-- Poedersuiker bij online bestellingen: aantal zakjes en bedrag (standaard 0). Alleen nieuwe kolommen.
ALTER TABLE "orders" ADD COLUMN "powderedSugarBags" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "powderedSugarCents" INTEGER NOT NULL DEFAULT 0;
