import type { Prisma } from "@prisma/client";
import { isCancellationCreditEligible } from "@/app/lib/booking-service";
import {
  getOrCreateCreditAccount,
  lockStudentCredits,
  refundLessonCreditForBooking,
} from "@/app/lib/subscription-service";
import { reverseLessonEarning } from "@/app/lib/wallet-service";

export type CancellationOutcome =
  | "credit_returned"
  | "unpaid"
  | "credit_issued"
  | "no_credit_notice_window"
  | "already_settled";

/**
 * Settles money and credits for a booking that is being cancelled. Must run in
 * the same transaction as the status change so a retry cannot settle twice.
 *
 * - A lesson paid with a subscription credit gets that credit back.
 * - A card-paid lesson has its held teacher earnings reversed, and receives one
 *   lesson credit with the same tutor when the cancellation is eligible.
 */
export async function settleBookingCancellation(
  tx: Prisma.TransactionClient,
  booking: { id: number; studentId: number; teacherId: number; scheduledAt: Date },
  cancelledBy: string,
): Promise<CancellationOutcome> {
  const creditRefund = await refundLessonCreditForBooking(tx, {
    studentId: booking.studentId,
    bookingId: booking.id,
  });
  if (creditRefund.refunded) return "credit_returned";
  if (creditRefund.reason === "already_refunded") return "already_settled";

  const paidByCard = await tx.walletTransaction.count({
    where: { bookingId: booking.id, type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL" },
  });
  if (paidByCard === 0) return "unpaid";

  await reverseLessonEarning(tx, { bookingId: booking.id });

  if (!isCancellationCreditEligible({ scheduledAt: booking.scheduledAt, cancelledBy })) {
    return "no_credit_notice_window";
  }

  const reference = `booking-cancel-${booking.id}`;
  const existing = await tx.lessonCreditTransaction.findFirst({
    where: { studentId: booking.studentId, type: "issued", reference },
    select: { id: true },
  });
  if (existing) return "already_settled";

  await lockStudentCredits(tx, booking.studentId);
  const account = await getOrCreateCreditAccount(tx, {
    studentId: booking.studentId,
    teacherId: booking.teacherId,
  });
  await tx.lessonCreditAccount.update({
    where: { id: account.id },
    data: { balance: { increment: 1 } },
  });
  await tx.lessonCreditTransaction.create({
    data: {
      creditAccountId: account.id,
      studentId: booking.studentId,
      type: "issued",
      amount: 1,
      reference,
      description: `Lesson credit for cancelled paid booking #${booking.id}`,
    },
  });
  return "credit_issued";
}
