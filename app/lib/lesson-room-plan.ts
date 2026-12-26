/** Pure rules for who may join a lesson room and when. No provider or database access. */

/** Participants may join this long before the lesson starts. */
export const LESSON_JOIN_OPENS_BEFORE_MS = 10 * 60 * 1000;
/** The room stays open this long after the scheduled end. */
export const LESSON_JOIN_CLOSES_AFTER_MS = 30 * 60 * 1000;
export const LESSON_TOKEN_TTL_SECONDS = 15 * 60;

export function lessonRoomName(bookingId: number) {
  return `coachplus-lesson-${bookingId}`;
}

export function canJoinLessonRoom(input: {
  bookingStatus: string;
  scheduledAt: Date;
  durationMinutes: number;
  isStudent: boolean;
  isTeacher: boolean;
  now: Date;
}): { allowed: true } | { allowed: false; reason: string } {
  if (!input.isStudent && !input.isTeacher) {
    return { allowed: false, reason: "Only the student or tutor for this lesson can join." };
  }
  if (input.bookingStatus !== "confirmed") {
    return { allowed: false, reason: "The lesson must be confirmed before it can start." };
  }
  const start = input.scheduledAt.getTime();
  const end = start + input.durationMinutes * 60 * 1000;
  const now = input.now.getTime();
  if (now < start - LESSON_JOIN_OPENS_BEFORE_MS) {
    return { allowed: false, reason: "The classroom opens 10 minutes before the lesson." };
  }
  if (now > end + LESSON_JOIN_CLOSES_AFTER_MS) {
    return { allowed: false, reason: "This lesson's classroom has closed." };
  }
  return { allowed: true };
}
