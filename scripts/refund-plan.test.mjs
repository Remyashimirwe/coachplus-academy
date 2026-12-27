import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransitionRefund,
  REFUND_RECONCILE_STALE_AFTER_MS,
  refundBlockReason,
  selectStaleRefunds,
  serializeRefund,
  validateRefundReason,
} from "../app/lib/refund-plan.ts";

test("refund status moves forward only", () => {
  assert.equal(canTransitionRefund("requested", "approved"), true);
  assert.equal(canTransitionRefund("requested", "rejected"), true);
  assert.equal(canTransitionRefund("approved", "processing"), true);
  assert.equal(canTransitionRefund("processing", "completed"), true);
  assert.equal(canTransitionRefund("rejected", "approved"), false);
  assert.equal(canTransitionRefund("completed", "failed"), false);
  assert.equal(canTransitionRefund("requested", "completed"), false);
  assert.equal(canTransitionRefund("unknown", "approved"), false);
});

test("refund reasons need a real explanation", () => {
  assert.ok(validateRefundReason("short"));
  assert.equal(validateRefundReason("The tutor never joined the lesson."), null);
  assert.ok(validateRefundReason("x".repeat(501)));
});

test("monetary refund is allowed only while teacher earnings are still held", () => {
  const base = { bookingStatus: "confirmed", attended: false, earningStatus: "PENDING", hasOpenRequest: false };
  assert.equal(refundBlockReason(base), null);
  assert.match(refundBlockReason({ ...base, hasOpenRequest: true }), /already open/);
  assert.match(refundBlockReason({ ...base, bookingStatus: "completed" }), /manual settlement/);
  assert.match(refundBlockReason({ ...base, attended: true }), /already taken place/);
  assert.match(refundBlockReason({ ...base, bookingStatus: "cancelled" }), /lesson credit/);
  assert.match(refundBlockReason({ ...base, earningStatus: "SUCCESSFUL" }), /already released/);
});

test("labels never describe an approved refund as already paid", () => {
  assert.match(serializeRefund({
    id: 1,
    bookingId: 2,
    amount: 5000n,
    currency: "RWF",
    reason: "The tutor never joined the lesson.",
    status: "approved",
    decisionNote: "",
    failureMessage: null,
    createdAt: new Date("2026-12-27T10:00:00Z"),
    updatedAt: new Date("2026-12-27T10:00:00Z"),
  }).statusLabel, /awaiting|pending/i);
});

test("serializes provider references, completion time and audit events", () => {
  const serialized = serializeRefund({
    id: 5,
    bookingId: 9,
    amount: 5000n,
    currency: "RWF",
    reason: "Duplicate payment for the lesson.",
    status: "completed",
    decisionNote: "Approved by finance",
    failureMessage: null,
    pawaRefundId: "refund-uuid",
    pawaStatus: "COMPLETED",
    providerTransactionId: "provider-tx-1",
    completedAt: new Date("2026-12-28T12:00:00Z"),
    createdAt: new Date("2026-12-27T10:00:00Z"),
    updatedAt: new Date("2026-12-28T12:00:00Z"),
    events: [
      { id: 1, action: "requested", detail: "reason", actorUserId: 7, createdAt: new Date("2026-12-27T10:00:00Z") },
      { id: 2, action: "refund_completed", detail: "confirmed", actorUserId: null, createdAt: new Date("2026-12-28T12:00:00Z") },
    ],
    student: { id: 3, name: "Diane", email: "diane@example.com" },
    booking: { id: 9, subject: "Maths", status: "cancelled", scheduledAt: new Date("2026-12-29T10:00:00Z") },
    payment: { walletTransactionId: "wt-1", pawaPayId: "dep-1", providerTransactionId: null, pawaPayStatus: "COMPLETED" },
  });
  assert.equal(serialized.amount, "5000");
  assert.equal(serialized.pawaRefundId, "refund-uuid");
  assert.equal(serialized.providerTransactionId, "provider-tx-1");
  assert.equal(serialized.completedAt.toISOString(), "2026-12-28T12:00:00.000Z");
  assert.equal(serialized.events.length, 2);
  assert.equal(serialized.payment.pawaPayId, "dep-1");
  assert.equal(serialized.student.name, "Diane");
});

test("selects only stale processing refunds with a provider id", () => {
  const now = new Date("2026-12-28T12:00:00.000Z");
  const old = new Date(now.getTime() - REFUND_RECONCILE_STALE_AFTER_MS - 60_000);
  const fresh = new Date(now.getTime() - 60_000);
  const selected = selectStaleRefunds(
    [
      { id: 1, status: "processing", pawaRefundId: "r1", updatedAt: old },
      { id: 2, status: "processing", pawaRefundId: "r2", updatedAt: fresh },
      { id: 3, status: "approved", pawaRefundId: null, updatedAt: old },
      { id: 4, status: "processing", pawaRefundId: null, updatedAt: old },
      { id: 5, status: "processing", pawaRefundId: "r5", updatedAt: new Date(old.getTime() - 60_000) },
    ],
    now,
  );
  assert.deepEqual(selected.map((r) => r.id), [5, 1]);
});
