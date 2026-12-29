"use client";

import { useEffect, useState } from "react";
import { FiLoader } from "react-icons/fi";

type FinanceReport = {
  generatedAt: string;
  currency: string;
  revenue: Record<string, string | number>;
  teacherFinances: {
    releasedEarnings: string;
    releasedEarningCount: number;
    pendingEarnings: string;
    pendingEarningCount: number;
    paidWithdrawals: string;
    paidWithdrawalCount: number;
    pendingWithdrawals: string;
    pendingWithdrawalCount: number;
    commissionRecorded: string;
    commissionEntryCount: number;
    observedCommissionRatesBps: number[];
  };
  operations: {
    subscriptions: { total: number; byStatus: Record<string, number> };
    bookings: { total: number; byStatus: Record<string, number> };
    refunds: { total: number; byStatus: Record<string, { count: number; amount: string }> };
    lessonCredits: { accounts: number; outstandingCredits: number; legacyAccounts: number; legacyCredits: number };
  };
};

const ZERO = new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "RWF", "UGX", "VND", "XAF", "XOF"]);
function money(value: string | number, currency: string) {
  const n = Number(value);
  if (!Number.isFinite(n)) return `${currency} ${value}`;
  const major = ZERO.has(currency.toUpperCase()) ? n : n / 100;
  return `${currency} ${major.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export default function AdminFinancePage() {
  const [report, setReport] = useState<FinanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/admin/finance");
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.message || "Failed to load financial report");
          return;
        }
        setReport(data);
      } catch {
        if (!cancelled) setError("Failed to load financial report");
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <div className="rounded-2xl border border-rose-100 bg-white p-6 text-sm text-rose-700">{error}</div>;
  if (!report) return <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading financial report...</div>;

  const c = report.currency;
  const r = report.revenue;
  const t = report.teacherFinances;
  const o = report.operations;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Financial report</h1>
        <p className="text-slate-500 mt-1 text-sm">
          Read-only summary computed from deposits, refunds, subscriptions, credits and wallet ledgers. Generated {new Date(report.generatedAt).toLocaleString()}.
        </p>
      </div>

      <section>
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Revenue</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card label="Deposits collected" value={money(r.depositsCollected, c)} note={`${r.depositCount} payments`} />
          <Card label="Net deposits after fees" value={money(r.netDepositsAfterFees, c)} />
          <Card label="Refunds paid" value={money(r.refundsPaid, c)} note={`${r.completedRefundCount} completed refunds`} />
          <Card label="Net revenue after refunds" value={money(r.netRevenueAfterRefunds, c)} />
          <Card label="Subscription payments collected" value={money(r.subscriptionPaymentsCollected, c)} note={`${r.paidSubscriptionCycles} paid cycles`} />
          <Card label="Developer commission collected" value={money(r.developerCommissionCollected, c)} />
          <Card label="Estimated payout processing fees" value={money(r.payoutProcessingFeesEstimated, c)} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Teacher finances</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card label="Released earnings" value={money(t.releasedEarnings, c)} note={`${t.releasedEarningCount} entries`} />
          <Card label="Held / pending earnings" value={money(t.pendingEarnings, c)} note={`${t.pendingEarningCount} entries`} />
          <Card label="Paid withdrawals" value={money(t.paidWithdrawals, c)} note={`${t.paidWithdrawalCount} payouts`} />
          <Card label="Pending withdrawals" value={money(t.pendingWithdrawals, c)} note={`${t.pendingWithdrawalCount} requests`} />
          <Card label="Commission recorded" value={money(t.commissionRecorded, c)} note={`${t.commissionEntryCount} entries`} />
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Operations</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card label="Subscriptions" value={`${o.subscriptions.total}`} note={Object.entries(o.subscriptions.byStatus).map(([k, v]) => `${v} ${k}`).join(", ") || "none"} />
          <Card label="Bookings" value={`${o.bookings.total}`} note={Object.entries(o.bookings.byStatus).map(([k, v]) => `${v} ${k}`).join(", ") || "none"} />
          <Card label="Refunds" value={`${o.refunds.total}`} note={Object.entries(o.refunds.byStatus).map(([k, v]) => `${v.count} ${k}`).join(", ") || "none"} />
          <Card label="Lesson credits outstanding" value={`${o.lessonCredits.outstandingCredits}`} note={`${o.lessonCredits.accounts} accounts · legacy ${o.lessonCredits.legacyAccounts} (${o.lessonCredits.legacyCredits} credits)`} />
        </div>
      </section>
    </div>
  );
}

function Card({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <p className="text-[9.9px] font-semibold text-slate-500">{label}</p>
      <p className="text-base font-bold text-slate-900 mt-1">{value}</p>
      {note && <p className="text-[9px] text-slate-400 mt-1">{note}</p>}
    </div>
  );
}
