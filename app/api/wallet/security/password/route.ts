import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import {
  getRecentWalletSecurityEvents,
  getWalletSecurityState,
  updateWalletPassword,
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
    rateLimitPolicies(request, "wallet-password", {
      ipLimit: 20,
      accountLimit: 6,
      windowMs: 15 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const body = await request.json();
    await updateWalletPassword({
      userId: user.id,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      request,
    });
    const [state, events] = await Promise.all([
      getWalletSecurityState(user.id),
      getRecentWalletSecurityEvents(user.id),
    ]);
    return NextResponse.json({ message: "Password updated. Unlock your wallet again.", ...state, events });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/security/password", handlePOST);
