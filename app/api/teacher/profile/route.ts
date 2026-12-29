import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import {
  isTeacherProfileComplete,
  resolveExperienceLabel,
  teacherProfileSchema,
  uniqueLanguages,
  uniqueStrings,
} from "@/app/lib/teacher-profile";
import {
  extractYouTubeVideoId,
  normalizeYouTubeVideoUrl,
} from "@/app/lib/youtube";
import { getTutorThumbnail, setTutorThumbnail } from "@/app/lib/tutor-thumbnails";

async function loadTeacher(userId: number) {
  return prisma.teacher.findUnique({
    where: { userId },
    include: {
      tutorProfile: {
        include: { languages: true, specialties: true },
      },
    },
  });
}

type TeacherProfileRecord = NonNullable<Awaited<ReturnType<typeof loadTeacher>>>;

function serializeProfile(teacher: TeacherProfileRecord) {
  const profile = teacher.tutorProfile;
  const subjects = teacher.subjects
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return {
    teacherId: teacher.id,
    headline: profile?.headline ?? "",
    bio: profile?.bio ?? "",
    qualifications: profile?.qualifications ?? "",
    subjects,
    specialties: profile?.specialties.map((s) => s.name) ?? [],
    languages:
      profile?.languages.map((l) => ({ name: l.name, level: l.level })) ?? [],
    experienceYears: profile?.experienceYears ?? 0,
    experienceLabel: profile?.experienceLabel ?? "",
    pricePerLesson: Number(profile?.pricePerLesson ?? 0),
    currency: getWalletCurrency(),
    lessonDurationMinutes: profile?.lessonDurationMinutes ?? 50,
    deliveryModes: (profile?.deliveryModes ?? "Online")
      .split(",")
      .map((mode) => mode.trim())
      .filter(Boolean),
    introVideoUrl: profile?.introVideoUrl ?? "",
    introVideoId: extractYouTubeVideoId(profile?.introVideoUrl) ?? "",
    introVideoDuration: profile?.introVideoDuration ?? "1:24",
    availableDays: teacher.availableDays ?? "",
    availableHours: teacher.availableHours ?? "",
    profileComplete: isTeacherProfileComplete(profile),
  };
}

/**
 * GET /api/teacher/profile
 * The signed-in teacher's public marketplace profile and pricing.
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const teacher = await loadTeacher(user.id);
    if (!teacher) {
      return NextResponse.json(
        { message: "Teacher profile not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ...serializeProfile(teacher),
      introVideoThumbnail: (await getTutorThumbnail(teacher.id)) ?? "",
    });
  } catch (error) {
    console.error("Teacher profile GET error:", error);
    return NextResponse.json(
      { message: "Failed to load teaching profile" },
      { status: 500 },
    );
  }
}

/**
 * PUT /api/teacher/profile
 * Save the teacher's public marketplace profile, price, duration, delivery
 * modes, languages and qualifications. Subjects/specialties are replaced with
 * the submitted lists.
 */
async function handlePUT(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const teacher = await prisma.teacher.findUnique({
      where: { userId: user.id },
      select: { id: true, country: true },
    });
    if (!teacher) {
      return NextResponse.json(
        { message: "Teacher profile not found" },
        { status: 404 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }
    const parsed = teacherProfileSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          message: firstIssue?.message || "Invalid teaching profile data",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const hasThumbnailField =
      typeof body === "object" &&
      body !== null &&
      Object.prototype.hasOwnProperty.call(body, "introVideoThumbnail");
    const subjects = uniqueStrings(data.subjects);
    if (subjects.length === 0) {
      return NextResponse.json(
        { message: "Add at least one subject." },
        { status: 400 },
      );
    }
    const specialties = uniqueStrings(data.specialties);
    const languages = uniqueLanguages(data.languages);
    const deliveryModes = uniqueStrings(data.deliveryModes);
    const experienceLabel = resolveExperienceLabel(
      data.experienceYears,
      data.experienceLabel,
    );
    const introVideoUrl =
      normalizeYouTubeVideoUrl(data.introVideoUrl) || data.introVideoUrl.trim();
    const introVideoThumbnail = (data.introVideoThumbnail ?? "").trim();

    await prisma.$transaction(async (tx) => {
      await tx.teacher.update({
        where: { id: teacher.id },
        data: { subjects: subjects.join(", ") },
      });
      const profileData = {
        headline: data.headline,
        bio: data.bio,
        qualifications: data.qualifications,
        experienceYears: data.experienceYears,
        experienceLabel,
        pricePerLesson: BigInt(data.pricePerLesson),
        lessonDurationMinutes: data.lessonDurationMinutes,
        deliveryModes: deliveryModes.join(","),
        introVideoUrl,
        introVideoDuration: data.introVideoDuration || "1:24",
        country: teacher.country || "Rwanda",
      };
      const profile = await tx.tutorProfile.upsert({
        where: { teacherId: teacher.id },
        create: { teacherId: teacher.id, ...profileData },
        update: profileData,
        select: { id: true },
      });
      await tx.tutorLanguage.deleteMany({ where: { profileId: profile.id } });
      if (languages.length > 0) {
        await tx.tutorLanguage.createMany({
          data: languages.map((language) => ({
            profileId: profile.id,
            name: language.name,
            level: language.level,
          })),
        });
      }
      await tx.tutorSpecialty.deleteMany({ where: { profileId: profile.id } });
      if (specialties.length > 0) {
        await tx.tutorSpecialty.createMany({
          data: specialties.map((name) => ({
            profileId: profile.id,
            name,
          })),
        });
      }
    });

    if (hasThumbnailField) {
      await setTutorThumbnail(teacher.id, introVideoThumbnail || null);
    }

    const updated = await loadTeacher(user.id);
    if (!updated) {
      return NextResponse.json(
        { message: "Teacher profile not found" },
        { status: 404 },
      );
    }
    return NextResponse.json({
      ...serializeProfile(updated),
      introVideoThumbnail:
        (hasThumbnailField ? introVideoThumbnail : await getTutorThumbnail(teacher.id)) ?? "",
      message: "Teaching profile updated successfully",
    });
  } catch (error) {
    console.error("Teacher profile PUT error:", error);
    return NextResponse.json(
      { message: "Failed to update teaching profile" },
      { status: 500 },
    );
  }
}

export const GET = withApiObservability("GET /api/teacher/profile", handleGET);
export const PUT = withApiObservability("PUT /api/teacher/profile", handlePUT);
