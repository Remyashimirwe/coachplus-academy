import { NextResponse } from "next/server";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { WalletSecurityError, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { assertWalletEnrollmentAllowed, createWalletRegistrationOptions } from "@/app/lib/wallet-webauthn";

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
      throw new WalletSecurityError("Invalid biometric setup request.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
    }
    const { pairingId } = await assertWalletEnrollmentAllowed({ userId: user.id, pairingToken: body.pairingToken });
    const options = await createWalletRegistrationOptions({
      user: {
        id: user.id,
        email: typeof user.email === "string" ? user.email : `user-${user.id}`,
        name: typeof user.name === "string" ? user.name : "CoachPlus user",
      },
      request,
      pairingId,
    });
    return NextResponse.json({ options });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/biometrics/options", handlePOST);