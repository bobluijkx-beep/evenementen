-- CreateEnum
CREATE TYPE "StallPaymentMethod" AS ENUM ('CASH', 'CARD');

-- AlterTable
ALTER TABLE "products" ADD COLUMN "availableOnline" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "availableInStall" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "stall_staff" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stall_staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stall_sales" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "staffId" TEXT,
    "staffName" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "paymentMethod" "StallPaymentMethod" NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "soldAt" TIMESTAMP(3) NOT NULL,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stall_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stall_sale_items" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "lineCents" INTEGER NOT NULL,

    CONSTRAINT "stall_sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stall_staff_token_key" ON "stall_staff"("token");
CREATE INDEX "stall_staff_eventId_idx" ON "stall_staff"("eventId");
CREATE UNIQUE INDEX "stall_sales_clientId_key" ON "stall_sales"("clientId");
CREATE INDEX "stall_sales_eventId_soldAt_idx" ON "stall_sales"("eventId", "soldAt");
CREATE INDEX "stall_sale_items_saleId_idx" ON "stall_sale_items"("saleId");
CREATE INDEX "stall_sale_items_productId_idx" ON "stall_sale_items"("productId");

-- AddForeignKey
ALTER TABLE "stall_staff" ADD CONSTRAINT "stall_staff_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stall_sales" ADD CONSTRAINT "stall_sales_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stall_sales" ADD CONSTRAINT "stall_sales_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "stall_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "stall_sale_items" ADD CONSTRAINT "stall_sale_items_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "stall_sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stall_sale_items" ADD CONSTRAINT "stall_sale_items_productId_fkey" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
