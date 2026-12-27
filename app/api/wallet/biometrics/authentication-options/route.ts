import { NextResponse } from "next/server";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { getWalletSecurityState, WalletSecurityError, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { createWalletAuthenticationOptions } from "@/app/lib/wallet-webauthn";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-biometric-unlock", {
      ipLimit: 20,
      accountLimit: 8,
      windowMs: 10 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const state = await getWalletSecurityState(user.id);
    if (!state.configured) throw new WalletSecurityError("Set up a wallet passcode before unlocking.", 409, "WALLET_SETUP_REQUIRED");
    const options = await createWalletAuthenticationOptions({ user: { id: user.id }, request });
    return NextResponse.json({ options });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/biometrics/authentication-options", handlePOST);