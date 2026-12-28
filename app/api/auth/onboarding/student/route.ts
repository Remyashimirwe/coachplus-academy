import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest, login as setSession } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";
import { serializeAuthUser, userWithProfilesInclude } from "@/app/lib/user-payload";

/**
 * POST /api/auth/onboarding/student
 *
 * Finishes first-login onboarding for a student once they pick the area they
 * want support in. The choice is stored on the existing `Student.program`
 * field (plus optional subjects) and `User.onboardingComplete` flips true so
 * later logins go straight to the student dashboard.
 *
 * Body: { program: string, subjects?: string | string[] }
 */
async function handlePOST(request: Request) {
  try {
    const sessionUser = await getUserFromRequest(request);
    if (!sessionUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const program = typeof body?.program === "string" ? body.program.trim() : "";
    if (!program) {
      return NextResponse.json(
        { error: "Choose an area you want support in." },
        { status: 400 },
      );
    }
    if (program.length > 120) {
      return NextResponse.json(
        { error: "That area name is too long." },
        { status: 400 },
      );
    }

    const rawSubjects = body?.subjects;
    const subjects = Array.isArray(rawSubjects)
      ? rawSubjects.filter((s: unknown) => typeof s === "string").join(", ")
      : typeof rawSubjects === "string"
        ? rawSubjects.trim()
        : "";
    if (subjects.length > 2000) {
      return NextResponse.json(
        { error: "Too many subjects selected." },
        { status: 400 },
      );
    }

    const learningMode =
      typeof body?.learningMode === "string" ? body.learningMode.trim() : "";
    if (learningMode.length > 80) {
      return NextResponse.json(
        { error: "That learning mode is too long." },
        { status: 400 },
      );
    }

    const current = await db.user.findUnique({
      where: { id: Number(sessionUser.id) },
      include: userWithProfilesInclude(),
    });
    if (!current) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (current.role !== "STUDENT") {
      return NextResponse.json(
        { error: "Only student accounts can complete student onboarding." },
        { status: 400 },
      );
    }

    const studentData: {
      program: string;
      subjects?: string;
      learningMode?: string;
    } = { program };
    if (subjects) studentData.subjects = subjects;
    if (learningMode) studentData.learningMode = learningMode;

    const updated = await db.user.update({
      where: { id: current.id },
      data: {
        onboardingComplete: true,
        ...(current.studentProfile
          ? { studentProfile: { update: studentData } }
          : { studentProfile: { create: studentData } }),
      },
      include: userWithProfilesInclude(),
    });

    // Website sign-in uses the session cookie; keep its copy of the user in
    // sync so the proxy stops redirecting to /onboarding immediately.
    const usesBearer = (request.headers.get("authorization") || "")
      .toLowerCase()
      .startsWith("bearer ");
    if (!usesBearer) {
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
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "onboarding_student_failed",
        category: "unexpected_error",
        code: error instanceof Error && "code" in error ? String(error.code) : "unknown",
      }),
    );
    return NextResponse.json(
      { error: "We could not save your choice. Please try again." },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability("POST /api/auth/onboarding/student", handlePOST);
