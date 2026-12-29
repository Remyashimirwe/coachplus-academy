"use client";

import { useEffect, useState } from "react";
import { FiDownload, FiLoader } from "react-icons/fi";

type Insight = {
  type: string;
  generatedAt: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  summary: Array<{ label: string; value: string | number }>;
};

const TABS: Array<{ id: string; label: string }> = [
  { id: "platform", label: "Platform analytics" },
  { id: "revenue", label: "Revenue" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "teachers", label: "Teacher performance" },
  { id: "students", label: "Student growth" },
  { id: "bookings", label: "Bookings" },
  { id: "refunds", label: "Refunds" },
  { id: "withdrawals", label: "Withdrawals" },
];

export default function AdminInsightsPage() {
  const [tab, setTab] = useState("platform");
  const [data, setData] = useState<Insight | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/insights/${tab}`);
        const payload = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(payload.message || "Failed to load report");
          setData(null);
        } else {
          setData(payload);
        }
      } catch {
        if (!cancelled) setError("Failed to load report");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, [tab]);

  const rows = (data?.rows ?? []).filter((row) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(q));
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Reports &amp; Analytics</h1>
          <p className="text-slate-500 mt-1 text-sm">
            Live operational and financial reports. Exports are CSV files that open directly in Excel.
          </p>
        </div>
        <a
          href={`/api/admin/insights/${tab}?format=csv`}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold hover:bg-slate-800"
        >
          <FiDownload /> Export CSV
        </a>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`rounded-xl px-4 py-2 text-[9.9px] font-semibold transition-all ${tab === item.id ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-600 hover:border-slate-300"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && <div className="rounded-2xl border border-rose-100 bg-white p-5 text-sm text-rose-700">{error}</div>}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading report...</div>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.summary.map((item) => (
              <div key={item.label} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm">
                <p className="text-[9.9px] font-semibold text-slate-500">{item.label}</p>
                <p className="text-base font-bold text-slate-900 mt-1 break-words">{item.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="text-sm font-semibold text-slate-900">{TABS.find((t) => t.id === tab)?.label} detail</h2>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter rows..."
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-[#E91E63]/20"
              />
            </div>
            {data.rows.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">No data for this report yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-[9.9px]">
                  <thead>
                    <tr className="border-b border-slate-100 text-[9px] uppercase tracking-wide text-slate-400">
                      {data.columns.map((col) => <th key={col} className="pb-2 pr-4 font-semibold whitespace-nowrap">{col}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {rows.slice(0, 300).map((row, index) => (
                      <tr key={index}>
                        {data.columns.map((col) => (
                          <td key={col} className="py-2 pr-4 text-slate-700 whitespace-nowrap max-w-[260px] truncate" title={String(row[col] ?? "")}>
                            {String(row[col] ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > 300 && <p className="mt-3 text-[9.9px] text-slate-400">Showing first 300 rows. Export CSV for the full dataset.</p>}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
