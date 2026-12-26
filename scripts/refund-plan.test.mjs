import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransitionRefund,
  refundBlockReason,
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
