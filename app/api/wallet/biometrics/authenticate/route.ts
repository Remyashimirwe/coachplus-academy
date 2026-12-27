import { NextResponse } from "next/server";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { WalletSecurityError, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { verifyWalletAuthentication } from "@/app/lib/wallet-webauthn";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";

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
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || !body.response || typeof body.response !== "object" || Array.isArray(body.response)) {
      throw new WalletSecurityError("This device did not return a valid confirmation. Try again.", 400, "WALLET_BIOMETRIC_NOT_VERIFIED");
    }
    const result = await verifyWalletAuthentication({
      user: { id: user.id },
      request,
      response: body.response as AuthenticationResponseJSON,
    });
    return NextResponse.json({ message: "Wallet unlocked.", unlocked: true, ...result });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/biometrics/authenticate", handlePOST);