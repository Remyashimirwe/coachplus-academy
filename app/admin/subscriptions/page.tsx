"use client";

import { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiCheckCircle, FiLoader } from "react-icons/fi";

type SubscriptionRow = {
  id: number;
  studentId: number;
  studentName?: string;
  studentEmail?: string;
  teacherId: number;
  teacherName?: string;
  weeklyLessons: number;
  pricePerPeriod: number;
  currency: string;
  status: string;
  credits: number;
  nextBillingAt: string | null;
  createdAt: string;
};

function money(amount: number, currency: string) {
  return `${currency} ${Number(amount).toLocaleString()}`;
}

export default function AdminSubscriptionsPage() {
  const [rows, setRows] = useState<SubscriptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/subscriptions");
    const data = await res.json();
    setRows(Array.isArray(data.subscriptions) ? data.subscriptions : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      const res = await fetch("/api/subscriptions");
      const data = await res.json();
      if (cancelled) return;
      setRows(Array.isArray(data.subscriptions) ? data.subscriptions : []);
      setLoading(false);
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, []);

  async function changeStatus(row: SubscriptionRow, status: string) {
    setBusy(row.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/subscriptions/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: data.message || "Could not update subscription" });
        return;
      }
      setNotice({ ok: true, text: `Subscription #${row.id} set to ${status}.` });
      await load();
    } catch {
      setNotice({ ok: false, text: "Could not update subscription" });
    } finally {
      setBusy(null);
    }
  }

  const filtered = rows.filter((r) => filter === "ALL" || r.status === filter);
  const statuses = ["ALL", "active", "pending_payment", "past_due", "paused", "cancelled", "expired"];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Subscriptions</h1>
        <p className="text-slate-500 mt-1 text-sm">Recurring lesson plans, billing cycles and credit allowances.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {statuses.map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-xl px-4 py-2 text-[9.9px] font-semibold capitalize ${filter === s ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
            {s.replace("_", " ")}
          </button>
        ))}
      </div>

      {notice && (
        <p className={`text-xs font-semibold flex items-center gap-2 ${notice.ok ? "text-emerald-600" : "text-rose-600"}`}>
          {notice.ok ? <FiCheckCircle /> : <FiAlertCircle />} {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading subscriptions...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">No subscriptions in this state.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => {
            const canPause = row.status === "active";
            const canResume = row.status === "paused" || row.status === "cancelled";
            const canCancel = row.status === "active" || row.status === "paused" || row.status === "pending_payment" || row.status === "past_due";
            const canExpire = row.status !== "expired" && row.status !== "cancelled";
            return (
              <div key={row.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Subscription #{row.id} · {row.studentName || `Student #${row.studentId}`}
                    </p>
                    <p className="text-[9.9px] text-slate-500 mt-0.5">
                      Tutor: {row.teacherName || `Teacher #${row.teacherId}`} · {row.weeklyLessons} lessons/week · {money(row.pricePerPeriod, row.currency)} per period · {row.credits} credits
                    </p>
                    <p className="text-[9.9px] text-slate-400 mt-0.5">
                      Next billing: {row.nextBillingAt ? new Date(row.nextBillingAt).toLocaleDateString() : "—"}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${row.status === "active" ? "bg-emerald-100 text-emerald-700" : ["cancelled", "expired"].includes(row.status) ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-700"}`}>
                    {row.status.replace("_", " ")}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canPause && <button disabled={busy === row.id} onClick={() => changeStatus(row, "paused")} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[9.9px] font-semibold text-slate-700 disabled:opacity-50">Pause</button>}
                  {canResume && <button disabled={busy === row.id} onClick={() => changeStatus(row, "active")} className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[9.9px] font-semibold text-emerald-700 disabled:opacity-50">Reactivate</button>}
                  {canCancel && <button disabled={busy === row.id} onClick={() => changeStatus(row, "cancelled")} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[9.9px] font-semibold text-rose-700 disabled:opacity-50">Cancel</button>}
                  {canExpire && <button disabled={busy === row.id} onClick={() => changeStatus(row, "expired")} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[9.9px] font-semibold text-slate-600 disabled:opacity-50">Mark expired</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
