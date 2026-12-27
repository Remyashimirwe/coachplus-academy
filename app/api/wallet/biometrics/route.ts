import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { getWalletSecurityState, requireWalletAccess, WalletSecurityError, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import {
  assertWalletEnrollmentAllowed,
  listWalletCredentials,
  removeWalletCredential,
  verifyWalletRegistration,
  walletWebAuthnContext,
} from "@/app/lib/wallet-webauthn";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const [credentials, state] = await Promise.all([
      listWalletCredentials(user.id),
      getWalletSecurityState(user.id),
    ]);
    const { origin } = walletWebAuthnContext(request);
    return NextResponse.json({
      credentials,
      configured: state.configured,
      unlocked: state.unlocked,
      origin,
    });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-biometric-enroll", {
      ipLimit: 20,
      accountLimit: 10,
      windowMs: 15 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new WalletSecurityError("This device did not return a valid confirmation. Try again.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
    }
    const { pairingId } = await assertWalletEnrollmentAllowed({ userId: user.id, pairingToken: body.pairingToken });
    if (!body.response || typeof body.response !== "object" || Array.isArray(body.response)) {
      throw new WalletSecurityError("This device did not return a valid confirmation. Try again.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
    }

    const result = await verifyWalletRegistration({
      user: { id: user.id },
      request,
      response: body.response as RegistrationResponseJSON,
      deviceLabel: body.deviceLabel,
      pairingId,
    });
    const credentials = await listWalletCredentials(user.id);
    return NextResponse.json({ message: `${result.label} can now unlock your wallet.`, ...result, credentials });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

async function handleDELETE(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-biometric-remove", {
      ipLimit: 20,
      accountLimit: 10,
      windowMs: 15 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.credentialId !== "string") {
      throw new WalletSecurityError("Choose a registered device to remove.", 400, "WALLET_CREDENTIAL_NOT_FOUND");
    }
    const accessError = await requireWalletAccess(user.id);
    if (accessError) return accessError;
    await removeWalletCredential(user.id, body.credentialId, request);
    return NextResponse.json({ message: "Biometric device removed.", credentials: await listWalletCredentials(user.id) });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const GET = withApiObservability("GET /api/wallet/biometrics", handleGET);
export const POST = withApiObservability("POST /api/wallet/biometrics", handlePOST);
export const DELETE = withApiObservability("DELETE /api/wallet/biometrics", handleDELETE);
