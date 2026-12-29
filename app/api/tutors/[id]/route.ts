import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { withApiObservability } from "@/app/lib/api-observability";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import { availableSlotsFromHours } from "@/app/lib/tutor-filters";
import { resolveCountryFlag } from "@/app/lib/country-flag";
import { getTutorThumbnail } from "@/app/lib/tutor-thumbnails";
import { deriveVideoThumbnailUrl } from "@/app/lib/video-thumbnail";

/**
 * GET /api/tutors/:id
 *
 * Returns a single approved tutor's full profile for the Flutter app's
 * tutor profile screen. Returns 404 if the tutor doesn't exist, isn't
 * approved, or has no profile.
 */
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const teacherId = Number.parseInt(id, 10);

    if (!teacherId) {
      return NextResponse.json({ error: "Invalid tutor id" }, { status: 400 });
    }

    // Find the teacher first, then verify their application is approved by email.
    const teacher = await prisma.teacher.findUnique({
      where: { id: teacherId },
      include: {
        user: { select: { id: true, name: true, email: true, image: true } },
        tutorProfile: {
          include: {
            languages: true,
            educations: true,
            specialties: true,
            reviews: {
              orderBy: { createdAt: "desc" },
              take: 50,
            },
          },
        },
        ratings: {
          select: { rating: true, comment: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 5,
        },
        availabilities: {
          where: { isActive: true },
          select: { dayOfWeek: true, startTime: true, endTime: true },
          orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        },
        availabilityExceptions: {
          where: { isBlocked: true },
          select: { date: true },
        },
      },
    });

    if (!teacher || teacher.isFired || !teacher.tutorProfile) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    // Only approved applications produce visible tutor profiles.
    // Match by email since TeacherApplication is not linked to User via userId.
    const application = await prisma.teacherApplication.findFirst({
      where: {
        status: "approved",
        email: teacher.user.email,
      },
    });

    if (!application) {
      return NextResponse.json({ error: "Tutor not found" }, { status: 404 });
    }

    const profile = teacher.tutorProfile;
    const subjectsRaw = teacher.subjects.split(",").filter(Boolean);
    const allSpecialties = [
      ...subjectsRaw.map((s) => s.trim()),
      ...profile.specialties.map((s) => s.name),
    ];

    const thumbnail = await getTutorThumbnail(teacher.id);

    return NextResponse.json({
      id: teacher.id.toString(),
      userId: teacher.user.id,
      isApproved: true,
      name: teacher.user.name ?? "Teacher",
      headline: profile.headline || subjectsRaw.join(", ") || "Tutor",
      subheadline: `${profile.country ?? "Rwanda"} · ${profile.deliveryModes.split(",")[0]?.trim() || "available"}`,
      bio: profile.bio || `Experienced tutor dedicated to helping students reach their goals.`,
      country: profile.country ?? "Rwanda",
      countryFlag: resolveCountryFlag(profile.country, profile.countryFlag),
      photoUrl: teacher.user.image ?? null,
      introVideoUrl: profile.introVideoUrl ?? null,
      introVideoThumbnail:
        thumbnail || deriveVideoThumbnailUrl(profile.introVideoUrl),
      introVideoDuration: profile.introVideoDuration || "1:24",
      primarySubject: subjectsRaw.length > 0 ? subjectsRaw[0].trim() : "General",
      specialties: allSpecialties,
      languages: profile.languages.map((l) => ({ name: l.name, level: l.level })),
      pricePerLesson: Number(profile.pricePerLesson),
      currency: getWalletCurrency(),
      lessonDurationMinutes: profile.lessonDurationMinutes,
      rating: Number(profile.rating),
      reviewCount: profile.reviewCount,
      studentCount: profile.studentCount,
      lessonCount: profile.lessonCount,
      experienceLabel: profile.experienceLabel || "Teacher",
      experienceYears: profile.experienceYears,
      qualifications: profile.qualifications ?? "",
      isSuperTutor: profile.isSuperTutor,
      isProfessionalTutor: profile.isProfessionalTutor,
      availableDays: teacher.availableDays.split(",").filter(Boolean),
      availableSlots: availableSlotsFromHours(teacher.availableHours),
      availability: teacher.availabilities.map((slot) => ({
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
      })),
      blockedDates: teacher.availabilityExceptions.map((exception) => exception.date),
      freeSwitchCount: profile.freeSwitchCount,
      subjects: [...subjectsRaw, ...profile.specialties.map((s) => s.name)].map((s) => ({
        name: s.trim(),
        description: "",
      })),
      education: profile.educations.map((e) => ({
        period: e.period,
        institution: e.institution,
        qualification: e.qualification,
        verified: e.verified,
      })),
      workExperience: [],
      certifications: [],
      lessonRatings: [],
      firstLessonFeedback: [],
      reviews: profile.reviews.map((r) => ({
        author: r.author,
        countryFlag: r.countryFlag ?? "🌍",
        rating: r.rating,
        dateLabel: r.dateLabel,
        lessonsWithTutor: r.lessonsWithTutor,
        comment: r.comment ?? "",
      })),
      deliveryModes: profile.deliveryModes.split(",").map((m) => m.trim()).filter(Boolean),
    });
  } catch (error) {
    console.error("Tutor profile error:", error);
    return NextResponse.json({ error: "Failed to load tutor profile" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/tutors/:id", handleGET);
