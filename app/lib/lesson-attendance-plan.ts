/** Pure helpers for lesson classroom attendance. No database or network access. */

const ROOM_PATTERN = /^coachplus-lesson-(\d+)$/;
const IDENTITY_PATTERN = /^user-(\d+)$/;

/** Extracts the booking id from a LiveKit room name, or null if it is not a lesson room. */
export function parseLessonRoomName(roomName: string | undefined | null) {
  const match = ROOM_PATTERN.exec(roomName ?? "");
  if (!match) return null;
  const bookingId = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(bookingId) && bookingId > 0 ? bookingId : null;
}

/** Extracts the CoachPlus user id from a LiveKit participant identity. */
export function parseLessonParticipantId(identity: string | undefined | null) {
  const match = IDENTITY_PATTERN.exec(identity ?? "");
  if (!match) return null;
  const userId = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

/** Seconds a participant stayed in the room, never negative. */
export function attendanceDurationSeconds(joinedAt: Date, leftAt: Date) {
  return Math.max(0, Math.floor((leftAt.getTime() - joinedAt.getTime()) / 1000));
}
