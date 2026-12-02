-- Kraamverkopen op inactief kunnen zetten (en dan verwijderen), zoals bestellingen.
ALTER TABLE "stall_sales" ADD COLUMN "isVisible" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "stall_sales_isVisible_idx" ON "stall_sales"("isVisible");
