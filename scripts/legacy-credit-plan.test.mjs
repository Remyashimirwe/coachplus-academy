import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLegacyCreditReport,
  parseSubscriptionCycleReference,
  planLegacyCreditAssignments,
} from "../app/lib/legacy-credit-plan.ts";

const sub = (overrides) => ({
  studentId: 1,
  subscriptionId: 10,
  teacherId: 3,
  status: "active",
  credits: 8,
  ...overrides,
});

test("assigns a legacy balance to the single tutor named by subscriptions", () => {
  const [row] = planLegacyCreditAssignments(
    [{ id: 1, studentId: 1, balance: 4 }],
    [sub({ credits: 8 })],
  );
  assert.equal(row.decision, "assign");
  assert.equal(row.teacherId, 3);
  assert.equal(row.courseId, 0);
  assert.deepEqual(row.subscriptionIds, [10]);
});

test("sends balances with several tutors to review instead of guessing", () => {
  const [row] = planLegacyCreditAssignments(
    [{ id: 1, studentId: 1, balance: 2 }],
    [sub({ subscriptionId: 10, teacherId: 3 }), sub({ subscriptionId: 11, teacherId: 9 })],
  );
  assert.equal(row.decision, "review");
  assert.equal(row.teacherId, null);
});

test("sends balances with no subscription to review", () => {
  const [row] = planLegacyCreditAssignments([{ id: 2, studentId: 7, balance: 1 }], []);
  assert.equal(row.decision, "review");
  assert.equal(row.teacherId, null);
});

test("reviews a balance larger than subscription credits (free or manual credit)", () => {
  const [row] = planLegacyCreditAssignments(
    [{ id: 1, studentId: 1, balance: 10 }],
    [sub({ credits: 8 })],
  );
  assert.equal(row.decision, "review");
  assert.equal(row.teacherId, 3);
});

test("skips zero balances", () => {
  const [row] = planLegacyCreditAssignments([{ id: 1, studentId: 1, balance: 0 }], [sub()]);
  assert.equal(row.decision, "skip_zero");
});

test("report totals split balances by decision and never change them", () => {
  const report = buildLegacyCreditReport(
    [
      { id: 1, studentId: 1, balance: 4 },
      { id: 2, studentId: 2, balance: 5 },
      { id: 3, studentId: 3, balance: 0 },
    ],
    [sub({ studentId: 1, credits: 8 })],
    new Date("2026-12-28T00:00:00.000Z"),
  );
  assert.equal(report.totals.accounts, 3);
  assert.equal(report.totals.balance, 9);
  assert.equal(report.totals.assign, 1);
  assert.equal(report.totals.assignBalance, 4);
  assert.equal(report.totals.review, 1);
  assert.equal(report.totals.reviewBalance, 5);
  assert.equal(report.totals.skipZero, 1);
  assert.equal(report.generatedAt, "2026-12-28T00:00:00.000Z");
});

test("parses subscription cycle credit references", () => {
  assert.equal(parseSubscriptionCycleReference("subscription-cycle-42"), 42);
  assert.equal(parseSubscriptionCycleReference("subscription-cycle-0"), null);
  assert.equal(parseSubscriptionCycleReference("booking-7"), null);
  assert.equal(parseSubscriptionCycleReference(""), null);
});

const creditsTxn = (id, accountId, amount, reference) => ({
  id,
  creditAccountId: accountId,
  studentId: 1,
  type: amount >= 0 ? "issued" : "consumed",
  amount,
  reference,
});

test("traces a balance to the subscription cycle that bought it", () => {
  // Student has two subscriptions (tutors 3 and 9), but the credits came from
  // the cycle belonging to tutor 3 only.
  const subs = [
    sub({ subscriptionId: 10, teacherId: 3, credits: 8 }),
    sub({ subscriptionId: 11, teacherId: 9, credits: 8 }),
  ];
  const cycles = [
    { id: 100, subscriptionId: 10 },
    { id: 101, subscriptionId: 11 },
  ];
  const txns = [
    creditsTxn(1, 5, 6, "subscription-cycle-100"),
    creditsTxn(2, 5, -2, "booking-77"),
  ];
  const [row] = planLegacyCreditAssignments(
    [{ id: 5, studentId: 1, balance: 4 }],
    subs,
    cycles,
    txns,
  );
  assert.equal(row.decision, "assign");
  assert.equal(row.category, "assignment");
  assert.equal(row.teacherId, 3);
  assert.deepEqual(row.subscriptionIds, [10]);
  assert.deepEqual(row.linkedCycleIds, [100]);
  assert.equal(row.transactionSum, 4);
  assert.equal(row.sources[0].kind, "subscription_cycle");
  assert.equal(row.sources[1].kind, "booking");
});

test("flags balances with no subscription reference as unmatched", () => {
  const txns = [creditsTxn(1, 5, 3, "booking-77")];
  const [row] = planLegacyCreditAssignments(
    [{ id: 5, studentId: 1, balance: 3 }],
    [sub({ subscriptionId: 10, teacherId: 3, credits: 8 })],
    [],
    txns,
  );
  assert.equal(row.decision, "review");
  assert.equal(row.category, "unmatched");
  assert.equal(row.teacherId, null);
  assert.match(row.discrepancies[0], /No subscription credit transaction/);
});

test("flags balances spanning two tutors' subscription cycles as ambiguous", () => {
  const subs = [
    sub({ subscriptionId: 10, teacherId: 3, credits: 4 }),
    sub({ subscriptionId: 11, teacherId: 9, credits: 4 }),
  ];
  const cycles = [
    { id: 100, subscriptionId: 10 },
    { id: 101, subscriptionId: 11 },
  ];
  const txns = [
    creditsTxn(1, 5, 2, "subscription-cycle-100"),
    creditsTxn(2, 5, 2, "subscription-cycle-101"),
  ];
  const [row] = planLegacyCreditAssignments(
    [{ id: 5, studentId: 1, balance: 4 }],
    subs,
    cycles,
    txns,
  );
  assert.equal(row.decision, "review");
  assert.equal(row.category, "ambiguous");
  assert.equal(row.teacherId, null);
});

test("flags ledger mismatches and excess balances as inconsistent", () => {
  const cycles = [{ id: 100, subscriptionId: 10 }];
  const [mismatch] = planLegacyCreditAssignments(
    [{ id: 5, studentId: 1, balance: 4 }],
    [sub({ credits: 8 })],
    cycles,
    [creditsTxn(1, 5, 5, "subscription-cycle-100")],
  );
  assert.equal(mismatch.decision, "review");
  assert.equal(mismatch.category, "inconsistent");
  assert.equal(mismatch.teacherId, 3);
  assert.match(mismatch.discrepancies.join(" "), /sums to 5/);

  const [excess] = planLegacyCreditAssignments(
    [{ id: 5, studentId: 1, balance: 10 }],
    [sub({ credits: 8 })],
    cycles,
    [creditsTxn(1, 5, 10, "subscription-cycle-100")],
  );
  assert.equal(excess.decision, "review");
  assert.equal(excess.category, "inconsistent");
  assert.match(excess.discrepancies.join(" "), /higher than the 8 credits/);
});

test("report totals also count unmatched, ambiguous and inconsistent balances", () => {
  const report = buildLegacyCreditReport(
    [
      { id: 1, studentId: 1, balance: 4 },
      { id: 2, studentId: 1, balance: 3 },
      { id: 3, studentId: 1, balance: 2 },
    ],
    [
      sub({ subscriptionId: 10, teacherId: 3, credits: 4 }),
      sub({ subscriptionId: 11, teacherId: 9, credits: 4 }),
    ],
    new Date("2026-12-28T00:00:00.000Z"),
    [
      { id: 100, subscriptionId: 10 },
      { id: 101, subscriptionId: 11 },
    ],
    [
      creditsTxn(1, 1, 4, "subscription-cycle-100"),
      creditsTxn(2, 2, 2, "booking-1"),
      creditsTxn(3, 3, 1, "subscription-cycle-100"),
      creditsTxn(4, 3, 1, "subscription-cycle-101"),
    ],
  );
  assert.equal(report.totals.assign, 1);
  assert.equal(report.totals.unmatched, 1);
  assert.equal(report.totals.ambiguous, 1);
  assert.equal(report.totals.unmatched + report.totals.ambiguous + report.totals.inconsistent, report.totals.review);
});
