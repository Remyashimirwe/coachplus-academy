/** Pure refund rules, kept free of database and network access so they can be tested directly. */

export const REFUND_REASON_MIN_LENGTH = 10;
export const REFUND_REASON_MAX_LENGTH = 500;
/** Processing refunds that have not changed for this long are re-checked with PawaPay. */
export const REFUND_RECONCILE_STALE_AFTER_MS = 15 * 60 * 1000;
export const REFUND_RECONCILE_BATCH_LIMIT = 25;

export const REFUND_STATUSES = [
  "requested",
  "approved",
  "rejected",
  "processing",
  "completed",
  "failed",
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

/** Human labels used in API responses and audit details. */
export function refundStatusLabel(status: string) {
  switch (status) {
    case "requested":
      return "Awaiting admin review";
    case "approved":
      return "Approved — awaiting refund processing";
    case "processing":
      return "Refund in progress";
    case "completed":
      return "Refunded";
    case "failed":
      return "Refund failed";
    case "rejected":
      return "Declined";
    default:
      return status;
  }
}

const TRANSITIONS: Record<RefundStatus, readonly RefundStatus[]> = {
  requested: ["approved", "rejected"],
  approved: ["processing", "failed"],
  processing: ["completed", "failed"],
  rejected: [],
  completed: [],
  failed: [],
};

export function canTransitionRefund(from: string, to: RefundStatus) {
  return (TRANSITIONS[from as RefundStatus] ?? []).includes(to);
}

export function isOpenRefundStatus(status: string) {
  return status === "requested" || status === "approved" || status === "processing";
}

export function serializeRefund(refund: {
  id: number;
  studentId: number;
  bookingId: number;
  amount: bigint;
  currency: string;
  reason: string;
  status: string;
  decisionNote: string;
  failureMessage: string | null;
  pawaRefundId?: string | null;
  pawaStatus?: string | null;
  providerTransactionId?: string | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  events?: Array<{
    id: number;
    action: string;
    detail: string;
    actorUserId: number | null;
    createdAt: Date;
  }>;
  student?: { id: number; name: string; email: string } | null;
  booking?: { id: number; subject: string; status: string; scheduledAt: Date } | null;
  payment?: {
    walletTransactionId: string;
    pawaPayId: string | null;
    providerTransactionId: string | null;
    pawaPayStatus: string | null;
  } | null;
}) {
  return {
    id: refund.id,
    studentId: refund.studentId,
    bookingId: refund.bookingId,
    amount: refund.amount.toString(),
    currency: refund.currency,
    reason: refund.reason,
    status: refund.status,
    statusLabel: refundStatusLabel(refund.status),
    decisionNote: refund.decisionNote,
    failureMessage: refund.failureMessage,
    pawaRefundId: refund.pawaRefundId ?? null,
    pawaStatus: refund.pawaStatus ?? null,
    providerTransactionId: refund.providerTransactionId ?? null,
    completedAt: refund.completedAt ?? null,
    createdAt: refund.createdAt,
    updatedAt: refund.updatedAt,
    ...(refund.student !== undefined ? { student: refund.student } : {}),
    ...(refund.booking !== undefined ? { booking: refund.booking } : {}),
    ...(refund.payment !== undefined ? { payment: refund.payment } : {}),
    ...(refund.events !== undefined
      ? {
          events: refund.events.map((event) => ({
            id: event.id,
            action: event.action,
            detail: event.detail,
            actorUserId: event.actorUserId,
            createdAt: event.createdAt,
          })),
        }
      : {}),
  };
}

export function validateRefundReason(reason: string) {
  const trimmed = reason.trim();
  if (trimmed.length < REFUND_REASON_MIN_LENGTH) {
    return `Please explain the reason in at least ${REFUND_REASON_MIN_LENGTH} characters.`;
  }
  if (trimmed.length > REFUND_REASON_MAX_LENGTH) {
    return `The reason must be ${REFUND_REASON_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

/**
 * A monetary refund is possible only while the lesson's teacher earnings are
 * still held. Once earnings are released, recovering them needs a manual
 * settlement, so the request is refused rather than sent to PawaPay.
 */
export function refundBlockReason(input: {
  bookingStatus: string;
  attended: boolean;
  earningStatus: string | null;
  hasOpenRequest: boolean;
}) {
  if (input.hasOpenRequest) return "A refund request for this payment is already open.";
  if (input.bookingStatus === "completed" || input.attended) {
    return "This lesson has already taken place. Monetary refunds for completed lessons need manual settlement; ask for a lesson credit instead.";
  }
  if (input.bookingStatus === "cancelled") {
    return "This lesson was cancelled. A lesson credit is issued automatically for eligible cancellations.";
  }
  if (input.earningStatus === "SUCCESSFUL") {
    return "The teacher's earnings for this lesson were already released. Monetary refunds need manual settlement.";
  }
  return null;
}

export interface StaleRefundCandidate {
  id: number;
  status: string;
  pawaRefundId: string | null;
  updatedAt: Date;
}

/** Picks processing refunds that have not moved recently, for provider status re-checks. */
export function selectStaleRefunds(
  candidates: StaleRefundCandidate[],
  now: Date,
  staleAfterMs = REFUND_RECONCILE_STALE_AFTER_MS,
  limit = REFUND_RECONCILE_BATCH_LIMIT,
): StaleRefundCandidate[] {
  const cutoff = now.getTime() - staleAfterMs;
  return candidates
    .filter(
      (candidate) =>
        candidate.status === "processing" &&
        Boolean(candidate.pawaRefundId) &&
        candidate.updatedAt.getTime() <= cutoff,
    )
    .sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime())
    .slice(0, limit);
}
