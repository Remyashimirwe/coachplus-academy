/**
 * Plans how legacy lesson credit balances (created before per-teacher accounts,
 * teacherId NULL) can be assigned to a teacher. Pure, so the rules can be tested
 * without a database. Nothing here writes data: it only proposes assignments.
 */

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

export type LegacyCreditDecision = "assign" | "skip_zero" | "review";

export interface LegacyCreditProposal {
  accountId: number;
  studentId: number;
  balance: number;
  decision: LegacyCreditDecision;
  teacherId: number | null;
  /** Always 0 for legacy assignments: subscriptions are not course-specific. */
  courseId: number;
  reasons: string[];
  subscriptionIds: number[];
}

export interface LegacyCreditReport {
  generatedAt: string;
  totals: {
    accounts: number;
    balance: number;
    assign: number;
    assignBalance: number;
    skipZero: number;
    review: number;
    reviewBalance: number;
  };
  proposals: LegacyCreditProposal[];
}

/**
 * Assigns a legacy balance only when the student's subscriptions name exactly
 * one teacher and the balance does not exceed the credits those subscriptions
 * granted. Anything else (no subscription, several teachers, or a balance that
 * is larger than subscription credits, e.g. free credits) goes to admin review.
 */
export function planLegacyCreditAssignments(
  accounts: LegacyCreditAccountRow[],
  subscriptions: StudentSubscriptionRow[],
): LegacyCreditReport["proposals"] {
  const subsByStudent = new Map<number, StudentSubscriptionRow[]>();
  for (const sub of subscriptions) {
    const list = subsByStudent.get(sub.studentId) ?? [];
    list.push(sub);
    subsByStudent.set(sub.studentId, list);
  }

  return accounts.map((account) => {
    const subs = subsByStudent.get(account.studentId) ?? [];
    const subscriptionIds = subs.map((sub) => sub.subscriptionId);
    const base = {
      accountId: account.id,
      studentId: account.studentId,
      balance: account.balance,
      courseId: 0,
      subscriptionIds,
    };

    if (account.balance <= 0) {
      return { ...base, decision: "skip_zero" as const, teacherId: null, reasons: ["No balance to assign."] };
    }

    const teacherIds = [...new Set(subs.map((sub) => sub.teacherId))];
    if (teacherIds.length === 0) {
      return {
        ...base,
        decision: "review" as const,
        teacherId: null,
        reasons: ["No subscription links this balance to a tutor."],
      };
    }
    if (teacherIds.length > 1) {
      return {
        ...base,
        decision: "review" as const,
        teacherId: null,
        reasons: [`Subscriptions name ${teacherIds.length} different tutors (${teacherIds.join(", ")}).`],
      };
    }

    const grantedCredits = subs.reduce((sum, sub) => sum + Math.max(0, sub.credits), 0);
    if (account.balance > grantedCredits) {
      return {
        ...base,
        decision: "review" as const,
        teacherId: teacherIds[0],
        reasons: [
          `Balance ${account.balance} is higher than the ${grantedCredits} credits granted by subscriptions; the excess may be free or manual credit.`,
        ],
      };
    }

    return {
      ...base,
      decision: "assign" as const,
      teacherId: teacherIds[0],
      reasons: [`Single tutor from subscription(s) ${subscriptionIds.join(", ")}.`],
    };
  });
}

export function buildLegacyCreditReport(
  accounts: LegacyCreditAccountRow[],
  subscriptions: StudentSubscriptionRow[],
  generatedAt: Date,
): LegacyCreditReport {
  const proposals = planLegacyCreditAssignments(accounts, subscriptions);
  const sum = (rows: LegacyCreditProposal[]) => rows.reduce((total, row) => total + row.balance, 0);
  const assign = proposals.filter((row) => row.decision === "assign");
  const review = proposals.filter((row) => row.decision === "review");
  const skipZero = proposals.filter((row) => row.decision === "skip_zero");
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
    },
    proposals,
  };
}
