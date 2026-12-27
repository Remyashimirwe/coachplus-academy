import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import {
  WALLET_LOCKOUT_MS,
  WALLET_MAX_FAILED_PASSCODES,
  WALLET_PASSCODE_COOKIE,
  WALLET_UNLOCK_TTL_SECONDS,
  formatWalletLockout,
  normalizeWalletPasscode,
  validateWalletPasscode,
  validateWalletPassword,
  walletUnlockExpiresAt,
} from "@/app/lib/wallet-security-policy";

/**
 * Wallet protection model
 * -----------------------
 * - The account password is the primary credential (checked before creating or
 *   changing a wallet passcode).
 * - A 6-digit passcode is stored as a peppered bcrypt hash; the passcode alone
 *   cannot be used to recover anything without the password.
 * - Unlocking sets a signed, httpOnly, same-site cookie that expires after
 *   WALLET_UNLOCK_TTL_SECONDS. The cookie embeds the passcode version so an old
 *   unlock token stops working as soon as the passcode changes.
 * - Repeated wrong passcodes temporarily lock the wallet, on top of the shared
 *   IP/account rate limiter used by the unlock route.
 * - Every unlock attempt and credential change is written to
 *   WalletSecurityEvent (IPs are hashed, never stored raw).
 */

const UNLOCK_COOKIE_PATH = "/";

export class WalletSecurityError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = "WALLET_SECURITY_ERROR",
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "WalletSecurityError";
  }
}

function signingSecret() {
  const secret = process.env.JWT_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (!secret) throw new WalletSecurityError("Wallet protection is unavailable because the server signing secret is missing.", 503);
  return secret;
}

/** Shared with the WebAuthn / pairing modules for signing challenges and hashing tokens. */
export function walletSigningSecret() {
  return signingSecret();
}

function passcodePepper() {
  return createHmac("sha256", signingSecret()).update("coachplus-wallet-passcode-pepper").digest("hex");
}

function passcodeVersion(updatedAt: Date | null) {
  return updatedAt ? Math.floor(updatedAt.getTime() / 1000) : 0;
}

export function hashWalletPasscode(userId: number, passcode: string) {
  const peppered = createHmac("sha256", passcodePepper())
    .update(`wallet-passcode:${userId}:${normalizeWalletPasscode(passcode)}`)
    .digest("hex");
  return bcrypt.hash(peppered, 12);
}

async function verifyWalletPasscode(userId: number, passcode: string, hash: string) {
  const peppered = createHmac("sha256", passcodePepper())
    .update(`wallet-passcode:${userId}:${normalizeWalletPasscode(passcode)}`)
    .digest("hex");
  return bcrypt.compare(peppered, hash);
}

export function hashWalletIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const ip = request.headers.get("x-real-ip")?.trim() || forwarded || "unknown";
  return createHmac("sha256", signingSecret()).update(`wallet-ip:${ip}`).digest("hex").slice(0, 64);
}

async function recordEvent(userId: number, action: string, detail?: string | null, ipHash?: string | null) {
  try {
    await prisma.walletSecurityEvent.create({ data: { userId, action, detail: detail ?? null, ipHash: ipHash ?? null } });
  } catch (error) {
    // Security logging must never block a legitimate wallet action.
    console.error(JSON.stringify({ event: "wallet_security_event_failed", category: "storage_error", code: error instanceof Error ? error.name : "unknown" }));
  }
}

export async function recordWalletSecurityEvent(userId: number, action: string, detail?: string | null, ipHash?: string | null) {
  await recordEvent(userId, action, detail, ipHash);
}

type UnlockCookiePayload = { walletUserId: number; passcodeVersion: number; sessionVersion: number; exp?: number };

/** Header used by the mobile admin app to present its short-lived wallet unlock token. */
export const WALLET_UNLOCK_HEADER = "x-wallet-unlock";

async function verifyUnlockToken(raw: string | null | undefined): Promise<UnlockCookiePayload | null> {
  if (!raw) return null;
  try {
    const { payload } = await jwtVerify(raw, new TextEncoder().encode(signingSecret()), { algorithms: ["HS256"] });
    if (
      typeof payload.walletUserId !== "number"
      || typeof payload.passcodeVersion !== "number"
      || typeof payload.sessionVersion !== "number"
    ) return null;
    return payload as UnlockCookiePayload;
  } catch {
    return null;
  }
}

async function readUnlockCookie(): Promise<UnlockCookiePayload | null> {
  return verifyUnlockToken((await cookies()).get(WALLET_PASSCODE_COOKIE)?.value);
}

async function readUnlockHeader(request?: Request): Promise<UnlockCookiePayload | null> {
  if (!request) return null;
  return verifyUnlockToken(request.headers.get(WALLET_UNLOCK_HEADER));
}

async function issueUnlockCookie(userId: number, passcodeVersionValue: number, sessionVersion: number) {
  const expiresAt = walletUnlockExpiresAt(Date.now());
  const token = await new SignJWT({ walletUserId: userId, passcodeVersion: passcodeVersionValue, sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(new TextEncoder().encode(signingSecret()));

  (await cookies()).set(WALLET_PASSCODE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: UNLOCK_COOKIE_PATH,
    expires: expiresAt,
  });
  return { token, expiresAt };
}

export async function clearWalletUnlockCookie() {
  (await cookies()).set(WALLET_PASSCODE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: UNLOCK_COOKIE_PATH,
    expires: new Date(0),
  });
}

async function loadUser(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      walletPasscodeHash: true,
      walletPasscodeUpdatedAt: true,
      walletSessionVersion: true,
      walletFailedPasscodeAttempts: true,
      walletLockedUntil: true,
    },
  });
  if (!user) throw new WalletSecurityError("Account not found.", 404);
  return user;
}

export type WalletSecurityState = {
  hasPassword: boolean;
  configured: boolean;
  unlocked: boolean;
  unlockExpiresAt: string | null;
  lockedOutUntil: string | null;
  failedAttempts: number;
};

export async function getWalletSecurityState(userId: number, request?: Request): Promise<WalletSecurityState> {
  const user = await loadUser(userId);
  const [cookie, header] = await Promise.all([readUnlockCookie(), readUnlockHeader(request)]);
  const valid = (candidate: UnlockCookiePayload | null) => Boolean(
    user.walletPasscodeHash
    && candidate
    && candidate.walletUserId === userId
    && candidate.passcodeVersion === passcodeVersion(user.walletPasscodeUpdatedAt)
    && candidate.sessionVersion === user.walletSessionVersion,
  );
  const active = valid(header) ? header : valid(cookie) ? cookie : null;
  return {
    hasPassword: Boolean(user.passwordHash),
    configured: Boolean(user.walletPasscodeHash),
    unlocked: Boolean(active),
    unlockExpiresAt: active?.exp ? new Date(active.exp * 1000).toISOString() : null,
    lockedOutUntil: user.walletLockedUntil && user.walletLockedUntil.getTime() > Date.now()
      ? user.walletLockedUntil.toISOString()
      : null,
    failedAttempts: user.walletFailedPasscodeAttempts,
  };
}

export async function getRecentWalletSecurityEvents(userId: number, take = 8) {
  return prisma.walletSecurityEvent.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, action: true, detail: true, createdAt: true },
  });
}

export async function unlockWallet(input: { userId: number; passcode: unknown; request: Request; returnToken?: boolean }) {
  const user = await loadUser(input.userId);
  if (!user.walletPasscodeHash) {
    throw new WalletSecurityError("Set up a wallet passcode before unlocking.", 409, "WALLET_SETUP_REQUIRED");
  }

  const now = Date.now();
  if (user.walletLockedUntil && user.walletLockedUntil.getTime() > now) {
    const seconds = Math.ceil((user.walletLockedUntil.getTime() - now) / 1000);
    throw new WalletSecurityError(
      `Too many incorrect passcodes. Try again in ${formatWalletLockout(seconds)}.`,
      423,
      "WALLET_LOCKED_OUT",
      { lockedOutUntil: user.walletLockedUntil.toISOString() },
    );
  }

  const passcode = normalizeWalletPasscode(input.passcode);
  const valid = passcode.length > 0 && await verifyWalletPasscode(user.id, passcode, user.walletPasscodeHash);
  const ipHash = hashWalletIp(input.request);

  if (!valid) {
    const attempts = user.walletFailedPasscodeAttempts + 1;
    if (attempts >= WALLET_MAX_FAILED_PASSCODES) {
      await prisma.user.update({
        where: { id: user.id },
        data: {
          walletFailedPasscodeAttempts: 0,
          walletLockedUntil: new Date(now + WALLET_LOCKOUT_MS),
        },
      });
      await recordEvent(user.id, "LOCKED_OUT", `${WALLET_MAX_FAILED_PASSCODES} incorrect passcodes`, ipHash);
      const lockedUntil = new Date(now + WALLET_LOCKOUT_MS);
      throw new WalletSecurityError(
        `Too many incorrect passcodes. Your wallet is locked for ${formatWalletLockout(WALLET_LOCKOUT_MS / 1000)}.`,
        423,
        "WALLET_LOCKED_OUT",
        { lockedOutUntil: lockedUntil.toISOString() },
      );
    }
    await prisma.user.update({ where: { id: user.id }, data: { walletFailedPasscodeAttempts: attempts } });
    await recordEvent(user.id, "UNLOCK_FAILED", `Attempt ${attempts} of ${WALLET_MAX_FAILED_PASSCODES}`, ipHash);
    throw new WalletSecurityError("Incorrect wallet passcode.", 401, "WALLET_PASSCODE_INVALID");
  }

  const unlocked = await issueUnlockCookie(user.id, passcodeVersion(user.walletPasscodeUpdatedAt), user.walletSessionVersion);
  await prisma.user.update({
    where: { id: user.id },
    data: { walletFailedPasscodeAttempts: 0, walletLockedUntil: null },
  });
  await recordEvent(user.id, "UNLOCK_SUCCESS", "Passcode", ipHash);
  return {
    expiresAt: unlocked.expiresAt.toISOString(),
    ttlSeconds: WALLET_UNLOCK_TTL_SECONDS,
    ...(input.returnToken ? { unlockToken: unlocked.token } : {}),
  };
}

/**
 * Grants a wallet unlock after an alternative credential (biometric/WebAuthn)
 * has already been verified. Mirrors the passcode success path.
 */
export async function completeWalletUnlock(userId: number, request: Request, detail: string) {
  const user = await loadUser(userId);
  if (!user.walletPasscodeHash) {
    throw new WalletSecurityError("Set up a wallet passcode before unlocking.", 409, "WALLET_SETUP_REQUIRED");
  }
  const unlocked = await issueUnlockCookie(user.id, passcodeVersion(user.walletPasscodeUpdatedAt), user.walletSessionVersion);
  await prisma.user.update({
    where: { id: user.id },
    data: { walletFailedPasscodeAttempts: 0, walletLockedUntil: null },
  });
  await recordEvent(user.id, "UNLOCK_SUCCESS", detail, hashWalletIp(request));
  return { expiresAt: unlocked.expiresAt.toISOString(), ttlSeconds: WALLET_UNLOCK_TTL_SECONDS };
}

export async function lockWallet(userId: number, request?: Request) {
  await prisma.user.update({
    where: { id: userId },
    data: { walletSessionVersion: { increment: 1 } },
  });
  await clearWalletUnlockCookie();
  await recordEvent(userId, "WALLET_LOCKED", null, request ? hashWalletIp(request) : null);
}

export async function setWalletPasscode(input: {
  userId: number;
  password: unknown;
  currentPasscode?: unknown;
  newPasscode: unknown;
  request: Request;
  resetWithPassword?: boolean;
}) {
  const user = await loadUser(input.userId);
  if (!user.passwordHash) {
    throw new WalletSecurityError("Set an account password before creating a wallet passcode.", 409, "WALLET_PASSWORD_REQUIRED");
  }

  const password = typeof input.password === "string" ? input.password : "";
  const passwordValid = password.length > 0 && await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    throw new WalletSecurityError("Your account password is incorrect.", 401, "WALLET_PASSWORD_INVALID");
  }

  const validation = validateWalletPasscode(input.newPasscode);
  if (!validation.ok) throw new WalletSecurityError(validation.message, 400);

  const changing = Boolean(user.walletPasscodeHash);
  if (changing && !input.resetWithPassword) {
    const current = normalizeWalletPasscode(input.currentPasscode);
    const currentValid = current.length > 0 && await verifyWalletPasscode(user.id, current, user.walletPasscodeHash!);
    if (!currentValid) throw new WalletSecurityError("Your current wallet passcode is incorrect.", 401, "WALLET_PASSCODE_INVALID");
  }

  const now = new Date();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      walletPasscodeHash: await hashWalletPasscode(user.id, validation.passcode),
      walletPasscodeUpdatedAt: now,
      walletSessionVersion: { increment: 1 },
      walletFailedPasscodeAttempts: 0,
      walletLockedUntil: null,
    },
  });
  await clearWalletUnlockCookie();
  await recordEvent(
    user.id,
    !changing ? "PASSCODE_SET" : input.resetWithPassword ? "PASSCODE_RESET" : "PASSCODE_CHANGED",
    null,
    hashWalletIp(input.request),
  );
  return { configured: true, changedAt: now.toISOString() };
}

export async function updateWalletPassword(input: {
  userId: number;
  currentPassword?: unknown;
  newPassword: unknown;
  request: Request;
}) {
  const user = await loadUser(input.userId);

  if (user.passwordHash) {
    const current = typeof input.currentPassword === "string" ? input.currentPassword : "";
    const currentValid = current.length > 0 && await bcrypt.compare(current, user.passwordHash);
    if (!currentValid) throw new WalletSecurityError("Your current password is incorrect.", 401, "WALLET_PASSWORD_INVALID");
  }

  const validation = validateWalletPassword(input.newPassword);
  if (!validation.ok) throw new WalletSecurityError(validation.message, 400);

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(validation.password, 12), isFirstLogin: false, walletSessionVersion: { increment: 1 } },
  });
  await clearWalletUnlockCookie();
  await recordEvent(user.id, "PASSWORD_CHANGED", null, hashWalletIp(input.request));
  return { hasPassword: true };
}

/** Returns a JSON error when the wallet is locked or not configured, else null. */
export async function requireWalletAccess(userId: number, request?: Request) {
  const state = await getWalletSecurityState(userId, request);
  if (!state.configured) {
    return NextResponse.json(
      { message: "Set up a wallet passcode to use the wallet.", code: "WALLET_SETUP_REQUIRED" },
      { status: 403 },
    );
  }
  if (!state.unlocked) {
    return NextResponse.json(
      { message: "Your wallet is locked. Unlock it to continue.", code: "WALLET_LOCKED" },
      { status: 423 },
    );
  }
  return null;
}

/** Server-component guard: sends the user to the dedicated setup/unlock pages. */
export async function guardWalletPage(userId: number, basePath: string) {
  const state = await getWalletSecurityState(userId);
  if (!state.configured) redirect(`${basePath}/security?setup=1`);
  if (!state.unlocked) redirect(`${basePath}/unlock`);
  return state;
}

export function walletSecurityErrorResponse(error: unknown) {
  if (error instanceof WalletSecurityError) {
    return NextResponse.json(
      { message: error.message, code: error.code, ...(error.details ?? {}) },
      { status: error.status },
    );
  }
  console.error("Wallet security operation failed", error instanceof Error ? error.message : "unknown error");
  return NextResponse.json(
    { message: "Wallet security is temporarily unavailable. Please try again.", code: "INTERNAL_ERROR" },
    { status: 500 },
  );
}
