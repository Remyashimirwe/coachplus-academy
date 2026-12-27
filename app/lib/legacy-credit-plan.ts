/**
 * Plans how legacy lesson credit balances (created before per-teacher accounts,
 * teacherId NULL) can be assigned to a teacher. Pure, so the rules can be tested
 * without a database. Nothing here writes data: it only proposes assignments.
 *
 * Sources of truth:
 *  - `subscription-cycle-<cycleId>` credit transactions identify the exact
 *    subscription cycle (and therefore tutor) that bought the credits.
 *  - The student's subscriptions are the fallback when no transaction links
 *    are available.
 */

export const CREDIT_COURSE_ANY = 0;

export interface LegacyCreditAccountRow {
  id: number;
  studentId: number;
  balance: number;
}

export interface StudentSubscriptionRow {
  studentId: number;
  subscriptionId: number;
  teacherId: number;
  status: string;
  credits: number;
}

export interface LegacyCreditTransactionRow {
  id: number;
  creditAccountId: number;
  studentId: number;
  type: string;
  amount: number;
  reference: string;
  createdAt?: string | Date;
}

export interface LegacySubscriptionCycleRow {
  id: number;
  subscriptionId: number;
}

export type LegacyCreditDecision = "assign" | "skip_zero" | "review";
export type LegacyCreditCategory =
  | "assignment"
  | "unmatched"
  | "ambiguous"
  | "inconsistent"
  | "zero";

export interface LegacyCreditSource {
  kind: "subscription_cycle" | "booking" | "other";
  transactionId: number;
  reference: string;
  cycleId: number | null;
  subscriptionId: number | null;
  teacherId: number | null;
  amount: number;
}

export interface LegacyCreditProposal {
  accountId: number;
  studentId: number;
  balance: number;
  decision: LegacyCreditDecision;
  category: LegacyCreditCategory;
  teacherId: number | null;
  /** Always 0 for legacy assignments: subscriptions are not course-specific. */
  courseId: number;
  reasons: string[];
  discrepancies: string[];
  subscriptionIds: number[];
  linkedCycleIds: number[];
  sources: LegacyCreditSource[];
  subscriptionCredits: number;
  /** Sum of the account's recorded credit transactions, when transactions were provided. */
  transactionSum: number | null;
}

export interface LegacyCreditTotals {
  accounts: number;
  balance: number;
  assign: number;
  assignBalance: number;
  skipZero: number;
  review: number;
  reviewBalance: number;
  unmatched: number;
  ambiguous: number;
  inconsistent: number;
}

export interface LegacyCreditReport {
  generatedAt: string;
  totals: LegacyCreditTotals;
  proposals: LegacyCreditProposal[];
}

/** Parses `subscription-cycle-<id>` credit references. */
export function parseSubscriptionCycleReference(reference: string | null | undefined) {
  const match = /^subscription-cycle-(\d+)$/.exec((reference ?? "").trim());
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function emptySources(): LegacyCreditSource[] {
  return [];
}

/** Builds the per-account proposal. Pure and deterministic. */
function buildProposal(
  account: LegacyCreditAccountRow,
  subscriptionsByStudent: Map<number, StudentSubscriptionRow[]>,
  cycleToSubscription: Map<number, number>,
  subscriptionById: Map<number, StudentSubscriptionRow>,
  transactionsByAccount: Map<number, LegacyCreditTransactionRow[]> | null,
): LegacyCreditProposal {
  const studentSubs = subscriptionsByStudent.get(account.studentId) ?? [];
  const base = {
    accountId: account.id,
    studentId: account.studentId,
    balance: account.balance,
    courseId: CREDIT_COURSE_ANY,
  };

  if (account.balance < 0) {
    return {
      ...base,
      decision: "review",
      category: "inconsistent",
      teacherId: null,
      reasons: ["Balance is negative."],
      discrepancies: [`Balance ${account.balance} is negative.`],
      subscriptionIds: studentSubs.map((s) => s.subscriptionId),
      linkedCycleIds: [],
      sources: emptySources(),
      subscriptionCredits: 0,
      transactionSum: null,
    };
  }

  if (account.balance === 0) {
    return {
      ...base,
      decision: "skip_zero",
      category: "zero",
      teacherId: null,
      reasons: ["No balance to assign."],
      discrepancies: [],
      subscriptionIds: studentSubs.map((s) => s.subscriptionId),
      linkedCycleIds: [],
      sources: emptySources(),
      subscriptionCredits: 0,
      transactionSum: null,
    };
  }

  // When transaction history is provided, trace the exact subscription cycles
  // that funded this legacy balance.
  let sources: LegacyCreditSource[] = [];
  let transactionSum: number | null = null;
  let linkedSubs: StudentSubscriptionRow[] = [];

  if (transactionsByAccount !== null) {
    const txns = transactionsByAccount.get(account.id) ?? [];
    transactionSum = txns.reduce((sum, txn) => sum + txn.amount, 0);
    sources = txns.map((txn) => {
      const cycleId = parseSubscriptionCycleReference(txn.reference);
      const subscriptionId = cycleId != null ? cycleToSubscription.get(cycleId) ?? null : null;
      const sub = subscriptionId != null ? subscriptionById.get(subscriptionId) ?? null : null;
      return {
        kind:
          cycleId != null
            ? "subscription_cycle"
            : txn.reference.startsWith("booking-")
              ? "booking"
              : "other",
        transactionId: txn.id,
        reference: txn.reference,
        cycleId,
        subscriptionId,
        teacherId: sub?.teacherId ?? null,
        amount: txn.amount,
      };
    });
    const linkedIds = new Set<number>();
    for (const source of sources) {
      if (source.subscriptionId != null && source.teacherId != null) linkedIds.add(source.subscriptionId);
    }
    linkedSubs = [...linkedIds]
      .map((id) => subscriptionById.get(id))
      .filter((sub): sub is StudentSubscriptionRow => Boolean(sub));
  }

  // Legacy mode (no transaction list supplied): fall back to the student's
  // subscriptions. With transaction data, only linked subscriptions count.
  const effectiveSubs = transactionsByAccount !== null ? linkedSubs : studentSubs;
  const teacherIds = [...new Set(effectiveSubs.map((sub) => sub.teacherId))];
  const subscriptionIds = transactionsByAccount !== null
    ? effectiveSubs.map((sub) => sub.subscriptionId)
    : studentSubs.map((sub) => sub.subscriptionId);
  const linkedCycleIds = [
    ...new Set(
      sources
        .filter((source) => source.cycleId != null)
        .map((source) => source.cycleId as number),
    ),
  ];
  const subscriptionCredits = effectiveSubs.reduce((sum, sub) => sum + Math.max(0, sub.credits), 0);

  const common = {
    ...base,
    linkedCycleIds,
    sources,
    subscriptionCredits,
    transactionSum,
    subscriptionIds,
  };

  // No subscription linkage.
  if (teacherIds.length === 0) {
    const hasStudentSubscriptions = studentSubs.length > 0;
    const discrepancies = [
      hasStudentSubscriptions && transactionsByAccount !== null
        ? "No subscription credit transaction found for this balance."
        : "No subscription links this balance to a tutor.",
    ];
    return {
      ...common,
      decision: "review",
      category: "unmatched",
      teacherId: null,
      reasons: ["No subscription links this balance to a tutor."],
      discrepancies,
    };
  }

  // Multiple tutors named by subscriptions → ambiguous.
  if (teacherIds.length > 1) {
    return {
      ...common,
      decision: "review",
      category: "ambiguous",
      teacherId: null,
      reasons: [`Subscriptions name ${teacherIds.length} different tutors (${teacherIds.join(", ")}).`],
      discrepancies: [],
    };
  }

  const teacherId = teacherIds[0];
  const discrepancies: string[] = [];
  if (account.balance > subscriptionCredits) {
    discrepancies.push(
      `Balance ${account.balance} is higher than the ${subscriptionCredits} credits granted by subscriptions; the excess may be free or manual credit.`,
    );
  }
  if (transactionSum !== null && transactionSum !== account.balance) {
    discrepancies.push(
      `Transaction history sums to ${transactionSum} but the recorded balance is ${account.balance}.`,
    );
  }

  if (discrepancies.length > 0) {
    return {
      ...common,
      decision: "review",
      category: "inconsistent",
      teacherId,
      reasons: discrepancies,
      discrepancies,
    };
  }

  return {
    ...common,
    decision: "assign",
    category: "assignment",
    teacherId,
    reasons: transactionsByAccount !== null
      ? [`Single tutor from subscription(s) ${subscriptionIds.join(", ") || "linked to this balance"}.`]
      : [`Single tutor from subscription(s) ${subscriptionIds.join(", ")}.`],
    discrepancies: [],
  };
}

/**
 * Classifies every legacy account for the dry-run report.
 *
 * @param transactions Optional transaction history. When omitted, proposals
 *   fall back to the student's subscriptions (legacy planner behaviour). When
 *   provided (even empty), credits are traced through `subscription-cycle-*`
 *   references and mismatches are reported as discrepancies.
 */
export function planLegacyCreditAssignments(
  accounts: LegacyCreditAccountRow[],
  subscriptions: StudentSubscriptionRow[],
  cycles: LegacySubscriptionCycleRow[] = [],
  transactions: LegacyCreditTransactionRow[] | null = null,
): LegacyCreditProposal[] {
  const subsByStudent = new Map<number, StudentSubscriptionRow[]>();
  for (const sub of subscriptions) {
    const list = subsByStudent.get(sub.studentId) ?? [];
    list.push(sub);
    subsByStudent.set(sub.studentId, list);
  }
  const cycleToSubscription = new Map(cycles.map((cycle) => [cycle.id, cycle.subscriptionId]));
  const subscriptionById = new Map(subscriptions.map((sub) => [sub.subscriptionId, sub]));

  let transactionsByAccount: Map<number, LegacyCreditTransactionRow[]> | null = null;
  if (transactions !== null) {
    transactionsByAccount = new Map();
    for (const txn of transactions) {
      const list = transactionsByAccount.get(txn.creditAccountId) ?? [];
      list.push(txn);
      transactionsByAccount.set(txn.creditAccountId, list);
    }
  }

  return accounts.map((account) =>
    buildProposal(account, subsByStudent, cycleToSubscription, subscriptionById, transactionsByAccount),
  );
}

export function buildLegacyCreditReport(
  accounts: LegacyCreditAccountRow[],
  subscriptions: StudentSubscriptionRow[],
  generatedAt: Date,
  cycles: LegacySubscriptionCycleRow[] = [],
  transactions: LegacyCreditTransactionRow[] | null = null,
): LegacyCreditReport {
  const proposals = planLegacyCreditAssignments(accounts, subscriptions, cycles, transactions);
  const sum = (rows: LegacyCreditProposal[]) => rows.reduce((total, row) => total + row.balance, 0);
  const assign = proposals.filter((row) => row.decision === "assign");
  const review = proposals.filter((row) => row.decision === "review");
  const skipZero = proposals.filter((row) => row.decision === "skip_zero");
  const countCategory = (category: LegacyCreditCategory) =>
    proposals.filter((row) => row.category === category).length;
  return {
    generatedAt: generatedAt.toISOString(),
    totals: {
      accounts: proposals.length,
      balance: sum(proposals),
      assign: assign.length,
      assignBalance: sum(assign),
      skipZero: skipZero.length,
      review: review.length,
      reviewBalance: sum(review),
      unmatched: countCategory("unmatched"),
      ambiguous: countCategory("ambiguous"),
      inconsistent: countCategory("inconsistent"),
    },
    proposals,
  };
}
