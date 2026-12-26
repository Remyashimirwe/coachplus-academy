import type { Prisma } from "@prisma/client";

export const SUBSCRIPTION_PERIOD_DAYS = 28;
export const SUBSCRIPTION_CYCLE_WEEKS = 4;
export const SUBSCRIPTION_RENEWAL_RETRY_MS = 24 * 60 * 60 * 1000;
/** Credit accounts with courseId 0 are spendable on any course of the teacher. */
export const CREDIT_COURSE_ANY = 0;

/** Subscription states that are allowed to be settled by a verified payment. */
export const SETTLEABLE_SUBSCRIPTION_STATUSES = [
  "pending_payment",
  "active",
  "past_due",
] as const;

export class SubscriptionServiceError extends Error {
  readonly status: number;
  readonly extra?: Record<string, unknown>;

  constructor(
    message: string,
    status = 400,
    extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "SubscriptionServiceError";
    this.status = status;
    this.extra = extra;
  }
}

export function addSubscriptionPeriod(start: Date, days = SUBSCRIPTION_PERIOD_DAYS) {
  const end = new Date(start);
  end.setDate(end.getDate() + days);
  return end;
}

export function creditsForWeeklyLessons(weeklyLessons: number) {
  return weeklyLessons * SUBSCRIPTION_CYCLE_WEEKS;
}

export function subscriptionPeriodPrice(unitPrice: bigint, weeklyLessons: number) {
  return unitPrice * BigInt(weeklyLessons) * BigInt(SUBSCRIPTION_CYCLE_WEEKS);
}

/**
 * Ensures the subscription has a single pending cycle that the next verified
 * payment will settle. Returns the existing pending cycle when there is one.
 */
export async function ensurePendingSubscriptionCycle(
  tx: Prisma.TransactionClient,
  subscription: { id: number; currency: string },
  now = new Date(),
) {
  const existing = await tx.subscriptionCycle.findFirst({
    where: { subscriptionId: subscription.id, status: "pending" },
    orderBy: { createdAt: "desc" },
  });
  if (existing) return existing;

  return tx.subscriptionCycle.create({
    data: {
      subscriptionId: subscription.id,
      periodStart: now,
      periodEnd: addSubscriptionPeriod(now),
      status: "pending",
      creditsIssued: 0,
      amountPaid: BigInt(0),
      currency: subscription.currency,
    },
  });
}

/**
 * Applies a verified, successful PawaPay deposit to its linked booking and/or
 * subscription. Must be called inside the same database transaction that
 * marks the wallet transaction as SUCCESSFUL so retries stay idempotent.
 */
export async function settleVerifiedPaymentLinks(
  tx: Prisma.TransactionClient,
  transaction: {
    id: string;
    amount: bigint;
    currency: string;
    pawaPayId: string | null;
    bookingId: number | null;
    subscriptionId: number | null;
  },
) {
  const booking = transaction.bookingId
    ? await settleBookingPayment(tx, transaction.bookingId)
    : null;
  const subscription = transaction.subscriptionId
    ? await settleSubscriptionPayment(tx, transaction)
    : null;
  return { booking, subscription };
}

async function settleBookingPayment(
  tx: Prisma.TransactionClient,
  bookingId: number,
) {
  const booking = await tx.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return null;

  // A cancelled booking must never be revived or issued credits by a late or
  // stray payment notification.
  if (booking.status === "cancelled") {
    return { bookingId: booking.id, confirmed: false, creditsIssued: 0 };
  }

  const confirmed = await tx.booking.updateMany({
    where: { id: booking.id, status: "pending" },
    data: { status: "confirmed" },
  });

  // A paid single lesson is the lesson itself: it must not mint a spendable
  // credit, or the student could redeem it for a second, free lesson.
  return {
    bookingId: booking.id,
    confirmed: confirmed.count === 1,
    creditsIssued: 0,
  };
}

/**
 * Spends one lesson credit on a booking. The debit is a guarded update, so two
 * concurrent bookings cannot both spend the last credit. Idempotent per booking.
 */
export const NO_CREDITS_MESSAGE =
  "You have no lesson credits left with this tutor. Pay for this lesson or renew your subscription.";

/**
 * Returns the student's credit account for one teacher. Credits bought for one
 * teacher are never spendable with another. Callers must hold the student row
 * lock (see `lockStudentCredits`) so concurrent writes cannot create duplicates.
 */
export async function getOrCreateCreditAccount(
  tx: Prisma.TransactionClient,
  input: { studentId: number; teacherId: number; courseId?: number },
) {
  const where = {
    studentId: input.studentId,
    teacherId: input.teacherId,
    courseId: input.courseId ?? CREDIT_COURSE_ANY,
  };
  const existing = await tx.lessonCreditAccount.findFirst({ where });
  if (existing) return existing;
  return tx.lessonCreditAccount.create({ data: { ...where, balance: 0 } });
}

/** Serialises credit writes for one student (row lock on the student profile). */
export async function lockStudentCredits(tx: Prisma.TransactionClient, studentId: number) {
  await tx.$queryRaw`SELECT id FROM "Student" WHERE id = ${studentId} FOR UPDATE`;
}

export async function consumeLessonCredit(
  tx: Prisma.TransactionClient,
  input: { studentId: number; teacherId: number; bookingId: number },
) {
  const reference = `booking-${input.bookingId}`;
  const existing = await tx.lessonCreditTransaction.findFirst({
    where: { studentId: input.studentId, type: "consumed", reference },
    select: { id: true },
  });
  if (existing) return { consumed: false, alreadyConsumed: true };

  await lockStudentCredits(tx, input.studentId);
  const account = await tx.lessonCreditAccount.findFirst({
    where: {
      studentId: input.studentId,
      teacherId: input.teacherId,
      courseId: CREDIT_COURSE_ANY,
    },
  });
  if (!account) throw noCreditsError();

  const debited = await tx.lessonCreditAccount.updateMany({
    where: { id: account.id, balance: { gte: 1 } },
    data: { balance: { decrement: 1 } },
  });
  if (debited.count !== 1) throw noCreditsError();

  await tx.lessonCreditTransaction.create({
    data: {
      creditAccountId: account.id,
      studentId: input.studentId,
      type: "consumed",
      amount: -1,
      reference,
      description: `Lesson credit used for booking #${input.bookingId}`,
    },
  });
  return { consumed: true, alreadyConsumed: false };
}

function noCreditsError() {
  return new SubscriptionServiceError(NO_CREDITS_MESSAGE, 409, { code: "NO_CREDITS" });
}

/**
 * Returns the credit spent on a booking when that booking is cancelled. Only
 * bookings that were paid with a credit are refunded; paid-by-card bookings are
 * handled by the refunds flow. Idempotent per booking.
 */
export async function refundLessonCreditForBooking(
  tx: Prisma.TransactionClient,
  input: { studentId: number; bookingId: number },
) {
  const reference = `booking-${input.bookingId}`;
  const spent = await tx.lessonCreditTransaction.findFirst({
    where: { studentId: input.studentId, type: "consumed", reference },
    select: { id: true, creditAccountId: true },
  });
  if (!spent) return { refunded: false, reason: "not_credit_funded" as const };

  const refundReference = `booking-refund-${input.bookingId}`;
  const existingRefund = await tx.lessonCreditTransaction.findFirst({
    where: { studentId: input.studentId, type: "refunded", reference: refundReference },
    select: { id: true },
  });
  if (existingRefund) return { refunded: false, reason: "already_refunded" as const };

  await lockStudentCredits(tx, input.studentId);
  await tx.lessonCreditAccount.update({
    where: { id: spent.creditAccountId },
    data: { balance: { increment: 1 } },
  });
  await tx.lessonCreditTransaction.create({
    data: {
      creditAccountId: spent.creditAccountId,
      studentId: input.studentId,
      type: "refunded",
      amount: 1,
      reference: refundReference,
      description: `Lesson credit returned for cancelled booking #${input.bookingId}`,
    },
  });
  return { refunded: true, reason: null };
}

async function settleSubscriptionPayment(
  tx: Prisma.TransactionClient,
  transaction: {
    id: string;
    amount: bigint;
    currency: string;
    pawaPayId: string | null;
    subscriptionId: number | null;
  },
) {
  if (!transaction.subscriptionId) return null;
  const subscription = await tx.subscription.findUnique({
    where: { id: transaction.subscriptionId },
  });
  if (!subscription) return null;
  if (
    !(SETTLEABLE_SUBSCRIPTION_STATUSES as readonly string[]).includes(
      subscription.status,
    )
  ) {
    return {
      subscriptionId: subscription.id,
      settled: false,
      creditsIssued: 0,
      status: subscription.status,
    };
  }

  const credits = creditsForWeeklyLessons(subscription.weeklyLessons);
  let cycle = await tx.subscriptionCycle.findFirst({
    where: { subscriptionId: subscription.id, status: "pending" },
    orderBy: { createdAt: "desc" },
  });

  let alreadySettled = false;
  if (cycle) {
    const changed = await tx.subscriptionCycle.updateMany({
      where: { id: cycle.id, status: { not: "paid" } },
      data: {
        status: "paid",
        creditsIssued: credits,
        amountPaid: transaction.amount,
        currency: transaction.currency,
        ...(transaction.pawaPayId
          ? { pawaPayId: transaction.pawaPayId }
          : {}),
      },
    });
    if (changed.count !== 1) alreadySettled = true;
  } else {
    // No pending cycle: if this subscription already has billing cycles, this
    // payment was already settled (or there is nothing payable) — never issue
    // credits again. Only legacy subscriptions with no cycles at all get a
    // defensive settled cycle.
    const anyCycle = await tx.subscriptionCycle.findFirst({
      where: { subscriptionId: subscription.id },
      orderBy: { createdAt: "desc" },
    });
    if (anyCycle) {
      const paidCycle = await tx.subscriptionCycle.findFirst({
        where: { subscriptionId: subscription.id, status: "paid" },
        orderBy: { createdAt: "desc" },
      });
      return {
        subscriptionId: subscription.id,
        cycleId: paidCycle?.id ?? null,
        settled: false,
        alreadySettled: true,
        creditsIssued: 0,
        credits: subscription.credits,
        status: subscription.status,
        nextBillingAt: subscription.nextBillingAt,
        periodStart: paidCycle?.periodStart ?? null,
        periodEnd: paidCycle?.periodEnd ?? null,
      };
    }
    const now = new Date();
    cycle = await tx.subscriptionCycle.create({
      data: {
        subscriptionId: subscription.id,
        periodStart: now,
        periodEnd: addSubscriptionPeriod(now),
        status: "paid",
        creditsIssued: credits,
        amountPaid: transaction.amount,
        currency: transaction.currency,
        pawaPayId: transaction.pawaPayId,
      },
    });
  }

  const reference = `subscription-cycle-${cycle.id}`;
  const existingCredit = await tx.lessonCreditTransaction.findFirst({
    where: {
      studentId: subscription.studentId,
      type: "issued",
      reference,
    },
    select: { id: true },
  });

  let creditsIssued = 0;
  if (!existingCredit) {
    await lockStudentCredits(tx, subscription.studentId);
    const account = await getOrCreateCreditAccount(tx, {
      studentId: subscription.studentId,
      teacherId: subscription.teacherId,
    });
    await tx.lessonCreditAccount.update({
      where: { id: account.id },
      data: { balance: { increment: credits } },
    });
    await tx.lessonCreditTransaction.create({
      data: {
        creditAccountId: account.id,
        studentId: subscription.studentId,
        type: "issued",
        amount: credits,
        reference,
        description: `Lesson credits for subscription #${subscription.id} cycle #${cycle.id}`,
      },
    });
    creditsIssued = credits;
  }

  const updated = await tx.subscription.update({
    where: { id: subscription.id },
    data: {
      status: "active",
      nextBillingAt: cycle.periodEnd,
      ...(creditsIssued > 0
        ? { credits: { increment: creditsIssued } }
        : {}),
    },
  });

  return {
    subscriptionId: updated.id,
    cycleId: cycle.id,
    settled: true,
    alreadySettled,
    creditsIssued,
    credits: updated.credits,
    status: updated.status,
    nextBillingAt: updated.nextBillingAt,
    periodStart: cycle.periodStart,
    periodEnd: cycle.periodEnd,
  };
}

/**
 * Marks the pending cycle for a subscription as failed and records that the
 * subscription is past due if it was an active renewal.
 */
export async function markSubscriptionPaymentFailed(
  tx: Prisma.TransactionClient,
  transaction: { subscriptionId: number | null },
) {
  if (!transaction.subscriptionId) return null;
  const subscription = await tx.subscription.findUnique({
    where: { id: transaction.subscriptionId },
  });
  if (!subscription) return null;

  await tx.subscriptionCycle.updateMany({
    where: { subscriptionId: subscription.id, status: "pending" },
    data: { status: "failed" },
  });

  if (subscription.status === "active") {
    const updated = await tx.subscription.update({
      where: { id: subscription.id },
      data: { status: "past_due" },
    });
    return { subscriptionId: updated.id, status: updated.status };
  }
  return { subscriptionId: subscription.id, status: subscription.status };
}
