import assert from "node:assert/strict";
import test from "node:test";
import {
  RECONCILE_STALE_AFTER_MS,
  reconcilableStatuses,
  reconcilableTypes,
  selectStaleWalletTransactions,
} from "../app/lib/payment-reconciliation-plan.ts";

const now = new Date("2026-12-28T12:00:00.000Z");
const old = new Date(now.getTime() - RECONCILE_STALE_AFTER_MS - 60_000);
const fresh = new Date(now.getTime() - 60_000);

test("selects only stale deposits and withdrawals in reconcilable states", () => {
  const selected = selectStaleWalletTransactions(
    [
      { id: "dep-pending", type: "PLATFORM_DEPOSIT", status: "PENDING", pawaPayId: "p1", updatedAt: old },
      { id: "dep-processing", type: "PLATFORM_DEPOSIT", status: "PROCESSING", pawaPayId: "p2", updatedAt: old },
      { id: "wd-processing", type: "TEACHER_WITHDRAWAL", status: "PROCESSING", pawaPayId: "p3", updatedAt: old },
      { id: "wd-pending", type: "TEACHER_WITHDRAWAL", status: "PENDING", pawaPayId: "p4", updatedAt: old },
      { id: "dep-successful", type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL", pawaPayId: "p5", updatedAt: old },
      { id: "dep-fresh", type: "PLATFORM_DEPOSIT", status: "PENDING", pawaPayId: "p6", updatedAt: fresh },
      { id: "dep-no-id", type: "PLATFORM_DEPOSIT", status: "PENDING", pawaPayId: null, updatedAt: old },
      { id: "refund", type: "REFUND", status: "PENDING", pawaPayId: "p7", updatedAt: old },
    ],
    now,
  );

  assert.deepEqual(
    selected.map((row) => row.id),
    ["dep-pending", "dep-processing", "wd-processing"],
  );
});

test("processes the oldest stale transactions first and respects the batch limit", () => {
  const candidates = [0, 1, 2, 3].map((index) => ({
    id: `dep-${index}`,
    type: "PLATFORM_DEPOSIT",
    status: "PENDING",
    pawaPayId: `p-${index}`,
    updatedAt: new Date(old.getTime() - index * 60_000),
  }));

  const selected = selectStaleWalletTransactions(candidates, now, RECONCILE_STALE_AFTER_MS, 2);
  assert.deepEqual(
    selected.map((row) => row.id),
    ["dep-3", "dep-2"],
  );
});

test("exposes the types and statuses the cron is allowed to query", () => {
  assert.deepEqual(reconcilableTypes().sort(), ["PLATFORM_DEPOSIT", "TEACHER_WITHDRAWAL"]);
  assert.deepEqual(reconcilableStatuses().sort(), ["PENDING", "PROCESSING"]);
});
