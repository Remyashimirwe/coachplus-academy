import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { unlockWallet, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const limited = await enforceRateLimit(
    request,
    rateLimitPolicies(request, "wallet-unlock", {
      ipLimit: 20,
      accountLimit: 8,
      windowMs: 10 * 60 * 1000,
      account: String(user.id),
    }),
  );
  if (limited) return limited;

  try {
    const body = await request.json();
    const usesBearer = /^bearer\s+/i.test(request.headers.get("authorization") || "");
    const result = await unlockWallet({
      userId: user.id,
      passcode: body.passcode,
      request,
      returnToken: usesBearer,
    });
    return NextResponse.json({ message: "Wallet unlocked.", unlocked: true, ...result });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/unlock", handlePOST);
