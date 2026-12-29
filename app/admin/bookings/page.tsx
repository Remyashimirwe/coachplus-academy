"use client";

import { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiCheckCircle, FiLoader } from "react-icons/fi";

type BookingRow = {
  id: number;
  studentName: string;
  teacherName: string;
  subject: string;
  status: string;
  paymentStatus: string | null;
  price: number;
  currency: string;
  scheduledAt: string;
  durationMinutes: number;
  deliveryMode: string;
  lessonType: string;
};

export default function AdminBookingsPage() {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("ALL");
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/bookings");
    const data = await res.json();
    setRows(Array.isArray(data.bookings) ? data.bookings : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      const res = await fetch("/api/bookings");
      const data = await res.json();
      if (cancelled) return;
      setRows(Array.isArray(data.bookings) ? data.bookings : []);
      setLoading(false);
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, []);

  async function setStatus(row: BookingRow, status: "cancelled" | "completed") {
    setBusy(row.id);
    setNotice(null);
    try {
      const res = await fetch(`/api/bookings/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ ok: false, text: data.message || "Could not update this lesson" });
        return;
      }
      setNotice({
        ok: true,
        text: status === "completed"
          ? `Lesson #${row.id} marked complete; held teacher earnings released where applicable.`
          : `Lesson #${row.id} cancelled; eligible lesson credit and earnings handled by the cancellation policy.`,
      });
      await load();
    } catch {
      setNotice({ ok: false, text: "Could not update this lesson" });
    } finally {
      setBusy(null);
    }
  }

  const filtered = rows.filter((r) => filter === "ALL" || r.status === filter);
  const statuses = ["ALL", "pending", "confirmed", "completed", "cancelled"];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Bookings &amp; lessons</h1>
        <p className="text-slate-500 mt-1 text-sm">All scheduled lessons with payment state. Cancellations and completions follow the same rules as the apps.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {statuses.map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-xl px-4 py-2 text-[9.9px] font-semibold capitalize ${filter === s ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600"}`}>
            {s}
          </button>
        ))}
      </div>

      {notice && (
        <p className={`text-xs font-semibold flex items-center gap-2 ${notice.ok ? "text-emerald-600" : "text-rose-600"}`}>
          {notice.ok ? <FiCheckCircle /> : <FiAlertCircle />} {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading lessons...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">No lessons in this state.</div>
      ) : (
        <div className="space-y-3">
          {filtered.map((row) => (
            <div key={row.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Lesson #{row.id} · {row.subject} · {row.lessonType}
                  </p>
                  <p className="text-[9.9px] text-slate-500 mt-0.5">
                    {row.studentName} with {row.teacherName} · {new Date(row.scheduledAt).toLocaleString()} · {row.durationMinutes} min · {row.deliveryMode}
                  </p>
                  <p className="text-[9.9px] text-slate-400 mt-0.5">
                    Price: {row.currency} {row.price} · Payment: {row.paymentStatus || "no card payment (credit/unpaid)"}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[9px] font-semibold ${row.status === "confirmed" ? "bg-emerald-100 text-emerald-700" : row.status === "pending" ? "bg-amber-100 text-amber-700" : row.status === "completed" ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}>
                  {row.status}
                </span>
              </div>
              {(row.status === "confirmed" || row.status === "pending") && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {row.status === "confirmed" && (
                    <button disabled={busy === row.id} onClick={() => setStatus(row, "completed")} className="rounded-xl bg-emerald-500 px-3 py-1.5 text-[9.9px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50">
                      Mark complete
                    </button>
                  )}
                  <button disabled={busy === row.id} onClick={() => setStatus(row, "cancelled")} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[9.9px] font-semibold text-rose-700 disabled:opacity-50">
                    Cancel lesson
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
