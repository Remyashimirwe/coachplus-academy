import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/app/lib/db";
import {
  assertPawaPayConfigured,
  initiateDeposit,
  PawaPayError,
} from "@/app/lib/pawapay";
import { formatPawaAmount } from "@/app/lib/wallet-money";
import {
  ensurePendingSubscriptionCycle,
  markSubscriptionPaymentFailed,
  SUBSCRIPTION_RENEWAL_RETRY_MS,
} from "@/app/lib/subscription-service";

type RenewalOutcome =
  | { subscriptionId: number; status: "initiated"; depositId: string }
  | { subscriptionId: number; status: "failed"; message: string }
  | { subscriptionId: number; status: string };

/**
 * Charges due active/past-due subscriptions by initiating a PawaPay deposit
 * using the mobile-money number and provider from the last successful payment.
 *
 * - Skips subscriptions with a pending cycle, an in-flight deposit, or a
 *   failed renewal attempt within the retry window.
 * - Failed renewals move the subscription to `past_due` and mark the cycle
 *   `failed`; a verified payment is still required to issue credits.
 * - Never books lessons automatically and never issues credits directly.
 */
export async function processDueSubscriptionRenewals(input?: {
  now?: Date;
  limit?: number;
}): Promise<{
  processed: number;
  results: RenewalOutcome[];
}> {
  assertPawaPayConfigured();
  const now = input?.now ?? new Date();
  const limit = Math.min(Math.max(input?.limit ?? 25, 1), 100);

  const due = await prisma.subscription.findMany({
    where: {
      status: { in: ["active", "past_due"] },
      nextBillingAt: { lte: now },
    },
    orderBy: { nextBillingAt: "asc" },
    take: limit,
    include: {
      student: { include: { user: { select: { id: true } } } },
      cycles: { orderBy: { createdAt: "desc" }, take: 5 },
      walletTransactions: {
        where: { type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL" },
        orderBy: { completedAt: "desc" },
        take: 1,
      },
    },
  });

  const results: RenewalOutcome[] = [];

  for (const subscription of due) {
    if (subscription.cycles.some((cycle) => cycle.status === "pending")) {
      results.push({ subscriptionId: subscription.id, status: "skipped_pending_cycle" });
      continue;
    }
    const recentFailure = subscription.cycles.find(
      (cycle) =>
        cycle.status === "failed" &&
        now.getTime() - cycle.createdAt.getTime() < SUBSCRIPTION_RENEWAL_RETRY_MS,
    );
    if (recentFailure) {
      results.push({ subscriptionId: subscription.id, status: "retry_scheduled" });
      continue;
    }
    const priorPayment = subscription.walletTransactions[0];
    if (!priorPayment?.phoneNumber || !priorPayment.provider) {
      results.push({ subscriptionId: subscription.id, status: "skipped_no_payment_method" });
      continue;
    }
    const inFlight = await prisma.walletTransaction.count({
      where: {
        subscriptionId: subscription.id,
        status: { in: ["PENDING", "PROCESSING"] },
      },
    });
    if (inFlight > 0) {
      results.push({ subscriptionId: subscription.id, status: "skipped_in_flight" });
      continue;
    }

    const reference = `renewal-${subscription.id}-${now.getTime()}-${randomUUID().slice(0, 8)}`;
    const idempotencyKey = `deposit-${reference}`;

    try {
      const prepared = await prisma.$transaction(async (tx) => {
        const cycle = await ensurePendingSubscriptionCycle(tx, subscription, now);
        const walletTransaction = await tx.walletTransaction.create({
          data: {
            idempotencyKey,
            type: "PLATFORM_DEPOSIT",
            status: "PENDING",
            createdById: subscription.student.user.id,
            amount: subscription.pricePerPeriod,
            netAmount: subscription.pricePerPeriod,
            currency: subscription.currency,
            provider: priorPayment.provider,
            phoneNumber: priorPayment.phoneNumber,
            description: reference,
            pawaPayStatus: "PENDING",
            subscriptionId: subscription.id,
          },
        });
        return { cycle, walletTransaction };
      });

      const pawaResult = await initiateDeposit({
        depositId: idempotencyKey,
        phoneNumber: priorPayment.phoneNumber,
        provider: priorPayment.provider,
        amount: formatPawaAmount(subscription.pricePerPeriod, subscription.currency),
        currency: subscription.currency,
        reference,
      });

      const pawaPayId =
        typeof pawaResult?.depositId === "string"
          ? pawaResult.depositId
          : typeof pawaResult?.id === "string"
            ? pawaResult.id
            : idempotencyKey;
      const pawaStatus =
        typeof pawaResult?.status === "string" ? pawaResult.status : "PENDING";

      if (["FAILED", "REJECTED", "CANCELLED"].includes(pawaStatus)) {
        await prisma.$transaction(async (tx) => {
          await tx.walletTransaction.update({
            where: { id: prepared.walletTransaction.id },
            data: {
              status: "FAILED",
              pawaPayId,
              pawaPayStatus: pawaStatus,
              failureMessage: "PawaPay rejected the renewal deposit.",
              completedAt: new Date(),
            },
          });
          await markSubscriptionPaymentFailed(tx, { subscriptionId: subscription.id });
        });
        results.push({
          subscriptionId: subscription.id,
          status: "failed",
          message: "PawaPay rejected the renewal deposit.",
        });
        continue;
      }

      await prisma.$transaction(async (tx) => {
        await tx.walletTransaction.update({
          where: { id: prepared.walletTransaction.id },
          data: {
            status: "PROCESSING",
            pawaPayId,
            pawaPayStatus: pawaStatus,
            providerTransactionId:
              typeof pawaResult?.providerTransactionId === "string"
                ? pawaResult.providerTransactionId
                : null,
          },
        });
        await tx.subscriptionCycle.update({
          where: { id: prepared.cycle.id },
          data: { pawaPayId },
        });
      });

      results.push({
        subscriptionId: subscription.id,
        status: "initiated",
        depositId: idempotencyKey,
      });
    } catch (error) {
      const message =
        error instanceof PawaPayError
          ? error.message
          : "Renewal deposit could not be initiated.";
      await prisma.$transaction(async (tx) => {
        await tx.walletTransaction.updateMany({
          where: { idempotencyKey, status: "PENDING" },
          data: {
            status: "FAILED",
            failureMessage: message,
            completedAt: new Date(),
          },
        });
        await markSubscriptionPaymentFailed(tx, { subscriptionId: subscription.id });
      });
      results.push({ subscriptionId: subscription.id, status: "failed", message });
    }
  }

  return { processed: results.length, results };
}
