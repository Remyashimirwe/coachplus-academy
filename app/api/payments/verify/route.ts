import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { getPawaTransactionStatus } from "@/app/lib/pawapay";
import { z } from "zod";

const verifySchema = z.object({
  depositId: z.string().min(1),
});

/**
 * POST /api/payments/verify
 *
 * Verifies the status of a PawaPay deposit by checking with PawaPay directly
 * (not trusting the client). If the payment is confirmed, updates the wallet
 * transaction and, if a bookingId is linked, confirms the booking and issues
 * lesson credits.
 *
 * Only the backend calls PawaPay — the Flutter app never sees PawaPay secrets.
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid verify data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { depositId } = parsed.data;

    // Find the wallet transaction by idempotency key.
    const transaction = await prisma.walletTransaction.findUnique({
      where: { idempotencyKey: depositId },
    });
    if (!transaction) {
      return NextResponse.json({ message: "Deposit not found" }, { status: 404 });
    }

    // Only the creator or an admin can verify.
    if (transaction.createdById !== user.id && user.role !== "ADMIN") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    // If already completed, return cached status.
    if (transaction.status === "SUCCESSFUL") {
      return NextResponse.json({
        success: true,
        status: "COMPLETED",
        depositId,
        amount: Number(transaction.amount),
        currency: transaction.currency,
        message: "Payment already confirmed.",
      });
    }

    if (transaction.status === "FAILED") {
      return NextResponse.json({
        success: false,
        status: "FAILED",
        depositId,
        message: transaction.failureMessage ?? "Payment failed.",
      });
    }

    // Query PawaPay for the real status.
    const pawaPayId = transaction.pawaPayId;
    if (!pawaPayId) {
      return NextResponse.json({
        success: false,
        status: "PENDING",
        depositId,
        message: "Payment is still being processed.",
      });
    }

    const pawaResult = await getPawaTransactionStatus("PLATFORM_DEPOSIT", pawaPayId);
    const pawaStatus = typeof pawaResult.status === "string"
      ? pawaResult.status
      : "UNKNOWN";

    // Map PawaPay status to our internal status.
    let newStatus: "PROCESSING" | "SUCCESSFUL" | "FAILED" | "REJECTED";
    let success = false;

    switch (pawaStatus) {
      case "COMPLETED":
      case "SUCCESS":
      case "SUCCESSFUL":
        newStatus = "SUCCESSFUL";
        success = true;
        break;
      case "FAILED":
      case "REJECTED":
      case "CANCELLED":
        newStatus = "FAILED";
        break;
      default:
        newStatus = "PROCESSING";
        break;
    }

    const updateData: Record<string, unknown> = {
      pawaPayStatus: pawaStatus,
    };

    if (newStatus !== "PROCESSING") {
      updateData.status = newStatus;
      updateData.completedAt = new Date();
      if (newStatus === "FAILED") {
        updateData.failureMessage = `PawaPay status: ${pawaStatus}`;
      }
    }

    const updated = await prisma.walletTransaction.update({
      where: { id: transaction.id },
      data: updateData,
    });

    // If successful and linked to a booking, confirm the booking and issue credits.
    if (success && transaction.amount && transaction.amount > BigInt(0)) {
      // Find any pending booking linked to this user that matches the amount
      // and doesn't yet have a confirmed payment.
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      if (student) {
        const pendingBooking = await prisma.booking.findFirst({
          where: {
            studentId: student.id,
            status: "pending",
            price: transaction.amount,
            currency: transaction.currency,
          },
          orderBy: { createdAt: "desc" },
        });

        if (pendingBooking) {
          // Confirm the booking inside a transaction and issue credits.
          await prisma.$transaction(async (tx) => {
            await tx.booking.update({
              where: { id: pendingBooking.id },
              data: { status: "confirmed" },
            });

            // Issue lesson credits: 1 credit per booking.
            await tx.lessonCreditAccount.upsert({
              where: { studentId: student.id },
              update: { balance: { increment: 1 } },
              create: { studentId: student.id, balance: 1 },
            });

            await tx.lessonCreditTransaction.create({
              data: {
                creditAccountId: student.id,
                studentId: student.id,
                type: "issued",
                amount: 1,
                reference: `booking-${pendingBooking.id}`,
                description: `Lesson credit for trial booking #${pendingBooking.id}`,
              },
            });
          });
        }
      }
    }

    return NextResponse.json({
      success,
      status: newStatus === "SUCCESSFUL" ? "COMPLETED" : newStatus === "FAILED" ? "FAILED" : "PENDING",
      depositId,
      amount: Number(updated.amount),
      currency: updated.currency,
      message: success
        ? "Payment confirmed. Booking and credits updated."
        : newStatus === "FAILED"
          ? "Payment failed."
          : "Payment is still being processed.",
    });
  } catch (error) {
    console.error("Payment verify error:", error);
    return NextResponse.json({ message: "Failed to verify payment" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/payments/verify", handlePOST);
