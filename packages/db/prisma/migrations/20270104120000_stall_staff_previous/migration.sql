-- Verkoper van vorig jaar -> dezelfde verkoper in het nieuwe jaar (gezet door "Zet <jaar> klaar"), zodat de
-- QR-code/inlogcode van een verkoper doorschuift naar het werkjaar.
ALTER TABLE "stall_staff" ADD COLUMN "previousStaffId" TEXT;
CREATE INDEX "stall_staff_previousStaffId_idx" ON "stall_staff"("previousStaffId");

-- Bestaande kopieën (2026 -> 2027) koppelen op naam binnen het opvolgende evenement.
UPDATE "stall_staff" AS n
SET "previousStaffId" = o."id"
FROM "stall_staff" AS o, "events" AS en
WHERE n."eventId" = en."id"
  AND en."previousEventId" = o."eventId"
  AND n."name" = o."name"
  AND n."previousStaffId" IS NULL;
