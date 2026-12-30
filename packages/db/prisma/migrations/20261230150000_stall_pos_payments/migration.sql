-- Pinkoppeling met Mollie (Tap to Pay): twee nieuwe kolommen bij verkopers (standaard uit) en een nieuwe tabel.
ALTER TABLE "stall_staff" ADD COLUMN "usePosTerminal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "stall_staff" ADD COLUMN "posTerminalId" TEXT;

CREATE TABLE "stall_pos_payments" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "staffId" TEXT,
    "staffName" TEXT NOT NULL,
    "terminalId" TEXT NOT NULL,
    "molliePaymentId" TEXT,
    "amountCents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'creating',
    "lines" JSONB NOT NULL,
    "error" TEXT,
    "saleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stall_pos_payments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stall_pos_payments_clientId_key" ON "stall_pos_payments"("clientId");
CREATE UNIQUE INDEX "stall_pos_payments_molliePaymentId_key" ON "stall_pos_payments"("molliePaymentId");
CREATE INDEX "stall_pos_payments_eventId_createdAt_idx" ON "stall_pos_payments"("eventId", "createdAt");

ALTER TABLE "stall_pos_payments" ADD CONSTRAINT "stall_pos_payments_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stall_pos_payments" ADD CONSTRAINT "stall_pos_payments_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "stall_staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
