import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { getRecentWalletSecurityEvents, getWalletSecurityState, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const [state, events] = await Promise.all([
      getWalletSecurityState(user.id, request),
      getRecentWalletSecurityEvents(user.id),
    ]);
    return NextResponse.json({ ...state, events });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const GET = withApiObservability("GET /api/wallet/security", handleGET);
