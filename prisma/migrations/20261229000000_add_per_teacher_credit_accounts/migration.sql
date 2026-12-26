-- Per-teacher, per-course lesson credit accounts.
-- Additive and non-destructive: existing balances remain on their rows with
-- "teacherId" NULL (legacy, not spendable) and no transaction history is changed.

-- AlterTable
ALTER TABLE "LessonCreditAccount" ADD COLUMN "teacherId" INTEGER;
ALTER TABLE "LessonCreditAccount" ADD COLUMN "courseId" INTEGER NOT NULL DEFAULT 0;

-- Replace the one-account-per-student unique index with a per-teacher, per-course scope.
DROP INDEX "LessonCreditAccount_studentId_key";
CREATE UNIQUE INDEX "LessonCreditAccount_studentId_teacherId_courseId_key" ON "LessonCreditAccount"("studentId", "teacherId", "courseId");
CREATE INDEX "LessonCreditAccount_teacherId_idx" ON "LessonCreditAccount"("teacherId");

-- AddForeignKey
ALTER TABLE "LessonCreditAccount" ADD CONSTRAINT "LessonCreditAccount_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
