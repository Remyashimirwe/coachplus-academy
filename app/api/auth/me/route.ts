import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest, login as setSession } from "@/app/lib/auth";
import { isTeacherProfileComplete } from "@/app/lib/teacher-profile";
import { serializeAuthUser, userWithProfilesInclude } from "@/app/lib/user-payload";
import { persistEffectiveOnboarding } from "@/app/lib/onboarding";
import { z } from "zod";

function isBearerRequest(request: Request) {
  return (request.headers.get("authorization") || "").toLowerCase().startsWith("bearer ");
}

const updateProfileSchema = z.object({
  learningMode: z.string().trim().min(1).max(80).optional(),
  program: z.string().trim().max(120).optional(),
  subjects: z.union([z.string(), z.array(z.string())]).optional(),
  preferredDays: z.string().trim().max(200).optional(),
  preferredTime: z.string().trim().max(1000).optional(),
});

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

    const foundUser = await db.user.findUnique({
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

    if (!foundUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const wasIncomplete = foundUser.onboardingComplete === false;
    const user = await persistEffectiveOnboarding(foundUser);
    if (wasIncomplete && user.onboardingComplete && !isBearerRequest(request)) {
      // Keep the website session cookie in sync so the proxy stops sending
      // already-onboarded users back to /onboarding.
      await setSession({
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        isFirstLogin: user.isFirstLogin,
        onboardingComplete: user.onboardingComplete,
      });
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
        learningMode: user.studentProfile?.learningMode ?? "",
        teacherProfileComplete:
          user.role === "TEACHER"
            ? isTeacherProfileComplete(user.teacherProfile?.tutorProfile)
            : true,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/auth/me
 *
 * Persists student onboarding/profile preferences (learning mode, support
 * area, subjects, preferred schedule) on the backend so they survive
 * reinstalls and are available to the web dashboard/admin.
 */
async function handlePATCH(request: Request) {
  try {
    const sessionUser = await getUserFromRequest(request);
    if (!sessionUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile update.", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const current = await db.user.findUnique({
      where: { id: sessionUser.id },
      include: userWithProfilesInclude(),
    });
    if (!current) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (current.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only student accounts can update these preferences." },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const studentUpdate: Record<string, string> = {};
    if (data.learningMode !== undefined) studentUpdate.learningMode = data.learningMode;
    if (data.program !== undefined) studentUpdate.program = data.program;
    if (data.subjects !== undefined) {
      studentUpdate.subjects = Array.isArray(data.subjects)
        ? data.subjects
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean)
            .join(", ")
        : data.subjects.trim();
    }
    if (data.preferredDays !== undefined) studentUpdate.preferredDays = data.preferredDays;
    if (data.preferredTime !== undefined) studentUpdate.preferredTime = data.preferredTime;

    if (Object.keys(studentUpdate).length === 0) {
      return NextResponse.json({ error: "No changes provided." }, { status: 400 });
    }

    const updated = await db.user.update({
      where: { id: current.id },
      data: {
        // Saving learning mode / program / subjects is completing onboarding;
        // later sign-ins on either app or website go straight to the dashboard.
        onboardingComplete: true,
        studentProfile: current.studentProfile
          ? { update: studentUpdate }
          : { create: studentUpdate },
      },
      include: userWithProfilesInclude(),
    });

    if (!isBearerRequest(request)) {
      await setSession({
        id: updated.id,
        email: updated.email,
        role: updated.role,
        name: updated.name,
        isFirstLogin: updated.isFirstLogin,
        onboardingComplete: updated.onboardingComplete,
      });
    }

    return NextResponse.json({ user: serializeAuthUser(updated) });
  } catch {
    return NextResponse.json(
      { error: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

export const GET = withApiObservability("GET /api/auth/me", handleGET);
export const PATCH = withApiObservability("PATCH /api/auth/me", handlePATCH);
