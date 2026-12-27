-- Lesson attendance recorded from LiveKit room webhooks. Additive only.

-- CreateTable
CREATE TABLE "LessonAttendance" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "durationSeconds" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LessonAttendance_bookingId_userId_key" ON "LessonAttendance"("bookingId", "userId");

-- CreateIndex
CREATE INDEX "LessonAttendance_bookingId_idx" ON "LessonAttendance"("bookingId");
