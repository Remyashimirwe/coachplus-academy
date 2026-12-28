/**
 * Normalizes an invite token supplied by a user. Accepts either the raw code
 * from an invitation email or the full invitation link (for example
 * `https://coachplusacademy.com/accept-invite?token=...`) pasted from a phone.
 */
export function normalizeInviteToken(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";

  try {
    const url = new URL(raw);
    const token = url.searchParams.get("token");
    if (token?.trim()) return token.trim();
  } catch {
    // Not a complete URL; fall back to query-string detection below.
  }

  const match = raw.match(/[?&]token=([^&#\s]+)/);
  if (match) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }

  return raw;
}
