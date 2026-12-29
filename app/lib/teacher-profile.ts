import { z } from "zod";

export const TEACHER_BIO_MIN_LENGTH = 20;

const YOUTUBE_URL_PATTERN =
  /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?.*\bv=|shorts\/|embed\/|live\/)|youtu\.be\/)[A-Za-z0-9_-]{11}/i;

export function isSupportedVideoUrl(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim();
  if (!raw || raw.length > 500) return false;
  if (isYouTubeVideoUrl(raw)) return true;
  if (!/^https?:\/\//i.test(raw)) return false;
  return (
    /\.(mp4|mov|webm|m4v|ogv)(\?.*)?$/i.test(raw) ||
    /\/video\/upload\//i.test(raw)
  );
}

export function isYouTubeVideoUrl(value: string | null | undefined): boolean {
  const raw = String(value ?? "").trim();
  return raw.length <= 500 && YOUTUBE_URL_PATTERN.test(raw);
}

export const TEACHER_DELIVERY_MODES = [
  "Online",
  "Home coaching",
  "Physical class",
] as const;

export const TUTOR_LANGUAGE_LEVELS = [
  "Native",
  "Fluent",
  "Conversational",
  "Beginner",
] as const;

export const teacherProfileSchema = z.object({
  headline: z.string().trim().min(2).max(160),
  bio: z
    .string()
    .trim()
    .min(TEACHER_BIO_MIN_LENGTH, `Write a short bio (at least ${TEACHER_BIO_MIN_LENGTH} characters).`)
    .max(3000),
  qualifications: z.string().trim().max(2000).optional().default(""),
  subjects: z
    .array(z.string().trim().min(1).max(160))
    .min(1)
    .max(60),
  specialties: z
    .array(z.string().trim().min(1).max(80))
    .max(30)
    .optional()
    .default([]),
  languages: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(60),
        level: z.enum(TUTOR_LANGUAGE_LEVELS),
      }),
    )
    .max(12)
    .optional()
    .default([]),
  experienceYears: z.number().int().min(0).max(60),
  experienceLabel: z.string().trim().max(80).optional().default(""),
  pricePerLesson: z.number().int().nonnegative(),
  lessonDurationMinutes: z.number().int().min(15).max(480),
  deliveryModes: z
    .array(z.enum(TEACHER_DELIVERY_MODES))
    .min(1)
    .max(3),
  introVideoUrl: z
    .string()
    .trim()
    .min(1, "Add your introduction video link.")
    .max(500)
    .refine(isSupportedVideoUrl, {
      message: "Enter a valid video link or upload a video.",
    }),
  introVideoThumbnail: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .default("")
    .refine((value) => !value || /^https?:\/\//i.test(value), {
      message: "Upload a valid thumbnail image.",
    }),
  introVideoDuration: z.string().trim().max(20).optional().default("1:24"),
});

export function isTeacherProfileComplete(profile: {
  bio?: string | null;
  introVideoUrl?: string | null;
} | null | undefined): boolean {
  if (!profile) return false;
  return (
    (profile.bio ?? "").trim().length >= TEACHER_BIO_MIN_LENGTH &&
    isSupportedVideoUrl(profile.introVideoUrl)
  );
}

export function uniqueStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const clean = value.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result;
}

export function uniqueLanguages(
  values: Array<{ name: string; level: string }>,
): Array<{ name: string; level: string }> {
  const seen = new Set<string>();
  const result: Array<{ name: string; level: string }> = [];
  for (const value of values) {
    const name = value.name.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ name, level: value.level });
  }
  return result;
}

export function resolveExperienceLabel(
  years: number,
  label: string | undefined,
): string {
  const clean = (label ?? "").trim();
  if (clean) return clean;
  return `${years} year${years === 1 ? "" : "s"} experience`;
}
