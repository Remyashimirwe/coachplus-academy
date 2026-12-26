/** Payments that have not moved for this long are re-checked with PawaPay. */
export const RECONCILE_STALE_AFTER_MS = 15 * 60 * 1000;
export const RECONCILE_BATCH_LIMIT = 25;

export interface ReconcileCandidate {
  id: string;
  type: string;
  status: string;
  pawaPayId: string | null;
  updatedAt: Date;
}

/** Statuses that `syncWalletTransaction` will re-check, per transaction type. */
const RECONCILABLE_STATUSES: Record<string, readonly string[]> = {
  PLATFORM_DEPOSIT: ["PENDING", "PROCESSING"],
  TEACHER_WITHDRAWAL: ["PROCESSING"],
};

/**
 * Picks stale PawaPay transactions that a missed callback may have left
 * pending. Pure so the selection rule can be tested without a database.
 */
export function selectStaleWalletTransactions(
  candidates: ReconcileCandidate[],
  now: Date,
  staleAfterMs = RECONCILE_STALE_AFTER_MS,
  limit = RECONCILE_BATCH_LIMIT,
) {
  const cutoff = now.getTime() - staleAfterMs;
  return candidates
    .filter((candidate) => {
      const statuses = RECONCILABLE_STATUSES[candidate.type];
      return (
        Boolean(candidate.pawaPayId) &&
        Boolean(statuses?.includes(candidate.status)) &&
        candidate.updatedAt.getTime() <= cutoff
      );
    })
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
    .slice(0, limit);
}

export function reconcilableTypes() {
  return Object.keys(RECONCILABLE_STATUSES);
}

export function reconcilableStatuses() {
  return [...new Set(Object.values(RECONCILABLE_STATUSES).flat())];
}
