-- Thuisbezorgen per evenement, telefoon + bezorgadres op bestellingen, telefoon + adres in het adresboek.
ALTER TABLE "events" ADD COLUMN "deliveryEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "orders" ADD COLUMN "buyerPhone" TEXT,
ADD COLUMN "isDelivery" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deliveryStreet" TEXT,
ADD COLUMN "deliveryHouseNumber" TEXT,
ADD COLUMN "deliveryHouseNumberAddition" TEXT,
ADD COLUMN "deliveryPostcode" TEXT,
ADD COLUMN "deliveryCity" TEXT;

ALTER TABLE "contacts" ADD COLUMN "phone" TEXT,
ADD COLUMN "street" TEXT,
ADD COLUMN "houseNumber" TEXT,
ADD COLUMN "houseNumberAddition" TEXT,
ADD COLUMN "postcode" TEXT,
ADD COLUMN "city" TEXT;
