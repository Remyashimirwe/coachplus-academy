import assert from "node:assert/strict";
import test from "node:test";
import {
  buildLegacyCreditReport,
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
