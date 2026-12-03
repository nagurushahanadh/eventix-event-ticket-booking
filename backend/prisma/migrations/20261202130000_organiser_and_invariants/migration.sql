-- Add ORGANISER role safely without recreating enum
ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'ORGANISER';

-- Track optional organiser ownership on movies and shows (NULL for pre-existing records)
ALTER TABLE "Movie" ADD COLUMN IF NOT EXISTS "createdBy" TEXT;
ALTER TABLE "Show" ADD COLUMN IF NOT EXISTS "createdBy" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Movie_createdBy_fkey'
  ) THEN
    ALTER TABLE "Movie"
      ADD CONSTRAINT "Movie_createdBy_fkey"
      FOREIGN KEY ("createdBy") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Show_createdBy_fkey'
  ) THEN
    ALTER TABLE "Show"
      ADD CONSTRAINT "Show_createdBy_fkey"
      FOREIGN KEY ("createdBy") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Show_createdBy_idx" ON "Show"("createdBy");

-- Database-level ShowSeat state invariant (G1 & G5)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ShowSeat_state_consistency_chk'
  ) THEN
    ALTER TABLE "ShowSeat"
      ADD CONSTRAINT "ShowSeat_state_consistency_chk"
      CHECK (
        ("status" = 'AVAILABLE' AND "holdId" IS NULL AND "bookingId" IS NULL) OR
        ("status" = 'HELD' AND "holdId" IS NOT NULL AND "bookingId" IS NULL) OR
        ("status" = 'BOOKED' AND "bookingId" IS NOT NULL AND "holdId" IS NULL)
      );
  END IF;
END $$;
