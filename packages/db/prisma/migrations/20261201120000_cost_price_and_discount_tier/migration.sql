-- AlterEnum
ALTER TYPE "PriceTierMode" ADD VALUE 'EVERY_NTH_DISCOUNT';

-- AlterTable
ALTER TABLE "price_tier_groups" ADD COLUMN "discountCents" INTEGER;

-- AlterTable
ALTER TABLE "products" ADD COLUMN "costPriceCents" INTEGER;
