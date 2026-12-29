import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import {
  buildProviderAuthorizeUrl,
  createOAuthState,
  getAppBaseUrl,
  isOAuthProvider,
  isOAuthProviderConfigured,
  oauthRedirectUri,
} from "@/app/lib/oauth";

/**
 * GET /api/auth/oauth/[provider]
 *
 * Website entry point for Google/Facebook/Apple sign-in. Creates an OAuth session in
 * "web" mode so the callback can set the httpOnly session cookie and redirect
 * back to the site instead of returning the app-polling HTML page.
 */
async function handleGET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider } = await context.params;
  if (!isOAuthProvider(provider)) {
    return NextResponse.redirect(
      new URL("/login?oauth_error=unsupported", getAppBaseUrl(request)),
    );
  }

  if (!isOAuthProviderConfigured(provider)) {
    return NextResponse.redirect(
      new URL(
        `/login?oauth_error=${provider}_not_configured`,
        getAppBaseUrl(request),
      ),
    );
  }

  const nextParam = request.nextUrl.searchParams.get("next");
  // Only allow internal paths to avoid an open redirect after sign-in.
  const next =
    nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? nextParam
      : null;

  const state = createOAuthState();
  await db.oAuthSession.create({
    data: {
      state,
      provider,
      mode: "web",
      next,
      status: "pending",
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  const authUrl = buildProviderAuthorizeUrl(
    provider,
    state,
    oauthRedirectUri(provider, request),
  );
  return NextResponse.redirect(authUrl);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  return handleGET(request, context);
}
