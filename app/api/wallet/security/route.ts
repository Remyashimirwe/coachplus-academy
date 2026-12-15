import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { getRecentWalletSecurityEvents, getWalletSecurityState, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (user.role !== "ADMIN" && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const [state, events] = await Promise.all([
      getWalletSecurityState(user.id),
      getRecentWalletSecurityEvents(user.id),
    ]);
    return NextResponse.json({ ...state, events });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const GET = withApiObservability("GET /api/wallet/security", handleGET);
