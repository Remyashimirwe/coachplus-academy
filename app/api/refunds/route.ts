import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import {
  listRefundsForStudent,
  RefundServiceError,
  requestRefund,
} from "@/app/lib/refund-service";
import { serializeRefund } from "@/app/lib/refund-plan";

/** GET /api/refunds: the signed-in student's refund requests. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const refunds = await listRefundsForStudent(user.id);
    return NextResponse.json({ refunds: refunds.map(serializeRefund) });
  } catch (error) {
    if (error instanceof RefundServiceError) return NextResponse.json({ message: error.message }, { status: error.status });
    console.error("Refunds GET error:", error);
    return NextResponse.json({ message: "Failed to load refund requests" }, { status: 500 });
  }
}

/** POST /api/refunds: request a monetary refund for a card-paid lesson. */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const body = (await request.json().catch(() => null)) as { bookingId?: unknown; reason?: unknown } | null;
    const bookingId = typeof body?.bookingId === "number" ? body.bookingId : Number.parseInt(String(body?.bookingId ?? ""), 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0 || typeof body?.reason !== "string") {
      return NextResponse.json({ message: "A lesson and a reason are required." }, { status: 400 });
    }
    const refund = await requestRefund(user.id, { bookingId, reason: body.reason });
    return NextResponse.json({ refund: serializeRefund(refund) }, { status: 201 });
  } catch (error) {
    if (error instanceof RefundServiceError) return NextResponse.json({ message: error.message }, { status: error.status });
    console.error("Refunds POST error:", error);
    return NextResponse.json({ message: "Failed to request a refund" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/refunds", handleGET);
export const POST = withApiObservability("POST /api/refunds", handlePOST);
