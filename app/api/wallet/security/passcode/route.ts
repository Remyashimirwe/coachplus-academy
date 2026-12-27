import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import {
  getRecentWalletSecurityEvents,
  getWalletSecurityState,
  setWalletPasscode,
  walletSecurityErrorResponse,
} from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-passcode", {
      ipLimit: 20,
      accountLimit: 6,
      windowMs: 15 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const body = await request.json();
    await setWalletPasscode({
      userId: user.id,
      password: body.password,
      currentPasscode: body.currentPasscode,
      newPasscode: body.newPasscode,
      resetWithPassword: body.resetWithPassword === true,
      request,
    });
    const [state, events] = await Promise.all([
      getWalletSecurityState(user.id, request),
      getRecentWalletSecurityEvents(user.id),
    ]);
    return NextResponse.json({ message: "Wallet passcode saved. Unlock your wallet to continue.", ...state, events });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/security/passcode", handlePOST);
