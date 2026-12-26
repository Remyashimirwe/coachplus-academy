import assert from "node:assert/strict";
import test from "node:test";
import {
  canJoinLessonRoom,
  lessonRoomName,
} from "../app/lib/lesson-room-plan.ts";

const scheduledAt = new Date("2026-12-28T15:00:00.000Z");
const base = {
  bookingStatus: "confirmed",
  scheduledAt,
  durationMinutes: 50,
  isStudent: true,
  isTeacher: false,
};
const at = (minutesFromStart) => new Date(scheduledAt.getTime() + minutesFromStart * 60 * 1000);

test("room names are deterministic per lesson", () => {
  assert.equal(lessonRoomName(42), "coachplus-lesson-42");
});

test("only the lesson's student or tutor can join", () => {
  const result = canJoinLessonRoom({ ...base, isStudent: false, isTeacher: false, now: at(0) });
  assert.equal(result.allowed, false);
});

test("the classroom opens 10 minutes before the lesson and closes 30 minutes after it ends", () => {
  assert.equal(canJoinLessonRoom({ ...base, now: at(-11) }).allowed, false);
  assert.equal(canJoinLessonRoom({ ...base, now: at(-10) }).allowed, true);
  assert.equal(canJoinLessonRoom({ ...base, now: at(80) }).allowed, true);
  assert.equal(canJoinLessonRoom({ ...base, now: at(81) }).allowed, false);
});

test("pending, cancelled or completed lessons cannot open a classroom", () => {
  for (const bookingStatus of ["pending", "cancelled", "completed"]) {
    assert.equal(canJoinLessonRoom({ ...base, bookingStatus, now: at(0) }).allowed, false, bookingStatus);
  }
});

test("a tutor on the lesson can join", () => {
  assert.equal(canJoinLessonRoom({ ...base, isStudent: false, isTeacher: true, now: at(0) }).allowed, true);
});
