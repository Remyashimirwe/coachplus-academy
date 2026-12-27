import assert from "node:assert/strict";
import test from "node:test";
import {
  attendanceDurationSeconds,
  parseLessonParticipantId,
  parseLessonRoomName,
} from "../app/lib/lesson-attendance-plan.ts";

test("parses lesson room names and rejects other rooms", () => {
  assert.equal(parseLessonRoomName("coachplus-lesson-42"), 42);
  assert.equal(parseLessonRoomName("coachplus-lesson-0"), null);
  assert.equal(parseLessonRoomName("coachplus-lesson-abc"), null);
  assert.equal(parseLessonRoomName("other-room"), null);
  assert.equal(parseLessonRoomName(null), null);
});

test("parses participant identities", () => {
  assert.equal(parseLessonParticipantId("user-7"), 7);
  assert.equal(parseLessonParticipantId("guest-7"), null);
  assert.equal(parseLessonParticipantId("user--1"), null);
  assert.equal(parseLessonParticipantId(undefined), null);
});

test("attendance duration is whole seconds and never negative", () => {
  const start = new Date("2026-12-28T15:00:00.000Z");
  assert.equal(attendanceDurationSeconds(start, new Date(start.getTime() + 90_500)), 90);
  assert.equal(attendanceDurationSeconds(start, new Date(start.getTime() - 5_000)), 0);
});
