import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { PawaPayError } from "@/app/lib/pawapay";
import { syncWalletTransaction } from "@/app/lib/wallet-service";
import { z } from "zod";

const verifySchema = z.object({
  depositId: z.string().min(1),
});

/**
 * POST /api/payments/verify
 *
 * Verifies the status of a PawaPay deposit by asking PawaPay directly (never
 * trusting the client). On a verified COMPLETED deposit the shared wallet
 * service marks the transaction successful, posts the ledger entry and settles
 * linked bookings/subscriptions (activating them and issuing credits exactly
 * once). Failed deposits mark linked subscription cycles as failed.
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

    // New deposits return the backend-generated PawaPay UUID (stored as
    // pawaPayId). Also accept the legacy `deposit-<reference>` idempotency key
    // so payments initiated before the UUID fix can still be verified.
    const transaction = await prisma.walletTransaction.findFirst({
      where: {
        OR: [{ pawaPayId: depositId }, { idempotencyKey: depositId }],
      },
    });
    if (!transaction) {
      return NextResponse.json({ message: "Deposit not found" }, { status: 404 });
    }

    // Only the creator or an admin can verify.
    if (transaction.createdById !== user.id && !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    if (transaction.status === "SUCCESSFUL") {
      const subscription = transaction.subscriptionId
        ? await prisma.subscription.findUnique({
            where: { id: transaction.subscriptionId },
            select: {
              id: true,
              status: true,
              credits: true,
              nextBillingAt: true,
            },
          })
        : null;
      return NextResponse.json({
        success: true,
        status: "COMPLETED",
        depositId,
        amount: Number(transaction.amount),
        currency: transaction.currency,
        subscriptionId: transaction.subscriptionId,
        bookingId: transaction.bookingId,
        subscription,
        message: "Payment already confirmed.",
      });
    }

    if (transaction.status === "FAILED" || transaction.status === "REJECTED") {
      if (transaction.bookingId) {
        await prisma.booking.updateMany({
          where: { id: transaction.bookingId, status: "pending" },
          data: { status: "cancelled" },
        });
      }
      return NextResponse.json({
        success: false,
        status: "FAILED",
        depositId,
        amount: Number(transaction.amount),
        currency: transaction.currency,
        subscriptionId: transaction.subscriptionId,
        message: transaction.failureMessage ?? "Payment failed.",
      });
    }

    if (!transaction.pawaPayId) {
      return NextResponse.json({
        success: false,
        status: "PENDING",
        depositId,
        amount: Number(transaction.amount),
        currency: transaction.currency,
        message: "Payment is still being processed.",
      });
    }

    // Let PawaPay confirm the real status and settle the linked records.
    const updated = await syncWalletTransaction(transaction.id);

    const success = updated.status === "SUCCESSFUL";
    const failed = updated.status === "FAILED" || updated.status === "REJECTED";
    if (failed && updated.bookingId) {
      await prisma.booking.updateMany({
        where: { id: updated.bookingId, status: "pending" },
        data: { status: "cancelled" },
      });
    }
    const subscription = updated.subscriptionId
      ? await prisma.subscription.findUnique({
          where: { id: updated.subscriptionId },
          select: {
            id: true,
            status: true,
            credits: true,
            nextBillingAt: true,
          },
        })
      : null;

    return NextResponse.json({
      success,
      status: success ? "COMPLETED" : failed ? "FAILED" : "PENDING",
      depositId,
      amount: Number(updated.amount),
      currency: updated.currency,
      subscriptionId: updated.subscriptionId,
      bookingId: updated.bookingId,
      subscription,
      pawaPayStatus: updated.pawaPayStatus,
      message: success
        ? updated.subscriptionId
          ? "Payment confirmed. Subscription activated and credits issued."
          : "Payment confirmed."
        : failed
          ? updated.failureMessage ?? "Payment failed."
          : "Payment is still being processed.",
    });
  } catch (error) {
    console.error("Payment verify error:", error);
    if (error instanceof PawaPayError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.httpStatus ?? 502 },
      );
    }
    return NextResponse.json({ message: "Failed to verify payment" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/payments/verify", handlePOST);
