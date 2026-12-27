import { prisma } from "@/app/lib/db";
import { isAdminRole } from "@/app/lib/admin-permissions";
import {
  attendanceDurationSeconds,
  parseLessonParticipantId,
  parseLessonRoomName,
} from "@/app/lib/lesson-attendance-plan";

export class LessonAttendanceError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "LessonAttendanceError";
  }
}

/**
 * Applies one LiveKit participant event to lesson attendance. Only a user who
 * is actually the lesson's student or teacher is recorded; the room name and
 * identity are parsed, never trusted as free text.
 */
export async function recordLessonParticipantEvent(input: {
  event: "participant_joined" | "participant_left";
  roomName: string | null | undefined;
  identity: string | null | undefined;
  now?: Date;
}) {
  const bookingId = parseLessonRoomName(input.roomName);
  const userId = parseLessonParticipantId(input.identity);
  if (!bookingId || !userId) return { recorded: false as const, reason: "not_a_lesson_participant" as const };

  const [booking, user] = await Promise.all([
    prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        student: { select: { userId: true } },
        teacher: { select: { userId: true } },
      },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { role: true } }),
  ]);
  if (!booking || !user) return { recorded: false as const, reason: "not_a_lesson_participant" as const };

  const isTeacher = booking.teacher.userId === userId;
  const isStudent = booking.student.userId === userId;
  if (!isTeacher && !isStudent) return { recorded: false as const, reason: "not_a_lesson_participant" as const };

  const role = isTeacher ? "teacher" : "student";
  const at = input.now ?? new Date();

  if (input.event === "participant_joined") {
    // A rejoin clears the previous leave time; total time keeps accumulating.
    await prisma.lessonAttendance.upsert({
      where: { bookingId_userId: { bookingId, userId } },
      update: { leftAt: null, role },
      create: { bookingId, userId, role, joinedAt: at, durationSeconds: 0 },
    });
    return { recorded: true as const, bookingId, userId, role };
  }

  const existing = await prisma.lessonAttendance.findUnique({
    where: { bookingId_userId: { bookingId, userId } },
  });
  if (!existing) {
    // Left without a recorded join (for example a missed webhook): record the
    // leave time without inventing a duration.
    await prisma.lessonAttendance.create({
      data: { bookingId, userId, role, joinedAt: at, leftAt: at, durationSeconds: 0 },
    });
    return { recorded: true as const, bookingId, userId, role };
  }
  if (existing.leftAt) {
    return { recorded: false as const, reason: "already_recorded" as const };
  }
  await prisma.lessonAttendance.update({
    where: { id: existing.id },
    data: {
      leftAt: at,
      durationSeconds: existing.durationSeconds + attendanceDurationSeconds(existing.joinedAt, at),
    },
  });
  return { recorded: true as const, bookingId, userId, role };
}

export async function listLessonAttendance(bookingId: number, caller: { userId: number; role: string }) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      student: { select: { userId: true } },
      teacher: { select: { userId: true } },
    },
  });
  if (!booking) throw new LessonAttendanceError("Lesson not found.", 404);
  const allowed =
    isAdminRole(caller.role) ||
    booking.student.userId === caller.userId ||
    booking.teacher.userId === caller.userId;
  if (!allowed) throw new LessonAttendanceError("Lesson not found.", 404);

  return prisma.lessonAttendance.findMany({
    where: { bookingId },
    orderBy: { joinedAt: "asc" },
    select: { userId: true, role: true, joinedAt: true, leftAt: true, durationSeconds: true },
  });
}
