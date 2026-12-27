import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { prisma } from "@/app/lib/db";
import { syncRefundStatus, RefundServiceError } from "@/app/lib/refund-service";
import { serializeRefund } from "@/app/lib/refund-plan";
import { recordAdminActivity } from "@/app/lib/admin-activity";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/refunds/:id/sync
 * Re-reads a processing refund's status from PawaPay and applies the verified
 * result (completed/failed/provider reference). Does not initiate refunds and
 * never marks a refund as paid without PawaPay confirming it.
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
    const existing = await prisma.refundRequest.findUnique({ where: { id: refundId }, select: { status: true } });
    if (!existing) return NextResponse.json({ message: "Refund request not found." }, { status: 404 });
    if (existing.status !== "processing") {
      return NextResponse.json(
        { message: "Only refunds that are processing with PawaPay can be synced." },
        { status: 409 },
      );
    }

    const result = await syncRefundStatus(refundId);
    const refund = await prisma.refundRequest.findUnique({
      where: { id: refundId },
      include: { events: { orderBy: { createdAt: "asc" } } },
    });
    await recordAdminActivity({
      actor: { id: user.id, name: user.name ?? user.email, role: user.role },
      action: "refund.status_synced",
      resourceType: "refund",
      resourceId: refundId,
      summary: `Checked refund #${refundId} with PawaPay: ${result.status}`,
    });
    return NextResponse.json({ result, refund: refund ? serializeRefund(refund) : null });
  } catch (error) {
    if (error instanceof RefundServiceError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    console.error("Refund sync error:", error);
    return NextResponse.json({ message: "Could not verify the refund status with PawaPay yet." }, { status: 502 });
  }
}

export const POST = withApiObservability("POST /api/admin/refunds/[id]/sync", handlePOST);
