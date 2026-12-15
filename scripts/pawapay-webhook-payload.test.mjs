import assert from "node:assert/strict";
import test from "node:test";
import { getPawaPayCallbackId } from "../app/lib/pawapay-webhook-payload.ts";

test("extracts operation-specific PawaPay callback IDs", () => {
  assert.equal(getPawaPayCallbackId("deposits", { depositId: "deposit-123" }), "deposit-123");
  assert.equal(getPawaPayCallbackId("payouts", { payoutId: "payout-123" }), "payout-123");
  assert.equal(getPawaPayCallbackId("refunds", { refundId: "refund-123" }), "refund-123");
  assert.equal(getPawaPayCallbackId("checkouts", { checkoutId: "checkout-123" }), "checkout-123");
});

test("rejects malformed or unexpected callback identifiers", () => {
  assert.equal(getPawaPayCallbackId("deposits", { payoutId: "wrong-operation" }), null);
  assert.equal(getPawaPayCallbackId("deposits", { depositId: " bad-id " }), "bad-id");
  assert.equal(getPawaPayCallbackId("deposits", { depositId: "bad/id" }), null);
  assert.equal(getPawaPayCallbackId("deposits", { depositId: "x".repeat(129) }), null);
  assert.equal(getPawaPayCallbackId("checkouts", null), null);
});