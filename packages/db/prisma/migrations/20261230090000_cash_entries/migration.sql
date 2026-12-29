-- Kasboek van de kraam (nieuwe tabel) + vinkje "Kasbeheer" bij verkopers (nieuwe kolom, standaard uit).
CREATE TYPE "CashEntryKind" AS ENUM ('OPENING', 'SKIM', 'CLOSING');

ALTER TABLE "stall_staff" ADD COLUMN "canManageCash" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "cash_entries" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "kind" "CashEntryKind" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "note" TEXT,
    "staffId" TEXT,
    "staffName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedByName" TEXT,

    CONSTRAINT "cash_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "cash_entries_eventId_day_idx" ON "cash_entries"("eventId", "day");

ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cash_entries" ADD CONSTRAINT "cash_entries_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "stall_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
