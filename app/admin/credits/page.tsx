"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiArchive, FiCheckCircle, FiLoader } from "react-icons/fi";

type CreditTxn = { id: number; type: string; amount: number; reference: string; description: string; createdAt: string };
type CreditAccount = {
  id: number;
  studentId: number;
  studentName: string;
  studentEmail: string;
  teacherId: number | null;
  teacherName: string | null;
  courseId: number;
  scope: string;
  balance: number;
  recentTransactions: CreditTxn[];
};

type Totals = { accounts: number; totalBalance: number; legacyAccounts: number; legacyBalance: number };

export default function AdminCreditsPage() {
  const [accounts, setAccounts] = useState<CreditAccount[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [adjusting, setAdjusting] = useState<CreditAccount | null>(null);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async (query: string) => {
    const res = await fetch(`/api/admin/credits${query ? `?search=${encodeURIComponent(query)}` : ""}`);
    const data = await res.json();
    if (res.ok) {
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
      setTotals(data.totals);
      setNotice(null);
    } else {
      setNotice({ ok: false, text: data.message || "Failed to load lesson credits" });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      const res = await fetch("/api/admin/credits");
      const data = await res.json();
      if (cancelled) return;
      if (res.ok) {
        setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        setTotals(data.totals);
      }
      setLoading(false);
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, []);

  async function submitAdjustment() {
    if (!adjusting) return;
    const parsedDelta = Number.parseInt(delta, 10);
    if (!Number.isInteger(parsedDelta) || parsedDelta === 0 || reason.trim().length < 5) {
      setNotice({ ok: false, text: "Enter a non-zero whole number of credits and a reason of at least 5 characters." });
      return;
    }
    setBusy(adjusting.id);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/credits/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accountId: adjusting.id, delta: parsedDelta, reason: reason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: data.message || "Adjustment failed" });
        return;
      }
      setNotice({ ok: true, text: `Adjusted account #${adjusting.id} by ${parsedDelta > 0 ? "+" : ""}${parsedDelta} credits.` });
      setAdjusting(null);
      setDelta("");
      setReason("");
      await load(search);
    } catch {
      setNotice({ ok: false, text: "Adjustment failed" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Lesson credits</h1>
          <p className="text-slate-500 mt-1 text-sm">Per-tutor credit accounts. Every manual adjustment is logged with the admin and reason.</p>
        </div>
        <Link
          href="/admin/credits/legacy"
          className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-[11px] font-semibold text-slate-700 shadow-sm transition hover:border-[#E91E63]/40 hover:text-[#E91E63]"
        >
          <FiArchive className="size-4" />
          Legacy Credit Review
        </Link>
      </div>

      {totals && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat label="Accounts" value={`${totals.accounts}`} />
          <Stat label="Credits outstanding" value={`${totals.totalBalance}`} />
          <Stat label="Legacy accounts (not spendable)" value={`${totals.legacyAccounts}`} />
          <Stat label="Legacy balance" value={`${totals.legacyBalance}`} />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search student, email or tutor..."
          className="flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-[#E91E63]/20"
        />
        <button onClick={() => load(search)} className="rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold">Search</button>
      </div>

      {notice && (
        <p className={`text-xs font-semibold flex items-center gap-2 ${notice.ok ? "text-emerald-600" : "text-rose-600"}`}>
          {notice.ok ? <FiCheckCircle /> : <FiAlertCircle />} {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading credit accounts...</div>
      ) : accounts.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">No credit accounts found.</div>
      ) : (
        <div className="space-y-3">
          {accounts.map((account) => (
            <div key={account.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {account.studentName} · {account.balance} credits
                  </p>
                  <p className="text-[9.9px] text-slate-500 mt-0.5">
                    {account.studentEmail} · Tutor: {account.teacherName || "—"} · Scope: {account.scope}
                  </p>
                </div>
                <button
                  onClick={() => { setAdjusting(account); setDelta(""); setReason(""); }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[9.9px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Adjust credits
                </button>
              </div>
              {account.recentTransactions.length > 0 && (
                <div className="mt-2 space-y-1">
                  {account.recentTransactions.map((txn) => (
                    <p key={txn.id} className="text-[9.9px] text-slate-500">
                      {txn.amount > 0 ? "+" : ""}{txn.amount} · {txn.type} · {txn.description || txn.reference} · {new Date(txn.createdAt).toLocaleString()}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {adjusting && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60" onClick={() => setAdjusting(null)} />
          <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Adjust credits</h2>
              <p className="text-xs text-slate-500 mt-1">{adjusting.studentName} · current balance {adjusting.balance} · {adjusting.scope}</p>
            </div>
            <div>
              <label className="block text-[9.9px] font-semibold text-slate-600 mb-1">Change in credits (e.g. 1 or -1)</label>
              <input value={delta} onChange={(e) => setDelta(e.target.value)} inputMode="numeric" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="1" />
            </div>
            <div>
              <label className="block text-[9.9px] font-semibold text-slate-600 mb-1">Reason (required, audited)</label>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm" placeholder="Why is this adjustment needed?" />
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setAdjusting(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button onClick={submitAdjustment} disabled={busy === adjusting.id} className="rounded-xl bg-[#E91E63] text-white px-4 py-2 text-xs font-semibold disabled:opacity-50">
                {busy === adjusting.id ? "Saving..." : "Save adjustment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
      <p className="text-[9.9px] font-semibold text-slate-500">{label}</p>
      <p className="text-base font-bold text-slate-900 mt-1">{value}</p>
    </div>
  );
}
