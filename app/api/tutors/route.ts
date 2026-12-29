import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db";
import { withApiObservability } from "@/app/lib/api-observability";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import {
  availableSlotsFromHours,
  matchesTimeSlots,
  parseCsvList,
} from "@/app/lib/tutor-filters";
import { resolveCountryFlag } from "@/app/lib/country-flag";
import { getTutorThumbnailMap } from "@/app/lib/tutor-thumbnails";
import { deriveVideoThumbnailUrl } from "@/app/lib/video-thumbnail";

/**
 * GET /api/tutors
 *
 * Public tutor directory used by the Flutter app's marketplace.
 *
 * Returns only teachers whose TeacherApplication is approved AND who have a
 * TutorProfile. Pending/rejected applications are never exposed.
 *
 * Query params:
 *  - search:      search by name, subject, specialty, or bio (case-insensitive)
 *  - program:     filter by program title (matches tutor subjects/headline/bio/specialties)
 *  - subject:     filter by subject/specialty name (case-insensitive contains)
 *  - topic:       filter by topic name (matches tutor subjects/headline/bio/specialties)
 *  - language:    filter by spoken language name
 *  - country:     filter by country of origin
 *  - minPrice:    minimum price per lesson (minor units)
 *  - maxPrice:    maximum price per lesson (minor units)
 *  - minRating:   minimum rating (1-5)
 *  - minExperience: minimum years of teaching experience
 *  - deliveryMode: single delivery mode to include
 *  - deliveryModes: comma-separated delivery modes (matches any)
 *  - superTutor=true / professionalTutor=true: tutor type filters
 *  - days:        comma-separated weekdays the tutor must be available on
 *  - timeSlots:   comma-separated Morning/Afternoon/Evening slots (matches any)
 *  - limit:       max number of results (default 20, max 50)
 *  - offset:      pagination offset (default 0)
 */
async function handleGET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim();
    const program = searchParams.get("program")?.trim();
    const subject = searchParams.get("subject")?.trim();
    const topic = searchParams.get("topic")?.trim();
    const language = searchParams.get("language")?.trim();
    const country = searchParams.get("country")?.trim();
    const minPriceRaw = searchParams.get("minPrice");
    const maxPriceRaw = searchParams.get("maxPrice");
    const minRatingRaw = searchParams.get("minRating");
    const minExperienceRaw = searchParams.get("minExperience");
    const deliveryMode = searchParams.get("deliveryMode")?.trim();
    const deliveryModes = parseCsvList(searchParams.get("deliveryModes"));
    const days = parseCsvList(searchParams.get("days"));
    const timeSlots = parseCsvList(searchParams.get("timeSlots"));
    const superTutor = searchParams.get("superTutor") === "true";
    const professionalTutor =
      searchParams.get("professionalTutor") === "true";
    const minRating = minRatingRaw ? Number.parseFloat(minRatingRaw) : NaN;
    const minExperience = minExperienceRaw
      ? Number.parseInt(minExperienceRaw, 10)
      : NaN;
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
      return NextResponse.json({
        tutors: [],
        total: 0,
        limit,
        offset,
        hasMore: false,
      });
    }

    const approvedEmails = approvedApplications.map((a) => a.email);

    // Build where clause for approved teachers with profiles.
    const where: Record<string, unknown> = {
      isFired: false,
      user: { email: { in: approvedEmails } },
      tutorProfile: {},
    } as Record<string, unknown>;
    const tutorProfile = where.tutorProfile as Record<string, unknown>;

    // Price range filter on TutorProfile (BigInt fields accept strings).
    if (minPriceRaw) {
      tutorProfile.pricePerLesson = { gte: minPriceRaw };
    }
    if (maxPriceRaw) {
      const existing = tutorProfile.pricePerLesson as
        | Record<string, unknown>
        | undefined;
      tutorProfile.pricePerLesson = { ...existing, lte: maxPriceRaw };
    }

    // Minimum rating filter.
    if (Number.isFinite(minRating) && minRating > 0) {
      tutorProfile.rating = { gte: Math.min(minRating, 5) };
    }

    // Minimum experience in years.
    if (Number.isFinite(minExperience) && minExperience > 0) {
      tutorProfile.experienceYears = { gte: minExperience };
    }

    if (language) {
      tutorProfile.languages = {
        some: { name: { contains: language, mode: "insensitive" } },
      };
    }
    if (country) {
      tutorProfile.country = { contains: country, mode: "insensitive" };
    }
    if (superTutor) tutorProfile.isSuperTutor = true;
    if (professionalTutor) tutorProfile.isProfessionalTutor = true;

    // Delivery mode filter (comma-separated string contains the mode).
    if (deliveryMode) {
      tutorProfile.deliveryModes = {
        contains: deliveryMode,
        mode: "insensitive",
      };
    }

    const tutorTextConditions = (term: string, includeName = false) => {
      const variants = new Set<string>([term]);
      if (/mathematics/i.test(term)) {
        variants.add(term.replace(/mathematics/gi, (match) =>
          match[0] === "M" ? "Math" : "math",
        ));
      } else if (/\bmath\b/i.test(term)) {
        variants.add(term.replace(/\bmath\b/gi, (match) =>
          match[0] === "M" ? "Mathematics" : "mathematics",
        ));
      }
      const conditions: Record<string, unknown>[] = [];
      for (const variant of variants) {
        if (includeName) {
          conditions.push({
            user: { name: { contains: variant, mode: "insensitive" } },
          });
        }
        conditions.push(
          { subjects: { contains: variant, mode: "insensitive" } },
          { tutorProfile: { bio: { contains: variant, mode: "insensitive" } } },
          { tutorProfile: { headline: { contains: variant, mode: "insensitive" } } },
          {
            tutorProfile: {
              specialties: {
                some: { name: { contains: variant, mode: "insensitive" } },
              },
            },
          },
        );
      }
      return conditions;
    };

    const andConditions: Record<string, unknown>[] = [];
    if (deliveryModes.length > 0) {
      andConditions.push({
        OR: deliveryModes.map((mode) => ({
          tutorProfile: {
            deliveryModes: { contains: mode, mode: "insensitive" },
          },
        })),
      });
    }
    for (const day of days) {
      andConditions.push({
        availableDays: { contains: day, mode: "insensitive" },
      });
    }
    if (program) {
      andConditions.push({ OR: tutorTextConditions(program) });
    }
    if (subject) {
      andConditions.push({ OR: tutorTextConditions(subject) });
    }
    if (topic) {
      andConditions.push({ OR: tutorTextConditions(topic) });
    }
    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    // Free-text search across name, subjects, specialties and bio.
    if (search) {
      where.OR = tutorTextConditions(search, true);
    }

    const includeShape = {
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
      availabilities: {
        where: { isActive: true },
        select: { dayOfWeek: true, startTime: true, endTime: true },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      },
      availabilityExceptions: {
        where: { isBlocked: true },
        select: { date: true },
      },
    } satisfies Prisma.TeacherInclude;
    type TeacherWithProfile = Prisma.TeacherGetPayload<{
      include: typeof includeShape;
    }>;

    let teachers: TeacherWithProfile[];
    let total: number;
    if (timeSlots.length === 0) {
      [teachers, total] = await Promise.all([
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        prisma.teacher.findMany({ where: where as any, include: includeShape,
          orderBy: { tutorProfile: { rating: "desc" } },
          take: limit,
          skip: offset,
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        prisma.teacher.count({ where: where as any }),
      ]);
    } else {
      // Time-of-day availability is derived from the teacher's free-text
      // hours, so apply it before paginating to keep `total` consistent.
      const candidates = await prisma.teacher.findMany({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        where: where as any,
        include: includeShape,
        orderBy: { tutorProfile: { rating: "desc" } },
      });
      const matching = candidates.filter((teacher) =>
        matchesTimeSlots(teacher.availableHours, timeSlots),
      );
      total = matching.length;
      teachers = matching.slice(offset, offset + limit);
    }

    const thumbnailMap = await getTutorThumbnailMap(teachers.map((teacher) => teacher.id));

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
        countryFlag: resolveCountryFlag(profile.country, profile.countryFlag),
        photoUrl: teacher.user.image ?? null,
        introVideoUrl: profile.introVideoUrl ?? null,
        introVideoThumbnail:
          thumbnailMap.get(teacher.id) ||
          deriveVideoThumbnailUrl(profile.introVideoUrl),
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
      };
    }).filter((t): t is NonNullable<typeof t> => t !== null);

    return NextResponse.json({
      tutors,
      total,
      limit,
      offset,
      hasMore: offset + tutors.length < total,
    });
  } catch (error) {
    console.error("Tutors list error:", error);
    return NextResponse.json({ error: "Failed to load tutors" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/tutors", handleGET);
