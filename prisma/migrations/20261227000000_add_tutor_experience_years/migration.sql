-- Additive, non-destructive: existing profiles default to 0 years until the
-- teacher saves their experience or the backfill script derives it from their
-- free-text experience label.
ALTER TABLE "TutorProfile" ADD COLUMN "experienceYears" INTEGER NOT NULL DEFAULT 0;
