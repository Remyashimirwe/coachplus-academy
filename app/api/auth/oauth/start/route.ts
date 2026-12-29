import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { withApiObservability } from "@/app/lib/api-observability";
import {
  buildProviderAuthorizeUrl,
  createOAuthState,
  isOAuthProvider,
  isOAuthProviderConfigured,
  oauthRedirectUri,
} from "@/app/lib/oauth";

/**
 * POST /api/auth/oauth/start
 *
 * Begins a Google/Apple sign-in from the mobile app. The app opens `authUrl`
 * in the system browser and polls `/api/auth/oauth/poll?state=...` until the
 * callback completes the session. No provider credentials are ever shipped in
 * the app: the authorization code is exchanged server-side.
 */
async function handlePOST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const provider = body?.provider;

    if (!isOAuthProvider(provider)) {
      return NextResponse.json(
        { error: "Unsupported sign-in provider." },
        { status: 400 },
      );
    }

    const limited = await enforceRateLimit(
      request,
      rateLimitPolicies(request, "oauth-start", {
        ipLimit: 40,
        accountLimit: 40,
        windowMs: 15 * 60 * 1000,
      }),
    );
    if (limited) return limited;

    if (!isOAuthProviderConfigured(provider)) {
      const label =
        provider === "google"
          ? "Google"
          : provider === "facebook"
            ? "Facebook"
            : "Apple";
      return NextResponse.json(
        { error: `${label} sign-in is not configured on the server yet.` },
        { status: 503 },
      );
    }

    const state = createOAuthState();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await db.oAuthSession.create({
      data: { state, provider, mode: "app", status: "pending", expiresAt },
    });

    const authUrl = buildProviderAuthorizeUrl(
      provider,
      state,
      oauthRedirectUri(provider, request),
    );

    return NextResponse.json({ state, authUrl });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "oauth_start_failed",
        category: "unexpected_error",
        code: error instanceof Error && "code" in error ? String(error.code) : "unknown",
      }),
    );
    return NextResponse.json(
      { error: "We could not start sign-in. Please try again." },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability("POST /api/auth/oauth/start", handlePOST);
