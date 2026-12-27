import { withApiObservability } from "@/app/lib/api-observability";
import { hasAdminPermission } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { lockWallet, walletSecurityErrorResponse } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || (!hasAdminPermission(user.role, "finance.manage") && user.role !== "TEACHER")) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await lockWallet(user.id, request);
    return NextResponse.json({ message: "Wallet locked.", unlocked: false });
  } catch (error) {
    return walletSecurityErrorResponse(error);
  }
}

export const POST = withApiObservability("POST /api/wallet/lock", handlePOST);
