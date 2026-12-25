import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { withApiObservability } from "@/app/lib/api-observability";

/**
 * GET /api/tutors
 *
 * Public tutor directory used by the Flutter app's marketplace.
 *
 * Returns only teachers whose TeacherApplication is approved, mapped to the
 * shape the Flutter Tutor model expects (see Tutor.fromJson). Pending and
 * rejected applications are never exposed.
 *
 * Query params:
 *  - subject: filter by subject name (case-insensitive contains)
 *  - limit: max number of results (default 20, max 50)
 */
async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const subject = searchParams.get("subject")?.trim();
    const limitRaw = searchParams.get("limit");
    const limit = Math.min(Math.max(Number.parseInt(limitRaw ?? "20", 10) || 20, 1), 50);

    // Only approved applications produce visible tutor profiles.
    const approvedApplications = await prisma.teacherApplication.findMany({
      where: { status: "approved" },
      select: { id: true },
    });

    if (approvedApplications.length === 0) {
      return NextResponse.json({ tutors: [] });
    }

    const applicationIds = approvedApplications.map((a) => a.id);

    const teachers = await prisma.teacher.findMany({
      where: {
        userId: { in: applicationIds },
        isFired: false,
      },
      include: {
        user: {
          select: { id: true, name: true, email: true, image: true },
        },
        ratings: {
          select: { rating: true, comment: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
      orderBy: { id: "asc" },
      take: limit,
    });

    // Optional subject filter applied after fetch (subjects is a comma-separated string).
    const subjectFilter = subject?.toLowerCase();

    const tutors = teachers
      .filter((teacher) => {
        if (!subjectFilter) return true;
        const haystack = [
          teacher.subjects,
          teacher.user.name,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(subjectFilter);
      })
      .map((teacher) => {
        const subjectsRaw = teacher.subjects.split(",").filter(Boolean);
        const avgRating =
          teacher.ratings.length > 0
            ? teacher.ratings.reduce((sum, r) => sum + Number(r.rating), 0) /
              teacher.ratings.length
            : 5.0;

        return {
          id: teacher.id.toString(),
          isApproved: true,
          name: teacher.user.name ?? "Teacher",
          headline: subjectsRaw.length > 0 ? subjectsRaw.join(", ") : "Tutor",
          subheadline: `${teacher.country ?? "Rwanda"} · available`,
          bio: `Experienced ${subjectsRaw.length > 0 ? subjectsRaw.join(", ") : "tutor"} dedicated to helping students reach their goals.`,
          country: teacher.country ?? "Rwanda",
          countryFlag: "\u{1F30D}",
          photoUrl: teacher.user.image ?? null,
          introVideoUrl: null,
          introVideoDuration: "1:24",
          primarySubject: subjectsRaw.length > 0 ? subjectsRaw[0].trim() : "General",
          specialties: subjectsRaw.map((s) => s.trim()),
          languages: [],
          pricePerLesson: 0,
          lessonDurationMinutes: 50,
          rating: Math.round(avgRating * 10) / 10,
          reviewCount: teacher.ratings.length,
          studentCount: 0,
          lessonCount: 0,
          experienceLabel: "Teacher",
          isSuperTutor: false,
          isProfessionalTutor: false,
          availableDays: teacher.availableDays.split(",").filter(Boolean),
          availableSlots: ["Morning", "Afternoon", "Evening"],
          freeSwitchCount: 2,
          subjects: subjectsRaw.map((s) => ({
            name: s.trim(),
            description: "",
          })),
          education: [],
          workExperience: [],
          certifications: [],
          lessonRatings: [],
          firstLessonFeedback: [],
          reviews: teacher.ratings.map((r) => ({
            author: "Student",
            countryFlag: "\u{1F30D}",
            rating: Number(r.rating),
            dateLabel: "Recently",
            lessonsWithTutor: 0,
            comment: r.comment ?? "",
          })),
          deliveryModes: ["Online"],
        };
      });

    return NextResponse.json({ tutors });
  } catch (error) {
    console.error("Tutors list error:", error);
    return NextResponse.json({ error: "Failed to load tutors" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/tutors", handleGET);
