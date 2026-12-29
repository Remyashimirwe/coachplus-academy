import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { signToken } from "@/app/lib/auth";
import { consumeVerificationCode, checkVerificationCode, isVerificationPurpose } from "@/app/lib/verification";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { withApiObservability } from "@/app/lib/api-observability";
import { isTeacherProfileComplete } from "@/app/lib/teacher-profile";
import { persistEffectiveOnboarding } from "@/app/lib/onboarding";

/**
 * POST /api/auth/verify
 *
 * Confirms the 6-digit code that was emailed to the user, marks the account
 * as verified, and returns a bearer token so the app can sign in immediately.
 *
 * Body: { email, code, type: "login" | "register" | "password_reset" }
 *
 * Account enumeration is not a concern here: the caller has already proven
 * knowledge of the password during `/auth/login` before this screen appears.
 * Responses always use an `error` key, which is what the Flutter client reads.
 *
 * The code check itself lives in `consumeVerificationCode` so this route and
 * the website's `/auth/verify-session` enforce identical rules.
 */
async function handlePOST(request: Request) {
  try {
    const { email, code, type } = await request.json();

    const limited = await enforceRateLimit(request, rateLimitPolicies(request, "otp-verify-mobile", {
      ipLimit: 12, accountLimit: 6, windowMs: 15 * 60 * 1000,
      account: typeof email === "string" ? email : undefined,
    }));
    if (limited) return limited;

    if (!email || !code || !isVerificationPurpose(type)) {
      return NextResponse.json(
        { error: "Email, code and a valid type are required." },
        { status: 400 },
      );
    }

    const foundUser = await db.user.findUnique({
      where: { email: String(email).trim() },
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
      return NextResponse.json(
        { error: "That code is invalid or has expired. Tap Resend code to get a new one." },
        { status: 400 },
      );
    }
    const user = await persistEffectiveOnboarding(foundUser);

    // `password_reset` is the one purpose whose code is deliberately checked
    // twice: once here, so the client can advance to its "choose a new
    // password" screen, and once more in `/auth/reset-password`, which is what
    // actually consumes it and changes the password. Consuming it here would
    // make that second call fail with "that code has expired". Every other
    // purpose is single-use straight from this endpoint.
    const outcome =
      type === "password_reset"
        ? await checkVerificationCode(user, String(code).trim(), type)
        : await consumeVerificationCode(user, String(code).trim(), type);
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.error }, { status: 400 });
    }

    return NextResponse.json(await issueToken(user));
  } catch (error) {
    console.error(JSON.stringify({ event: "otp_verify_mobile_failed", category: "unexpected_error", code: error instanceof Error && "code" in error ? String(error.code) : "unknown" }));
    return NextResponse.json(
      { error: "We could not verify that code. Please try again.", code: "OTP_VERIFY_FAILED" },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability("POST /api/auth/verify", handlePOST);

/** Mirrors the user payload returned by POST /api/auth/login. */
async function issueToken(user: {
  id: number;
  email: string;
  name: string;
  role: string;
  image?: string | null;
  isFirstLogin: boolean;
  onboardingComplete: boolean;
  teacherProfile?: {
    id: number;
    tutorProfile?: { bio?: string | null; introVideoUrl?: string | null } | null;
  } | null;
  studentProfile?: {
    id: number;
    program?: string | null;
    subjects?: string | null;
    learningMode?: string | null;
  } | null;
}) {
  const token = await signToken({
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    isFirstLogin: user.isFirstLogin,
    onboardingComplete: user.onboardingComplete,
  });

  return {
    token,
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
  };
}
