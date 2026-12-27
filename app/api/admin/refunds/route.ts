import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { prisma } from "@/app/lib/db";
import { isRefundExecutionEnabled, listRefundsForAdmin } from "@/app/lib/refund-service";
import { REFUND_STATUSES, serializeRefund } from "@/app/lib/refund-plan";

/** GET /api/admin/refunds?status=requested: refund requests with history and payment details. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const status = new URL(request.url).searchParams.get("status") ?? undefined;
    if (status && !(REFUND_STATUSES as readonly string[]).includes(status)) {
      return NextResponse.json({ message: "Unknown refund status." }, { status: 400 });
    }
    const refunds = await listRefundsForAdmin(status);

    // Enrich each refund with the student, lesson and original payment reference
    // without duplicating any financial logic here.
    const studentIds = [...new Set(refunds.map((r) => r.studentId))];
    const bookingIds = [...new Set(refunds.map((r) => r.bookingId))];
    const transactionIds = [...new Set(refunds.map((r) => r.walletTransactionId))];
    const [students, bookings, deposits] = await Promise.all([
      studentIds.length
        ? prisma.student.findMany({
            where: { id: { in: studentIds } },
            select: { id: true, user: { select: { name: true, email: true } } },
          })
        : [],
      bookingIds.length
        ? prisma.booking.findMany({
            where: { id: { in: bookingIds } },
            select: { id: true, subject: true, status: true, scheduledAt: true },
          })
        : [],
      transactionIds.length
        ? prisma.walletTransaction.findMany({
            where: { id: { in: transactionIds } },
            select: { id: true, pawaPayId: true, providerTransactionId: true, pawaPayStatus: true },
          })
        : [],
    ]);
    const studentById = new Map(students.map((s) => [s.id, s]));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));
    const depositById = new Map(deposits.map((d) => [d.id, d]));

    return NextResponse.json({
      executionEnabled: isRefundExecutionEnabled(),
      refunds: refunds.map((refund) => {
        const student = studentById.get(refund.studentId);
        const booking = bookingById.get(refund.bookingId);
        const deposit = depositById.get(refund.walletTransactionId);
        return serializeRefund({
          ...refund,
          student: student ? { id: student.id, name: student.user.name ?? "Student", email: student.user.email } : null,
          booking: booking ?? null,
          payment: deposit
            ? {
                walletTransactionId: deposit.id,
                pawaPayId: deposit.pawaPayId,
                providerTransactionId: deposit.providerTransactionId,
                pawaPayStatus: deposit.pawaPayStatus,
              }
            : null,
        });
      }),
    });
  } catch (error) {
    console.error("Admin refunds GET error:", error);
    return NextResponse.json({ message: "Failed to load refund requests" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/refunds", handleGET);
