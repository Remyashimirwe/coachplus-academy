import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { signToken } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { serializeAuthUser, userWithProfilesInclude } from "@/app/lib/user-payload";
import { persistEffectiveOnboarding } from "@/app/lib/onboarding";

/**
 * GET /api/auth/oauth/poll?state=...
 *
 * The Flutter app calls this while the user finishes Google/Apple sign-in in
 * the browser. Returns:
 *  - 202 { status: "pending" } while waiting
 *  - 200 { status: "completed", token, user } once the callback stored the user
 *  - 400 { status: "error", error } when the provider/callback failed
 *  - 404/410 when the state is unknown or expired
 */
async function handleGET(request: NextRequest) {
  try {
    const state = request.nextUrl.searchParams.get("state")?.trim() || "";
    if (!state) {
      return NextResponse.json(
        { status: "error", error: "Missing sign-in state." },
        { status: 400 },
      );
    }

    const limited = await enforceRateLimit(
      request,
      rateLimitPolicies(request, "oauth-poll", {
        ipLimit: 240,
        accountLimit: 240,
        windowMs: 5 * 60 * 1000,
      }),
    );
    if (limited) return limited;

    const session = await db.oAuthSession.findUnique({ where: { state } });
    if (!session) {
      return NextResponse.json(
        { status: "error", error: "This sign-in request was not found. Please try again." },
        { status: 404 },
      );
    }
    if (session.expiresAt.getTime() < Date.now()) {
      await db.oAuthSession.delete({ where: { state } }).catch(() => {});
      return NextResponse.json(
        { status: "error", error: "Sign-in timed out. Please try again." },
        { status: 410 },
      );
    }
    if (session.status === "failed") {
      return NextResponse.json(
        { status: "error", error: session.error || "Sign-in failed. Please try again." },
        { status: 400 },
      );
    }
    if (session.status !== "completed" || !session.userId) {
      return NextResponse.json({ status: "pending" }, { status: 202 });
    }

    const foundUser = await db.user.findUnique({
      where: { id: session.userId },
      include: userWithProfilesInclude(),
    });
    if (!foundUser) {
      return NextResponse.json(
        { status: "error", error: "The account for this sign-in could not be found." },
        { status: 404 },
      );
    }
    const user = await persistEffectiveOnboarding(foundUser);

    const token = await signToken({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      isFirstLogin: user.isFirstLogin,
      onboardingComplete: user.onboardingComplete,
    });

    // One-shot: the app only needs to collect the token once, and deleting the
    // session prevents a leaked state value from being polled again.
    await db.oAuthSession.delete({ where: { state } }).catch(() => {});

    return NextResponse.json({
      status: "completed",
      token,
      user: serializeAuthUser(user),
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "oauth_poll_failed",
        category: "unexpected_error",
        code: error instanceof Error && "code" in error ? String(error.code) : "unknown",
      }),
    );
    return NextResponse.json(
      { status: "error", error: "We could not finish sign-in. Please try again." },
      { status: 500 },
    );
  }
}

export const GET = handleGET;
