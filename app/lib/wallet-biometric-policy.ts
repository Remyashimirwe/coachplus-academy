/**
 * Pure rules for wallet biometrics (WebAuthn) and QR device pairing.
 * Kept free of Prisma/Next imports so it can be unit tested without a database.
 */

export const WALLET_CREDENTIAL_LIMIT = 5;
export const WALLET_PAIRING_TTL_SECONDS = 5 * 60;
export const WALLET_CHALLENGE_TTL_SECONDS = 5 * 60;
export const WALLET_CHALLENGE_COOKIE = "wallet_webauthn_challenge";
export const WALLET_PAIRING_HEADER = "x-wallet-pairing-token";

const DEVICE_LABEL_MAX = 40;

/** Cleans a user-supplied device name; falls back to a safe default. */
export function normalizeDeviceLabel(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, DEVICE_LABEL_MAX);
}

/** Best-effort friendly name such as "Chrome on Android" from a user agent. */
export function deviceLabelFromUserAgent(userAgent: string | null | undefined) {
  const ua = userAgent || "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";

  const platform = /iPhone|iPad|iPod/.test(ua)
    ? "iPhone"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Macintosh|Mac OS X/.test(ua)
          ? "macOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "";

  return platform ? `${browser} on ${platform}` : browser;
}

/** Pairing links must never point at a loopback host for a phone to scan. */
export function isLoopbackHost(host: string) {
  const name = host.split(":")[0].toLowerCase();
  return name === "localhost" || name === "127.0.0.1" || name === "::1" || name === "[::1]";
}

/** WebAuthn is only accepted by browsers in a secure context. */
export function isSecureContextOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return url.protocol === "https:" || isLoopbackHost(url.host);
  } catch {
    return false;
  }
}

export function pairingExpiresAt(nowMs: number) {
  return new Date(nowMs + WALLET_PAIRING_TTL_SECONDS * 1000);
}

export function matchesWalletPairingChallenge(challengePairingId: string | undefined, resolvedPairingId: string | null) {
  return (challengePairingId ?? null) === resolvedPairingId;
}

/** Human URL shown on the QR screen; prefers the configured public origin. */
export function pairingUrl(origin: string, token: string, appUrl?: string | null) {
  const configured = appUrl?.trim();
  const base = configured && /^https?:\/\//i.test(configured) && !isLoopbackHost(new URL(configured).host)
    ? configured.replace(/\/+$/, "")
    : origin.replace(/\/+$/, "");
  return `${base}/wallet/pair?token=${encodeURIComponent(token)}`;
}
