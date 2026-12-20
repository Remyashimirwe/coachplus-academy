import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest, login as setSession } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";
import { serializeAuthUser, userWithProfilesInclude } from "@/app/lib/user-payload";

/**
 * POST /api/auth/onboarding/teacher
 *
 * Records that the person chose the Teacher path during first-login
 * onboarding. It deliberately does **not** promote the account to TEACHER or
 * create a teacher profile: teaching on CoachPlus requires the reviewed
 * application flow (`/become-a-teacher` / `BecomeTeacherScreen`). The account
 * stays a student until an admin approves the application, but onboarding is
 * marked complete so the person is not trapped on the chooser on every login.
 */
async function handlePOST(request: Request) {
  try {
    const sessionUser = await getUserFromRequest(request);
    if (!sessionUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const current = await db.user.findUnique({
      where: { id: Number(sessionUser.id) },
      include: userWithProfilesInclude(),
    });
    if (!current) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const updated =
      current.onboardingComplete === true
        ? current
        : await db.user.update({
            where: { id: current.id },
            data: { onboardingComplete: true },
            include: userWithProfilesInclude(),
          });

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
        event: "onboarding_teacher_failed",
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

export const POST = withApiObservability("POST /api/auth/onboarding/teacher", handlePOST);
