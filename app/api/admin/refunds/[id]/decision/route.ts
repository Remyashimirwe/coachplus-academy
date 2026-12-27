import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { decideRefund, RefundServiceError } from "@/app/lib/refund-service";
import { serializeRefund } from "@/app/lib/refund-plan";
import { prisma } from "@/app/lib/db";
import { recordAdminActivity } from "@/app/lib/admin-activity";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/refunds/:id/decision
 * Body: { decision: "approve" | "reject", note?: string }
 */
async function handlePOST(request: Request, { params }: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const refundId = Number.parseInt(id, 10);
    if (!Number.isInteger(refundId) || refundId <= 0) {
      return NextResponse.json({ message: "Invalid refund id." }, { status: 400 });
    }
    const body = (await request.json().catch(() => null)) as { decision?: unknown; note?: unknown } | null;
    if (body?.decision !== "approve" && body?.decision !== "reject") {
      return NextResponse.json({ message: "decision must be \"approve\" or \"reject\"." }, { status: 400 });
    }
    const note = typeof body.note === "string" ? body.note : "";
    const result = await decideRefund(user.id, refundId, { decision: body.decision, note });
    await recordAdminActivity({
      actor: { id: user.id, name: user.name ?? user.email, role: user.role },
      action: body.decision === "approve" ? "refund.approved" : "refund.rejected",
      resourceType: "refund",
      resourceId: refundId,
      summary: `Refund #${refundId} ${body.decision === "approve" ? "approved" : "declined"}${note ? `: ${note}` : ""}`,
    });
    const refund = await prisma.refundRequest.findUnique({
      where: { id: refundId },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    return NextResponse.json({ result, refund: refund ? serializeRefund(refund) : null });
  } catch (error) {
    if (error instanceof RefundServiceError) return NextResponse.json({ message: error.message }, { status: error.status });
    console.error("Refund decision error:", error);
    return NextResponse.json({ message: "Failed to update the refund" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/admin/refunds/[id]/decision", handlePOST);
