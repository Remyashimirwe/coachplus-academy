import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { withApiObservability } from "@/app/lib/api-observability";
import { getWalletCurrency } from "@/app/lib/wallet-money";

/**
 * GET /api/tutors
 *
 * Public tutor directory used by the Flutter app's marketplace.
 *
 * Returns only teachers whose TeacherApplication is approved AND who have a
 * TutorProfile. Pending/rejected applications are never exposed.
 *
 * Query params:
 *  - search:    search by name, subject, specialty, or bio (case-insensitive)
 *  - subject:   filter by subject/specialty name (case-insensitive contains)
 *  - minPrice:  minimum price per lesson (minor units)
 *  - maxPrice:  maximum price per lesson (minor units)
 *  - minRating: minimum rating (1-5)
 *  - deliveryMode: filter by delivery mode ("Online" | "Home coaching" | "Physical class")
 *  - limit:     max number of results (default 20, max 50)
 *  - offset:    pagination offset (default 0)
 */
async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const subject = searchParams.get("subject")?.trim();
    const minPriceRaw = searchParams.get("minPrice");
    const maxPriceRaw = searchParams.get("maxPrice");
    const minRatingRaw = searchParams.get("minRating");
    const deliveryMode = searchParams.get("deliveryMode")?.trim();
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") ?? "20", 10) || 20, 1),
      50,
    );
    const offset = Math.max(Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0, 0);

    // Only teachers whose application is approved match by email.
    const approvedApplications = await prisma.teacherApplication.findMany({
      where: { status: "approved" },
      select: { email: true },
    });

    if (approvedApplications.length === 0) {
      return NextResponse.json({ tutors: [], total: 0 });
    }

    const approvedEmails = approvedApplications.map((a) => a.email);

    // Build where clause for approved teachers with profiles.
    const where: Record<string, unknown> = {
      isFired: false,
      user: { email: { in: approvedEmails } },
      tutorProfile: {},
    } as Record<string, unknown>;

    // Price range filter on TutorProfile (BigInt fields accept strings).
    if (minPriceRaw) {
      (where.tutorProfile as Record<string, unknown>).pricePerLesson = {
        gte: minPriceRaw,
      };
    }
    if (maxPriceRaw) {
      const existing = (where.tutorProfile as Record<string, unknown>).pricePerLesson as
        | Record<string, unknown>
        | undefined;
      (where.tutorProfile as Record<string, unknown>).pricePerLesson = {
        ...existing,
        lte: maxPriceRaw,
      };
    }

    // Minimum rating filter.
    if (minRatingRaw) {
      (where.tutorProfile as Record<string, unknown>).rating = {
        gte: minRatingRaw,
      };
    }

    // Delivery mode filter (comma-separated string contains the mode).
    if (deliveryMode) {
      (where.tutorProfile as Record<string, unknown>).deliveryModes = {
        contains: deliveryMode,
        mode: "insensitive",
      };
    }

    // Search across name, subjects, specialties, bio.
    const orConditions: Record<string, unknown>[] = [];
    if (search) {
      orConditions.push(
        { user: { name: { contains: search, mode: "insensitive" } } },
        { subjects: { contains: search, mode: "insensitive" } },
        { tutorProfile: { bio: { contains: search, mode: "insensitive" } } },
        { tutorProfile: { headline: { contains: search, mode: "insensitive" } } },
        {
          tutorProfile: {
            specialties: { some: { name: { contains: search, mode: "insensitive" } } },
          },
        },
      );
    }

    // Subject filter on teacher.subjects or TutorProfile specialties.
    if (subject) {
      orConditions.push(
        { subjects: { contains: subject, mode: "insensitive" } },
        {
          tutorProfile: {
            specialties: { some: { name: { contains: subject, mode: "insensitive" } } },
          },
        },
      );
    }

    if (orConditions.length > 0) {
      where.OR = orConditions;
    }

    const [teachers, total] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      prisma.teacher.findMany({ where: where as any, include: {
          user: { select: { id: true, name: true, email: true, image: true } },
          tutorProfile: {
            include: {
              languages: true,
              educations: true,
              specialties: true,
              reviews: {
                orderBy: { createdAt: "desc" },
                take: 10,
              },
            },
          },
          ratings: {
            select: { rating: true, comment: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 5,
          },
        },
        orderBy: { tutorProfile: { rating: "desc" } },
        take: limit,
        skip: offset,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      prisma.teacher.count({ where: where as any }),
    ]);

    const tutors = teachers.map((teacher) => {
      const profile = teacher.tutorProfile;
      if (!profile) {
        return null;
      }
      const subjectsRaw = teacher.subjects.split(",").filter(Boolean);
      const allSpecialties = [
        ...subjectsRaw.map((s) => s.trim()),
        ...profile.specialties.map((s) => s.name),
      ];

      return {
        id: teacher.id.toString(),
        userId: teacher.user.id,
        isApproved: true,
        name: teacher.user.name ?? "Teacher",
        headline: profile.headline || subjectsRaw.join(", ") || "Tutor",
        subheadline: `${profile.country ?? "Rwanda"} · ${profile.deliveryModes.split(",")[0]?.trim() || "available"}`,
        bio: profile.bio || `Experienced tutor dedicated to helping students reach their goals.`,
        country: profile.country ?? "Rwanda",
        countryFlag: profile.countryFlag ?? "🌍",
        photoUrl: teacher.user.image ?? null,
        introVideoUrl: profile.introVideoUrl ?? null,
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
        isSuperTutor: profile.isSuperTutor,
        isProfessionalTutor: profile.isProfessionalTutor,
        availableDays: teacher.availableDays.split(",").filter(Boolean),
        availableSlots: ["Morning", "Afternoon", "Evening"],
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
      };
    }).filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({ tutors, total, limit, offset });
  } catch (error) {
    console.error("Tutors list error:", error);
    return NextResponse.json({ error: "Failed to load tutors" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/tutors", handleGET);
