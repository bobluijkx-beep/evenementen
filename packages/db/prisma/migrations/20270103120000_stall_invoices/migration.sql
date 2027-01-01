-- Facturen bij kraamverkopen (nieuwe tabel; bestaande tabellen ongewijzigd).
CREATE TABLE "stall_invoices" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "customerName" TEXT NOT NULL,
    "contactName" TEXT,
    "customerAddress" TEXT,
    "vatNumber" TEXT,
    "reference" TEXT,
    "email" TEXT,
    "lines" JSONB NOT NULL,
    "totalCents" INTEGER NOT NULL,
    "vatCents" INTEGER NOT NULL,
    "seller" JSONB NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "emailedTo" TEXT,
    "emailedAt" TIMESTAMP(3),

    CONSTRAINT "stall_invoices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stall_invoices_saleId_key" ON "stall_invoices"("saleId");
CREATE UNIQUE INDEX "stall_invoices_organizationId_number_key" ON "stall_invoices"("organizationId", "number");
CREATE UNIQUE INDEX "stall_invoices_organizationId_year_seq_key" ON "stall_invoices"("organizationId", "year", "seq");
CREATE INDEX "stall_invoices_eventId_idx" ON "stall_invoices"("eventId");

ALTER TABLE "stall_invoices" ADD CONSTRAINT "stall_invoices_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stall_invoices" ADD CONSTRAINT "stall_invoices_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "stall_sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Supabase: geen toegang via de publieke API (zelfde als de andere tabellen, alleen de server via Prisma).
ALTER TABLE "stall_invoices" ENABLE ROW LEVEL SECURITY;
