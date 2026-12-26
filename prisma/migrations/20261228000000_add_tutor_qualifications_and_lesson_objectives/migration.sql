-- Additive, non-destructive columns for teacher qualifications and lesson
-- learning objectives.
ALTER TABLE "TutorProfile" ADD COLUMN "qualifications" TEXT NOT NULL DEFAULT '';
ALTER TABLE "CurriculumLesson" ADD COLUMN "objectives" TEXT NOT NULL DEFAULT '';
