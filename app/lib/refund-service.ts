import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db";
import { getPawaTransactionStatus, initiateRefund, PawaPayError } from "@/app/lib/pawapay";
import { formatPawaAmount } from "@/app/lib/wallet-money";
import { lessonEarningKey, reverseLessonEarning } from "@/app/lib/wallet-service";
import {
  canTransitionRefund,
  refundBlockReason,
  validateRefundReason,
  selectStaleRefunds,
  REFUND_RECONCILE_BATCH_LIMIT,
  REFUND_RECONCILE_STALE_AFTER_MS,
  type RefundStatus,
} from "@/app/lib/refund-plan";

export class RefundServiceError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "RefundServiceError";
  }
}

/**
 * Monetary refunds are sent to PawaPay only when this is "true". Until the
 * refund flow is verified in the PawaPay sandbox, approvals stay "approved"
 * and nothing is moved.
 */
export function isRefundExecutionEnabled() {
  return process.env.PAWAPAY_REFUNDS_ENABLED?.trim() === "true";
}

type Tx = Prisma.TransactionClient;
/** Neon can be slow to wake; give refund transactions room to start and finish. */
const REFUND_TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;

async function recordEvent(tx: Tx, refundRequestId: number, actorUserId: number | null, action: string, detail = "") {
  await tx.refundRequestEvent.create({
    data: { refundRequestId, actorUserId, action, detail: detail.slice(0, 1000) },
  });
}

async function notifyUser(tx: Tx, userId: number, title: string, message: string, type: "info" | "success" | "warning") {
  await tx.notification.create({ data: { userId, title, message, type } });
}

async function notifyStudent(tx: Tx, studentId: number, title: string, message: string, type: "info" | "success" | "warning") {
  const student = await tx.student.findUnique({ where: { id: studentId }, select: { userId: true } });
  if (student) await notifyUser(tx, student.userId, title, message, type);
}

async function transitionRefund(tx: Tx, id: number, from: RefundStatus, to: RefundStatus, data: Prisma.RefundRequestUpdateManyMutationInput = {}) {
  if (!canTransitionRefund(from, to)) {
    throw new RefundServiceError(`A refund cannot move from ${from} to ${to}.`, 409);
  }
  const changed = await tx.refundRequest.updateMany({
    where: { id, status: from },
    data: { ...data, status: to },
  });
  if (changed.count !== 1) throw new RefundServiceError("This refund was changed by someone else. Reload and try again.", 409);
}

/** Student asks for a monetary refund of a card-paid lesson. */
export async function requestRefund(userId: number, input: { bookingId: number; reason: string }) {
  const reasonError = validateRefundReason(input.reason);
  if (reasonError) throw new RefundServiceError(reasonError, 400);

  return prisma.$transaction(async (tx) => {
    const student = await tx.student.findUnique({ where: { userId }, select: { id: true } });
    if (!student) throw new RefundServiceError("Student profile not found.", 404);

    const booking = await tx.booking.findUnique({
      where: { id: input.bookingId },
      select: { id: true, studentId: true, status: true, attended: true },
    });
    if (!booking || booking.studentId !== student.id) throw new RefundServiceError("Lesson not found.", 404);

    const deposit = await tx.walletTransaction.findFirst({
      where: { bookingId: booking.id, type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL" },
      orderBy: { createdAt: "desc" },
    });
    if (!deposit) throw new RefundServiceError("No card payment was found for this lesson.", 409);

    // Serialise requests for the same payment.
    await tx.$queryRaw`SELECT id FROM "WalletTransaction" WHERE id = ${deposit.id} FOR UPDATE`;

    const openRequest = await tx.refundRequest.findFirst({
      where: { walletTransactionId: deposit.id, status: { in: ["requested", "approved", "processing"] } },
      select: { id: true },
    });
    const earning = await tx.walletTransaction.findUnique({
      where: { idempotencyKey: lessonEarningKey(booking.id) },
      select: { status: true },
    });

    const blocked = refundBlockReason({
      bookingStatus: booking.status,
      attended: booking.attended,
      earningStatus: earning?.status ?? null,
      hasOpenRequest: Boolean(openRequest),
    });
    if (blocked) throw new RefundServiceError(blocked, 409);

    const refund = await tx.refundRequest.create({
      data: {
        studentId: student.id,
        bookingId: booking.id,
        walletTransactionId: deposit.id,
        amount: deposit.amount,
        currency: deposit.currency,
        reason: input.reason.trim(),
        status: "requested",
      },
    });
    await recordEvent(tx, refund.id, userId, "requested", input.reason.trim());

    const admins = await tx.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
    for (const admin of admins) {
      await notifyUser(tx, admin.id, "Refund requested", `Refund request #${refund.id} for lesson #${booking.id} needs review.`, "warning");
    }
    return refund;
  }, REFUND_TX_OPTIONS);
}

export async function listRefundsForStudent(userId: number) {
  const student = await prisma.student.findUnique({ where: { userId }, select: { id: true } });
  if (!student) throw new RefundServiceError("Student profile not found.", 404);
  return prisma.refundRequest.findMany({
    where: { studentId: student.id },
    include: { events: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function listRefundsForAdmin(status?: string) {
  return prisma.refundRequest.findMany({
    where: status ? { status } : {},
    include: { events: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

/**
 * Admin approves or rejects a requested refund. Approval reserves a PawaPay
 * refundId before calling PawaPay, so a lost response can be reconciled later.
 * Approval is not a successful refund: the status only becomes "completed"
 * after PawaPay confirms it.
 */
export async function decideRefund(
  adminUserId: number,
  refundId: number,
  input: { decision: "approve" | "reject"; note?: string },
) {
  const note = (input.note ?? "").trim().slice(0, 500);

  if (input.decision === "reject") {
    return prisma.$transaction(async (tx) => {
      const refund = await tx.refundRequest.findUnique({ where: { id: refundId } });
      if (!refund) throw new RefundServiceError("Refund request not found.", 404);
      await transitionRefund(tx, refundId, refund.status as RefundStatus, "rejected", {
        decisionNote: note,
        decidedByUserId: adminUserId,
      });
      await recordEvent(tx, refundId, adminUserId, "rejected", note);
      await notifyStudent(
        tx,
        refund.studentId,
        "Refund request declined",
        `Your refund request for lesson #${refund.bookingId} was not approved.${note ? ` ${note}` : ""}`,
        "info",
      );
      return { status: "rejected" as const };
    }, REFUND_TX_OPTIONS);
  }

  const reservation = await prisma.$transaction(async (tx) => {
    const refund = await tx.refundRequest.findUnique({ where: { id: refundId } });
    if (!refund) throw new RefundServiceError("Refund request not found.", 404);
    const deposit = await tx.walletTransaction.findUnique({
      where: { id: refund.walletTransactionId },
      select: { pawaPayId: true, amount: true, currency: true },
    });
    if (!deposit?.pawaPayId) throw new RefundServiceError("The original payment has no PawaPay reference.", 409);

    if (!isRefundExecutionEnabled()) {
      await transitionRefund(tx, refundId, "requested", "approved", { decisionNote: note, decidedByUserId: adminUserId });
      await recordEvent(tx, refundId, adminUserId, "approved", `Approved; PawaPay execution is disabled, so no money has been sent. ${note}`.trim());
      await notifyStudent(
        tx,
        refund.studentId,
        "Refund approved",
        `Your refund request for lesson #${refund.bookingId} was approved. The money has not been sent yet; payment is pending.`,
        "info",
      );
      return { status: "approved" as const, executed: false as const };
    }

    const pawaRefundId = randomUUID();
    await transitionRefund(tx, refundId, "requested", "approved", { decisionNote: note, decidedByUserId: adminUserId });
    await transitionRefund(tx, refundId, "approved", "processing", { pawaRefundId, pawaStatus: "PENDING_SUBMISSION" });
    await recordEvent(tx, refundId, adminUserId, "approved", note);
    await recordEvent(tx, refundId, adminUserId, "refund_started", pawaRefundId);
    await notifyStudent(
      tx,
      refund.studentId,
      "Refund in progress",
      `Your refund request for lesson #${refund.bookingId} was approved and is being sent back to your payment account.`,
      "info",
    );
    return { status: "processing" as const, executed: true as const, pawaRefundId, depositId: deposit.pawaPayId, amount: deposit.amount, currency: deposit.currency };
  }, REFUND_TX_OPTIONS);

  if (!reservation.executed) return reservation;

  try {
    const response = await initiateRefund({
      refundId: reservation.pawaRefundId,
      depositId: reservation.depositId,
      amount: formatPawaAmount(reservation.amount, reservation.currency),
      currency: reservation.currency,
    });
    const initiation = typeof response.status === "string" ? response.status : "UNKNOWN";
    if (initiation === "REJECTED") {
      const failure = response.failureReason && typeof response.failureReason === "object"
        ? (response.failureReason as Record<string, unknown>).failureMessage
        : null;
      await failRefund(refundId, adminUserId, typeof failure === "string" ? failure : "PawaPay rejected the refund.");
      return { status: "failed" as const, executed: true as const };
    }
    await prisma.refundRequest.update({ where: { id: refundId }, data: { pawaStatus: initiation } });
    await prisma.refundRequestEvent.create({
      data: { refundRequestId: refundId, actorUserId: null, action: "provider_status", detail: `PENDING_SUBMISSION → ${initiation}` },
    });
    return { status: "processing" as const, executed: true as const, pawaRefundId: reservation.pawaRefundId };
  } catch (error) {
    // Per PawaPay guidance, an error does not prove the refund was not accepted.
    // The refund stays "processing" and is resolved by status sync.
    console.error("Refund initiation uncertain; leaving processing for sync", error instanceof PawaPayError ? error.message : "unknown error");
    return { status: "processing" as const, executed: true as const, pawaRefundId: reservation.pawaRefundId };
  }
}

async function failRefund(
  refundId: number,
  actorUserId: number | null,
  message: string,
  providerTransactionId?: string | null,
) {
  await prisma.$transaction(async (tx) => {
    const refund = await tx.refundRequest.findUnique({ where: { id: refundId }, select: { status: true, studentId: true, bookingId: true } });
    if (!refund || refund.status !== "processing") return;
    await transitionRefund(tx, refundId, "processing", "failed", {
      failureMessage: message.slice(0, 500),
      completedAt: new Date(),
      ...(providerTransactionId ? { providerTransactionId } : {}),
    });
    await recordEvent(tx, refundId, actorUserId, "refund_failed", providerTransactionId ? `${message} (provider transaction ${providerTransactionId})` : message);
    await notifyStudent(
      tx,
      refund.studentId,
      "Refund failed",
      `The refund for lesson #${refund.bookingId} could not be completed. Our team will follow up.`,
      "warning",
    );
  }, REFUND_TX_OPTIONS);
}

export interface RefundSyncResult {
  changed: boolean;
  status: string;
}

/**
 * Re-reads the refund from PawaPay and applies a final status. Used by the
 * refunds callback, the admin sync button and stale-refund reconciliation.
 * Only moves processing refunds forward; a successful refund is only recorded
 * once PawaPay reports COMPLETED.
 */
export async function syncRefundStatus(refundId: number): Promise<RefundSyncResult> {
  const refund = await prisma.refundRequest.findUnique({ where: { id: refundId } });
  if (!refund) return { changed: false, status: "missing" };
  if (!refund.pawaRefundId || refund.status !== "processing") {
    return { changed: false, status: refund.status };
  }

  const remote = await getPawaTransactionStatus("REFUND", refund.pawaRefundId);
  const remoteStatus = typeof remote.status === "string" ? remote.status : "UNKNOWN";
  const providerTransactionId =
    typeof remote.providerTransactionId === "string" && remote.providerTransactionId.trim()
      ? remote.providerTransactionId.trim().slice(0, 200)
      : null;

  if (remoteStatus === "COMPLETED") {
    return prisma.$transaction(async (tx) => {
      const current = await tx.refundRequest.findUnique({ where: { id: refundId }, select: { status: true, studentId: true, bookingId: true } });
      if (!current || current.status !== "processing") {
        return { changed: false as const, status: current?.status ?? "missing" };
      }
      await transitionRefund(tx, refundId, "processing", "completed", {
        pawaStatus: remoteStatus,
        completedAt: new Date(),
        ...(providerTransactionId ? { providerTransactionId } : {}),
      });
      await recordEvent(
        tx,
        refundId,
        null,
        "refund_completed",
        providerTransactionId ? `PawaPay confirmed the refund (provider transaction ${providerTransactionId}).` : "PawaPay confirmed the refund.",
      );
      // Monetary refund path: money is returned, so no lesson credit is issued.
      // Held teacher earnings are reversed and the lesson is marked cancelled.
      const earning = await reverseLessonEarning(tx, { bookingId: current.bookingId });
      if (!earning.reversed) {
        await recordEvent(tx, refundId, null, "manual_settlement_required", "Teacher earnings were not held when the refund completed.");
      }
      await tx.booking.updateMany({
        where: { id: current.bookingId, status: { not: "completed" } },
        data: { status: "cancelled" },
      });
      await notifyStudent(
        tx,
        current.studentId,
        "Refund sent",
        `Your refund for lesson #${current.bookingId} was sent to your mobile money account.`,
        "success",
      );
      return { changed: true as const, status: "completed" };
    }, REFUND_TX_OPTIONS);
  }

  if (remoteStatus === "FAILED") {
    const failure = remote.failureReason && typeof remote.failureReason === "object"
      ? (remote.failureReason as Record<string, unknown>).failureMessage
      : null;
    const before = refund.status;
    await failRefund(refundId, null, typeof failure === "string" ? failure : "PawaPay reported the refund failed.", providerTransactionId);
    const latest = await prisma.refundRequest.findUnique({ where: { id: refundId }, select: { status: true } });
    return { changed: latest?.status !== before, status: latest?.status ?? "failed" };
  }

  // Docs: after an uncertain initiation, NOT_FOUND is the only safe failure signal.
  if (remoteStatus === "NOT_FOUND" && refund.pawaStatus === "PENDING_SUBMISSION") {
    await failRefund(refundId, null, "PawaPay did not find the refund request.", providerTransactionId);
    return { changed: true, status: "failed" };
  }

  await prisma.refundRequest.update({
    where: { id: refundId },
    data: {
      pawaStatus: remoteStatus,
      ...(providerTransactionId ? { providerTransactionId } : {}),
    },
  });
  if (remoteStatus !== "UNKNOWN" && remoteStatus !== refund.pawaStatus) {
    await prisma.refundRequestEvent.create({
      data: {
        refundRequestId: refundId,
        actorUserId: null,
        action: "provider_status",
        detail: `${refund.pawaStatus ?? "PENDING_SUBMISSION"} → ${remoteStatus}`,
      },
    });
  }
  return { changed: false, status: remoteStatus };
}

export async function applyRefundCallback(pawaRefundId: string) {
  const refund = await prisma.refundRequest.findUnique({ where: { pawaRefundId }, select: { id: true } });
  if (!refund) return { matched: false as const };
  const result = await syncRefundStatus(refund.id);
  return { matched: true as const, ...result };
}

/**
 * Re-checks processing refunds that have not moved with PawaPay (missed
 * callbacks). Only reads provider status and applies it — never starts a new
 * refund. Called by the payment-reconciliation cron.
 */
export async function reconcilePendingRefunds(input?: {
  now?: Date;
  staleAfterMs?: number;
  limit?: number;
}) {
  const now = input?.now ?? new Date();
  const staleAfterMs = input?.staleAfterMs ?? REFUND_RECONCILE_STALE_AFTER_MS;
  const limit = input?.limit ?? REFUND_RECONCILE_BATCH_LIMIT;

  const candidates = await prisma.refundRequest.findMany({
    where: {
      status: "processing",
      pawaRefundId: { not: null },
      updatedAt: { lte: new Date(now.getTime() - staleAfterMs) },
    },
    select: { id: true, status: true, pawaRefundId: true, updatedAt: true },
    orderBy: { updatedAt: "asc" },
    take: limit * 4,
  });
  const selected = selectStaleRefunds(candidates, now, staleAfterMs, limit);

  const results: Array<{ id: number; before: string; after?: string; error?: string }> = [];
  for (const candidate of selected) {
    try {
      const outcome = await syncRefundStatus(candidate.id);
      results.push({ id: candidate.id, before: candidate.status, after: outcome.status });
    } catch (error) {
      console.error("Refund reconciliation failed for", candidate.id, error instanceof Error ? error.message : "unknown error");
      results.push({ id: candidate.id, before: candidate.status, error: "PawaPay could not confirm this refund yet. It will be retried." });
    }
  }
  return { processed: results.length, results };
}
