import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import {
  assertPawaPayConfigured,
  initiateDeposit,
  PawaPayError,
} from "@/app/lib/pawapay";
import { formatPawaAmount } from "@/app/lib/wallet-money";
import { createPawaPayId } from "@/app/lib/pawapay-id";
import { normalizePawaPayPhoneNumber } from "@/app/lib/pawapay-phone";
import {
  ensurePendingSubscriptionCycle,
  markSubscriptionPaymentFailed,
} from "@/app/lib/subscription-service";
import { z } from "zod";

function pawaPayFailureDetails(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object") {
    return { code: null as string | null, message: fallback };
  }
  const root = payload as Record<string, unknown>;
  const reason = root.failureReason;
  if (typeof reason === "string" && reason.trim()) {
    return { code: null, message: reason.trim().slice(0, 240) };
  }
  if (reason && typeof reason === "object") {
    const details = reason as Record<string, unknown>;
    return {
      code:
        typeof details.failureCode === "string"
          ? details.failureCode.slice(0, 100)
          : null,
      message:
        typeof details.failureMessage === "string" && details.failureMessage.trim()
          ? details.failureMessage.trim().slice(0, 240)
          : fallback,
    };
  }
  if (typeof root.failureMessage === "string" && root.failureMessage.trim()) {
    return {
      code:
        typeof root.failureCode === "string" ? root.failureCode.slice(0, 100) : null,
      message: root.failureMessage.trim().slice(0, 240),
    };
  }
  return { code: null, message: fallback };
}

const depositSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().length(3).default("RWF"),
  phoneNumber: z.string().min(5).max(50),
  provider: z.string().min(1),
  reference: z.string().min(1),
  bookingId: z.number().int().positive().optional(),
  subscriptionId: z.number().int().positive().optional(),
});

/**
 * POST /api/payments/deposit
 *
 * Initiates a PawaPay mobile-money deposit on behalf of the authenticated user.
 *
 * Creates a WalletTransaction (PENDING) first, then calls PawaPay to initiate
 * the deposit. When linked to a booking or subscription the server validates
 * ownership, state and amount before accepting the payment. Credits and
 * entitlements are only granted later, after PawaPay confirms the payment via
 * `/api/payments/verify` or the verified webhook.
 *
 * Production PawaPay secrets live only on this backend — never in Flutter.
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    assertPawaPayConfigured();

    const body = await request.json();
    const parsed = depositSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid deposit data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { amount, provider, reference, bookingId, subscriptionId } =
      parsed.data;
    const phoneNumber = normalizePawaPayPhoneNumber(parsed.data.phoneNumber);
    if (!/^[1-9]\d{7,14}$/.test(phoneNumber)) {
      return NextResponse.json(
        {
          message:
            "Enter a valid mobile money number including the country code.",
        },
        { status: 400 },
      );
    }
    const currency = parsed.data.currency.toUpperCase();

    // Verify the booking exists, belongs to this user and matches the amount.
    if (bookingId) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
      });
      if (!booking) {
        return NextResponse.json({ message: "Booking not found" }, { status: 404 });
      }
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
      const isStudent = student?.id === booking.studentId;
      const isTeacher = teacher?.id === booking.teacherId;
      if (!isStudent && !isTeacher && !isAdminRole(user.role)) {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
      if (booking.status !== "pending") {
        return NextResponse.json(
          { message: "This booking is not awaiting payment." },
          { status: 409 },
        );
      }
      if (
        booking.price !== BigInt(amount) ||
        booking.currency.toUpperCase() !== currency
      ) {
        return NextResponse.json(
          {
            message: "Payment amount does not match the booking total.",
            expectedAmount: Number(booking.price),
            expectedCurrency: booking.currency,
          },
          { status: 400 },
        );
      }
    }

    // Verify the subscription exists, belongs to this student, is payable and
    // matches the exact recurring price. No credits are issued here.
    let subscription:
      | Awaited<ReturnType<typeof prisma.subscription.findUnique>>
      | null = null;
    if (subscriptionId) {
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      if (!student) {
        return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
      }
      subscription = await prisma.subscription.findUnique({
        where: { id: subscriptionId },
      });
      if (!subscription) {
        return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
      }
      if (subscription.studentId !== student.id) {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
      const now = new Date();
      const renewalDue =
        subscription.status === "active" &&
        subscription.nextBillingAt !== null &&
        subscription.nextBillingAt <= now;
      const payable =
        subscription.status === "pending_payment" ||
        subscription.status === "past_due" ||
        renewalDue;
      if (!payable) {
        return NextResponse.json(
          {
            message:
              subscription.status === "active"
                ? "This subscription is not due for renewal yet."
                : "This subscription cannot be paid in its current state.",
          },
          { status: 409 },
        );
      }
      if (
        BigInt(amount) !== subscription.pricePerPeriod ||
        subscription.currency.toUpperCase() !== currency
      ) {
        return NextResponse.json(
          {
            message: "Payment amount does not match the subscription price.",
            expectedAmount: Number(subscription.pricePerPeriod),
            expectedCurrency: subscription.currency,
          },
          { status: 400 },
        );
      }
    }

    // Create a wallet transaction record before calling PawaPay so we can
    // track it and update it when the payment is verified or webhook arrives.
    // The client `reference` is only our idempotency key; PawaPay's depositId
    // must be a backend-generated 36-character UUID.
    const idempotencyKey = `deposit-${reference}`;
    const depositId = createPawaPayId();
    let created: {
      walletTransaction: Awaited<ReturnType<typeof prisma.walletTransaction.create>>;
      cycleId: number | null;
    };
    try {
      created = await prisma.$transaction(async (tx) => {
        let cycleId: number | null = null;
        if (subscription) {
          const cycle = await ensurePendingSubscriptionCycle(tx, subscription);
          cycleId = cycle.id;
        }
        const walletTransaction = await tx.walletTransaction.create({
          data: {
            idempotencyKey,
            type: "PLATFORM_DEPOSIT",
            status: "PENDING",
            teacherId: null,
            createdById: user.id,
            amount: BigInt(amount),
            netAmount: BigInt(amount),
            currency,
            provider,
            phoneNumber,
            description: reference,
            pawaPayId: depositId,
            pawaPayStatus: "PENDING",
            bookingId: bookingId ?? null,
            subscriptionId: subscriptionId ?? null,
          },
        });
        return { walletTransaction, cycleId };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return NextResponse.json(
          { message: "This payment reference has already been used." },
          { status: 409 },
        );
      }
      throw error;
    }

    const { walletTransaction, cycleId } = created;

    // Call PawaPay to initiate the deposit with the exact 36-char UUID.
    let pawaResult;
    try {
      pawaResult = await initiateDeposit({
        depositId,
        phoneNumber,
        provider,
        amount: formatPawaAmount(BigInt(amount), currency),
        currency,
        reference,
      });
    } catch (error) {
      await prisma.$transaction(async (tx) => {
        await tx.walletTransaction.update({
          where: { id: walletTransaction.id },
          data: {
            status: "FAILED",
            pawaPayId: depositId,
            failureMessage:
              error instanceof PawaPayError
                ? error.message
                : "PawaPay initiation failed",
            completedAt: new Date(),
          },
        });
        if (bookingId) {
          await tx.booking.updateMany({
            where: { id: bookingId, status: "pending" },
            data: { status: "cancelled" },
          });
        }
        if (subscriptionId) {
          await markSubscriptionPaymentFailed(tx, { subscriptionId });
        }
      });
      throw error;
    }

    const pawaStatus =
      typeof pawaResult?.status === "string" ? pawaResult.status : "PENDING";

    if (["FAILED", "REJECTED", "CANCELLED"].includes(pawaStatus)) {
      const failure = pawaPayFailureDetails(
        pawaResult,
        "PawaPay rejected the deposit. Please try again.",
      );
      await prisma.$transaction(async (tx) => {
        await tx.walletTransaction.update({
          where: { id: walletTransaction.id },
          data: {
            status: "FAILED",
            pawaPayId: depositId,
            pawaPayStatus: pawaStatus,
            failureCode: failure.code,
            failureMessage: failure.message,
            completedAt: new Date(),
          },
        });
        if (bookingId) {
          await tx.booking.updateMany({
            where: { id: bookingId, status: "pending" },
            data: { status: "cancelled" },
          });
        }
        if (subscriptionId) {
          await markSubscriptionPaymentFailed(tx, { subscriptionId });
        }
      });
      return NextResponse.json(
        { message: failure.message },
        { status: 502 },
      );
    }

    // Store the PawaPay reference and move the deposit into PROCESSING so
    // verification and webhook reconciliation can settle it.
    await prisma.$transaction(async (tx) => {
      await tx.walletTransaction.update({
        where: { id: walletTransaction.id },
        data: {
          status: "PROCESSING",
          pawaPayId: depositId,
          pawaPayStatus: pawaStatus,
          providerTransactionId:
            typeof pawaResult?.providerTransactionId === "string"
              ? pawaResult.providerTransactionId
              : null,
        },
      });
      if (cycleId) {
        await tx.subscriptionCycle.update({
          where: { id: cycleId },
          data: { pawaPayId: depositId },
        });
      }
    });

    return NextResponse.json({
      success: true,
      depositId,
      pawaPayId: depositId,
      amount,
      currency,
      status: "PENDING",
      subscriptionId: subscriptionId ?? null,
      bookingId: bookingId ?? null,
      message: "Deposit initiated. Complete the payment on your phone.",
      walletTransactionId: walletTransaction.id,
    });
  } catch (error) {
    console.error("Payment deposit error:", error);
    if (error instanceof PawaPayError) {
      return NextResponse.json(
        { message: error.message },
        { status: error.httpStatus ?? 502 },
      );
    }
    return NextResponse.json({ message: "Failed to initiate deposit" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/payments/deposit", handlePOST);
