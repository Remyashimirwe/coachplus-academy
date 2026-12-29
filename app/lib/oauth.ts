import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, importPKCS8, jwtVerify, SignJWT } from "jose";
import { db } from "./db";
import { serializeAuthUser, userWithProfilesInclude } from "./user-payload";

export type OAuthProvider = "google" | "apple" | "facebook";

export function isOAuthProvider(value: unknown): value is OAuthProvider {
  return value === "google" || value === "apple" || value === "facebook";
}

export class OAuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OAuthConfigError";
  }
}

function firstHeaderValue(value: string | null): string {
  return (value || "").split(",")[0]?.trim() || "";
}

function hostnameOf(host: string): string {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return host.toLowerCase();
  }
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

function isBindHost(host: string): boolean {
  const h = hostnameOf(host);
  return h === "0.0.0.0" || h === "::" || h === "::ffff:0.0.0.0";
}

const FALLBACK_PUBLIC_ORIGIN = "https://coachplusacademy.com";

/** Base URL used for OAuth callback URLs and post-sign-in redirects. */
export function getAppBaseUrl(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = firstHeaderValue(request.headers.get("x-forwarded-host"));
  const hostHeader = firstHeaderValue(request.headers.get("host"));
  const requestHost = forwardedHost || hostHeader || url.host;
  const forwardedProto = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  const requestProto = forwardedProto || url.protocol.replace(":", "");
  const requestOrigin =
    requestHost && !isBindHost(requestHost) ? `${requestProto}://${requestHost}` : "";

  const configuredRaw = process.env.APP_URL?.trim().replace(/\/+$/, "");
  let configured = "";
  if (configuredRaw) {
    try {
      const parsed = new URL(configuredRaw);
      // Never hand a client an internal bind address such as 0.0.0.0:8080.
      if (!isBindHost(parsed.host)) {
        // Keep APP_URL for production deployments even when the proxy forwards
        // an internal bind address. Locally, follow the dev server's real port.
        const configuredIsLoopback = isLoopbackHost(parsed.hostname);
        const requestIsLoopback = isLoopbackHost(hostnameOf(requestHost));
        if (!configuredIsLoopback || !requestIsLoopback) configured = configuredRaw;
      }
    } catch {
      configured = configuredRaw;
    }
  }

  if (configured) return configured;
  if (requestOrigin) return requestOrigin;
  if (!isBindHost(url.host)) return url.origin;
  return FALLBACK_PUBLIC_ORIGIN;
}

export function oauthRedirectUri(provider: OAuthProvider, request: Request): string {
  return `${getAppBaseUrl(request)}/api/auth/oauth/${provider}/callback`;
}

type GoogleOAuthConfig = { clientId: string; clientSecret: string };
type AppleOAuthConfig = {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
};
type FacebookOAuthConfig = { clientId: string; clientSecret: string };

export function getOAuthConfig(provider: "google"): GoogleOAuthConfig;
export function getOAuthConfig(provider: "apple"): AppleOAuthConfig;
export function getOAuthConfig(provider: "facebook"): FacebookOAuthConfig;
export function getOAuthConfig(
  provider: OAuthProvider,
): GoogleOAuthConfig | AppleOAuthConfig | FacebookOAuthConfig;
export function getOAuthConfig(
  provider: OAuthProvider,
): GoogleOAuthConfig | AppleOAuthConfig | FacebookOAuthConfig {
  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new OAuthConfigError(
        "Google sign-in is not configured on the server. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then restart the server.",
      );
    }
    return { clientId, clientSecret };
  }

  if (provider === "facebook") {
    const clientId = process.env.FACEBOOK_CLIENT_ID?.trim();
    const clientSecret = process.env.FACEBOOK_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new OAuthConfigError(
        "Facebook sign-in is not configured on the server. Add FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET, then restart the server.",
      );
    }
    return { clientId, clientSecret };
  }

  const clientId = process.env.APPLE_CLIENT_ID?.trim();
  const teamId = process.env.APPLE_TEAM_ID?.trim();
  const keyId = process.env.APPLE_KEY_ID?.trim();
  const privateKey = process.env.APPLE_PRIVATE_KEY?.trim().replace(/\\n/g, "\n");
  if (!clientId || !teamId || !keyId || !privateKey) {
    throw new OAuthConfigError(
      "Apple sign-in is not configured on the server. Add APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY, then restart the server.",
    );
  }
  return { clientId, teamId, keyId, privateKey };
}

export function isOAuthProviderConfigured(provider: OAuthProvider): boolean {
  try {
    getOAuthConfig(provider);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates the provider authorization URL. Google uses a standard OAuth 2.0
 * code flow; Apple uses the same code flow but returns the callback as a POST
 * (`response_mode=form_post`) when profile/email scopes are requested.
 */
export function buildProviderAuthorizeUrl(
  provider: OAuthProvider,
  state: string,
  redirectUri: string,
): string {
  if (provider === "google") {
    const config = getOAuthConfig("google");
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      prompt: "select_account",
      access_type: "online",
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === "facebook") {
    const config = getOAuthConfig("facebook");
    const params = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "email,public_profile",
      state,
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  const config = getOAuthConfig("apple");
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "name email",
    state,
    response_mode: "form_post",
  });
  return `https://appleid.apple.com/auth/authorize?${params.toString()}`;
}

export function createOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

/** Hashes nothing sensitive? State is an opaque random token used as the PK. */
export function stateHash(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

async function appleClientSecret(config: {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
}): Promise<string> {
  const key = await importPKCS8(config.privateKey, "ES256");
  return await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: config.keyId })
    .setIssuer(config.teamId)
    .setAudience("https://appleid.apple.com")
    .setSubject(config.clientId)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

const GOOGLE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const APPLE_JWKS = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

type ProviderProfile = {
  email: string;
  name: string;
  image: string | null;
};

type TokenResponse = {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
};

export async function exchangeCodeForProfile(
  provider: OAuthProvider,
  code: string,
  redirectUri: string,
  appleFallbackName?: string,
): Promise<ProviderProfile> {
  if (provider === "facebook") {
    const config = getOAuthConfig("facebook");
    const tokenParams = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`,
      { cache: "no-store" },
    );
    const tokenPayload = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenPayload.access_token) {
      throw new Error(
        tokenPayload.error?.message || "Facebook did not return an access token.",
      );
    }
    const profileParams = new URLSearchParams({
      fields: "id,name,email,picture.type(large)",
      access_token: tokenPayload.access_token,
    });
    const profileRes = await fetch(
      `https://graph.facebook.com/me?${profileParams.toString()}`,
      { cache: "no-store" },
    );
    const profile = (await profileRes.json().catch(() => ({}))) as {
      name?: string;
      email?: string;
      picture?: { data?: { url?: string } };
      error?: { message?: string };
    };
    if (!profileRes.ok) {
      throw new Error(profile.error?.message || "Facebook profile request failed.");
    }
    const email = typeof profile.email === "string" ? profile.email.trim() : "";
    if (!email) {
      throw new Error(
        "Facebook did not share an email address for this account. Use a Facebook account with a confirmed email or sign in with email.",
      );
    }
    return {
      email,
      name:
        (typeof profile.name === "string" ? profile.name.trim() : "") ||
        email.split("@")[0] ||
        "CoachPlus user",
      image:
        typeof profile.picture?.data?.url === "string"
          ? profile.picture.data.url
          : null,
    };
  }

  let tokenResponse: TokenResponse;
  let audience: string;

  if (provider === "google") {
    const config = getOAuthConfig("google");
    audience = config.clientId;
    const body = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    });
    tokenResponse = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !tokenResponse.id_token) {
      throw new Error(
        tokenResponse.error_description || "Google did not return an identity token.",
      );
    }
  } else {
    const config = getOAuthConfig("apple");
    audience = config.clientId;
    const secret = await appleClientSecret(config);
    const body = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: secret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });
    const res = await fetch("https://appleid.apple.com/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    });
    tokenResponse = (await res.json().catch(() => ({}))) as TokenResponse;
    if (!res.ok || !tokenResponse.id_token) {
      throw new Error(
        tokenResponse.error_description || "Apple did not return an identity token.",
      );
    }
  }

  const idToken = tokenResponse.id_token;
  const jwks = provider === "google" ? GOOGLE_JWKS : APPLE_JWKS;
  const { payload } = await jwtVerify(idToken, jwks, {
    audience,
  });

  if (provider === "google") {
    if (
      payload.iss !== "https://accounts.google.com" &&
      payload.iss !== "accounts.google.com"
    ) {
      throw new Error("Unexpected Google token issuer.");
    }
  } else if (payload.iss !== "https://appleid.apple.com") {
    throw new Error("Unexpected Apple token issuer.");
  }

  const email = typeof payload.email === "string" ? payload.email.trim() : "";
  if (!email) {
    throw new Error("The provider did not share an email address for this account.");
  }

  const emailVerified = payload.email_verified;
  if (emailVerified === false || emailVerified === "false") {
    throw new Error("The provider email address is not verified.");
  }

  const name =
    widgetName(payload.name) ||
    appleFallbackName?.trim() ||
    email.split("@")[0] ||
    "CoachPlus user";
  const image = typeof payload.picture === "string" ? payload.picture : null;

  return { email, name, image };
}

function widgetName(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Finds the account for a verified provider profile, or creates a student
 * placeholder account. Social sign-up proves control of the email, so the
 * account starts verified and skips the OTP screen; it still needs onboarding
 * on first login.
 */
export async function findOrCreateOAuthUser(profile: ProviderProfile) {
  const existing = await db.user.findUnique({
    where: { email: profile.email },
    include: userWithProfilesInclude(),
  });

  if (existing) {
    const updated = await db.user.update({
      where: { id: existing.id },
      data: {
        emailVerified: true,
        ...(existing.image ? {} : profile.image ? { image: profile.image } : {}),
      },
      include: userWithProfilesInclude(),
    });
    return updated;
  }

  try {
    return await db.user.create({
      data: {
        email: profile.email,
        name: profile.name,
        image: profile.image,
        passwordHash: null,
        role: "STUDENT",
        isFirstLogin: false,
        onboardingComplete: false,
        emailVerified: true,
        studentProfile: { create: {} },
      },
      include: userWithProfilesInclude(),
    });
  } catch (error: unknown) {
    // Another request may have created the same email between the lookup and
    // insert (double-click / parallel tabs). Reuse the winning row.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "P2002"
    ) {
      return await db.user.findUniqueOrThrow({
        where: { email: profile.email },
        include: userWithProfilesInclude(),
      });
    }
    throw error;
  }
}

export { serializeAuthUser };
