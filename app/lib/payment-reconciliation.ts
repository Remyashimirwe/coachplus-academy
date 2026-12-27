import "server-only";

import { prisma } from "@/app/lib/db";
import { isPawaPayConfigured } from "@/app/lib/pawapay";
import {
  reconcilableStatuses,
  reconcilableTypes,
  RECONCILE_BATCH_LIMIT,
  RECONCILE_STALE_AFTER_MS,
  selectStaleWalletTransactions,
} from "@/app/lib/payment-reconciliation-plan";
import { syncWalletTransaction } from "@/app/lib/wallet-service";
import { reconcilePendingRefunds } from "@/app/lib/refund-service";

export type ReconcileOutcome = {
  id: string;
  type: string;
  before: string;
  after?: string;
  error?: string;
};

/**
 * Re-checks stale PawaPay deposits and withdrawals with PawaPay. Settlement
 * still happens only through `syncWalletTransaction`, which applies the
 * verified PawaPay status, so this job never credits money on its own.
 */
export async function reconcileStalePaymentTransactions(input?: { now?: Date }) {
  if (!isPawaPayConfigured()) {
    return { skipped: true as const, reason: "PawaPay is not configured.", processed: 0, results: [] as ReconcileOutcome[] };
  }

  const now = input?.now ?? new Date();
  const candidates = await prisma.walletTransaction.findMany({
    where: {
      type: { in: reconcilableTypes() as never },
      status: { in: reconcilableStatuses() as never },
      pawaPayId: { not: null },
      updatedAt: { lte: new Date(now.getTime() - RECONCILE_STALE_AFTER_MS) },
    },
    select: { id: true, type: true, status: true, pawaPayId: true, updatedAt: true },
    orderBy: { updatedAt: "asc" },
    take: RECONCILE_BATCH_LIMIT * 4,
  });

  const selected = selectStaleWalletTransactions(
    candidates.map((c) => ({ ...c, type: String(c.type), status: String(c.status) })),
    now,
  );

  const results: ReconcileOutcome[] = [];
  for (const candidate of selected) {
    try {
      const after = await syncWalletTransaction(candidate.id);
      results.push({ id: candidate.id, type: candidate.type, before: candidate.status, after: after.status });
    } catch (error) {
      console.error("Payment reconciliation failed for", candidate.id, error instanceof Error ? error.message : "unknown error");
      results.push({
        id: candidate.id,
        type: candidate.type,
        before: candidate.status,
        error: "PawaPay could not confirm this transaction yet. It will be retried.",
      });
    }
  }

  // Processing refunds whose callbacks never arrived are re-checked too; this
  // only reads provider status and never starts a new refund.
  let refunds: Awaited<ReturnType<typeof reconcilePendingRefunds>> = { processed: 0, results: [] };
  try {
    refunds = await reconcilePendingRefunds({ now });
  } catch (error) {
    console.error("Refund reconciliation failed", error instanceof Error ? error.message : "unknown error");
  }

  return { skipped: false as const, processed: results.length, results, refunds };
}
