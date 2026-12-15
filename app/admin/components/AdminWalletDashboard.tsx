"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  FiAlertCircle,
  FiArrowDownLeft,
  FiCheck,
  FiCheckCircle,
  FiClock,
  FiDollarSign,
  FiLock,
  FiRefreshCw,
  FiSettings,
  FiUsers,
  FiX,
} from "react-icons/fi";
import { formatAmount } from "@/app/components/wallet/wallet-format";
import { formatCommissionPercent } from "@/app/lib/wallet-money";

type WalletTransaction = {
  id: string;
  type: string;
  status: string;
  amount: string;
  pawaPayProcessingFeeAmount: string;
  developerCommissionAmount: string;
  netAmount: string;
  currency: string;
  provider: string | null;
  phoneNumber: string | null;
  pawaPayId: string | null;
  providerTransactionId: string | null;
  pawaPayStatus: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  description: string | null;
  createdAt: string;
  completedAt: string | null;
  teacher: { name: string; email: string } | null;
  ledgerTransactions?: Array<{
    reference: string;
    description: string;
    createdAt: string;
    entries: Array<{ accountCode: string; accountType: string; accountLabel: string; debitAmount: string; creditAmount: string }>;
  }>;
  developerCommissionLedger: { amount: string; rateBps: number; currency: string; createdAt: string } | null;
};

type TeacherWallet = {
  id: number;
  name: string;
  email: string;
  phone: string;
  availableBalance: string;
  pendingBalance: string;
  totalEarned: string;
  totalWithdrawn: string;
};

type AdminWalletData = {
  currency: string;
  pawaPayBalance: { status: "AVAILABLE" | "UNAVAILABLE" | "NOT_CONFIGURED"; availableAfterCharges: string | null; checkedAt: string | null; message: string | null };
  platform: { availableBalance: string; pendingBalance: string };
  reconciliation: { matches: boolean; ledgerAvailableBalance: string; ledgerPendingBalance: string };
  teacherLiability: string;
  developerCommissionPayable: string;
  feeRates: { developerCommissionBps: number; pawaPayProcessingFeeBps: number };
  pendingCount: number;
  teachers: TeacherWallet[];
  transactions: WalletTransaction[];
  nextCursor: string | null;
  settings: { manualWithdrawalApproval: boolean };
};

type Provider = { code: string; name: string; deposit: boolean; payout: boolean };

function statusStyle(status: string) {
  if (status === "SUCCESSFUL") return "bg-emerald-50 text-emerald-700";
  if (status === "FAILED" || status === "REJECTED") return "bg-rose-50 text-rose-700";
  return "bg-amber-50 text-amber-700";
}

function transactionLabel(type: string) {
  if (type === "PLATFORM_DEPOSIT") return "Platform deposit";
  if (type === "TEACHER_EARNING") return "Teacher earnings";
  return "Teacher withdrawal";
}

export default function AdminWalletDashboard() {
  const [data, setData] = useState<AdminWalletData | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [decimalPlaces, setDecimalPlaces] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [manualApproval, setManualApproval] = useState(true);

  const loadDashboard = useCallback(async (cursor?: string) => {
    const response = await fetch(`/api/admin/wallet${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message || "Unable to load wallet dashboard.");
    if (!cursor) {
      setData(payload);
      setManualApproval(payload.settings.manualWithdrawalApproval);
    }
    return payload as AdminWalletData;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initialize() {
      try {
        const [dashboardResult, providerResult] = await Promise.allSettled([
          loadDashboard(),
          fetch("/api/wallet/providers").then(async (response) => {
            const payload = await response.json();
            if (!response.ok) throw new Error(payload.message || "Unable to load PawaPay providers.");
            return payload;
          }),
        ]);
        if (dashboardResult.status === "rejected") throw dashboardResult.reason;
        if (cancelled) return;
        if (providerResult.status === "fulfilled") {
          setProviders(providerResult.value.providers ?? []);
          setDecimalPlaces(providerResult.value.decimalPlaces ?? 0);
        } else {
          setError(providerResult.reason instanceof Error ? providerResult.reason.message : "Unable to load PawaPay providers.");
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load wallet dashboard.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialize();
    return () => { cancelled = true; };
  }, [loadDashboard]);

  useEffect(() => {
    const processing = data?.transactions.filter((transaction) => transaction.status === "PROCESSING" && transaction.pawaPayId) ?? [];
    if (processing.length === 0 || providers.length === 0) return;

    const interval = setInterval(async () => {
      await Promise.all(processing.map((transaction) =>
        fetch(`/api/admin/wallet/transactions/${transaction.id}/sync`, { method: "POST" }).catch(() => undefined),
      ));
      try {
        await loadDashboard();
      } catch {
        // Status checks are best effort; the admin can always retry manually.
      }
    }, 60_000);

    return () => clearInterval(interval);
  }, [data, providers.length, loadDashboard]);

  const refreshDashboard = useCallback(async () => {
    try {
      await loadDashboard();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to refresh wallet data.");
    }
  }, [loadDashboard]);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingSettings(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/wallet", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manualWithdrawalApproval: manualApproval }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to save wallet settings.");
      setNotice("Wallet settings saved.");
      await refreshDashboard();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save wallet settings.");
    } finally {
      setSavingSettings(false);
    }
  }

  async function reviewWithdrawal(transactionId: string, decision: "APPROVE" | "REJECT") {
    setBusyAction(transactionId);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/wallet/withdrawals/${transactionId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to review withdrawal.");
      setNotice(decision === "APPROVE" ? "Withdrawal approved and sent to PawaPay for processing." : "Withdrawal rejected; reserved funds were returned to the teacher.");
      await refreshDashboard();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Unable to review withdrawal.");
    } finally {
      setBusyAction("");
    }
  }

  async function syncTransaction(transactionId: string) {
    setBusyAction(transactionId);
    setError("");
    try {
      const response = await fetch(`/api/admin/wallet/transactions/${transactionId}/sync`, { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to check PawaPay status.");
      setNotice(`PawaPay status: ${payload.transaction.pawaPayStatus || payload.transaction.status}.`);
      await refreshDashboard();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Unable to check PawaPay status.");
    } finally {
      setBusyAction("");
    }
  }

  async function loadMore() {
    if (!data?.nextCursor) return;
    setLoadingMore(true);
    try {
      const next = await loadDashboard(data.nextCursor);
      setData({ ...data, transactions: [...data.transactions, ...next.transactions], nextCursor: next.nextCursor });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load more transactions.");
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) return <div className="flex min-h-64 items-center justify-center"><div className="size-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#E91E63]" /></div>;
  if (!data) return <div className="rounded-2xl border border-rose-100 bg-white p-6 text-sm text-rose-700">{error || "Wallet dashboard is unavailable."}</div>;

  const currency = data.currency;
  const nominalDepositChargeBps = data.feeRates.developerCommissionBps + data.feeRates.pawaPayProcessingFeeBps;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E91E63]">Finance</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">Wallet Management</h1>
          <p className="mt-1 text-sm text-slate-500">Platform liquidity, teacher balances, payments, and fee records.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/wallet/deposit" className="flex items-center gap-2 rounded-xl bg-[#E91E63] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#d81b60]"><FiArrowDownLeft />Fund CoachPlus wallet</Link>
          <Link href="/admin/wallet/earnings" className="flex items-center gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800"><FiCheckCircle />Credit teacher earnings</Link>
          <Link href="/admin/wallet/security" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><FiLock />Wallet security</Link>
          <button onClick={refreshDashboard} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"><FiRefreshCw /> Refresh overview</button>
        </div>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><FiAlertCircle className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><FiCheckCircle className="mt-0.5 shrink-0" />{notice}</div>}
      {providers.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">PawaPay credentials or supported providers are not configured. Wallet records and settings remain available, but deposits and payouts cannot be initiated.</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[
          {
            label: "Platform available",
            value: data.pawaPayBalance.availableAfterCharges,
            detail: data.pawaPayBalance.status === "AVAILABLE"
              ? data.pawaPayBalance.checkedAt
                ? `PawaPay wallet balance less unpaid charges · checked ${new Date(data.pawaPayBalance.checkedAt).toLocaleString()}`
                : "PawaPay wallet balance less unpaid charges."
              : data.pawaPayBalance.status === "NOT_CONFIGURED"
                ? "Configure PawaPay API access to load the live balance."
                : `PawaPay balance unavailable: ${data.pawaPayBalance.message || "request failed"}. The internal ledger is not shown as live funds.`,
            icon: FiDollarSign,
            tone: "bg-pink-50 text-[#E91E63]",
          },
          { label: "Payouts reserved", value: data.platform.pendingBalance, detail: "Internal pending payout reserves", icon: FiClock, tone: "bg-amber-50 text-amber-600" },
          { label: "Teacher liabilities", value: data.teacherLiability, detail: "Teacher wallet balances and reserves", icon: FiUsers, tone: "bg-blue-50 text-blue-600" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className={`mb-4 flex size-10 items-center justify-center rounded-xl ${item.tone}`}><item.icon className="size-5" /></div>
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">{item.value === null ? "Unavailable" : formatAmount(item.value, currency, decimalPlaces)}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{item.detail}</p>
          </div>
        ))}
      </section>

      <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-relaxed text-blue-900">
        <p className="font-semibold">Configured deposit rates: {formatCommissionPercent(data.feeRates.pawaPayProcessingFeeBps)}% estimated PawaPay processing + {formatCommissionPercent(data.feeRates.developerCommissionBps)}% system charge = {formatCommissionPercent(nominalDepositChargeBps)}% nominal.</p>
        <p className="mt-1 text-blue-800">The exact charge amount is shown before a deposit starts. PawaPay’s actual fee depends on your merchant agreement and may be deducted from its wallet automatically.</p>
      </div>

      <div role="status" className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${data.reconciliation.matches ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-800"}`}>
        <p className="font-semibold">{data.reconciliation.matches ? "Internal wallet balances reconcile with the ledger." : "Internal wallet balance mismatch detected; investigate the ledger before approving payouts."}</p>
        <p>Internal available {formatAmount(data.platform.availableBalance, currency, decimalPlaces)} / ledger {formatAmount(data.reconciliation.ledgerAvailableBalance, currency, decimalPlaces)} · Reserved {formatAmount(data.platform.pendingBalance, currency, decimalPlaces)} / ledger {formatAmount(data.reconciliation.ledgerPendingBalance, currency, decimalPlaces)}</p>
      </div>

      <section className="grid items-start gap-5 xl:grid-cols-3">
        <form onSubmit={saveSettings} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700"><FiSettings className="size-5" /></div><div><h2 className="font-semibold text-slate-900">Withdrawal settings</h2><p className="text-xs text-slate-500">Manage the review workflow.</p></div></div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700"><input type="checkbox" checked={manualApproval} onChange={(event) => setManualApproval(event.target.checked)} className="mt-0.5 accent-[#E91E63]" /><span><strong className="block">Require manual withdrawal review</strong><span className="mt-1 block text-slate-500">When disabled, teacher requests are sent to PawaPay automatically.</span></span></label>
          <button type="submit" disabled={savingSettings} className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FiCheck />{savingSettings ? "Saving…" : "Save settings"}</button>
          <p className="text-[11px] leading-relaxed text-slate-500">Charges are configured by the system and cannot be changed here.</p>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900">Teacher wallet balances</h2><p className="text-xs text-slate-500">Available funds, reserved withdrawals, and lifetime totals.</p></div><span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-semibold text-amber-700">{data.pendingCount} pending / processing</span></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead><tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><th className="pb-3 pr-4 font-semibold">Teacher</th><th className="pb-3 pr-4 font-semibold">Available</th><th className="pb-3 pr-4 font-semibold">Pending</th><th className="pb-3 pr-4 font-semibold">Earned</th><th className="pb-3 font-semibold">Received</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{data.teachers.map((teacher) => <tr key={teacher.id}><td className="py-3 pr-4"><p className="font-semibold text-slate-800">{teacher.name}</p><p className="mt-0.5 text-[10px] text-slate-400">{teacher.email}</p></td><td className="py-3 pr-4 font-semibold text-slate-800">{formatAmount(teacher.availableBalance, currency, decimalPlaces)}</td><td className="py-3 pr-4 text-amber-700">{formatAmount(teacher.pendingBalance, currency, decimalPlaces)}</td><td className="py-3 pr-4 text-slate-600">{formatAmount(teacher.totalEarned, currency, decimalPlaces)}</td><td className="py-3 text-slate-600">{formatAmount(teacher.totalWithdrawn, currency, decimalPlaces)}</td></tr>)}</tbody>
          </table>
          {data.teachers.length === 0 && <p className="py-8 text-center text-sm text-slate-500">No teacher wallets yet.</p>}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-slate-900">Transactions</h2><p className="text-xs text-slate-500">Deposits, payouts, earnings credits, references, and status checks.</p></div><button onClick={refreshDashboard} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"><FiRefreshCw /> Refresh</button></div>
        {data.transactions.length === 0 ? <div className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">No wallet transactions yet.</div> : (
          <div className="space-y-3">
            {data.transactions.map((transaction) => (
              <article key={transaction.id} className="rounded-xl border border-slate-100 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold text-slate-900">{transactionLabel(transaction.type)}</h3><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyle(transaction.status)}`}>{transaction.status}</span>{transaction.pawaPayStatus && <span className="text-[10px] text-slate-400">PawaPay: {transaction.pawaPayStatus}</span>}</div><p className="mt-1 text-[11px] text-slate-500">{transaction.teacher ? `${transaction.teacher.name} · ${transaction.teacher.email}` : "CoachPlus platform"} · {new Date(transaction.createdAt).toLocaleString()}</p></div>
                  <div className="text-right"><p className="text-sm font-semibold text-slate-900">{formatAmount(transaction.amount, currency, decimalPlaces)}</p>{(BigInt(transaction.developerCommissionAmount) + (transaction.type === "PLATFORM_DEPOSIT" ? BigInt(transaction.pawaPayProcessingFeeAmount) : BigInt(0))) !== BigInt(0) && <p className="mt-0.5 text-[10px] text-slate-500">Charge {formatAmount(BigInt(transaction.developerCommissionAmount) + (transaction.type === "PLATFORM_DEPOSIT" ? BigInt(transaction.pawaPayProcessingFeeAmount) : BigInt(0)), currency, decimalPlaces)}</p>}{transaction.type === "TEACHER_WITHDRAWAL" && <p className="mt-0.5 text-[10px] text-slate-500">Teacher receives {formatAmount(transaction.netAmount, currency, decimalPlaces)}</p>}</div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="min-w-0 space-y-1 text-[10px] text-slate-500"><p>{transaction.provider ? `${transaction.provider}${transaction.phoneNumber ? ` · ${transaction.phoneNumber}` : ""}` : transaction.description || "Internal ledger transaction"}</p>{transaction.pawaPayId && <p className="break-all">PawaPay reference: <span className="font-mono text-slate-600">{transaction.pawaPayId}</span></p>}{transaction.providerTransactionId && <p className="break-all">Provider transaction ID: <span className="font-mono text-slate-600">{transaction.providerTransactionId}</span></p>}{transaction.failureMessage && <p className="text-rose-600">{transaction.failureCode ? `${transaction.failureCode}: ` : ""}{transaction.failureMessage}</p>}</div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {transaction.type === "TEACHER_WITHDRAWAL" && transaction.status === "PENDING" && <>
                      <button onClick={() => reviewWithdrawal(transaction.id, "REJECT")} disabled={busyAction === transaction.id} className="flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"><FiX /> Reject</button>
                      <button onClick={() => reviewWithdrawal(transaction.id, "APPROVE")} disabled={busyAction === transaction.id} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-[10px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><FiCheck /> Approve</button>
                    </>}
                    {transaction.status === "PROCESSING" && transaction.pawaPayId && <button onClick={() => syncTransaction(transaction.id)} disabled={busyAction === transaction.id} className="flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[10px] font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FiRefreshCw className={busyAction === transaction.id ? "animate-spin" : ""} /> Check status</button>}
                  </div>
                </div>
                {!!transaction.ledgerTransactions?.length && <details className="mt-3 border-t border-slate-100 pt-3">
                  <summary className="cursor-pointer text-[10px] font-semibold text-slate-600">Ledger audit trail ({transaction.ledgerTransactions.length} posting{transaction.ledgerTransactions.length === 1 ? "" : "s"})</summary>
                  <div className="mt-3 space-y-3">
                    {transaction.ledgerTransactions.map((ledger) => <div key={ledger.reference} className="rounded-lg bg-slate-50 p-3">
                      <p className="break-all font-mono text-[9px] text-slate-400">Journal reference: {ledger.reference}</p>
                      <p className="mt-1 text-[10px] font-medium text-slate-600">{ledger.description}</p>
                      <div className="mt-2 space-y-1">
                        {ledger.entries.filter((entry) => entry.accountCode !== "PAWAPAY_PROCESSING_FEE_PAYABLE").map((entry) => {
                          const isCharge = entry.accountCode === "DEVELOPER_COMMISSION_PAYABLE";
                          return <div key={entry.accountCode} className="flex flex-wrap justify-between gap-2 text-[10px] text-slate-500"><span>{isCharge ? "Charge payable" : entry.accountLabel} <span className="font-mono text-slate-400">({isCharge ? "CHARGE_PAYABLE" : entry.accountCode})</span></span><span>Dr {formatAmount(entry.debitAmount, currency, decimalPlaces)} · Cr {formatAmount(entry.creditAmount, currency, decimalPlaces)}</span></div>;
                        })}
                      </div>
                    </div>)}
                  </div>
                </details>}
              </article>
            ))}
          </div>
        )}
        {data.nextCursor && <button onClick={loadMore} disabled={loadingMore} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FiRefreshCw className={loadingMore ? "animate-spin" : ""} /> Load older transactions</button>}
      </section>
    </div>
  );
}
