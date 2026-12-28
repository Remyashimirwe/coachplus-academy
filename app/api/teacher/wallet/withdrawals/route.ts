import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { getUserFromRequest } from "@/app/lib/auth";
import { createTeacherWithdrawal, getWalletErrorResponse, serializeWalletTransaction } from "@/app/lib/wallet-service";
import { requireWalletAccess } from "@/app/lib/wallet-security";
import { NextResponse } from "next/server";

async function handlePOST(request: Request) {
  const teacherGate = await teacherDashboardGate(request);
  if (teacherGate) return teacherGate;
  const user = await getUserFromRequest(request);
  if (!user || user.role !== "TEACHER") {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const locked = await requireWalletAccess(user.id);
  if (locked) return locked;

  try {
    const body = await request.json();
    const transaction = await createTeacherWithdrawal({
      userId: user.id,
      amount: body.amount,
      phoneNumber: body.phoneNumber,
      provider: body.provider,
      idempotencyKey: body.idempotencyKey,
    });
    return NextResponse.json({ transaction: serializeWalletTransaction(transaction) }, { status: 201 });
  } catch (error) {
    const result = getWalletErrorResponse(error);
    return NextResponse.json({ message: result.message }, { status: result.status });
  }
}

export const POST = withApiObservability("POST /api/teacher/wallet/withdrawals", handlePOST);
