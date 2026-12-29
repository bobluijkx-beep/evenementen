-- Dagen waarop een verkoper in de kraam staat (alleen een nieuwe kolom, bestaande rijen: leeg).
ALTER TABLE "stall_staff" ADD COLUMN "days" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
