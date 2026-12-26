import assert from "node:assert/strict";
import test from "node:test";
import {
  addSubscriptionPeriod,
  consumeLessonCredit,
  creditsForWeeklyLessons,
  ensurePendingSubscriptionCycle,
  markSubscriptionPaymentFailed,
  refundLessonCreditForBooking,
  settleVerifiedPaymentLinks,
  SubscriptionServiceError,
  subscriptionPeriodPrice,
} from "../app/lib/subscription-service.ts";

function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && "not" in value) {
      return row[key] !== value.not;
    }
    if (value && typeof value === "object" && "gte" in value) {
      return row[key] >= value.gte;
    }
    if (Array.isArray(value)) return value.includes(row[key]);
    return row[key] === value;
  });
}

function applyData(row, data) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "increment" in value) {
      row[key] = (row[key] ?? 0) + value.increment;
    } else if (value && typeof value === "object" && "decrement" in value) {
      row[key] = (row[key] ?? 0) - value.decrement;
    } else {
      row[key] = value;
    }
  }
}

function createFakeTx(seed) {
  const db = structuredClone(seed);
  let nextCycleId = 100;

  return {
    $queryRaw: async () => [],
    db,
    booking: {
      async findUnique({ where }) {
        return db.bookings.find((row) => row.id === where.id) ?? null;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const row of db.bookings) {
          if (!matches(row, where)) continue;
          applyData(row, data);
          count++;
        }
        return { count };
      },
    },
    lessonCreditAccount: {
      async findFirst({ where }) {
        return db.creditAccounts.find((row) => matches(row, where)) ?? null;
      },
      async create({ data }) {
        const created = { id: db.creditAccounts.length + 1, ...data };
        db.creditAccounts.push(created);
        return created;
      },
      async update({ where, data }) {
        const account = db.creditAccounts.find((row) => row.id === where.id);
        if (!account) throw new Error("credit account missing");
        applyData(account, data);
        return account;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const row of db.creditAccounts) {
          if (!matches(row, where)) continue;
          applyData(row, data);
          count++;
        }
        return { count };
      },
    },
    lessonCreditTransaction: {
      async findFirst({ where }) {
        return db.creditTransactions.find((row) => matches(row, where)) ?? null;
      },
      async create({ data }) {
        const created = { id: db.creditTransactions.length + 1, ...data };
        db.creditTransactions.push(created);
        return created;
      },
    },
    subscription: {
      async findUnique({ where }) {
        return db.subscriptions.find((row) => row.id === where.id) ?? null;
      },
      async update({ where, data }) {
        const sub = db.subscriptions.find((row) => row.id === where.id);
        if (!sub) throw new Error("subscription missing");
        applyData(sub, data);
        return sub;
      },
    },
    subscriptionCycle: {
      async findFirst({ where }) {
        return db.cycles.find((row) => matches(row, where)) ?? null;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const row of db.cycles) {
          if (!matches(row, where)) continue;
          applyData(row, data);
          count++;
        }
        return { count };
      },
      async create({ data }) {
        const created = { id: nextCycleId++, ...data };
        db.cycles.push(created);
        return created;
      },
    },
  };
}

function seedState() {
  const periodStart = new Date("2026-12-26T00:00:00.000Z");
  const periodEnd = addSubscriptionPeriod(periodStart);
  return {
    periodEnd,
    state: {
      bookings: [
        { id: 7, studentId: 5, teacherId: 3, status: "pending", price: 12000n, currency: "RWF" },
      ],
      creditAccounts: [],
      creditTransactions: [],
      subscriptions: [
        {
          id: 2,
          studentId: 5,
          teacherId: 3,
          weeklyLessons: 2,
          pricePerPeriod: 40000n,
          currency: "RWF",
          status: "pending_payment",
          nextBillingAt: null,
          credits: 0,
        },
      ],
      cycles: [
        {
          id: 11,
          subscriptionId: 2,
          periodStart,
          periodEnd,
          status: "pending",
          creditsIssued: 0,
          amountPaid: 0n,
          currency: "RWF",
        },
      ],
    },
  };
}

test("computes subscription pricing, credits and periods server-side", () => {
  assert.equal(creditsForWeeklyLessons(1), 4);
  assert.equal(creditsForWeeklyLessons(3), 12);
  assert.equal(subscriptionPeriodPrice(5000n, 2), 40000n);
  assert.equal(subscriptionPeriodPrice(5000n, 5), 100000n);

  const start = new Date("2026-12-26T00:00:00.000Z");
  const end = addSubscriptionPeriod(start);
  assert.equal(end.getTime() - start.getTime(), 28 * 24 * 60 * 60 * 1000);
});

test("settles a verified payment exactly once for booking and subscription", async () => {
  const { state, periodEnd } = seedState();
  const tx = createFakeTx(state);
  const payment = {
    id: "wt1",
    amount: 40000n,
    currency: "RWF",
    pawaPayId: "pp-1",
    bookingId: 7,
    subscriptionId: 2,
  };

  const first = await settleVerifiedPaymentLinks(tx, payment);

  assert.equal(first.booking.confirmed, true);
  assert.equal(first.booking.creditsIssued, 0);
  assert.equal(first.subscription.settled, true);
  assert.equal(first.subscription.creditsIssued, 8);
  assert.equal(first.subscription.status, "active");

  assert.equal(tx.db.bookings[0].status, "confirmed");
  assert.equal(tx.db.creditAccounts[0].balance, 8);
  assert.deepEqual(
    tx.db.creditTransactions.map((row) => row.reference).sort(),
    ["subscription-cycle-11"],
  );
  assert.equal(tx.db.creditTransactions[0].creditAccountId, tx.db.creditAccounts[0].id);

  assert.equal(tx.db.subscriptions[0].status, "active");
  assert.equal(tx.db.subscriptions[0].credits, 8);
  assert.equal(tx.db.subscriptions[0].nextBillingAt.getTime(), periodEnd.getTime());
  assert.equal(tx.db.cycles[0].status, "paid");
  assert.equal(tx.db.cycles[0].creditsIssued, 8);
  assert.equal(tx.db.cycles[0].amountPaid, 40000n);
  assert.equal(tx.db.cycles[0].pawaPayId, "pp-1");

  // A repeated verification/webhook delivery must not grant credits again.
  const second = await settleVerifiedPaymentLinks(tx, payment);
  assert.equal(second.booking.confirmed, false);
  assert.equal(second.booking.creditsIssued, 0);
  assert.equal(second.subscription.settled, false);
  assert.equal(second.subscription.alreadySettled, true);
  assert.equal(second.subscription.creditsIssued, 0);
  assert.equal(tx.db.creditAccounts[0].balance, 8);
  assert.equal(tx.db.subscriptions[0].credits, 8);
  assert.equal(tx.db.cycles.length, 1);
  assert.equal(tx.db.creditTransactions.length, 1);
});

test("a paid single lesson does not mint a spendable credit", async () => {
  const { state } = seedState();
  const tx = createFakeTx(state);

  const result = await settleVerifiedPaymentLinks(tx, {
    id: "wt-single",
    amount: 12000n,
    currency: "RWF",
    pawaPayId: "pp-single",
    bookingId: 7,
    subscriptionId: null,
  });

  assert.equal(result.booking.confirmed, true);
  assert.equal(result.booking.creditsIssued, 0);
  assert.equal(tx.db.creditTransactions.length, 0);
  assert.equal(tx.db.creditAccounts.length, 0);
});

test("spends one credit per credit-funded booking and never below zero", async () => {
  const { state } = seedState();
  state.creditAccounts.push({ id: 1, studentId: 5, teacherId: 3, courseId: 0, balance: 1 });
  const tx = createFakeTx(state);

  const first = await consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 7 });
  assert.equal(first.consumed, true);
  assert.equal(tx.db.creditAccounts[0].balance, 0);
  assert.equal(tx.db.creditTransactions[0].type, "consumed");
  assert.equal(tx.db.creditTransactions[0].amount, -1);

  const repeat = await consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 7 });
  assert.equal(repeat.alreadyConsumed, true);
  assert.equal(tx.db.creditAccounts[0].balance, 0);

  await assert.rejects(
    () => consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 8 }),
    (error) =>
      error instanceof SubscriptionServiceError &&
      error.status === 409 &&
      error.extra?.code === "NO_CREDITS",
  );
  assert.equal(tx.db.creditAccounts[0].balance, 0);
  assert.equal(tx.db.creditTransactions.length, 1);
});

test("refunds a credit once when a credit-funded booking is cancelled", async () => {
  const { state } = seedState();
  state.creditAccounts.push({ id: 1, studentId: 5, teacherId: 3, courseId: 0, balance: 1 });
  const tx = createFakeTx(state);
  await consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 7 });

  const refund = await refundLessonCreditForBooking(tx, { studentId: 5, teacherId: 3, bookingId: 7 });
  assert.equal(refund.refunded, true);
  assert.equal(tx.db.creditAccounts[0].balance, 1);

  const again = await refundLessonCreditForBooking(tx, { studentId: 5, teacherId: 3, bookingId: 7 });
  assert.equal(again.refunded, false);
  assert.equal(again.reason, "already_refunded");
  assert.equal(tx.db.creditAccounts[0].balance, 1);
});

test("keeps credits scoped to the teacher they were bought for", async () => {
  const { state } = seedState();
  state.creditAccounts.push({ id: 1, studentId: 5, teacherId: 3, courseId: 0, balance: 2 });
  const tx = createFakeTx(state);

  await assert.rejects(
    () => consumeLessonCredit(tx, { studentId: 5, teacherId: 9, bookingId: 21 }),
    (error) => error instanceof SubscriptionServiceError && error.extra?.code === "NO_CREDITS",
  );
  assert.equal(tx.db.creditAccounts[0].balance, 2);
  assert.equal(tx.db.creditTransactions.length, 0);

  const spent = await consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 21 });
  assert.equal(spent.consumed, true);
  assert.equal(tx.db.creditAccounts[0].balance, 1);
});

test("issues subscription credits to the subscribed teacher's account only", async () => {
  const { state } = seedState();
  state.creditAccounts.push({ id: 1, studentId: 5, teacherId: 9, courseId: 0, balance: 4 });
  const tx = createFakeTx(state);

  await settleVerifiedPaymentLinks(tx, {
    id: "wt-scope",
    amount: 40000n,
    currency: "RWF",
    pawaPayId: "pp-scope",
    bookingId: null,
    subscriptionId: 2,
  });

  const other = tx.db.creditAccounts.find((row) => row.teacherId === 9);
  const subscribed = tx.db.creditAccounts.find((row) => row.teacherId === 3);
  assert.equal(other.balance, 4);
  assert.equal(subscribed.balance, 8);
});

test("returns a refunded credit to the account it was spent from", async () => {
  const { state } = seedState();
  state.creditAccounts.push({ id: 1, studentId: 5, teacherId: 3, courseId: 0, balance: 1 });
  const tx = createFakeTx(state);
  await consumeLessonCredit(tx, { studentId: 5, teacherId: 3, bookingId: 33 });

  const refund = await refundLessonCreditForBooking(tx, { studentId: 5, bookingId: 33 });
  assert.equal(refund.refunded, true);
  assert.equal(tx.db.creditAccounts.length, 1);
  assert.equal(tx.db.creditAccounts[0].balance, 1);
  assert.equal(tx.db.creditTransactions.at(-1).creditAccountId, 1);
});

test("does not refund bookings that were not paid with a credit", async () => {
  const { state } = seedState();
  const tx = createFakeTx(state);

  const result = await refundLessonCreditForBooking(tx, { studentId: 5, teacherId: 3, bookingId: 7 });
  assert.equal(result.refunded, false);
  assert.equal(result.reason, "not_credit_funded");
  assert.equal(tx.db.creditTransactions.length, 0);
});

test("does not activate a cancelled subscription on a late payment", async () => {
  const { state } = seedState();
  state.subscriptions[0].status = "cancelled";
  const tx = createFakeTx(state);

  const result = await settleVerifiedPaymentLinks(tx, {
    id: "wt2",
    amount: 40000n,
    currency: "RWF",
    pawaPayId: "pp-2",
    bookingId: null,
    subscriptionId: 2,
  });

  assert.equal(result.subscription.settled, false);
  assert.equal(result.subscription.creditsIssued, 0);
  assert.equal(tx.db.subscriptions[0].status, "cancelled");
  assert.equal(tx.db.subscriptions[0].credits, 0);
  assert.equal(tx.db.creditAccounts.length, 0);
  assert.equal(tx.db.creditTransactions.length, 0);
});

test("does not confirm or credit a cancelled booking on a late payment", async () => {
  const { state } = seedState();
  state.bookings[0].status = "cancelled";
  const tx = createFakeTx(state);

  const result = await settleVerifiedPaymentLinks(tx, {
    id: "wt3",
    amount: 12000n,
    currency: "RWF",
    pawaPayId: "pp-3",
    bookingId: 7,
    subscriptionId: null,
  });

  assert.equal(result.booking.confirmed, false);
  assert.equal(result.booking.creditsIssued, 0);
  assert.equal(tx.db.bookings[0].status, "cancelled");
  assert.equal(tx.db.creditAccounts.length, 0);
  assert.equal(tx.db.creditTransactions.length, 0);
});

test("marks a failed renewal past_due and keeps pending_payment retryable", async () => {
  const { state } = seedState();
  const tx = createFakeTx(state);

  const pendingResult = await markSubscriptionPaymentFailed(tx, { subscriptionId: 2 });
  assert.equal(pendingResult.status, "pending_payment");
  assert.equal(tx.db.cycles[0].status, "failed");
  assert.equal(tx.db.subscriptions[0].status, "pending_payment");
  assert.equal(tx.db.subscriptions[0].credits, 0);

  tx.db.subscriptions[0].status = "active";
  tx.db.subscriptions[0].nextBillingAt = new Date("2026-12-01T00:00:00.000Z");
  tx.db.cycles.push({
    id: 12,
    subscriptionId: 2,
    periodStart: new Date("2026-12-26T00:00:00.000Z"),
    periodEnd: addSubscriptionPeriod(new Date("2026-12-26T00:00:00.000Z")),
    status: "pending",
    creditsIssued: 0,
    amountPaid: 0n,
    currency: "RWF",
  });

  const renewalResult = await markSubscriptionPaymentFailed(tx, { subscriptionId: 2 });
  assert.equal(renewalResult.status, "past_due");
  assert.equal(tx.db.subscriptions[0].status, "past_due");
  assert.equal(tx.db.cycles.find((cycle) => cycle.id === 12).status, "failed");
});

test("reuses an existing pending cycle instead of creating duplicates", async () => {
  const { state } = seedState();
  const tx = createFakeTx(state);
  const existing = await ensurePendingSubscriptionCycle(tx, { id: 2, currency: "RWF" });
  assert.equal(existing.id, 11);
  assert.equal(tx.db.cycles.length, 1);

  tx.db.cycles[0].status = "failed";
  const created = await ensurePendingSubscriptionCycle(tx, { id: 2, currency: "RWF" });
  assert.equal(created.subscriptionId, 2);
  assert.equal(created.status, "pending");
  assert.equal(created.creditsIssued, 0);
  assert.equal(created.amountPaid, 0n);
  assert.equal(tx.db.cycles.length, 2);
});
