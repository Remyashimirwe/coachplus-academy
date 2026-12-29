import { NextRequest, NextResponse } from "next/server";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { db } from "@/app/lib/db";
import { login as setSession } from "@/app/lib/auth";
import {
  exchangeCodeForProfile,
  findOrCreateOAuthUser,
  getAppBaseUrl,
  isOAuthProvider,
  oauthRedirectUri,
  type OAuthProvider,
} from "@/app/lib/oauth";
import { persistEffectiveOnboarding } from "@/app/lib/onboarding";

export const maxDuration = 30;

const APP_SCHEME = "coachplus";
const ANDROID_PACKAGE = "com.remyashimirwe.wecoach";

function appReturnUrls(status: "success" | "error") {
  const schemeUrl = `${APP_SCHEME}://oauth?status=${status}`;
  const androidIntentUrl =
    `intent://oauth?status=${status}#Intent;scheme=${APP_SCHEME};` +
    `package=${ANDROID_PACKAGE};end`;
  return { schemeUrl, androidIntentUrl };
}

function htmlPage(
  title: string,
  message: string,
  options?: { appReturn?: boolean; status?: "success" | "error" },
) {
  const safeTitle = title.replace(/[<>&]/g, "");
  const safeMessage = message.replace(/[<>&]/g, (c) =>
    c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&amp;",
  );
  const appReturn = options?.appReturn === true;
  const status = options?.status ?? "success";
  const { schemeUrl, androidIntentUrl } = appReturnUrls(status);
  const appButton = appReturn
    ? `<a id="return-app" class="btn" href="${schemeUrl}">Return to CoachPlus app</a>`
    : "";
  const appScript = appReturn
    ? `<script>
    (function () {
      var isAndroid = /Android/i.test(navigator.userAgent || "");
      var schemeUrl = ${JSON.stringify(schemeUrl)};
      var target = isAndroid ? ${JSON.stringify(androidIntentUrl)} : schemeUrl;
      var button = document.getElementById("return-app");
      if (button) button.href = schemeUrl;
      // Bring the CoachPlus app straight back to the foreground. The app is
      // already polling for completion and finishes sign-in on resume.
      setTimeout(function () {
        try { window.location.href = target; } catch (_) {}
      }, 350);
    })();
  </script>`
    : `<script>
    // Web sign-in already redirected back to the site; nothing else to do.
  </script>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>
  body { margin:0; min-height:100vh; display:grid; place-items:center; font-family:system-ui,-apple-system,Segoe UI,sans-serif; background:linear-gradient(135deg,#fffaf7,#fff0f4 55%,#f5f3ff); color:#0f172a; padding:24px; }
  .card { max-width:380px; text-align:center; background:#fff; border:1px solid #e2e8f0; border-radius:24px; padding:32px 26px; box-shadow:0 20px 50px rgba(15,23,42,.12); }
  .mark { width:56px; height:56px; margin:0 auto 18px; border-radius:18px; background:linear-gradient(135deg,#e91e63,#8b5cf6); color:#fff; display:grid; place-items:center; font-weight:800; font-size:22px; }
  h1 { font-size:20px; margin:0 0 8px; }
  p { margin:0; color:#64748b; line-height:1.5; font-size:14px; }
  .btn { display:inline-block; margin-top:20px; padding:12px 20px; border-radius:12px; background:linear-gradient(135deg,#e91e63,#8b5cf6); color:#fff; font-weight:700; font-size:14px; text-decoration:none; }
</style>
</head>
<body>
  <main class="card">
    <div class="mark">C+</div>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    ${appButton}
  </main>
  ${appScript}
</body>
</html>`;
}

async function readCallbackParams(request: NextRequest) {
  const url = new URL(request.url);
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value;
  });

  if (request.method === "POST") {
    try {
      const form = await request.formData();
      form.forEach((value, key) => {
        if (typeof value === "string") params[key] = value;
      });
    } catch {
      // Already parsed query params; Apple posts form data only when it has a
      // form body to send.
    }
  }
  return params;
}

async function handleCallback(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await context.params;

  if (!isOAuthProvider(rawProvider)) {
    return new NextResponse(htmlPage("Sign-in failed", "Unsupported sign-in provider."), {
      status: 400,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }
  const provider: OAuthProvider = rawProvider;

  const params = await readCallbackParams(request);
  const state = params.state || "";
  const code = params.code || "";

  const finishError = async (message: string, sessionMode?: string) => {
    if (state) {
      await db.oAuthSession
        .updateMany({
          where: { state, status: "pending" },
          data: { status: "failed", error: message },
        })
        .catch(() => {});
    }
    if (sessionMode === "web") {
      return NextResponse.redirect(
        new URL(
          `/login?oauth_error=${encodeURIComponent("sign_in_failed")}`,
          getAppBaseUrl(request),
        ),
      );
    }
    return new NextResponse(
      htmlPage("Sign-in failed", message, {
        appReturn: sessionMode === "app",
        status: "error",
      }),
      {
        status: 400,
        headers: { "Content-Type": "text/html; charset=utf-8" },
      },
    );
  };

  if (!state) {
    return finishError("The sign-in response was missing its state token.");
  }

  const session = await db.oAuthSession.findUnique({ where: { state } });
  if (!session || session.provider !== provider) {
    return finishError("This sign-in session is invalid. Please start again.");
  }
  if (session.status !== "pending") {
    return finishError("This sign-in session has already been used. Please start again.", session.mode);
  }
  if (session.expiresAt.getTime() < Date.now()) {
    await db.oAuthSession
      .update({ where: { state }, data: { status: "failed", error: "Sign-in session expired." } })
      .catch(() => {});
    return finishError("This sign-in session expired. Please start again.", session.mode);
  }

  if (params.error) {
    return finishError(
      params.error_description || params.error || "The provider cancelled sign-in.",
      session.mode,
    );
  }
  if (!code) {
    return finishError("The provider did not send an authorization code.", session.mode);
  }

  try {
    const redirectUri = oauthRedirectUri(provider, request);
    // Apple only sends the user's name on the first callback, as a JSON string
    // in the `user` form field; later sign-ins rely on the stored profile.
    let appleFallbackName: string | undefined;
    if (provider === "apple" && params.user) {
      try {
        const parsed = JSON.parse(params.user) as { name?: { firstName?: string; lastName?: string } };
        appleFallbackName = [parsed.name?.firstName, parsed.name?.lastName]
          .filter(Boolean)
          .join(" ")
          .trim();
      } catch {
        // Ignore malformed optional name payload.
      }
    }

    const profile = await exchangeCodeForProfile(
      provider,
      code,
      redirectUri,
      appleFallbackName,
    );
    const user = await persistEffectiveOnboarding(
      await findOrCreateOAuthUser(profile),
    );

    await db.oAuthSession.update({
      where: { state },
      data: { status: "completed", userId: user.id, error: null },
    });

    if (session.mode === "web") {
      await setSession({
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        isFirstLogin: user.isFirstLogin,
        onboardingComplete: user.onboardingComplete,
      });

      const destination = roleDestination(user.role, user.onboardingComplete);
      const next =
        session.next &&
        session.next.startsWith("/") &&
        !session.next.startsWith("//") &&
        !session.next.startsWith("/onboarding") &&
        user.onboardingComplete
          ? session.next
          : destination;
      return NextResponse.redirect(new URL(next, getAppBaseUrl(request)));
    }

    return new NextResponse(
      htmlPage(
        "You're signed in",
        "Taking you back to the CoachPlus app automatically...",
        { appReturn: true, status: "success" },
      ),
      { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "oauth_callback_failed",
        provider,
        category: "provider_exchange_error",
      }),
    );
    const code =
      error instanceof Error && "code" in error
        ? String((error as Error & { code?: unknown }).code ?? "")
        : "";
    const message =
      code === "ERR_JWT_CLAIM_VALIDATION_FAILED" || code === "ERR_JWS_SIGNATURE_VERIFICATION_FAILED"
        ? "We could not verify the sign-in response from the provider. Please try again."
        : "We could not complete sign-in with the provider. Please try again.";
    return finishError(message, session.mode);
  }
}

function roleDestination(role: string, onboardingComplete: boolean) {
  if (!onboardingComplete) return "/onboarding";
  if (isAdminRole(role)) return "/admin";
  if (role === "TEACHER") return "/teacher";
  return "/student";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  return handleCallback(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ provider: string }> },
) {
  return handleCallback(request, context);
}
