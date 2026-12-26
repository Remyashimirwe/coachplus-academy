import { z } from "zod";

export const courseModuleSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().default(""),
  sortOrder: z.number().int().nonnegative().optional().default(0),
});

export const curriculumLessonSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(2000).optional().default(""),
  objectives: z.string().trim().max(2000).optional().default(""),
  videoUrl: z
    .string()
    .trim()
    .url()
    .max(1000)
    .refine((value) => /^https?:\/\//i.test(value), {
      message: "Enter a valid http(s) material link.",
    })
    .optional()
    .or(z.literal("")),
  sortOrder: z.number().int().nonnegative().optional().default(0),
});
