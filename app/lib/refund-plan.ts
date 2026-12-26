/** Pure refund rules, kept free of database and network access so they can be tested directly. */

export const REFUND_REASON_MIN_LENGTH = 10;
export const REFUND_REASON_MAX_LENGTH = 500;

export const REFUND_STATUSES = [
  "requested",
  "approved",
  "rejected",
  "processing",
  "completed",
  "failed",
] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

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
  bookingId: number;
  amount: bigint;
  currency: string;
  reason: string;
  status: string;
  decisionNote: string;
  failureMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: refund.id,
    bookingId: refund.bookingId,
    amount: refund.amount.toString(),
    currency: refund.currency,
    reason: refund.reason,
    status: refund.status,
    decisionNote: refund.decisionNote,
    failureMessage: refund.failureMessage,
    createdAt: refund.createdAt,
    updatedAt: refund.updatedAt,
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
