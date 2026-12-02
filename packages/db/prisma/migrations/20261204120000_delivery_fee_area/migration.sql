-- Bezorgkosten en bezorggebied (postcodes) per evenement; bezorgkosten per bestelling.
ALTER TABLE "events" ADD COLUMN "deliveryFeeCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "deliveryPostcodes" TEXT;

ALTER TABLE "orders" ADD COLUMN "deliveryFeeCents" INTEGER NOT NULL DEFAULT 0;
