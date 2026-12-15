/**
 * Pure wallet-protection rules shared by the server guard, the API routes and
 * the security UI. Kept free of Prisma/Next imports so it can be unit tested
 * without a database.
 */

export const WALLET_PASSCODE_LENGTH = 6;
export const WALLET_UNLOCK_TTL_SECONDS = 10 * 60;
export const WALLET_MAX_FAILED_PASSCODES = 8;
export const WALLET_LOCKOUT_MS = 15 * 60 * 1000;
export const WALLET_PASSCODE_COOKIE = "wallet_unlock";

/** Strips formatting so "123 456" and "123-456" both work. */
export function normalizeWalletPasscode(value: unknown) {
  return typeof value === "string" ? value.replace(/[\s-]/g, "") : "";
}

export function validateWalletPasscode(value: unknown) {
  const passcode = normalizeWalletPasscode(value);
  if (!new RegExp(`^\\d{${WALLET_PASSCODE_LENGTH}}$`).test(passcode)) {
    return { ok: false as const, message: `Your wallet passcode must be ${WALLET_PASSCODE_LENGTH} digits.` };
  }
  if (/^(\d)\1+$/.test(passcode)) {
    return { ok: false as const, message: "Choose a passcode that is not a single repeated digit." };
  }
  if (["123456", "654321", "012345", "543210"].includes(passcode)) {
    return { ok: false as const, message: "Choose a less predictable passcode." };
  }
  return { ok: true as const, passcode };
}

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72;

export function validateWalletPassword(value: unknown) {
  if (typeof value !== "string" || value.length < PASSWORD_MIN) {
    return { ok: false as const, message: `Use a password with at least ${PASSWORD_MIN} characters.` };
  }
  if (value.length > PASSWORD_MAX) {
    return { ok: false as const, message: `Your password must be at most ${PASSWORD_MAX} characters.` };
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return { ok: false as const, message: "Include at least one letter and one number." };
  }
  return { ok: true as const, password: value };
}

export function walletUnlockExpiresAt(unlockedAtMs: number) {
  return new Date(unlockedAtMs + WALLET_UNLOCK_TTL_SECONDS * 1000);
}

export function formatWalletLockout(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** Human labels for the security activity feed. */
export const walletSecurityEventLabels: Record<string, string> = {
  PASSCODE_SET: "Wallet passcode created",
  PASSCODE_CHANGED: "Wallet passcode changed",
  PASSCODE_RESET: "Wallet passcode reset with password",
  PASSWORD_CHANGED: "Account password changed",
  BIOMETRIC_ADDED: "Biometric device added",
  BIOMETRIC_REMOVED: "Biometric device removed",
  PAIRING_CREATED: "Device pairing QR code created",
  UNLOCK_SUCCESS: "Wallet unlocked",
  UNLOCK_FAILED: "Incorrect wallet passcode",
  LOCKED_OUT: "Wallet temporarily locked after repeated failures",
  WALLET_LOCKED: "Wallet locked manually",
};
