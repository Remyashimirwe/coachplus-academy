import { AccessToken } from "livekit-server-sdk";
import { prisma } from "@/app/lib/db";
import {
  canJoinLessonRoom,
  LESSON_TOKEN_TTL_SECONDS,
  lessonRoomName,
} from "@/app/lib/lesson-room-plan";

export class LessonRoomError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "LessonRoomError";
  }
}

/**
 * Provider settings come from the environment, so the realm can move to
 * self-hosted LiveKit later without code changes: only LIVEKIT_URL changes.
 */
function getLiveKitConfig() {
  const url = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) {
    throw new LessonRoomError("Live classrooms are not configured yet.", 503);
  }
  return { url, apiKey, apiSecret };
}

/**
 * Issues a short-lived LiveKit token for the student or tutor of a confirmed
 * lesson. Authorisation happens here on the server; the client never chooses the room.
 */
export async function issueLessonRoomToken(userId: number, bookingId: number) {
  const config = getLiveKitConfig();

  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      status: true,
      scheduledAt: true,
      durationMinutes: true,
      student: { select: { userId: true } },
      teacher: { select: { userId: true } },
    },
  });
  if (!booking) throw new LessonRoomError("Lesson not found.", 404);

  const isStudent = booking.student.userId === userId;
  const isTeacher = booking.teacher.userId === userId;
  const access = canJoinLessonRoom({
    bookingStatus: booking.status,
    scheduledAt: booking.scheduledAt,
    durationMinutes: booking.durationMinutes,
    isStudent,
    isTeacher,
    now: new Date(),
  });
  if (!access.allowed) throw new LessonRoomError(access.reason, isStudent || isTeacher ? 409 : 404);

  const room = lessonRoomName(booking.id);
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `user-${userId}`,
    ttl: LESSON_TOKEN_TTL_SECONDS,
    metadata: JSON.stringify({ role: isTeacher ? "teacher" : "student" }),
  });
  token.addGrant({
    roomJoin: true,
    room,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  return {
    url: config.url,
    room,
    token: await token.toJwt(),
    role: isTeacher ? "teacher" : "student",
    expiresInSeconds: LESSON_TOKEN_TTL_SECONDS,
  };
}
