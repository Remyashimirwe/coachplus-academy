"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiCheckCircle, FiLoader, FiRefreshCw } from "react-icons/fi";

type Wtxn = {
  id: string;
  type: string;
  status: string;
  amount: string;
  netAmount: string;
  currency: string;
  pawaPayId: string | null;
  providerTransactionId: string | null;
  pawaPayStatus: string | null;
  description: string | null;
  createdAt: string;
  teacher: { name: string; email: string } | null;
  developerCommissionLedger: { amount: string; rateBps: number; currency: string } | null;
};

type WalletData = {
  currency: string;
  platform: { availableBalance: string; pendingBalance: string; feeBalance: string };
  reconciliation: { matches: boolean };
  teacherLiability: string;
  developerCommissionPayable: string;
  feeRates: { developerCommissionBps: number; pawaPayProcessingFeeBps: number };
  pendingCount: number;
  teachers: Array<{ id: number; name: string; email: string; availableBalance: string; pendingBalance: string; totalEarned: string; totalWithdrawn: string }>;
  transactions: Wtxn[];
  nextCursor: string | null;
};

type Section = "payments" | "earnings" | "withdrawals" | "commissions";

const ZERO = new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "RWF", "UGX", "VND", "XAF", "XOF"]);
function money(minor: string, currency: string) {
  const v = Number(minor);
  if (!Number.isFinite(v)) return `${currency} ${minor}`;
  const major = ZERO.has(currency.toUpperCase()) ? v : v / 100;
  return `${currency} ${major.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}
function bpsPercent(bps: number) {
  return `${(bps / 100).toFixed(2).replace(/\.00$/, "")}%`;
}

const TITLES: Record<Section, { title: string; subtitle: string }> = {
  payments: { title: "Payments", subtitle: "Deposits and payouts with provider references and reconciliation." },
  earnings: { title: "Teacher earnings", subtitle: "Teacher wallet balances, held lesson earnings and manual credits." },
  withdrawals: { title: "Teacher withdrawals", subtitle: "Withdrawal requests, provider references and payout decisions." },
  commissions: { title: "Commission management", subtitle: "Platform commission rates and recorded commission ledger." },
};

export default function OperationsWalletView({ section }: { section: Section }) {
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/wallet");
      const payload = await res.json();
      if (res.status === 403 || res.status === 423) {
        setLocked(true);
        setError(payload.message || "Unlock the wallet in Wallet Management to view this page.");
        return;
      }
      if (!res.ok) {
        setError(payload.message || "Failed to load wallet data");
        return;
      }
      setLocked(false);
      setError(null);
      setData(payload);
    } catch {
      setError("Failed to load wallet data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      try {
        const res = await fetch("/api/admin/wallet");
        const payload = await res.json();
        if (cancelled) return;
        if (res.status === 403 || res.status === 423) {
          setLocked(true);
          setError(payload.message || "Unlock the wallet in Wallet Management to view this page.");
          return;
        }
        if (!res.ok) {
          setError(payload.message || "Failed to load wallet data");
          return;
        }
        setData(payload);
      } catch {
        if (!cancelled) setError("Failed to load wallet data");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, []);

  const transactions = useMemo(() => {
    const list = data?.transactions ?? [];
    if (section === "payments") return list.filter((t) => t.type === "PLATFORM_DEPOSIT" || t.type === "TEACHER_WITHDRAWAL");
    if (section === "earnings") return list.filter((t) => t.type === "TEACHER_EARNING");
    if (section === "withdrawals") return list.filter((t) => t.type === "TEACHER_WITHDRAWAL");
    return list.filter((t) => t.developerCommissionLedger);
  }, [data, section]);

  async function sync(txn: Wtxn) {
    setBusy(`${txn.id}:sync`);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/wallet/transactions/${txn.id}/sync`, { method: "POST" });
      const payload = await res.json();
      setNotice(res.ok ? { ok: true, text: "Payment status checked with PawaPay." } : { ok: false, text: payload.message || "Sync failed" });
      await load();
    } catch {
      setNotice({ ok: false, text: "Could not reach the server" });
    } finally {
      setBusy(null);
    }
  }

  async function reviewWithdrawal(txn: Wtxn, decision: "APPROVE" | "REJECT") {
    setBusy(`${txn.id}:review`);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/wallet/withdrawals/${txn.id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      const payload = await res.json();
      setNotice(res.ok ? { ok: true, text: decision === "APPROVE" ? "Withdrawal approved and sent to PawaPay for processing." : "Withdrawal rejected; funds returned to the teacher wallet." } : { ok: false, text: payload.message || "Review failed" });
      await load();
    } catch {
      setNotice({ ok: false, text: "Could not reach the server" });
    } finally {
      setBusy(null);
    }
  }

  const info = TITLES[section];
  const currency = data?.currency ?? "RWF";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900">{info.title}</h1>
          <p className="text-slate-500 mt-1 text-sm">{info.subtitle}</p>
        </div>
        <Link href="/admin/wallet" className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Wallet Management
        </Link>
      </div>

      {notice && (
        <p className={`text-xs font-semibold flex items-center gap-2 ${notice.ok ? "text-emerald-600" : "text-rose-600"}`}>
          {notice.ok ? <FiCheckCircle /> : <FiAlertCircle />}
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading...</div>
      ) : locked ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
          {error}{" "}
          <Link href="/admin/wallet" className="font-semibold underline">Open Wallet Management to unlock</Link>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-100 bg-white p-5 text-sm text-rose-700">{error}</div>
      ) : data ? (
        <>
          {section === "commissions" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Card label="Developer commission rate" value={bpsPercent(data.feeRates.developerCommissionBps)} note="Configured by server environment" />
              <Card label="PawaPay processing fee rate" value={bpsPercent(data.feeRates.pawaPayProcessingFeeBps)} note="Configured by server environment" />
              <Card label="Commission recorded" value={money(data.developerCommissionPayable, currency)} note="Developer commission ledger total" />
            </div>
          )}

          {section === "payments" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Card label="Platform available" value={money(data.platform.availableBalance, currency)} />
              <Card label="Payouts reserved" value={money(data.platform.pendingBalance, currency)} />
              <Card label="Ledger reconciliation" value={data.reconciliation.matches ? "Matches" : "Mismatch"} />
            </div>
          )}

          {section === "withdrawals" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Card label="Pending / processing" value={`${data.pendingCount}`} />
              <Card label="Payouts reserved" value={money(data.platform.pendingBalance, currency)} />
              <Card label="Teacher liabilities" value={money(data.teacherLiability, currency)} />
            </div>
          )}

          {section === "earnings" && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Card label="Teacher liabilities" value={money(data.teacherLiability, currency)} />
                <Card label="Held / pending earnings" value={money(data.teachers.reduce((sum, t) => sum + Number(t.pendingBalance), 0).toString(), currency)} />
                <Card label="Manual earning credit" value="Wallet Management" note="Use Credit teacher earnings on the wallet page" />
              </div>
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm overflow-x-auto">
                <h2 className="text-sm font-semibold text-slate-900 mb-3">Teacher wallets</h2>
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead><tr className="border-b border-slate-100 text-[9px] uppercase tracking-wide text-slate-400"><th className="pb-3 pr-4">Teacher</th><th className="pb-3 pr-4">Available</th><th className="pb-3 pr-4">Pending</th><th className="pb-3 pr-4">Earned</th><th className="pb-3">Withdrawn</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.teachers.map((t) => (
                      <tr key={t.id}>
                        <td className="py-3 pr-4"><p className="font-semibold text-slate-800">{t.name}</p><p className="text-[9px] text-slate-400">{t.email}</p></td>
                        <td className="py-3 pr-4 font-semibold">{money(t.availableBalance, currency)}</td>
                        <td className="py-3 pr-4 text-amber-700">{money(t.pendingBalance, currency)}</td>
                        <td className="py-3 pr-4 text-slate-600">{money(t.totalEarned, currency)}</td>
                        <td className="py-3 text-slate-600">{money(t.totalWithdrawn, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {data.teachers.length === 0 && <p className="py-6 text-center text-sm text-slate-500">No teacher wallets yet.</p>}
              </div>
            </>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              {section === "commissions" ? "Commission records" : section === "earnings" ? "Earning transactions" : "Transactions"}
            </h2>
            {transactions.length === 0 && (
              <div className="rounded-2xl border border-slate-100 bg-white p-6 text-sm text-slate-500">No records yet.</div>
            )}
            {transactions.map((txn) => {
              const commission = txn.developerCommissionLedger;
              const canSync = (txn.type === "PLATFORM_DEPOSIT" || txn.type === "TEACHER_WITHDRAWAL") && ["PENDING", "PROCESSING"].includes(txn.status);
              const canReview = txn.type === "TEACHER_WITHDRAWAL" && ["PENDING", "PROCESSING"].includes(txn.status);
              return (
                <div key={txn.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {txn.type === "PLATFORM_DEPOSIT" ? "Platform deposit" : txn.type === "TEACHER_EARNING" ? "Teacher earnings" : "Teacher withdrawal"} · {money(txn.amount, txn.currency)}
                      </p>
                      <p className="text-[9.9px] text-slate-500 mt-0.5">
                        {txn.teacher ? `${txn.teacher.name} (${txn.teacher.email})` : "CoachPlus platform"} · {new Date(txn.createdAt).toLocaleString()}
                      </p>
                      <p className="text-[9.9px] text-slate-400 mt-1 break-all">
                        Payment ID: {txn.pawaPayId || "—"} · Provider txn: {txn.providerTransactionId || "—"} · Provider status: {txn.pawaPayStatus || "—"}
                      </p>
                      {section === "commissions" && commission && (
                        <p className="text-[9.9px] text-violet-700 mt-1">
                          Commission {money(commission.amount, commission.currency)} at {bpsPercent(commission.rateBps)}
                        </p>
                      )}
                      {txn.description && <p className="text-[9.9px] text-slate-500 mt-1">{txn.description}</p>}
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${txn.status === "SUCCESSFUL" ? "bg-emerald-100 text-emerald-700" : ["FAILED", "REJECTED"].includes(txn.status) ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>
                      {txn.status}
                    </span>
                  </div>
                  {(canSync || canReview) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {canSync && (
                        <button onClick={() => sync(txn)} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-[9.9px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50">
                          {busy === `${txn.id}:sync` ? <FiLoader className="animate-spin" /> : <FiRefreshCw />} Sync with PawaPay
                        </button>
                      )}
                      {canReview && (
                        <>
                          <button onClick={() => reviewWithdrawal(txn, "APPROVE")} disabled={!!busy} className="rounded-xl bg-emerald-500 px-3 py-1.5 text-[9.9px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">Approve withdrawal</button>
                          <button onClick={() => reviewWithdrawal(txn, "REJECT")} disabled={!!busy} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[9.9px] font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Reject</button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : null}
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
