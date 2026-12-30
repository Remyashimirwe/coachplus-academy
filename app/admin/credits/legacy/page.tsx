"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  FiAlertCircle,
  FiArchive,
  FiArrowLeft,
  FiCheckCircle,
  FiChevronRight,
  FiClock,
  FiLoader,
  FiLock,
  FiRefreshCw,
  FiSearch,
  FiX,
} from "react-icons/fi";

type LegacySource = {
  kind: "subscription_cycle" | "booking" | "other" | string;
  transactionId: number;
  reference: string;
  cycleId: number | null;
  subscriptionId: number | null;
  teacherId: number | null;
  amount: number;
};

type SuggestedCourse = {
  id: number;
  title: string;
  subject: string;
  isPublished: boolean;
};

type LegacyProposal = {
  accountId: number;
  studentId: number;
  balance: number;
  decision: "assign" | "skip_zero" | "review" | string;
  category: "assignment" | "unmatched" | "ambiguous" | "inconsistent" | "zero" | string;
  teacherId: number | null;
  courseId: number;
  reasons: string[];
  discrepancies: string[];
  subscriptionIds: number[];
  linkedCycleIds: number[];
  sources: LegacySource[];
  subscriptionCredits: number;
  transactionSum: number | null;
  studentName: string;
  studentEmail: string;
  teacherName: string | null;
  courseLabel: string;
  suggestedCourses: SuggestedCourse[];
};

type LegacyTotals = {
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
};

type LegacyReport = {
  dryRun: boolean;
  generatedAt: string;
  totals: LegacyTotals;
  proposals: LegacyProposal[];
};

const CATEGORY_LABELS: Record<string, string> = {
  assignment: "Proposed assignment",
  unmatched: "Unmatched",
  ambiguous: "Ambiguous",
  inconsistent: "Inconsistent",
  zero: "Zero balance",
};

const CATEGORY_STYLES: Record<string, string> = {
  assignment: "bg-emerald-100 text-emerald-700",
  unmatched: "bg-amber-100 text-amber-700",
  ambiguous: "bg-violet-100 text-violet-700",
  inconsistent: "bg-rose-100 text-rose-700",
  zero: "bg-slate-100 text-slate-600",
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "assignment", label: "Assignments" },
  { id: "unmatched", label: "Unmatched" },
  { id: "ambiguous", label: "Ambiguous" },
  { id: "inconsistent", label: "Inconsistent" },
  { id: "zero", label: "Zero" },
];

function listOrEmpty(values: unknown): string[] {
  return Array.isArray(values) ? values.map((value) => String(value)) : [];
}

function numbersOrEmpty(values: unknown): number[] {
  return Array.isArray(values) ? values.map((value) => Number(value)).filter(Number.isFinite) : [];
}

async function fetchLegacyReport(): Promise<LegacyReport> {
  const res = await fetch("/api/admin/credits/legacy-review", { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || "Failed to build the legacy credit report.");
  }
  return {
    dryRun: data.dryRun !== false,
    generatedAt: String(data.generatedAt ?? ""),
    totals: data.totals ?? {
      accounts: 0,
      balance: 0,
      assign: 0,
      assignBalance: 0,
      skipZero: 0,
      review: 0,
      reviewBalance: 0,
      unmatched: 0,
      ambiguous: 0,
      inconsistent: 0,
    },
    proposals: Array.isArray(data.proposals) ? data.proposals : [],
  };
}

export default function AdminLegacyCreditsPage() {
  const [report, setReport] = useState<LegacyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<LegacyProposal | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function initialLoad() {
      try {
        const next = await fetchLegacyReport();
        if (!cancelled) {
          setReport(next);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to build the legacy credit report.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialLoad();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      setReport(await fetchLegacyReport());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build the legacy credit report.");
    } finally {
      setRefreshing(false);
    }
  }, []);

  const proposals = useMemo(() => report?.proposals ?? [], [report]);
  const totals = report?.totals;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return proposals.filter((proposal) => {
      if (filter !== "all" && proposal.category !== filter) return false;
      if (!q) return true;
      return [
        proposal.studentName,
        proposal.studentEmail,
        proposal.teacherName ?? "",
        `account ${proposal.accountId}`,
        `student ${proposal.studentId}`,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [filter, proposals, query]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E91E63]">
            <FiArchive className="size-3.5" />
            Legacy Credits
          </div>
          <h1 className="mt-1 text-lg font-semibold text-slate-900 sm:text-xl">
            Legacy Credit Review
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Read-only dry run for old lesson-credit balances (not tied to a tutor). Trace each balance
            back to subscription cycles, review proposed tutor assignments and inspect unmatched,
            ambiguous or inconsistent balances before any reassignment is approved.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/credits"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <FiArrowLeft className="size-3.5" />
            Lesson Credits
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#E91E63] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FiRefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold leading-relaxed text-amber-800">
        <FiLock className="mt-0.5 size-4 shrink-0 text-amber-600" />
        <p>
          Dry run only — no balances are changed on this page. Reassignment happens only after a
          separate, explicitly approved step.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-12 text-sm text-slate-500">
          <FiLoader className="size-4 animate-spin text-[#E91E63]" />
          Building the legacy credit report...
        </div>
      ) : error && !report ? (
        <div className="rounded-3xl border border-rose-200 bg-white p-10 text-center">
          <FiAlertCircle className="mx-auto mb-3 size-8 text-rose-500" />
          <p className="text-sm font-semibold text-slate-900">Could not load the report</p>
          <p className="mt-1 text-xs text-slate-500">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-[#E91E63]"
          >
            <FiRefreshCw className="size-3.5" />
            Try again
          </button>
        </div>
      ) : (
        <>
          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              <FiAlertCircle className="size-4 shrink-0" />
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
            <SummaryCard label="Accounts" value={`${totals?.accounts ?? 0}`} />
            <SummaryCard label="Balance" value={`${totals?.balance ?? 0} credits`} />
            <SummaryCard
              label="Proposed"
              value={`${totals?.assign ?? 0} · ${totals?.assignBalance ?? 0} credits`}
              tone="emerald"
            />
            <SummaryCard
              label="Needs review"
              value={`${totals?.review ?? 0} · ${totals?.reviewBalance ?? 0} credits`}
              tone="amber"
            />
            <SummaryCard label="Unmatched" value={`${totals?.unmatched ?? 0}`} />
            <SummaryCard label="Ambiguous" value={`${totals?.ambiguous ?? 0}`} />
            <SummaryCard label="Inconsistent" value={`${totals?.inconsistent ?? 0}`} />
            <SummaryCard label="Zero" value={`${totals?.skipZero ?? 0}`} />
          </div>

          {proposals.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center">
              <FiArchive className="mx-auto mb-3 size-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">No legacy credit balances found.</p>
              <p className="mt-1 text-xs text-slate-500">
                Legacy balances are credit accounts created before per-tutor accounts.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center">
                <div className="relative flex-1">
                  <FiSearch className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search student, email, tutor or account id..."
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-xs text-slate-800 outline-none transition focus:border-[#E91E63] focus:bg-white focus:ring-2 focus:ring-[#E91E63]/15"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilter(item.id)}
                      className={`rounded-full px-3 py-1.5 text-[10.5px] font-semibold transition ${
                        filter === item.id
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Showing <strong className="text-slate-800">{filtered.length}</strong> of{" "}
                  <strong className="text-slate-800">{proposals.length}</strong> balances
                </span>
                {report?.generatedAt && (
                  <span className="inline-flex items-center gap-1.5">
                    <FiClock className="size-3.5" />
                    Generated {new Date(report.generatedAt).toLocaleString()}
                  </span>
                )}
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                  No balances match this search or filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {filtered.map((proposal) => (
                    <ProposalCard
                      key={proposal.accountId}
                      proposal={proposal}
                      onOpen={() => setSelected(proposal)}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {selected && (
        <ProposalDetail proposal={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "emerald" | "amber";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-700"
      : tone === "amber"
        ? "text-amber-700"
        : "text-slate-900";
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <p className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-xs font-bold leading-snug ${toneClass}`}>{value}</p>
    </div>
  );
}

function ProposalCard({
  proposal,
  onOpen,
}: {
  proposal: LegacyProposal;
  onOpen: () => void;
}) {
  const reasons = listOrEmpty(proposal.reasons);
  const discrepancies = listOrEmpty(proposal.discrepancies);
  const category = String(proposal.category || "unmatched");
  const badgeClass = CATEGORY_STYLES[category] ?? "bg-slate-100 text-slate-600";

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group block w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-[#E91E63]/40 hover:shadow-md"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">
            {proposal.studentName || `Student #${proposal.studentId}`}
            <span className="ml-2 font-normal text-slate-400">{proposal.studentEmail}</span>
          </p>
          <p className="mt-0.5 text-[10.5px] text-slate-500">
            Account #{proposal.accountId} · Student #{proposal.studentId} ·{" "}
            <strong className="text-slate-700">{proposal.balance} credits</strong>
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[9.5px] font-semibold ${badgeClass}`}
        >
          {CATEGORY_LABELS[category] ?? category}
        </span>
      </div>

      <p className="mt-2.5 text-xs font-semibold text-slate-800">
        {proposal.teacherId != null && proposal.teacherName
          ? `Proposed tutor: ${proposal.teacherName} · ${proposal.courseLabel || "Any course"}`
          : "No tutor proposed — needs admin review"}
      </p>

      {reasons.length > 0 && (
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{reasons.join(" ")}</p>
      )}
      {discrepancies.length > 0 && (
        <p className="mt-1 text-[11px] leading-relaxed text-rose-600">
          {discrepancies.join(" ")}
        </p>
      )}

      <span className="mt-3 inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#E91E63]">
        View evidence & details
        <FiChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    </button>
  );
}

function ProposalDetail({
  proposal,
  onClose,
}: {
  proposal: LegacyProposal;
  onClose: () => void;
}) {
  const reasons = listOrEmpty(proposal.reasons);
  const discrepancies = listOrEmpty(proposal.discrepancies);
  const subscriptionIds = numbersOrEmpty(proposal.subscriptionIds);
  const linkedCycleIds = numbersOrEmpty(proposal.linkedCycleIds);
  const sources = Array.isArray(proposal.sources) ? proposal.sources : [];
  const courses = Array.isArray(proposal.suggestedCourses) ? proposal.suggestedCourses : [];
  const category = String(proposal.category || "unmatched");
  const badgeClass = CATEGORY_STYLES[category] ?? "bg-slate-100 text-slate-600";

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative z-10 max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-slate-900">
              {proposal.studentName || `Student #${proposal.studentId}`}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Account #{proposal.accountId} · {proposal.balance} credits · {proposal.studentEmail}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 transition hover:bg-slate-50"
          >
            <FiX className="size-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-semibold ${badgeClass}`}
            >
              {CATEGORY_LABELS[category] ?? category}
            </span>
            {reasons.length > 0 && (
              <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                {reasons.join("\n")}
              </p>
            )}
          </div>

          {discrepancies.length > 0 && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700">
                Discrepancies
              </p>
              <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-rose-700">
                {discrepancies.map((item, index) => (
                  <li key={index}>• {item}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Proposed assignment
            </p>
            <p className="mt-1.5 text-xs font-semibold text-slate-900">
              {proposal.teacherId != null
                ? `Tutor: ${proposal.teacherName ?? `Teacher #${proposal.teacherId}`} (teacher #${proposal.teacherId})`
                : "No single tutor can be proposed"}
            </p>
            <p className="mt-0.5 text-xs text-slate-600">
              Course scope: {proposal.courseLabel || "Any course"} (subscriptions are tutor-wide)
            </p>
            {courses.length > 0 && (
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                Tutor courses:{" "}
                {courses
                  .map((course) => `${course.title}${course.isPublished ? "" : " (draft)"}`)
                  .join(", ")}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Subscription evidence
            </p>
            <dl className="mt-2 grid gap-1.5 text-xs text-slate-700 sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Subscription ids</dt>
                <dd className="font-semibold">
                  {subscriptionIds.length ? subscriptionIds.join(", ") : "none"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Linked cycles</dt>
                <dd className="font-semibold">
                  {linkedCycleIds.length ? linkedCycleIds.join(", ") : "none"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Subscription credits</dt>
                <dd className="font-semibold">{proposal.subscriptionCredits ?? 0}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Transaction sum</dt>
                <dd className="font-semibold">
                  {proposal.transactionSum == null ? "n/a" : proposal.transactionSum}
                </dd>
              </div>
            </dl>
          </div>

          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Credit transactions
            </p>
            {sources.length === 0 ? (
              <p className="mt-1.5 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500">
                No credit transactions recorded for this account.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {sources.map((source) => (
                  <div
                    key={`${source.transactionId}-${source.reference}`}
                    className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-700"
                  >
                    <span className="font-semibold text-slate-900">{source.reference}</span>
                    {" · "}
                    {source.amount > 0 ? "+" : ""}
                    {source.amount} credits ·{" "}
                    {source.kind === "subscription_cycle"
                      ? `subscription #${source.subscriptionId ?? "?"} (cycle ${source.cycleId ?? "?"}, tutor ${source.teacherId ?? "?"})`
                      : source.kind}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-[#FFF3F7] px-3.5 py-2.5 text-[11px] italic text-slate-600">
            <FiCheckCircle className="size-3.5 shrink-0 text-[#E91E63]" />
            Read-only dry run. No balances are modified from this page.
          </div>
        </div>
      </div>
    </div>
  );
}
