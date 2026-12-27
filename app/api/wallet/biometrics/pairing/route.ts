import { NextResponse } from "next/server";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { getWalletSecurityState, WalletSecurityError, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { createWalletPairing } from "@/app/lib/wallet-webauthn";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-device-pairing", {
      ipLimit: 10,
      accountLimit: 5,
      windowMs: 15 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const state = await getWalletSecurityState(user.id);
    if (!state.configured) throw new WalletSecurityError("Set up a wallet passcode before pairing another device.", 403, "WALLET_SETUP_REQUIRED");
    if (!state.unlocked) throw new WalletSecurityError("Unlock your wallet before pairing another device.", 423, "WALLET_LOCKED");
    const pairing = await createWalletPairing(user.id, request);
    return NextResponse.json(pairing);
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/biometrics/pairing", handlePOST);