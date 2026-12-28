import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveExperienceLabel,
  teacherProfileSchema,
  uniqueLanguages,
  uniqueStrings,
} from "../app/lib/teacher-profile.ts";
import {
  courseModuleSchema,
  curriculumLessonSchema,
} from "../app/lib/course-content.ts";

const validProfile = {
  headline: "Patient Math & Physics tutor",
  bio: "I help students build confidence.",
  qualifications: "BSc Education",
  subjects: ["Mathematics", "Physics"],
  specialties: ["Algebra", "Exam Prep"],
  languages: [{ name: "English", level: "Fluent" }],
  experienceYears: 5,
  experienceLabel: "",
  pricePerLesson: 12000,
  lessonDurationMinutes: 50,
  deliveryModes: ["Online", "Home coaching"],
  introVideoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  introVideoDuration: "1:30",
};

test("validates a complete teacher public profile", () => {
  const parsed = teacherProfileSchema.safeParse(validProfile);
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.subjects.length, 2);
    assert.equal(parsed.data.pricePerLesson, 12000);
  }
});

test("rejects invalid profile prices, modes and video links", () => {
  assert.equal(
    teacherProfileSchema.safeParse({ ...validProfile, pricePerLesson: -1 })
      .success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({ ...validProfile, deliveryModes: [] })
      .success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({
      ...validProfile,
      deliveryModes: ["Teleport"],
    }).success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({
      ...validProfile,
      introVideoUrl: "not-a-link",
    }).success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({
      ...validProfile,
      introVideoUrl: "https://example.com/intro.mp4",
    }).success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({
      ...validProfile,
      introVideoUrl: "",
    }).success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({
      ...validProfile,
      bio: "Too short",
    }).success,
    false,
  );
  assert.equal(
    teacherProfileSchema.safeParse({ ...validProfile, subjects: [] }).success,
    false,
  );
});

test("normalizes duplicate subjects, languages and empty experience labels", () => {
  assert.deepEqual(uniqueStrings([" Math ", "math", "Physics", ""]), [
    "Math",
    "Physics",
  ]);
  assert.deepEqual(
    uniqueLanguages([
      { name: "English", level: "Fluent" },
      { name: "english", level: "Native" },
      { name: "French", level: "Conversational" },
    ]),
    [
      { name: "English", level: "Fluent" },
      { name: "French", level: "Conversational" },
    ],
  );
  assert.equal(resolveExperienceLabel(5, ""), "5 years experience");
  assert.equal(resolveExperienceLabel(1, ""), "1 year experience");
  assert.equal(resolveExperienceLabel(5, "Senior tutor"), "Senior tutor");
});

test("extracts YouTube video ids from common link formats", async () => {
  const { extractYouTubeVideoId, isYouTubeVideoUrl, normalizeYouTubeVideoUrl } =
    await import("../app/lib/youtube.ts");
  assert.equal(
    extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    "dQw4w9WgXcQ",
  );
  assert.equal(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc"), "dQw4w9WgXcQ");
  assert.equal(extractYouTubeVideoId("https://youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(
    isYouTubeVideoUrl("https://example.com/intro.mp4"),
    false,
  );
  assert.equal(
    normalizeYouTubeVideoUrl("https://youtu.be/dQw4w9WgXcQ"),
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  );
});

test("validates curriculum modules and lessons with objectives", () => {
  assert.equal(
    courseModuleSchema.safeParse({
      title: "Foundations",
      description: "Warm up",
      sortOrder: 1,
    }).success,
    true,
  );
  assert.equal(courseModuleSchema.safeParse({ title: "A" }).success, false);

  const lesson = curriculumLessonSchema.safeParse({
    title: "Variables and expressions",
    description: "Write and simplify expressions",
    objectives: "Identify variables; simplify expressions",
    videoUrl: "https://example.com/lesson.mp4",
    sortOrder: 2,
  });
  assert.equal(lesson.success, true);
  assert.equal(
    curriculumLessonSchema.safeParse({
      title: "Bad link",
      videoUrl: "javascript:alert(1)",
    }).success,
    false,
  );
  assert.equal(
    curriculumLessonSchema.safeParse({ title: "No link", videoUrl: "" }).success,
    true,
  );
});
