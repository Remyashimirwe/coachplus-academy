import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { getUserFromRequest } from "@/app/lib/auth";
import { getWalletErrorResponse, serializeWalletTransaction, syncWalletTransaction } from "@/app/lib/wallet-service";
import { requireWalletAccess } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const locked = await requireWalletAccess(user.id, request);
  if (locked) return locked;

  try {
    const { id } = await params;
    const transaction = await syncWalletTransaction(id);
    return NextResponse.json({ transaction: serializeWalletTransaction(transaction) });
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

export const POST = withApiObservability("POST /api/admin/wallet/transactions/[id]/sync", handlePOST);