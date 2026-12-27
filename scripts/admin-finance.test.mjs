import assert from "node:assert/strict";
import test from "node:test";
import {
  CREDIT_ADJUSTMENT_MAX_ABS,
  parseCreditAdjustmentInput,
} from "../app/lib/admin-credit-plan.ts";

test("accepts valid credit adjustments with a reason", () => {
  const parsed = parseCreditAdjustmentInput({
    accountId: 4,
    delta: -2,
    reason: "  Correction after payment audit  ",
  });
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.value, {
    accountId: 4,
    delta: -2,
    reason: "Correction after payment audit",
  });
});

test("rejects missing reasons, zero deltas, bad accounts and huge adjustments", () => {
  assert.equal(parseCreditAdjustmentInput({ accountId: 4, delta: 1, reason: "no" }).ok, false);
  assert.equal(parseCreditAdjustmentInput({ accountId: 4, delta: 0, reason: "Valid reason" }).ok, false);
  assert.equal(parseCreditAdjustmentInput({ accountId: 0, delta: 1, reason: "Valid reason" }).ok, false);
  assert.equal(parseCreditAdjustmentInput({ accountId: 4, delta: 1.5, reason: "Valid reason" }).ok, false);
  assert.equal(
    parseCreditAdjustmentInput({ accountId: 4, delta: CREDIT_ADJUSTMENT_MAX_ABS + 1, reason: "Valid reason" }).ok,
    false,
  );
  assert.equal(parseCreditAdjustmentInput(null).ok, false);
});
