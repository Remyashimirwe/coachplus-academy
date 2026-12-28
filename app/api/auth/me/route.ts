import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { isTeacherProfileComplete } from "@/app/lib/teacher-profile";

/**
 * GET /api/auth/me
 *
 * Validates the bearer token the mobile app is holding and returns the current
 * user. The app calls this on startup to confirm a restored session is still
 * real, instead of silently trusting whatever was cached on the device.
 *
 *  - 200 + user  → the token is valid, refresh the cached profile
 *  - 401         → the token was rejected (expired/tampered), the app drops
 *                  the local session and returns to the login screen
 */
async function handleGET(request: Request) {
  try {
    const sessionUser = await getUserFromRequest(request);
    if (!sessionUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: sessionUser.id },
      include: {
        teacherProfile: {
          include: {
            tutorProfile: { select: { bio: true, introVideoUrl: true } },
          },
        },
        studentProfile: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        image: user.image ?? null,
        isFirstLogin: user.isFirstLogin,
        onboardingComplete: user.onboardingComplete,
        profileId: user.teacherProfile?.id ?? user.studentProfile?.id,
        teacherId: user.teacherProfile?.id ?? null,
        studentId: user.studentProfile?.id ?? null,
        program: user.studentProfile?.program ?? "",
        subjects: user.studentProfile?.subjects ?? "",
        teacherProfileComplete:
          user.role === "TEACHER"
            ? isTeacherProfileComplete(user.teacherProfile?.tutorProfile)
            : true,
      },
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

export const GET = withApiObservability("GET /api/auth/me", handleGET);
