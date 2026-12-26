import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { isRefundExecutionEnabled, listRefundsForAdmin } from "@/app/lib/refund-service";
import { REFUND_STATUSES, serializeRefund } from "@/app/lib/refund-plan";

/** GET /api/admin/refunds?status=requested: refund requests for review. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    if (status && !(REFUND_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json({ message: "Unknown refund status." }, { status: 400 });
    }
    const refunds = await listRefundsForAdmin(status);
    return NextResponse.json({ executionEnabled: isRefundExecutionEnabled(), refunds: refunds.map(serializeRefund) });
  } catch (error) {
    console.error("Admin refunds GET error:", error);
    return NextResponse.json({ message: "Failed to load refund requests" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/refunds", handleGET);
