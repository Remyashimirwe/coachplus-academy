import "server-only";

import { randomUUID } from "node:crypto";
import { LedgerAccountType, Prisma, WalletTransactionStatus, WalletTransactionType } from "@prisma/client";
import { prisma } from "@/app/lib/db";
import {
  assertPawaPayConfigured,
  assertProviderSupports,
  getPawaTransactionStatus,
  initiateDeposit,
  initiatePayout,
  PawaPayError,
} from "@/app/lib/pawapay";
import {
  calculatePlatformDepositAmounts,
  calculateWithdrawalAmounts,
  formatMinorUnits,
  formatPawaAmount,
  getWalletCurrency,
  parseCommissionBasisPoints,
  parseMoneyToMinorUnits,
} from "@/app/lib/wallet-money";
import {
  markSubscriptionPaymentFailed,
  settleVerifiedPaymentLinks,
} from "@/app/lib/subscription-service";

type TransactionClient = Prisma.TransactionClient;

// Wallet transactions run a dozen sequential round trips against the remote
// (Neon) database. Prisma's 5s interactive-transaction default can expire on
// the last query, silently rolling back approvals and reconciliations with
// P2028, so give these transactions the same headroom as the connection pool.
const WALLET_TRANSACTION_OPTIONS = { maxWait: 15_000, timeout: 30_000 } as const;

type LedgerLine = {
  code: string;
  label: string;
  type: LedgerAccountType;
  debit: bigint;
  credit: bigint;
};

export class WalletServiceError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "WalletServiceError";
  }
}

function amountValue(amount: bigint) {
  return amount.toString();
}

function teacherAvailableAccount(teacherId: number) {
  return { code: `TEACHER_AVAILABLE_${teacherId}`, label: `Teacher ${teacherId} available wallet`, type: LedgerAccountType.LIABILITY };
}

function teacherReservedAccount(teacherId: number) {
  return { code: `TEACHER_RESERVED_${teacherId}`, label: `Teacher ${teacherId} reserved wallet`, type: LedgerAccountType.LIABILITY };
}

async function ensureWallet(tx: TransactionClient, teacherId: number) {
  const currency = getWalletCurrency();
  const wallet = await tx.wallet.upsert({
    where: { teacherId },
    update: {},
    create: { teacherId, currency },
  });
  if (wallet.currency !== currency) {
    throw new WalletServiceError("The teacher wallet currency does not match the configured PawaPay currency.", 409);
  }
  return wallet;
}

async function ensurePlatformWallet(tx: TransactionClient) {
  const currency = getWalletCurrency();
  const wallet = await tx.platformWallet.upsert({
    where: { id: "platform" },
    update: {},
    create: { id: "platform", currency },
  });
  if (wallet.currency !== currency) {
    throw new WalletServiceError("The platform wallet currency does not match the configured PawaPay currency.", 409);
  }
  return wallet;
}

async function postLedger(
  tx: TransactionClient,
  walletTransactionId: string,
  description: string,
  inputLines: LedgerLine[],
) {
  const lines = inputLines.filter((line) => line.debit > BigInt(0) || line.credit > BigInt(0));
  const debits = lines.reduce((total, line) => total + line.debit, BigInt(0));
  const credits = lines.reduce((total, line) => total + line.credit, BigInt(0));
  if (!lines.length || debits <= BigInt(0) || debits !== credits || lines.some((line) => line.debit < BigInt(0) || line.credit < BigInt(0) || (line.debit > BigInt(0) && line.credit > BigInt(0)))) {
    throw new Error("Unbalanced wallet ledger posting.");
  }

  const ledgerTransaction = await tx.ledgerTransaction.create({
    data: { walletTransactionId, description },
  });

  for (const line of lines) {
    const account = await tx.ledgerAccount.upsert({
      where: { code: line.code },
      update: {},
      create: { code: line.code, type: line.type, label: line.label },
    });
    if (account.type !== line.type) throw new Error(`Ledger account ${line.code} has an invalid account type.`);
  }

  await tx.ledgerEntry.createMany({
    data: lines.map((line) => ({
      ledgerTransactionId: ledgerTransaction.id,
      accountCode: line.code,
      debitAmount: line.debit,
      creditAmount: line.credit,
    })),
  });
}

async function recordDeveloperCommission(tx: TransactionClient, transaction: {
  id: string;
  developerCommissionAmount: bigint;
  developerCommissionRateBps: number;
  currency: string;
}) {
  if (transaction.developerCommissionAmount <= BigInt(0)) return;
  await tx.developerCommissionLedger.create({
    data: {
      walletTransactionId: transaction.id,
      amount: transaction.developerCommissionAmount,
      rateBps: transaction.developerCommissionRateBps,
      currency: transaction.currency,
    },
  });
}

async function getWalletSettings() {
  const setting = await prisma.setting.findUnique({
    where: { key: "wallet_manual_withdrawal_approval" },
    select: { value: true },
  });
  return {
    manualWithdrawalApproval: (setting?.value ?? "true") === "true",
  };
}

function getWalletFeeRates() {
  return {
    developerCommissionBps: walletCommissionBasisPoints(process.env.DEVELOPER_COMMISSION_PERCENT?.trim() || "0"),
    pawaPayProcessingFeeBps: walletCommissionBasisPoints(process.env.PAWAPAY_PROCESSING_FEE_PERCENT?.trim() || "0"),
  };
}

function formatPlatformDepositRequestAmount(transaction: {
  amount: bigint;
  netAmount: bigint;
  pawaPayProcessingFeeAmount: bigint;
  developerCommissionAmount: bigint;
  currency: string;
}) {
  const amount = transaction.netAmount === transaction.amount
    ? transaction.amount + transaction.pawaPayProcessingFeeAmount + transaction.developerCommissionAmount
    : transaction.amount;
  return formatPawaAmount(amount, transaction.currency);
}

function publicTransaction(transaction: {
  id: string;
  type: WalletTransactionType;
  status: WalletTransactionStatus;
  amount: bigint;
  pawaPayProcessingFeeAmount: bigint;
  developerCommissionAmount: bigint;
  netAmount: bigint;
  currency: string;
  provider: string | null;
  phoneNumber: string | null;
  pawaPayId: string | null;
  providerTransactionId: string | null;
  pawaPayStatus: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  description: string | null;
  createdAt: Date;
  completedAt: Date | null;
  teacher?: { user: { name: string; email: string } } | null;
  developerCommissionLedger?: { amount: bigint; rateBps: number; currency: string; createdAt: Date } | null;
  ledgerTransactions?: Array<{
    reference: string;
    description: string;
    createdAt: Date;
    entries: Array<{
      accountCode: string;
      debitAmount: bigint;
      creditAmount: bigint;
      account: { type: LedgerAccountType; label: string };
    }>;
  }>;
}) {
  return {
    id: transaction.id,
    type: transaction.type,
    status: transaction.status,
    amount: amountValue(transaction.amount),
    pawaPayProcessingFeeAmount: amountValue(transaction.pawaPayProcessingFeeAmount),
    developerCommissionAmount: amountValue(transaction.developerCommissionAmount),
    netAmount: amountValue(transaction.netAmount),
    currency: transaction.currency,
    provider: transaction.provider,
    phoneNumber: transaction.phoneNumber,
    pawaPayId: transaction.pawaPayId,
    providerTransactionId: transaction.providerTransactionId,
    pawaPayStatus: transaction.pawaPayStatus,
    failureCode: transaction.failureCode,
    failureMessage: transaction.failureMessage,
    description: transaction.description,
    createdAt: transaction.createdAt.toISOString(),
    completedAt: transaction.completedAt?.toISOString() ?? null,
    developerCommissionLedger: transaction.developerCommissionLedger ? {
      amount: amountValue(transaction.developerCommissionLedger.amount),
      rateBps: transaction.developerCommissionLedger.rateBps,
      currency: transaction.developerCommissionLedger.currency,
      createdAt: transaction.developerCommissionLedger.createdAt.toISOString(),
    } : null,
    ledgerTransactions: transaction.ledgerTransactions?.map((ledgerTransaction) => ({
      reference: ledgerTransaction.reference,
      description: ledgerTransaction.description,
      createdAt: ledgerTransaction.createdAt.toISOString(),
      entries: ledgerTransaction.entries.map((entry) => ({
        accountCode: entry.accountCode,
        accountType: entry.account.type,
        accountLabel: entry.account.label,
        debitAmount: amountValue(entry.debitAmount),
        creditAmount: amountValue(entry.creditAmount),
      })),
    })),
    teacher: transaction.teacher ? {
      name: transaction.teacher.user.name,
      email: transaction.teacher.user.email,
    } : null,
  };
}

export async function getTeacherWallet(userId: number, cursor?: string) {
  const teacher = await prisma.teacher.findUnique({ where: { userId }, select: { id: true } });
  if (!teacher) throw new WalletServiceError("Teacher profile not found.", 404);

  const wallet = await prisma.$transaction((tx) => ensureWallet(tx, teacher.id));
  const pageSize = 30;
  const transactions = await prisma.walletTransaction.findMany({
    where: { teacherId: teacher.id },
    include: { developerCommissionLedger: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const hasMore = transactions.length > pageSize;
  const items = transactions.slice(0, pageSize);
  return {
    wallet: {
      currency: wallet.currency,
      availableBalance: amountValue(wallet.availableBalance),
      pendingBalance: amountValue(wallet.pendingBalance),
      totalEarned: amountValue(wallet.totalEarned),
      totalWithdrawn: amountValue(wallet.totalWithdrawn),
    },
    transactions: items.map(publicTransaction),
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    settings: await getWalletSettings(),
    feeRates: getWalletFeeRates(),
  };
}

export async function getAdminWalletDashboard(cursor?: string) {
  const currency = getWalletCurrency();
  const [teachers, commission, settings, transactions, pendingCount, accountingSnapshot] = await Promise.all([
    prisma.teacher.findMany({
      orderBy: { user: { name: "asc" } },
      select: {
        id: true,
        phone: true,
        user: { select: { id: true, name: true, email: true } },
        wallet: { select: { currency: true, availableBalance: true, pendingBalance: true, totalEarned: true, totalWithdrawn: true } },
      },
    }),
    prisma.developerCommissionLedger.aggregate({
      where: { currency },
      _sum: { amount: true },
    }),
    getWalletSettings(),
    prisma.walletTransaction.findMany({
      include: {
        teacher: { include: { user: { select: { name: true, email: true } } } },
        developerCommissionLedger: true,
        ledgerTransactions: {
          include: { entries: { include: { account: { select: { type: true, label: true } } } } },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.walletTransaction.count({ where: { status: { in: ["PENDING", "PROCESSING"] } } }),
    prisma.$transaction(async (tx) => {
      const [platform, ledgerBalances] = await Promise.all([
        tx.platformWallet.findUnique({ where: { id: "platform" } }),
        tx.ledgerEntry.groupBy({
          by: ["accountCode"],
          where: { accountCode: { in: ["PLATFORM_CASH_AVAILABLE", "PLATFORM_CASH_RESERVED", "PLATFORM_CASH_FEE_HOLDING"] } },
          _sum: { debitAmount: true, creditAmount: true },
        }),
      ]);
      return { platform, ledgerBalances };
    }, { ...WALLET_TRANSACTION_OPTIONS, isolationLevel: "RepeatableRead" }),
  ]);
  const { platform, ledgerBalances } = accountingSnapshot;
  const hasMore = transactions.length > 50;
  const items = transactions.slice(0, 50);
  const teacherLiability = teachers.reduce((total, teacher) =>
    total + (teacher.wallet?.availableBalance ?? BigInt(0)) + (teacher.wallet?.pendingBalance ?? BigInt(0)), BigInt(0));
  const ledgerAvailableEntry = ledgerBalances.find((entry) => entry.accountCode === "PLATFORM_CASH_AVAILABLE");
  const ledgerPendingEntry = ledgerBalances.find((entry) => entry.accountCode === "PLATFORM_CASH_RESERVED");
  const ledgerFeeEntry = ledgerBalances.find((entry) => entry.accountCode === "PLATFORM_CASH_FEE_HOLDING");
  const ledgerAvailable = (ledgerAvailableEntry?._sum.debitAmount ?? BigInt(0)) - (ledgerAvailableEntry?._sum.creditAmount ?? BigInt(0));
  const ledgerPending = (ledgerPendingEntry?._sum.debitAmount ?? BigInt(0)) - (ledgerPendingEntry?._sum.creditAmount ?? BigInt(0));
  const ledgerFees = (ledgerFeeEntry?._sum.debitAmount ?? BigInt(0)) - (ledgerFeeEntry?._sum.creditAmount ?? BigInt(0));
  const platformAvailable = platform?.availableBalance ?? BigInt(0);
  const platformPending = platform?.pendingBalance ?? BigInt(0);
  const platformFees = platform?.feeBalance ?? BigInt(0);
  const developerCommissionPayable = commission._sum.amount ?? BigInt(0);

  return {
    currency,
    platform: {
      availableBalance: amountValue(platformAvailable),
      pendingBalance: amountValue(platformPending),
      feeBalance: amountValue(platformFees),
    },
    reconciliation: {
      matches: platformAvailable === ledgerAvailable && platformPending === ledgerPending && platformFees === ledgerFees,
      ledgerAvailableBalance: amountValue(ledgerAvailable),
      ledgerPendingBalance: amountValue(ledgerPending),
      ledgerFeeBalance: amountValue(ledgerFees),
    },
    teacherLiability: amountValue(teacherLiability),
    developerCommissionPayable: amountValue(developerCommissionPayable),
    feeRates: getWalletFeeRates(),
    pendingCount,
    teachers: teachers.map((teacher) => ({
      id: teacher.id,
      name: teacher.user.name,
      email: teacher.user.email,
      phone: teacher.phone,
      availableBalance: amountValue(teacher.wallet?.availableBalance ?? BigInt(0)),
      pendingBalance: amountValue(teacher.wallet?.pendingBalance ?? BigInt(0)),
      totalEarned: amountValue(teacher.wallet?.totalEarned ?? BigInt(0)),
      totalWithdrawn: amountValue(teacher.wallet?.totalWithdrawn ?? BigInt(0)),
    })),
    transactions: items.map(publicTransaction),
    nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null,
    settings,
  };
}

function cleanIdempotencyKey(value: unknown) {
  const key = typeof value === "string" ? value.trim() : "";
  if (key.length < 8 || key.length > 100 || !/^[a-zA-Z0-9._:-]+$/.test(key)) {
    throw new WalletServiceError("A valid idempotency key is required.");
  }
  return key;
}

function normalizePhoneNumber(value: unknown) {
  const phoneNumber = typeof value === "string" ? value.replace(/[^\d]/g, "") : "";
  if (!/^[1-9]\d{7,14}$/.test(phoneNumber)) throw new WalletServiceError("Enter a valid international Mobile Money number including its country code.");
  return phoneNumber;
}

function getFailureDetails(payload: Record<string, unknown>) {
  const reason = payload.failureReason && typeof payload.failureReason === "object"
    ? payload.failureReason as Record<string, unknown>
    : {};
  return {
    code: typeof reason.failureCode === "string" ? reason.failureCode.slice(0, 100) : null,
    message: typeof reason.failureMessage === "string" ? reason.failureMessage.slice(0, 240) : "PawaPay rejected the transaction.",
  };
}

async function markDepositFailed(transactionId: string, payload: Record<string, unknown>) {
  const failure = getFailureDetails(payload);
  await prisma.$transaction(async (tx) => {
    const transaction = await tx.walletTransaction.findUnique({
      where: { id: transactionId },
      select: { id: true, type: true, subscriptionId: true, bookingId: true },
    });
    if (!transaction || transaction.type !== "PLATFORM_DEPOSIT") return;

    const changed = await tx.walletTransaction.updateMany({
      where: { id: transactionId, type: "PLATFORM_DEPOSIT", status: { in: ["PENDING", "PROCESSING"] } },
      data: {
        status: "FAILED",
        pawaPayStatus: typeof payload.status === "string" ? payload.status : "FAILED",
        ...(typeof payload.providerTransactionId === "string" ? { providerTransactionId: payload.providerTransactionId } : {}),
        failureCode: failure.code,
        failureMessage: failure.message,
        completedAt: new Date(),
      },
    });
    if (changed.count !== 1) return;
    if (transaction.bookingId) {
      await tx.booking.updateMany({
        where: { id: transaction.bookingId, status: "pending" },
        data: { status: "cancelled" },
      });
    }
    await markSubscriptionPaymentFailed(tx, transaction);
  }, WALLET_TRANSACTION_OPTIONS);
}

async function markWithdrawalFailed(transactionId: string, payload: Record<string, unknown>) {
  const failure = getFailureDetails(payload);
  await prisma.$transaction(async (tx) => {
    const transaction = await tx.walletTransaction.findUnique({ where: { id: transactionId } });
    if (!transaction || transaction.type !== "TEACHER_WITHDRAWAL" || transaction.status !== "PROCESSING" || !transaction.teacherId) return;

    const changed = await tx.walletTransaction.updateMany({
      where: { id: transactionId, status: "PROCESSING" },
      data: {
        status: "FAILED",
        pawaPayStatus: typeof payload.status === "string" ? payload.status : "FAILED",
        ...(typeof payload.providerTransactionId === "string" ? { providerTransactionId: payload.providerTransactionId } : {}),
        failureCode: failure.code,
        failureMessage: failure.message,
        completedAt: new Date(),
      },
    });
    if (changed.count !== 1) return;

    const wallet = await ensureWallet(tx, transaction.teacherId);
    if (wallet.pendingBalance < transaction.amount) throw new Error("Teacher wallet reserve is inconsistent.");
    await tx.wallet.update({
      where: { teacherId: transaction.teacherId },
      data: { pendingBalance: { decrement: transaction.amount }, availableBalance: { increment: transaction.amount } },
    });

    const platform = await ensurePlatformWallet(tx);
    if (platform.pendingBalance < transaction.amount) throw new Error("Platform payout reserve is inconsistent.");
    await tx.platformWallet.update({
      where: { id: "platform" },
      data: { pendingBalance: { decrement: transaction.amount }, availableBalance: { increment: transaction.amount } },
    });

    const available = teacherAvailableAccount(transaction.teacherId);
    const reserved = teacherReservedAccount(transaction.teacherId);
    await postLedger(tx, transaction.id, "Release failed teacher withdrawal and platform payout reserve", [
      { code: available.code, label: available.label, type: available.type, debit: BigInt(0), credit: transaction.amount },
      { code: reserved.code, label: reserved.label, type: reserved.type, debit: transaction.amount, credit: BigInt(0) },
      { code: "PLATFORM_CASH_AVAILABLE", label: "Platform available cash", type: LedgerAccountType.ASSET, debit: transaction.amount, credit: BigInt(0) },
      { code: "PLATFORM_CASH_RESERVED", label: "Platform cash reserved for payouts", type: LedgerAccountType.ASSET, debit: BigInt(0), credit: transaction.amount },
    ]);
  }, WALLET_TRANSACTION_OPTIONS);
}

async function recordPawaStatus(transactionId: string, pawaStatus: string, payload: Record<string, unknown>) {
  if (pawaStatus === "COMPLETED") {
    await prisma.$transaction(async (tx) => {
      const transaction = await tx.walletTransaction.findUnique({ where: { id: transactionId } });
      if (!transaction) return;
      const settleableStatuses = transaction.type === "PLATFORM_DEPOSIT"
        ? ["PENDING", "PROCESSING"]
        : ["PROCESSING"];
      if (!settleableStatuses.includes(transaction.status)) return;
      const changed = await tx.walletTransaction.updateMany({
        where: {
          id: transactionId,
          type: transaction.type,
          status: { in: settleableStatuses as ("PENDING" | "PROCESSING")[] },
        },
        data: {
          status: "SUCCESSFUL",
          pawaPayStatus: pawaStatus,
          ...(typeof payload.providerTransactionId === "string" ? { providerTransactionId: payload.providerTransactionId } : {}),
          completedAt: new Date(),
          failureCode: null,
          failureMessage: null,
        },
      });
      if (changed.count !== 1) return;

      if (transaction.type === "PLATFORM_DEPOSIT") {
        await ensurePlatformWallet(tx);
        const totalFees = transaction.developerCommissionAmount;
        const netDeposit = transaction.netAmount !== transaction.amount;
        await tx.platformWallet.update({
          where: { id: "platform" },
          data: {
            availableBalance: { increment: transaction.netAmount },
            feeBalance: { increment: totalFees },
          },
        });
        await recordDeveloperCommission(tx, transaction);
        await postLedger(tx, transaction.id, "Completed PawaPay platform deposit", [
          { code: "PLATFORM_CASH_AVAILABLE", label: "Platform available cash", type: LedgerAccountType.ASSET, debit: transaction.netAmount, credit: BigInt(0) },
          { code: "PLATFORM_CASH_FEE_HOLDING", label: "Platform cash held for payment fees", type: LedgerAccountType.ASSET, debit: totalFees, credit: BigInt(0) },
          ...(netDeposit ? [{ code: "PAWAPAY_PROCESSING_FEE_EXPENSE", label: "Estimated PawaPay processing fee", type: LedgerAccountType.EXPENSE, debit: transaction.pawaPayProcessingFeeAmount, credit: BigInt(0) }] : []),
          { code: "PLATFORM_FUNDING", label: "Platform funding", type: LedgerAccountType.EQUITY, debit: BigInt(0), credit: netDeposit ? transaction.amount - transaction.developerCommissionAmount : transaction.amount },
          { code: "DEVELOPER_COMMISSION_PAYABLE", label: "Developer commission payable", type: LedgerAccountType.LIABILITY, debit: BigInt(0), credit: transaction.developerCommissionAmount },
        ]);
        const settled = await settleVerifiedPaymentLinks(tx, transaction);
        if (transaction.bookingId && settled.booking?.confirmed) {
          const booking = await tx.booking.findUnique({
            where: { id: transaction.bookingId },
            select: { teacherId: true },
          });
          if (booking) {
            await recordLessonEarningPending(tx, {
              bookingId: transaction.bookingId,
              teacherId: booking.teacherId,
              netAmount: transaction.netAmount,
              currency: transaction.currency,
            });
          }
        }
        return;
      }

      if (transaction.type !== "TEACHER_WITHDRAWAL" || !transaction.teacherId) {
        throw new Error("Unexpected completed wallet transaction type.");
      }
      const wallet = await ensureWallet(tx, transaction.teacherId);
      if (wallet.pendingBalance < transaction.amount) throw new Error("Teacher wallet reserve is inconsistent.");
      await tx.wallet.update({
        where: { teacherId: transaction.teacherId },
        data: {
          pendingBalance: { decrement: transaction.amount },
          totalWithdrawn: { increment: transaction.netAmount },
        },
      });
      const platform = await ensurePlatformWallet(tx);
      if (platform.pendingBalance < transaction.amount) throw new Error("Platform payout reserve is inconsistent.");
      const totalFees = transaction.pawaPayProcessingFeeAmount + transaction.developerCommissionAmount;
      await tx.platformWallet.update({
        where: { id: "platform" },
        data: {
          pendingBalance: { decrement: transaction.amount },
          feeBalance: { increment: totalFees },
        },
      });

      const reserved = teacherReservedAccount(transaction.teacherId);
      await recordDeveloperCommission(tx, transaction);
      await postLedger(tx, transaction.id, "Completed PawaPay teacher withdrawal", [
        { code: reserved.code, label: reserved.label, type: reserved.type, debit: transaction.amount, credit: BigInt(0) },
        { code: "PLATFORM_CASH_FEE_HOLDING", label: "Platform cash held for payment fees", type: LedgerAccountType.ASSET, debit: totalFees, credit: BigInt(0) },
        { code: "PLATFORM_CASH_RESERVED", label: "Platform cash reserved for payouts", type: LedgerAccountType.ASSET, debit: BigInt(0), credit: transaction.amount },
        { code: "DEVELOPER_COMMISSION_PAYABLE", label: "Developer commission payable", type: LedgerAccountType.LIABILITY, debit: BigInt(0), credit: transaction.developerCommissionAmount },
        { code: "PAWAPAY_PROCESSING_FEE_PAYABLE", label: "PawaPay processing fee payable", type: LedgerAccountType.LIABILITY, debit: BigInt(0), credit: transaction.pawaPayProcessingFeeAmount },
      ]);
    }, WALLET_TRANSACTION_OPTIONS);
    return;
  }

  if (pawaStatus === "FAILED" || pawaStatus === "REJECTED" || pawaStatus === "CANCELLED") {
    const existing = await prisma.walletTransaction.findUnique({ where: { id: transactionId }, select: { type: true } });
    if (existing?.type === "TEACHER_WITHDRAWAL") {
      await markWithdrawalFailed(transactionId, payload);
    } else if (payload.failureReason && typeof payload.failureReason === "object") {
      await markDepositFailed(transactionId, payload);
    } else {
      const normalized = { ...payload, failureReason: { failureCode: pawaStatus, failureMessage: `PawaPay reported ${pawaStatus.toLowerCase()}.` } };
      await markDepositFailed(transactionId, normalized);
    }
    return;
  }

  const transaction = await prisma.walletTransaction.findUnique({
    where: { id: transactionId },
    select: { type: true },
  });
  const statusFilter = transaction?.type === "PLATFORM_DEPOSIT"
    ? (["PENDING", "PROCESSING"] as ("PENDING" | "PROCESSING")[])
    : (["PROCESSING"] as ("PENDING" | "PROCESSING")[]);
  await prisma.walletTransaction.updateMany({
    where: { id: transactionId, status: { in: statusFilter } },
    data: {
      pawaPayStatus: pawaStatus,
      ...(typeof payload.providerTransactionId === "string" ? { providerTransactionId: payload.providerTransactionId } : {}),
    },
  });
}

async function submitPlatformDeposit(transactionId: string) {
  const transaction = await prisma.walletTransaction.findUnique({ where: { id: transactionId } });
  if (!transaction || transaction.type !== "PLATFORM_DEPOSIT" || transaction.status !== "PROCESSING" || !transaction.pawaPayId || !transaction.provider || !transaction.phoneNumber) {
    throw new WalletServiceError("Platform deposit is not ready to submit.", 409);
  }

  try {
    const result = await initiateDeposit({
      depositId: transaction.pawaPayId,
      phoneNumber: transaction.phoneNumber,
      provider: transaction.provider,
      amount: formatPlatformDepositRequestAmount(transaction),
      currency: transaction.currency,
      reference: transaction.id,
    });
    const status = typeof result.status === "string" ? result.status : "UNKNOWN";
    await prisma.walletTransaction.updateMany({
      where: { id: transaction.id, status: "PROCESSING" },
      data: {
        pawaPayStatus: status,
        ...(typeof result.providerTransactionId === "string" ? { providerTransactionId: result.providerTransactionId } : {}),
      },
    });
    if (status === "REJECTED") await markDepositFailed(transaction.id, result);
    else if (status === "DUPLICATE_IGNORED") {
      await syncWalletTransaction(transaction.id);
    }
  } catch (error) {
    await prisma.walletTransaction.updateMany({
      where: { id: transaction.id, status: "PROCESSING" },
      data: { pawaPayStatus: "SUBMISSION_UNCERTAIN", failureMessage: "Payment submission status is unknown. Reconcile with PawaPay before retrying." },
    });
    if (error instanceof PawaPayError && error.httpStatus && error.httpStatus < 500) {
      await markDepositFailed(transaction.id, { status: "REJECTED", failureReason: { failureCode: `HTTP_${error.httpStatus}`, failureMessage: error.message } });
    }
  }
  return prisma.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
}

async function submitTeacherPayout(transactionId: string) {
  const transaction = await prisma.walletTransaction.findUnique({ where: { id: transactionId } });
  if (!transaction || transaction.type !== "TEACHER_WITHDRAWAL" || transaction.status !== "PROCESSING" || !transaction.pawaPayId || !transaction.provider || !transaction.phoneNumber) {
    throw new WalletServiceError("Teacher withdrawal is not ready to submit.", 409);
  }

  try {
    const result = await initiatePayout({
      payoutId: transaction.pawaPayId,
      phoneNumber: transaction.phoneNumber,
      provider: transaction.provider,
      amount: formatPawaAmount(transaction.netAmount, transaction.currency),
      currency: transaction.currency,
      reference: transaction.id,
    });
    const status = typeof result.status === "string" ? result.status : "UNKNOWN";
    await prisma.walletTransaction.updateMany({
      where: { id: transaction.id, status: "PROCESSING" },
      data: {
        pawaPayStatus: status,
        ...(typeof result.providerTransactionId === "string" ? { providerTransactionId: result.providerTransactionId } : {}),
      },
    });
    if (status === "REJECTED") await markWithdrawalFailed(transaction.id, result);
    else if (status === "DUPLICATE_IGNORED") await syncWalletTransaction(transaction.id);
  } catch (error) {
    await prisma.walletTransaction.updateMany({
      where: { id: transaction.id, status: "PROCESSING" },
      data: { pawaPayStatus: "SUBMISSION_UNCERTAIN", failureMessage: "Payout submission status is unknown. Reconcile with PawaPay before retrying." },
    });
    if (error instanceof PawaPayError && error.httpStatus && error.httpStatus < 500) {
      await markWithdrawalFailed(transaction.id, { status: "REJECTED", failureReason: { failureCode: `HTTP_${error.httpStatus}`, failureMessage: error.message } });
    }
  }
  return prisma.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
}

export async function createPlatformDeposit(input: {
  amount: unknown;
  phoneNumber: unknown;
  provider: unknown;
  idempotencyKey: unknown;
  adminUserId: number;
}) {
  assertPawaPayConfigured();
  const currency = getWalletCurrency();
  const amount = parseMoneyToMinorUnits(input.amount, currency);
  const phoneNumber = normalizePhoneNumber(input.phoneNumber);
  const providerCode = typeof input.provider === "string" ? input.provider.trim() : "";
  await assertProviderSupports(providerCode, "DEPOSIT");
  const key = `platform-deposit:${cleanIdempotencyKey(input.idempotencyKey)}`;
  const prior = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
  if (prior) return prior;

  const feeRates = getWalletFeeRates();
  const depositAmounts = calculatePlatformDepositAmounts(amount, feeRates.developerCommissionBps, feeRates.pawaPayProcessingFeeBps);
  if (depositAmounts.netAmount <= BigInt(0)) {
    throw new WalletServiceError("The deposit amount must be greater than the configured charges.");
  }
  const transactionId = randomUUID();
  let transaction;
  try {
    transaction = await prisma.walletTransaction.create({
      data: {
        id: transactionId,
        idempotencyKey: key,
        type: WalletTransactionType.PLATFORM_DEPOSIT,
        status: WalletTransactionStatus.PROCESSING,
        amount,
        pawaPayProcessingFeeAmount: depositAmounts.pawaPayProcessingFeeAmount,
        developerCommissionAmount: depositAmounts.developerCommissionAmount,
        developerCommissionRateBps: feeRates.developerCommissionBps,
        pawaPayProcessingFeeRateBps: feeRates.pawaPayProcessingFeeBps,
        netAmount: depositAmounts.netAmount,
        currency,
        phoneNumber,
        provider: providerCode,
        pawaPayId: randomUUID(),
        createdById: input.adminUserId,
        pawaPayStatus: "CREATED",
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
      if (duplicate) return duplicate;
    }
    throw error;
  }
  return submitPlatformDeposit(transaction.id);
}

export async function createTeacherWithdrawal(input: {
  userId: number;
  amount: unknown;
  phoneNumber: unknown;
  provider: unknown;
  idempotencyKey: unknown;
}) {
  const currency = getWalletCurrency();
  const amount = parseMoneyToMinorUnits(input.amount, currency);
  const phoneNumber = normalizePhoneNumber(input.phoneNumber);
  const providerCode = typeof input.provider === "string" ? input.provider.trim() : "";
  await assertProviderSupports(providerCode, "PAYOUT");

  const teacher = await prisma.teacher.findUnique({ where: { userId: input.userId }, select: { id: true } });
  if (!teacher) throw new WalletServiceError("Teacher profile not found.", 404);
  const key = `teacher-withdrawal:${teacher.id}:${cleanIdempotencyKey(input.idempotencyKey)}`;
  const existing = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
  if (existing) return existing;

  const settings = await getWalletSettings();
  const feeRates = getWalletFeeRates();
  if (!settings.manualWithdrawalApproval) assertPawaPayConfigured();
  const withdrawalAmounts = calculateWithdrawalAmounts(amount, feeRates.developerCommissionBps);
  if (withdrawalAmounts.netAmount <= BigInt(0)) throw new WalletServiceError("The withdrawal amount must be greater than the developer commission.");

  let transaction;
  try {
    transaction = await prisma.$transaction(async (tx) => {
      await ensureWallet(tx, teacher.id);
      const reserved = await tx.wallet.updateMany({
        where: { teacherId: teacher.id, availableBalance: { gte: amount } },
        data: { availableBalance: { decrement: amount }, pendingBalance: { increment: amount } },
      });
      if (reserved.count !== 1) throw new WalletServiceError("Insufficient available balance.", 409);

      const withdrawal = await tx.walletTransaction.create({
        data: {
          idempotencyKey: key,
          type: WalletTransactionType.TEACHER_WITHDRAWAL,
          status: WalletTransactionStatus.PENDING,
          teacherId: teacher.id,
          amount,
          pawaPayProcessingFeeAmount: BigInt(0),
          developerCommissionAmount: withdrawalAmounts.developerCommissionAmount,
          developerCommissionRateBps: feeRates.developerCommissionBps,
          pawaPayProcessingFeeRateBps: 0,
          netAmount: withdrawalAmounts.netAmount,
          currency,
          phoneNumber,
          provider: providerCode,
          pawaPayId: randomUUID(),
          pawaPayStatus: settings.manualWithdrawalApproval ? "AWAITING_APPROVAL" : "AUTOMATIC_SUBMISSION",
          createdById: input.userId,
        },
      });
      const available = teacherAvailableAccount(teacher.id);
      const reservedAccount = teacherReservedAccount(teacher.id);
      await postLedger(tx, withdrawal.id, "Reserve teacher wallet balance for withdrawal", [
        { code: available.code, label: available.label, type: available.type, debit: amount, credit: BigInt(0) },
        { code: reservedAccount.code, label: reservedAccount.label, type: reservedAccount.type, debit: BigInt(0), credit: amount },
      ]);
      return withdrawal;
    }, WALLET_TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
      if (duplicate) return duplicate;
    }
    throw error;
  }

  if (!settings.manualWithdrawalApproval) {
    try {
      return await reviewTeacherWithdrawal(transaction.id, "APPROVE", null);
    } catch (error) {
      if (error instanceof WalletServiceError && error.status === 409) {
        await prisma.walletTransaction.updateMany({
          where: { id: transaction.id, status: "PENDING" },
          data: {
            pawaPayStatus: "AWAITING_LIQUIDITY",
            failureMessage: "Waiting for platform liquidity before sending the payout.",
          },
        });
        return prisma.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
      }
      if (error instanceof PawaPayError) {
        await prisma.walletTransaction.updateMany({
          where: { id: transaction.id, status: "PENDING" },
          data: {
            pawaPayStatus: "AWAITING_PROVIDER_CONFIGURATION",
            failureMessage: "PawaPay provider configuration could not be verified; admin review is required.",
          },
        });
        return prisma.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
      }
      throw error;
    }
  }
  return transaction;
}

export async function reviewTeacherWithdrawal(transactionId: string, decision: "APPROVE" | "REJECT", adminUserId: number | null) {
  if (decision === "APPROVE") assertPawaPayConfigured();
  const initial = await prisma.walletTransaction.findUnique({ where: { id: transactionId } });
  if (!initial || initial.type !== "TEACHER_WITHDRAWAL" || !initial.teacherId) throw new WalletServiceError("Withdrawal request not found.", 404);
  if (decision === "APPROVE") await assertProviderSupports(initial.provider ?? "", "PAYOUT");

  const updated = await prisma.$transaction(async (tx) => {
    const transaction = await tx.walletTransaction.findUnique({ where: { id: transactionId } });
    if (!transaction || transaction.type !== "TEACHER_WITHDRAWAL" || !transaction.teacherId) throw new WalletServiceError("Withdrawal request not found.", 404);
    if (transaction.status !== "PENDING") throw new WalletServiceError("This withdrawal request has already been reviewed.", 409);

    const wallet = await ensureWallet(tx, transaction.teacherId);
    if (wallet.pendingBalance < transaction.amount) throw new Error("Teacher wallet reserve is inconsistent.");
    const available = teacherAvailableAccount(transaction.teacherId);
    const reserved = teacherReservedAccount(transaction.teacherId);

    if (decision === "REJECT") {
      const changed = await tx.walletTransaction.updateMany({
        where: { id: transaction.id, status: "PENDING" },
        data: { status: "REJECTED", reviewedById: adminUserId, completedAt: new Date(), pawaPayStatus: "REJECTED_BY_ADMIN" },
      });
      if (changed.count !== 1) throw new WalletServiceError("This withdrawal request has already been reviewed.", 409);
      await tx.wallet.update({
        where: { teacherId: transaction.teacherId },
        data: { pendingBalance: { decrement: transaction.amount }, availableBalance: { increment: transaction.amount } },
      });
      await postLedger(tx, transaction.id, "Release rejected teacher withdrawal reserve", [
        { code: available.code, label: available.label, type: available.type, debit: BigInt(0), credit: transaction.amount },
        { code: reserved.code, label: reserved.label, type: reserved.type, debit: transaction.amount, credit: BigInt(0) },
      ]);
      return tx.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
    }

    const platform = await ensurePlatformWallet(tx);
    const fundsReserved = await tx.platformWallet.updateMany({
      where: { id: "platform", availableBalance: { gte: transaction.amount } },
      data: { availableBalance: { decrement: transaction.amount }, pendingBalance: { increment: transaction.amount } },
    });
    if (fundsReserved.count !== 1) throw new WalletServiceError("Insufficient platform liquidity to approve this payout.", 409);
    if (platform.currency !== transaction.currency) throw new WalletServiceError("Withdrawal and platform wallet currencies do not match.", 409);

    const changed = await tx.walletTransaction.updateMany({
      where: { id: transaction.id, status: "PENDING" },
      data: {
        status: "PROCESSING",
        reviewedById: adminUserId,
        approvedAt: new Date(),
        pawaPayStatus: "SUBMITTING",
        failureCode: null,
        failureMessage: null,
      },
    });
    if (changed.count !== 1) throw new WalletServiceError("This withdrawal request has already been reviewed.", 409);

    await postLedger(tx, transaction.id, "Reserve platform liquidity for teacher payout", [
      { code: "PLATFORM_CASH_RESERVED", label: "Platform cash reserved for payouts", type: LedgerAccountType.ASSET, debit: transaction.amount, credit: BigInt(0) },
      { code: "PLATFORM_CASH_AVAILABLE", label: "Platform available cash", type: LedgerAccountType.ASSET, debit: BigInt(0), credit: transaction.amount },
    ]);
    return tx.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
  }, WALLET_TRANSACTION_OPTIONS);

  return decision === "APPROVE" ? submitTeacherPayout(updated.id) : updated;
}

export async function createTeacherEarning(input: {
  teacherId: number;
  amount: unknown;
  description: unknown;
  idempotencyKey: unknown;
  adminUserId: number;
}) {
  if (!Number.isSafeInteger(input.teacherId) || input.teacherId <= 0) {
    throw new WalletServiceError("Select a valid teacher.");
  }
  const currency = getWalletCurrency();
  const amount = parseMoneyToMinorUnits(input.amount, currency);
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 240) : "";
  if (description.length < 3) throw new WalletServiceError("Add a short reason for this earnings credit.");
  const key = `teacher-earning:${input.teacherId}:${cleanIdempotencyKey(input.idempotencyKey)}`;
  const existing = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
  if (existing) return existing;

  try {
    return await prisma.$transaction(async (tx) => {
      const teacher = await tx.teacher.findUnique({ where: { id: input.teacherId }, select: { id: true } });
      if (!teacher) throw new WalletServiceError("Teacher profile not found.", 404);
      await ensureWallet(tx, input.teacherId);
      const transaction = await tx.walletTransaction.create({
        data: {
          idempotencyKey: key,
          type: WalletTransactionType.TEACHER_EARNING,
          status: WalletTransactionStatus.SUCCESSFUL,
          teacherId: input.teacherId,
          createdById: input.adminUserId,
          amount,
          feeAmount: BigInt(0),
          netAmount: amount,
          currency,
          description,
          pawaPayStatus: "ADMIN_CREDIT",
          completedAt: new Date(),
        },
      });
      await tx.wallet.update({
        where: { teacherId: input.teacherId },
        data: { availableBalance: { increment: amount }, totalEarned: { increment: amount } },
      });
      const available = teacherAvailableAccount(input.teacherId);
      await postLedger(tx, transaction.id, `Teacher earnings credit: ${description}`, [
        { code: "TEACHER_COMPENSATION_EXPENSE", label: "Teacher compensation expense", type: LedgerAccountType.EXPENSE, debit: amount, credit: BigInt(0) },
        { code: available.code, label: available.label, type: available.type, debit: BigInt(0), credit: amount },
      ]);
      return transaction;
    }, WALLET_TRANSACTION_OPTIONS);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const duplicate = await prisma.walletTransaction.findUnique({ where: { idempotencyKey: key } });
      if (duplicate) return duplicate;
    }
    throw error;
  }
}

function teacherPendingAccount(teacherId: number) {
  return { code: `TEACHER_PENDING_${teacherId}`, label: `Teacher ${teacherId} pending lesson earnings`, type: LedgerAccountType.LIABILITY };
}

export function lessonEarningKey(bookingId: number) {
  return `lesson-earning:${bookingId}`;
}

/**
 * Records a teacher's share of a verified lesson payment as held (pending)
 * earnings. `netAmount` is the deposit amount after the developer commission and
 * processing fee were already deducted at deposit, so the commission is never
 * taken twice. Idempotent per booking.
 */
export async function recordLessonEarningPending(
  tx: TransactionClient,
  input: { bookingId: number; teacherId: number; netAmount: bigint; currency: string },
) {
  if (input.netAmount <= BigInt(0)) return { recorded: false as const, reason: "no_amount" as const };
  const key = lessonEarningKey(input.bookingId);
  const existing = await tx.walletTransaction.findUnique({ where: { idempotencyKey: key }, select: { id: true } });
  if (existing) return { recorded: false as const, reason: "already_recorded" as const };

  await ensureWallet(tx, input.teacherId);
  const transaction = await tx.walletTransaction.create({
    data: {
      idempotencyKey: key,
      type: WalletTransactionType.TEACHER_EARNING,
      status: WalletTransactionStatus.PENDING,
      teacherId: input.teacherId,
      bookingId: input.bookingId,
      amount: input.netAmount,
      feeAmount: BigInt(0),
      netAmount: input.netAmount,
      currency: input.currency,
      description: `Lesson #${input.bookingId} earnings, released after the lesson is completed`,
    },
  });
  await tx.wallet.update({
    where: { teacherId: input.teacherId },
    data: { pendingBalance: { increment: input.netAmount } },
  });
  const pending = teacherPendingAccount(input.teacherId);
  await postLedger(tx, transaction.id, `Lesson earnings held for booking #${input.bookingId}`, [
    { code: "TEACHER_COMPENSATION_EXPENSE", label: "Teacher compensation expense", type: LedgerAccountType.EXPENSE, debit: input.netAmount, credit: BigInt(0) },
    { code: pending.code, label: pending.label, type: pending.type, debit: BigInt(0), credit: input.netAmount },
  ]);
  return { recorded: true as const, transactionId: transaction.id };
}

async function findLessonEarning(tx: TransactionClient, bookingId: number) {
  return tx.walletTransaction.findUnique({ where: { idempotencyKey: lessonEarningKey(bookingId) } });
}

/** Moves held earnings to the teacher's available balance once the lesson is completed. */
export async function releaseLessonEarning(tx: TransactionClient, input: { bookingId: number }) {
  const transaction = await findLessonEarning(tx, input.bookingId);
  if (!transaction || transaction.status !== WalletTransactionStatus.PENDING || !transaction.teacherId) {
    return { released: false as const, reason: "not_pending" as const };
  }
  const changed = await tx.walletTransaction.updateMany({
    where: { id: transaction.id, status: WalletTransactionStatus.PENDING },
    data: { status: WalletTransactionStatus.SUCCESSFUL, completedAt: new Date() },
  });
  if (changed.count !== 1) return { released: false as const, reason: "not_pending" as const };

  const walletChanged = await tx.wallet.updateMany({
    where: { teacherId: transaction.teacherId, pendingBalance: { gte: transaction.netAmount } },
    data: {
      pendingBalance: { decrement: transaction.netAmount },
      availableBalance: { increment: transaction.netAmount },
      totalEarned: { increment: transaction.netAmount },
    },
  });
  if (walletChanged.count !== 1) {
    throw new WalletServiceError("The teacher's held earnings do not cover this release.", 409);
  }
  const pending = teacherPendingAccount(transaction.teacherId);
  const available = teacherAvailableAccount(transaction.teacherId);
  await postLedger(tx, transaction.id, `Lesson #${input.bookingId} completed: earnings released`, [
    { code: pending.code, label: pending.label, type: pending.type, debit: transaction.netAmount, credit: BigInt(0) },
    { code: available.code, label: available.label, type: available.type, debit: BigInt(0), credit: transaction.netAmount },
  ]);
  return { released: true as const };
}

/** Cancels held earnings when a paid lesson is cancelled before it is completed. */
export async function reverseLessonEarning(tx: TransactionClient, input: { bookingId: number }) {
  const transaction = await findLessonEarning(tx, input.bookingId);
  if (!transaction || transaction.status !== WalletTransactionStatus.PENDING || !transaction.teacherId) {
    return { reversed: false as const, reason: "not_pending" as const };
  }
  const changed = await tx.walletTransaction.updateMany({
    where: { id: transaction.id, status: WalletTransactionStatus.PENDING },
    data: {
      status: WalletTransactionStatus.FAILED,
      failureMessage: "The lesson was cancelled before completion.",
      completedAt: new Date(),
    },
  });
  if (changed.count !== 1) return { reversed: false as const, reason: "not_pending" as const };

  const walletChanged = await tx.wallet.updateMany({
    where: { teacherId: transaction.teacherId, pendingBalance: { gte: transaction.netAmount } },
    data: { pendingBalance: { decrement: transaction.netAmount } },
  });
  if (walletChanged.count !== 1) {
    throw new WalletServiceError("The teacher's held earnings do not cover this reversal.", 409);
  }
  const pending = teacherPendingAccount(transaction.teacherId);
  await postLedger(tx, transaction.id, `Lesson #${input.bookingId} cancelled: held earnings reversed`, [
    { code: pending.code, label: pending.label, type: pending.type, debit: transaction.netAmount, credit: BigInt(0) },
    { code: "TEACHER_COMPENSATION_EXPENSE", label: "Teacher compensation expense", type: LedgerAccountType.EXPENSE, debit: BigInt(0), credit: transaction.netAmount },
  ]);
  return { reversed: true as const };
}

export async function syncWalletTransaction(transactionId: string) {
  assertPawaPayConfigured();
  const transaction = await prisma.walletTransaction.findUnique({ where: { id: transactionId } });
  if (!transaction) throw new WalletServiceError("Wallet transaction not found.", 404);
  if (!transaction.pawaPayId || (transaction.type !== "PLATFORM_DEPOSIT" && transaction.type !== "TEACHER_WITHDRAWAL")) {
    throw new WalletServiceError("Only PawaPay transactions can be reconciled.", 409);
  }
  const syncableStatuses = transaction.type === "PLATFORM_DEPOSIT"
    ? ["PENDING", "PROCESSING"]
    : ["PROCESSING"];
  if (!syncableStatuses.includes(transaction.status)) return transaction;

  let status: Record<string, unknown>;
  const retrySubmission = () => transaction.type === "PLATFORM_DEPOSIT"
    ? initiateDeposit({
      depositId: transaction.pawaPayId!,
      phoneNumber: transaction.phoneNumber ?? "",
      provider: transaction.provider ?? "",
      amount: formatPlatformDepositRequestAmount(transaction),
      currency: transaction.currency,
      reference: transaction.id,
    })
    : initiatePayout({
      payoutId: transaction.pawaPayId!,
      phoneNumber: transaction.phoneNumber ?? "",
      provider: transaction.provider ?? "",
      amount: formatPawaAmount(transaction.netAmount, transaction.currency),
      currency: transaction.currency,
      reference: transaction.id,
    });

  try {
    status = await getPawaTransactionStatus(transaction.type, transaction.pawaPayId);
  } catch (error) {
    if (!(error instanceof PawaPayError && error.httpStatus === 404 && ["SUBMISSION_UNCERTAIN", "DUPLICATE_IGNORED"].includes(transaction.pawaPayStatus ?? ""))) {
      throw error;
    }
    status = await retrySubmission();
  }

  if (status.status === "NOT_FOUND" && ["SUBMISSION_UNCERTAIN", "DUPLICATE_IGNORED"].includes(transaction.pawaPayStatus ?? "")) {
    status = await retrySubmission();
  }

  const pawaStatus = typeof status.status === "string" ? status.status : "UNKNOWN";
  await recordPawaStatus(transaction.id, pawaStatus, status);
  return prisma.walletTransaction.findUniqueOrThrow({ where: { id: transaction.id } });
}

export async function reconcilePawaPayWalletCallback(operation: "deposits" | "payouts", pawaPayId: string) {
  assertPawaPayConfigured();
  const transaction = await prisma.walletTransaction.findUnique({
    where: { pawaPayId },
    select: { id: true, type: true, status: true },
  });
  const expectedType = operation === "deposits" ? "PLATFORM_DEPOSIT" : "TEACHER_WITHDRAWAL";
  const pawaStatusPayload = await getPawaTransactionStatus(expectedType, pawaPayId);
  const pawaStatus = typeof pawaStatusPayload.status === "string" ? pawaStatusPayload.status : "UNKNOWN";

  if (pawaStatus === "NOT_FOUND" || pawaStatus === "UNKNOWN") {
    throw new PawaPayError("PawaPay could not confirm the callback transaction.", 502);
  }

  if (!transaction || transaction.type !== expectedType) {
    return { reconciled: false, status: pawaStatus };
  }

  const settleableStatuses = expectedType === "PLATFORM_DEPOSIT"
    ? ["PENDING", "PROCESSING"]
    : ["PROCESSING"];
  if (settleableStatuses.includes(transaction.status)) {
    await recordPawaStatus(transaction.id, pawaStatus, pawaStatusPayload);
  }

  return { reconciled: true, status: pawaStatus };
}

export function serializeWalletTransaction(transaction: Parameters<typeof publicTransaction>[0]) {
  return publicTransaction(transaction);
}

export function getWalletErrorResponse(error: unknown) {
  if (error instanceof WalletServiceError) return { message: error.message, status: error.status };
  if (error instanceof PawaPayError) return { message: error.message, status: error.httpStatus ?? 503 };
  if (error instanceof Error && /valid amount|commission must|whole amount|decimal places/i.test(error.message)) {
    return { message: error.message, status: 400 };
  }
  console.error("Wallet operation failed", error instanceof Error ? error.message : "unknown error");
  return { message: "Wallet operation failed. Please try again.", status: 500 };
}

export function formatWalletAmount(value: bigint, currency: string) {
  return formatMinorUnits(value, currency);
}

export function walletCommissionBasisPoints(value: unknown) {
  try {
    return parseCommissionBasisPoints(value);
  } catch (error) {
    if (error instanceof Error) throw new WalletServiceError(error.message);
    throw error;
  }
}