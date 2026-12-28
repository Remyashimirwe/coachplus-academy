import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/app/lib/db";
import { signToken } from "@/app/lib/auth";
import { serializeAuthUser, userWithProfilesInclude } from "@/app/lib/user-payload";
import { normalizeInviteToken } from "@/app/lib/invite-token";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { withApiObservability } from "@/app/lib/api-observability";

const MIN_PASSWORD_LENGTH = 6;

/**
 * POST /api/auth/invite
 *
 * Mobile counterpart to `/api/accept-invite`: an admin-approved teacher (or
 * invited user) redeems the invite code with a new password and receives a
 * bearer token so they can sign in and edit their profile in the app.
 *
 * Body: { inviteToken, password, email? }
 */
async function handlePOST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const inviteToken = normalizeInviteToken(body?.inviteToken);
    const password = typeof body?.password === "string" ? body.password : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";

    const limited = await enforceRateLimit(
      request,
      rateLimitPolicies(request, "invite-complete", {
        ipLimit: 20,
        accountLimit: 8,
        windowMs: 15 * 60 * 1000,
        account: email || undefined,
      }),
    );
    if (limited) return limited;

    if (!inviteToken || !password) {
      return NextResponse.json(
        { error: "Enter your invite code and choose a password." },
        { status: 400 },
      );
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` },
        { status: 400 },
      );
    }

    const user = await db.user.findUnique({
      where: { inviteToken },
      include: userWithProfilesInclude(),
    });
    if (!user) {
      return NextResponse.json(
        { error: "This invite code is invalid or has already been used." },
        { status: 400 },
      );
    }
    if (!user.inviteTokenExpiresAt || user.inviteTokenExpiresAt < new Date()) {
      return NextResponse.json(
        { error: "This invite code has expired. Ask your administrator to resend it." },
        { status: 400 },
      );
    }
    if (email && email.toLowerCase() !== user.email.toLowerCase()) {
      return NextResponse.json(
        { error: "This invite code does not match that email address." },
        { status: 400 },
      );
    }

    const updated = await db.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(password, 10),
        isFirstLogin: false,
        onboardingComplete: true,
        inviteToken: null,
        inviteTokenExpiresAt: null,
      },
      include: userWithProfilesInclude(),
    });

    const token = await signToken({
      id: updated.id,
      email: updated.email,
      role: updated.role,
      name: updated.name,
      isFirstLogin: updated.isFirstLogin,
      onboardingComplete: updated.onboardingComplete,
    });

    return NextResponse.json({
      message: "Password set successfully",
      token,
      user: serializeAuthUser(updated),
    });
  } catch (error) {
    console.error("Invite completion failed:", error);
    return NextResponse.json(
      { error: "We could not activate your account. Please try again.", code: "INVITE_COMPLETE_FAILED" },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability("POST /api/auth/invite", handlePOST);
