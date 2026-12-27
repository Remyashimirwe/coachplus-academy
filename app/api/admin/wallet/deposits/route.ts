import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { createPlatformDeposit, getWalletErrorResponse, serializeWalletTransaction } from "@/app/lib/wallet-service";
import { requireWalletAccess } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const locked = await requireWalletAccess(user.id, request);
  if (locked) return locked;

  try {
    const body = await request.json();
    const transaction = await createPlatformDeposit({
      adminUserId: user.id,
      amount: body.amount,
      phoneNumber: body.phoneNumber,
      provider: body.provider,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ transaction: serializeWalletTransaction(transaction) }, { status: transaction.status === "PROCESSING" ? 202 : 200 });
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

export const POST = withApiObservability("POST /api/admin/wallet/deposits", handlePOST);