import { createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { prisma } from "@/app/lib/db";
import {
  completeWalletUnlock,
  getWalletSecurityState,
  hashWalletIp,
  recordWalletSecurityEvent,
  WalletSecurityError,
  walletSigningSecret,
} from "@/app/lib/wallet-security";
import {
  WALLET_CHALLENGE_COOKIE,
  WALLET_CHALLENGE_TTL_SECONDS,
  WALLET_CREDENTIAL_LIMIT,
  deviceLabelFromUserAgent,
  matchesWalletPairingChallenge,
  normalizeDeviceLabel,
  pairingExpiresAt,
  pairingUrl,
} from "@/app/lib/wallet-biometric-policy";

/**
 * Wallet biometrics (WebAuthn)
 * ----------------------------
 * - The wallet passcode remains the primary factor; biometrics are an
 *   additional, opt-in way to unlock a device the user controls.
 * - Only the credential's public key is stored. The private key never leaves
 *   the phone/laptop secure enclave.
 * - User verification is required on every ceremony, so a fingerprint, face,
 *   or the device screen-lock PIN must actually be presented.
 * - Registration requires the wallet to be unlocked, or a single-use QR
 *   pairing token created from an unlocked wallet.
 * - Any verified assertion releases a normal wallet unlock cookie, so the
 *   wallet still auto-locks and still respects the server-side session version.
 */

const RP_NAME = "CoachPlus Academy";

type ChallengePayload = {
  kind: "register" | "auth";
  userId: number;
  challenge: string;
  pairingId?: string;
};

export type WalletCredentialView = {
  id: string;
  deviceLabel: string;
  deviceType: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export function walletWebAuthnContext(request: Request) {
  const configured = process.env.APP_URL?.trim();
  let configuredHost = "";
  try {
    configuredHost = configured && /^https?:\/\//i.test(configured) ? new URL(configured).host : "";
  } catch {
    configuredHost = "";
  }

  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim()
    || request.headers.get("host")?.trim()
    || configuredHost
    || "localhost:3000";
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const localHost = host.split(":")[0] === "localhost" || host.startsWith("127.");
  const proto = forwardedProto || (localHost ? "http" : "https");

  return { origin: `${proto}://${host}`, rpID: host.split(":")[0], host };
}

function parseTransports(value: string | null | undefined) {
  return value ? value.split(",").map((item) => item.trim()).filter(Boolean) : undefined;
}

async function setChallenge(payload: ChallengePayload) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + WALLET_CHALLENGE_TTL_SECONDS)
    .sign(new TextEncoder().encode(walletSigningSecret()));

  (await cookies()).set(WALLET_CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: WALLET_CHALLENGE_TTL_SECONDS,
  });
}

async function readChallenge(kind: ChallengePayload["kind"], userId: number): Promise<ChallengePayload | null> {
  try {
    const raw = (await cookies()).get(WALLET_CHALLENGE_COOKIE)?.value;
    if (!raw) return null;
    const { payload } = await jwtVerify(raw, new TextEncoder().encode(walletSigningSecret()), { algorithms: ["HS256"] });
    if (payload.kind !== kind || payload.userId !== userId || typeof payload.challenge !== "string") return null;
    return payload as unknown as ChallengePayload;
  } catch {
    return null;
  }
}

async function clearChallenge() {
  (await cookies()).set(WALLET_CHALLENGE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
  });
}

function hashPairingToken(token: string) {
  return createHash("sha256").update(`${walletSigningSecret()}:wallet-pairing:${token}`).digest("hex");
}

export async function listWalletCredentials(userId: number): Promise<WalletCredentialView[]> {
  const credentials = await prisma.walletCredential.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: { id: true, deviceLabel: true, deviceType: true, createdAt: true, lastUsedAt: true },
  });
  return credentials.map((credential) => ({
    id: credential.id,
    deviceLabel: credential.deviceLabel,
    deviceType: credential.deviceType,
    createdAt: credential.createdAt.toISOString(),
    lastUsedAt: credential.lastUsedAt?.toISOString() ?? null,
  }));
}

export async function countWalletCredentials(userId: number) {
  return prisma.walletCredential.count({ where: { userId } });
}

export async function createWalletPairing(userId: number, request: Request) {
  const now = Date.now();
  await prisma.walletDevicePairing.deleteMany({
    where: {
      userId,
      OR: [{ expiresAt: { lt: new Date(now) } }, { usedAt: { not: null } }],
    },
  });

  const token = randomBytes(32).toString("base64url");
  const expiresAt = pairingExpiresAt(now);
  const { origin } = walletWebAuthnContext(request);
  const url = pairingUrl(origin, token, process.env.APP_URL);
  let qrDataUrl: string;
  try {
    qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 340, errorCorrectionLevel: "M" });
  } catch {
    throw new WalletSecurityError("Could not create a device-pairing QR code. Try again.", 503, "WALLET_PAIRING_QR_FAILED");
  }

  await prisma.walletDevicePairing.create({
    data: { userId, tokenHash: hashPairingToken(token), expiresAt },
  });
  await recordWalletSecurityEvent(userId, "PAIRING_CREATED", null, hashWalletIp(request));

  return { url, qrDataUrl, expiresAt: expiresAt.toISOString() };
}

export async function resolvePairingToken(token: string) {
  if (!token) return null;
  const pairing = await prisma.walletDevicePairing.findUnique({ where: { tokenHash: hashPairingToken(token) } });
  if (!pairing || pairing.usedAt || pairing.expiresAt.getTime() <= Date.now()) return null;
  return pairing;
}

/**
 * Enrollment is only allowed from an unlocked wallet, or with a one-time
 * pairing token that was minted from an unlocked wallet. This keeps a stolen
 * session cookie from silently adding a new biometric device.
 */
export async function assertWalletEnrollmentAllowed(input: {
  userId: number;
  pairingToken?: unknown;
}): Promise<{ pairingId: string | null }> {
  const token = typeof input.pairingToken === "string" ? input.pairingToken.trim() : "";
  if (token) {
    const pairing = await resolvePairingToken(token);
    if (!pairing) {
      throw new WalletSecurityError("This pairing code is invalid or has expired. Create a new code.", 400, "WALLET_PAIRING_INVALID");
    }
    if (pairing.userId !== input.userId) {
      throw new WalletSecurityError("This pairing code belongs to a different account.", 403, "WALLET_PAIRING_WRONG_USER");
    }
    return { pairingId: pairing.id };
  }

  const state = await getWalletSecurityState(input.userId);
  if (!state.configured) {
    throw new WalletSecurityError("Set up a wallet passcode before adding a fingerprint or face.", 403, "WALLET_SETUP_REQUIRED");
  }
  if (!state.unlocked) {
    throw new WalletSecurityError("Unlock your wallet before adding this device.", 423, "WALLET_LOCKED");
  }
  return { pairingId: null };
}

export async function createWalletRegistrationOptions(input: {
  user: { id: number; email: string; name: string };
  request: Request;
  pairingId?: string | null;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const pairingId = input.pairingId ?? undefined;
  const credentials = await prisma.walletCredential.findMany({
    where: { userId: input.user.id },
    select: { credentialId: true, transports: true },
  });
  if (credentials.length >= WALLET_CREDENTIAL_LIMIT) {
    throw new WalletSecurityError(
      `You can store up to ${WALLET_CREDENTIAL_LIMIT} biometric devices. Remove one before adding another.`,
      409,
      "WALLET_CREDENTIAL_LIMIT",
    );
  }

  const { rpID } = walletWebAuthnContext(input.request);
  let options: PublicKeyCredentialCreationOptionsJSON;
  try {
    options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID,
      userID: new TextEncoder().encode(`wallet-${input.user.id}`),
      userName: input.user.email,
      userDisplayName: input.user.name,
      excludeCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: parseTransports(credential.transports),
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "required",
      },
      preferredAuthenticatorType: "localDevice",
    });
  } catch {
    throw new WalletSecurityError("Could not start biometric setup. Check your connection and try again.", 503, "WALLET_BIOMETRIC_SETUP_UNAVAILABLE");
  }

  await setChallenge({ kind: "register", userId: input.user.id, challenge: options.challenge, pairingId });
  return options;
}

export async function verifyWalletRegistration(input: {
  user: { id: number };
  request: Request;
  response: RegistrationResponseJSON;
  deviceLabel?: unknown;
  pairingId: string | null;
}) {
  const challenge = await readChallenge("register", input.user.id);
  if (!challenge) {
    throw new WalletSecurityError("Your enrollment request expired. Start again.", 400, "WALLET_CHALLENGE_EXPIRED");
  }
  if (!matchesWalletPairingChallenge(challenge.pairingId, input.pairingId)) {
    await clearChallenge();
    throw new WalletSecurityError("This device-pairing request no longer matches. Start again.", 400, "WALLET_PAIRING_MISMATCH");
  }

  const { origin, rpID } = walletWebAuthnContext(input.request);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: input.response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    await clearChallenge();
    throw new WalletSecurityError("We could not verify this device. Try again.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
  }

  if (!verification.verified || !verification.registrationInfo) {
    await clearChallenge();
    throw new WalletSecurityError("We could not verify this device. Try again.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
  }
  if (!verification.registrationInfo.userVerified) {
    await clearChallenge();
    throw new WalletSecurityError("Confirm your fingerprint, face, or device PIN to add this device.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
  }

  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  const label = normalizeDeviceLabel(input.deviceLabel)
    || deviceLabelFromUserAgent(input.request.headers.get("user-agent"))
    || "This device";

  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.walletCredential.count({ where: { userId: input.user.id } });
      if (existing >= WALLET_CREDENTIAL_LIMIT) {
        throw new WalletSecurityError(
          `You can store up to ${WALLET_CREDENTIAL_LIMIT} biometric devices. Remove one before adding another.`,
          409,
          "WALLET_CREDENTIAL_LIMIT",
        );
      }

      if (challenge.pairingId) {
        const pairing = await tx.walletDevicePairing.updateMany({
          where: {
            id: challenge.pairingId,
            userId: input.user.id,
            usedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { usedAt: new Date() },
        });
        if (pairing.count !== 1) {
          throw new WalletSecurityError("This pairing code is invalid or has expired. Create a new code.", 400, "WALLET_PAIRING_INVALID");
        }
      }

      await tx.walletCredential.create({
        data: {
          userId: input.user.id,
          credentialId: credential.id,
          publicKey: Buffer.from(credential.publicKey),
          counter: BigInt(credential.counter),
          transports: (credential.transports ?? []).join(","),
          deviceLabel: label,
          deviceType: credentialDeviceType,
          backedUp: credentialBackedUp,
        },
      });
    });
  } catch (error) {
    await clearChallenge();
    throw error;
  }

  await recordWalletSecurityEvent(input.user.id, "BIOMETRIC_ADDED", label, hashWalletIp(input.request));
  await clearChallenge();
  return { label };
}

export async function createWalletAuthenticationOptions(input: {
  user: { id: number };
  request: Request;
}): Promise<PublicKeyCredentialRequestOptionsJSON> {
  const credentials = await prisma.walletCredential.findMany({
    where: { userId: input.user.id },
    select: { credentialId: true, transports: true },
  });
  if (credentials.length === 0) {
    throw new WalletSecurityError("No fingerprint or face is set up for this wallet.", 404, "WALLET_BIOMETRIC_NONE");
  }

  const { rpID } = walletWebAuthnContext(input.request);
  let options: PublicKeyCredentialRequestOptionsJSON;
  try {
    options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: parseTransports(credential.transports),
      })),
      userVerification: "required",
    });
  } catch {
    throw new WalletSecurityError("Could not start biometric unlock. Try again or use your wallet passcode.", 503, "WALLET_BIOMETRIC_UNLOCK_UNAVAILABLE");
  }

  await setChallenge({ kind: "auth", userId: input.user.id, challenge: options.challenge });
  return options;
}

export async function verifyWalletAuthentication(input: {
  user: { id: number };
  request: Request;
  response: AuthenticationResponseJSON;
}) {
  const challenge = await readChallenge("auth", input.user.id);
  if (!challenge) {
    throw new WalletSecurityError("Your unlock request expired. Try again.", 400, "WALLET_CHALLENGE_EXPIRED");
  }

  const stored = await prisma.walletCredential.findFirst({
    where: { userId: input.user.id, credentialId: input.response.id },
  });
  if (!stored) {
    await clearChallenge();
    throw new WalletSecurityError("This device is not registered for your wallet.", 401, "WALLET_BIOMETRIC_UNKNOWN");
  }

  const { origin, rpID } = walletWebAuthnContext(input.request);
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: input.response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: stored.credentialId,
        publicKey: new Uint8Array(stored.publicKey),
        counter: Number(stored.counter),
        transports: parseTransports(stored.transports),
      },
      requireUserVerification: true,
    });
  } catch {
    await clearChallenge();
    throw new WalletSecurityError("We could not confirm your fingerprint or face. Try again.", 401, "WALLET_BIOMETRIC_NOT_VERIFIED");
  }

  if (!verification.verified) {
    await clearChallenge();
    throw new WalletSecurityError("We could not confirm your fingerprint or face. Try again.", 401, "WALLET_BIOMETRIC_NOT_VERIFIED");
  }

  await prisma.walletCredential.update({
    where: { id: stored.id },
    data: { counter: BigInt(verification.authenticationInfo.newCounter), lastUsedAt: new Date() },
  });

  const unlock = await completeWalletUnlock(input.user.id, input.request, `Biometric · ${stored.deviceLabel || "device"}`);
  await clearChallenge();
  return unlock;
}

export async function removeWalletCredential(userId: number, id: string, request: Request) {
  const credential = await prisma.walletCredential.findFirst({ where: { id, userId } });
  if (!credential) {
    throw new WalletSecurityError("That device was not found.", 404, "WALLET_CREDENTIAL_NOT_FOUND");
  }
  await prisma.walletCredential.delete({ where: { id: credential.id } });
  await recordWalletSecurityEvent(userId, "BIOMETRIC_REMOVED", credential.deviceLabel || "device", hashWalletIp(request));
}
