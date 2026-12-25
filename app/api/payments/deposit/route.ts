import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import {
  assertPawaPayConfigured,
  initiateDeposit,
  PawaPayError,
} from "@/app/lib/pawapay";
import { z } from "zod";

const depositSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().length(3).default("RWF"),
  phoneNumber: z.string().min(5).max(50),
  provider: z.string().min(1),
  reference: z.string().min(1),
  bookingId: z.number().int().positive().optional(),
});

/**
 * POST /api/payments/deposit
 *
 * Initiates a PawaPay mobile-money deposit on behalf of the authenticated user.
 *
 * Creates a WalletTransaction (PENDING) first, then calls PawaPay to initiate
 * the deposit. Returns the deposit reference so the Flutter app can poll for
 * confirmation. Production PawaPay secrets live only on this backend — never
 * in the Flutter app.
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

    const { amount, currency, phoneNumber, provider, reference, bookingId } =
      parsed.data;

    // Verify the booking exists and belongs to this user if provided.
    if (bookingId) {
      const booking = await prisma.booking.findUnique({
        where: { id: bookingId },
        include: {
          student: { include: { user: true } },
          teacher: { include: { user: true } },
        },
      });
      if (!booking) {
        return NextResponse.json({ message: "Booking not found" }, { status: 404 });
      }
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
      const isStudent = student?.id === booking.studentId;
      const isTeacher = teacher?.id === booking.teacherId;
      if (!isStudent && !isTeacher && user.role !== "ADMIN") {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
    }

    // Create a wallet transaction record before calling PawaPay so we can
    // track it and update it when the webhook arrives.
    const idempotencyKey = `deposit-${reference}`;
    const walletTransaction = await prisma.walletTransaction.create({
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
        pawaPayStatus: "PENDING",
      },
    });

    // Call PawaPay to initiate the deposit.
    let pawaResult;
    try {
      pawaResult = await initiateDeposit({
        depositId: idempotencyKey,
        phoneNumber,
        provider,
        amount: amount.toString(),
        currency,
        reference,
      });
    } catch (error) {
      // Mark the transaction as failed if PawaPay rejects it.
      await prisma.walletTransaction.update({
        where: { id: walletTransaction.id },
        data: {
          status: "FAILED",
          failureMessage: error instanceof PawaPayError ? error.message : "PawaPay initiation failed",
          completedAt: new Date(),
        },
      });
      throw error;
    }

    // Store the PawaPay reference on the transaction.
    const pawaPayId =
      typeof pawaResult?.id === "string"
        ? pawaResult.id
        : typeof pawaResult?.depositId === "string"
          ? pawaResult.depositId
          : null;

    await prisma.walletTransaction.update({
      where: { id: walletTransaction.id },
      data: {
        pawaPayId,
        providerTransactionId: typeof pawaResult?.providerTransactionId === "string"
          ? pawaResult.providerTransactionId
          : null,
      },
    });

    return NextResponse.json({
      success: true,
      depositId: idempotencyKey,
      pawaPayId,
      amount,
      currency,
      status: "PENDING",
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
