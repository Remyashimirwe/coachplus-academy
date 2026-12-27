import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { parseCreditAdjustmentInput } from "@/app/lib/admin-credit-plan";
import { adjustLessonCredit, AdminFinanceError } from "@/app/lib/admin-finance";

/** POST /api/admin/credits/adjust — audited admin adjustment of one credit account. */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const parsed = parseCreditAdjustmentInput(await request.json().catch(() => null));
    if (!parsed.ok) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }
    const result = await adjustLessonCredit({
      ...parsed.value,
      actor: { id: user.id, name: user.name ?? user.email, role: user.role },
    });
    return NextResponse.json({
      message: "Credit adjustment saved.",
      account: result.account,
      transaction: result.transaction,
    });
  } catch (error) {
    if (error instanceof AdminFinanceError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error("Admin credit adjustment error:", error);
    return NextResponse.json({ message: "Failed to adjust lesson credits" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/admin/credits/adjust", handlePOST);
