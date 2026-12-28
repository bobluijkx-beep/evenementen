-- Alleen een nieuwe tabel: afhaal-tijdslot per bestelling (bestaande tabellen blijven ongewijzigd).
CREATE TABLE "pickup_slot_assignments" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "slotStart" TIMESTAMP(3) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'auto',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pickup_slot_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pickup_slot_assignments_orderId_key" ON "pickup_slot_assignments"("orderId");
CREATE INDEX "pickup_slot_assignments_eventId_slotStart_idx" ON "pickup_slot_assignments"("eventId", "slotStart");

ALTER TABLE "pickup_slot_assignments" ADD CONSTRAINT "pickup_slot_assignments_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
