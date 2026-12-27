import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/app/lib/db";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import { recordAdminActivity, type AdminActor } from "@/app/lib/admin-activity";

export class AdminFinanceError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "AdminFinanceError";
  }
}

const TX_OPTIONS = { maxWait: 10_000, timeout: 15_000 } as const;

function str(value: bigint | null | undefined) {
  return (value ?? BigInt(0)).toString();
}

/** Lesson credit accounts with student/tutor context and recent transactions. */
export async function listAdminCreditAccounts(input?: { search?: string; teacherId?: number }) {
  const search = input?.search?.trim();
  const accountWhere: Prisma.LessonCreditAccountWhereInput = {
    ...(typeof input?.teacherId === "number" && Number.isFinite(input.teacherId)
      ? { teacherId: input.teacherId }
      : {}),
    ...(search
      ? {
          OR: [
            { student: { user: { name: { contains: search, mode: "insensitive" } } } },
            { student: { user: { email: { contains: search, mode: "insensitive" } } } },
            { teacher: { user: { name: { contains: search, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };

  const [accounts, totalAgg, legacyAgg] = await Promise.all([
    prisma.lessonCreditAccount.findMany({
      where: accountWhere,
      include: {
        student: { include: { user: { select: { name: true, email: true } } } },
        teacher: { include: { user: { select: { name: true, email: true } } } },
        transactions: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, type: true, amount: true, reference: true, description: true, createdAt: true },
        },
      },
      orderBy: [{ balance: "desc" }, { id: "asc" }],
      take: 200,
    }),
    prisma.lessonCreditAccount.aggregate({ _sum: { balance: true }, _count: { _all: true } }),
    prisma.lessonCreditAccount.aggregate({
      where: { teacherId: null },
      _sum: { balance: true },
      _count: { _all: true },
    }),
  ]);

  return {
    accounts: accounts.map((account) => ({
      id: account.id,
      studentId: account.studentId,
      studentName: account.student.user.name ?? "Student",
      studentEmail: account.student.user.email,
      teacherId: account.teacherId,
      teacherName: account.teacher?.user.name ?? null,
      courseId: account.courseId,
      scope: account.teacherId == null ? "legacy (not spendable)" : account.courseId === 0 ? "Any course" : `Course #${account.courseId}`,
      balance: account.balance,
      recentTransactions: account.transactions,
      createdAt: account.createdAt,
      updatedAt: account.updatedAt,
    })),
    totals: {
      accounts: totalAgg._count._all,
      totalBalance: totalAgg._sum.balance ?? 0,
      legacyAccounts: legacyAgg._count._all,
      legacyBalance: legacyAgg._sum.balance ?? 0,
    },
  };
}

/**
 * Audited admin credit adjustment. Adds a single `adjustment` transaction on
 * the existing lesson credit account (no parallel balance store) and records
 * the actor/reason in the shared admin activity feed. Negative adjustments are
 * refused when they would make the account negative.
 */
export async function adjustLessonCredit(input: {
  accountId: number;
  delta: number;
  reason: string;
  actor: AdminActor;
}) {
  return prisma.$transaction(async (tx) => {
    const account = await tx.lessonCreditAccount.findUnique({
      where: { id: input.accountId },
      include: {
        student: { include: { user: { select: { name: true } } } },
        teacher: { include: { user: { select: { name: true } } } },
      },
    });
    if (!account) throw new AdminFinanceError("Credit account not found.", 404);

    if (input.delta < 0) {
      const changed = await tx.lessonCreditAccount.updateMany({
        where: { id: account.id, balance: { gte: -input.delta } },
        data: { balance: { decrement: -input.delta } },
      });
      if (changed.count !== 1) {
        throw new AdminFinanceError(
          `This adjustment would make the balance negative (current balance ${account.balance}).`,
          409,
        );
      }
    } else {
      await tx.lessonCreditAccount.update({
        where: { id: account.id },
        data: { balance: { increment: input.delta } },
      });
    }

    const updated = await tx.lessonCreditAccount.findUnique({ where: { id: account.id } });
    const reference = `admin-adjust-${randomUUID()}`;
    const transaction = await tx.lessonCreditTransaction.create({
      data: {
        creditAccountId: account.id,
        studentId: account.studentId,
        type: "adjustment",
        amount: input.delta,
        reference,
        description: input.reason,
      },
    });
    await recordAdminActivity(
      {
        actor: input.actor,
        action: "credit.adjusted",
        resourceType: "lesson_credit_account",
        resourceId: account.id,
        summary: `Credit adjustment for ${account.student.user.name ?? "Student"}: ${input.delta > 0 ? "+" : ""}${input.delta} (${input.reason})`,
        metadata: {
          delta: input.delta,
          reason: input.reason,
          before: account.balance,
          after: updated?.balance ?? account.balance,
          teacherName: account.teacher?.user.name ?? null,
        },
      },
      tx,
    );
    return { account: updated, transaction };
  }, TX_OPTIONS);
}

/**
 * Financial report computed from the existing ledger, wallet transaction,
 * subscription, booking and credit tables. Read-only; no new financial records.
 */
export async function getAdminFinancialReport() {
  const currency = getWalletCurrency();
  const [
    deposits,
    refundsCompleted,
    refundStatus,
    earningsSuccess,
    earningsPending,
    withdrawalsSuccess,
    withdrawalsOpen,
    commission,
    subscriptionsByStatus,
    paidCycles,
    bookingsByStatus,
    creditTotals,
    legacyCreditTotals,
    commissionRates,
  ] = await Promise.all([
    prisma.walletTransaction.aggregate({
      where: { type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL" },
      _sum: { amount: true, netAmount: true, developerCommissionAmount: true, pawaPayProcessingFeeAmount: true },
      _count: { _all: true },
    }),
    prisma.refundRequest.aggregate({
      where: { status: "completed" },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.refundRequest.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true } }),
    prisma.walletTransaction.aggregate({
      where: { type: "TEACHER_EARNING", status: "SUCCESSFUL" },
      _sum: { netAmount: true },
      _count: { _all: true },
    }),
    prisma.walletTransaction.aggregate({
      where: { type: "TEACHER_EARNING", status: "PENDING" },
      _sum: { netAmount: true },
      _count: { _all: true },
    }),
    prisma.walletTransaction.aggregate({
      where: { type: "TEACHER_WITHDRAWAL", status: "SUCCESSFUL" },
      _sum: { amount: true, netAmount: true },
      _count: { _all: true },
    }),
    prisma.walletTransaction.aggregate({
      where: { type: "TEACHER_WITHDRAWAL", status: { in: ["PENDING", "PROCESSING"] } },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.developerCommissionLedger.aggregate({ where: { currency }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.subscription.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.subscriptionCycle.aggregate({ where: { status: "paid" }, _sum: { amountPaid: true }, _count: { _all: true } }),
    prisma.booking.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.lessonCreditAccount.aggregate({ _sum: { balance: true }, _count: { _all: true } }),
    prisma.lessonCreditAccount.aggregate({ where: { teacherId: null }, _sum: { balance: true }, _count: { _all: true } }),
    prisma.walletTransaction.findMany({
      where: { type: "PLATFORM_DEPOSIT", status: "SUCCESSFUL", developerCommissionRateBps: { gt: 0 } },
      select: { developerCommissionRateBps: true },
      distinct: ["developerCommissionRateBps"],
      take: 10,
    }),
  ]);

  const refundsByStatus = Object.fromEntries(
    refundStatus.map((row) => [
      row.status,
      { count: row._count._all, amount: str(row._sum.amount) },
    ]),
  );
  const subscriptionCounts = Object.fromEntries(
    subscriptionsByStatus.map((row) => [row.status, row._count._all]),
  );
  const bookingCounts = Object.fromEntries(
    bookingsByStatus.map((row) => [row.status, row._count._all]),
  );

  const depositsCollected = deposits._sum.amount ?? BigInt(0);
  const refundsPaid = refundsCompleted._sum.amount ?? BigInt(0);

  return {
    generatedAt: new Date().toISOString(),
    currency,
    revenue: {
      depositsCollected: str(depositsCollected),
      depositCount: deposits._count._all,
      netDepositsAfterFees: str(deposits._sum.netAmount),
      developerCommissionCollected: str(deposits._sum.developerCommissionAmount),
      payoutProcessingFeesEstimated: str(deposits._sum.pawaPayProcessingFeeAmount),
      refundsPaid: str(refundsPaid),
      completedRefundCount: refundsCompleted._count._all,
      netRevenueAfterRefunds: str(depositsCollected - refundsPaid),
      subscriptionPaymentsCollected: str(paidCycles._sum.amountPaid),
      paidSubscriptionCycles: paidCycles._count._all,
    },
    teacherFinances: {
      releasedEarnings: str(earningsSuccess._sum.netAmount),
      releasedEarningCount: earningsSuccess._count._all,
      pendingEarnings: str(earningsPending._sum.netAmount),
      pendingEarningCount: earningsPending._count._all,
      paidWithdrawals: str(withdrawalsSuccess._sum.amount),
      paidWithdrawalCount: withdrawalsSuccess._count._all,
      pendingWithdrawals: str(withdrawalsOpen._sum.amount),
      pendingWithdrawalCount: withdrawalsOpen._count._all,
      commissionRecorded: str(commission._sum.amount),
      commissionEntryCount: commission._count._all,
      observedCommissionRatesBps: commissionRates.map((row) => row.developerCommissionRateBps),
    },
    operations: {
      subscriptions: {
        total: subscriptionsByStatus.reduce((sum, row) => sum + row._count._all, 0),
        byStatus: subscriptionCounts,
      },
      bookings: {
        total: bookingsByStatus.reduce((sum, row) => sum + row._count._all, 0),
        byStatus: bookingCounts,
      },
      refunds: {
        total: refundStatus.reduce((sum, row) => sum + row._count._all, 0),
        byStatus: refundsByStatus,
      },
      lessonCredits: {
        accounts: creditTotals._count._all,
        outstandingCredits: creditTotals._sum.balance ?? 0,
        legacyAccounts: legacyCreditTotals._count._all,
        legacyCredits: legacyCreditTotals._sum.balance ?? 0,
      },
    },
  };
}
