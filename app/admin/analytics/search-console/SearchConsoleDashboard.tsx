"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowLeft, FiBarChart2, FiExternalLink, FiRefreshCw } from "react-icons/fi";

type SearchRow = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };
type AnalyticsData = {
  startDate: string;
  endDate: string;
  totals: { clicks: number; impressions: number; ctr: number; position: number };
  queries: SearchRow[];
  pages: SearchRow[];
};

const number = new Intl.NumberFormat();
const percentage = (value: number) => `${(value * 100).toFixed(1)}%`;

export default function SearchConsoleDashboard() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [configured, setConfigured] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/analytics/search-console", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 503 && body.code === "NOT_CONFIGURED") {
        setConfigured(false);
        setData(null);
        return;
      }
      if (!response.ok) throw new Error(body.message || "Could not load Search Console data.");
      setConfigured(true);
      setData(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Search Console data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/settings" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#E91E63] mb-3">
            <FiArrowLeft /> Back to Settings
          </Link>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Google Search Console</h1>
          <p className="text-sm text-slate-500 mt-1">Organic Google Search performance for coachplus.academy</p>
        </div>
        <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-300 disabled:opacity-50">
          <FiRefreshCw className={loading ? "animate-spin" : ""} /> Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">Loading Search Console data…</div>
      ) : !configured ? (
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><FiBarChart2 className="size-5" /></div>
            <div>
              <h2 className="font-semibold text-amber-950">Connect Search Console</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-amber-900/80">
                Add a dedicated Google service account to Railway and grant its email read access to the verified <strong>sc-domain:coachplus.academy</strong> property in Search Console. Then add the required server environment variables documented in the project README and redeploy.
              </p>
              <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-950">
                Open Search Console <FiExternalLink />
              </a>
            </div>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">{error}</div>
      ) : data ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Last 28 complete days: {data.startDate} to {data.endDate}</span>
            <a href="https://search.google.com/search-console" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#E91E63] hover:underline">Open Google Search Console <FiExternalLink /></a>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label="Clicks" value={number.format(data.totals.clicks)} accent="bg-blue-600" />
            <Metric label="Impressions" value={number.format(data.totals.impressions)} accent="bg-violet-600" />
            <Metric label="Average CTR" value={percentage(data.totals.ctr)} accent="bg-emerald-600" />
            <Metric label="Average position" value={data.totals.position.toFixed(1)} accent="bg-amber-500" />
          </div>
          <div className="grid gap-6 xl:grid-cols-2">
            <RowsTable title="Top search queries" rows={data.queries} empty="No query data for this date range." />
            <RowsTable title="Top pages from Google Search" rows={data.pages} empty="No page data for this date range." />
          </div>
          <p className="text-[11px] leading-5 text-slate-400">Search Console data may be delayed by a few days. Google can omit anonymized or low volume query rows.</p>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-2 text-xs font-medium text-slate-500"><span className={`size-2 rounded-full ${accent}`} />{label}</div><p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{value}</p></section>;
}

function RowsTable({ title, rows, empty }: { title: string; rows: SearchRow[]; empty: string }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-sm font-semibold text-slate-900">{title}</h2></div>
      {rows.length === 0 ? <p className="p-8 text-center text-xs text-slate-400">{empty}</p> : (
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-3 font-semibold">{title.startsWith("Top search") ? "Query" : "Page"}</th><th className="px-4 py-3 text-right font-semibold">Clicks</th><th className="px-4 py-3 text-right font-semibold">Impressions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((row, index) => <tr key={`${row.keys?.[0] ?? "row"}-${index}`}><td className="max-w-[300px] truncate px-6 py-3.5 text-slate-700" title={row.keys?.[0]}>{row.keys?.[0] || "—"}</td><td className="px-4 py-3.5 text-right tabular-nums text-slate-600">{number.format(row.clicks)}</td><td className="px-4 py-3.5 text-right tabular-nums text-slate-600">{number.format(row.impressions)}</td></tr>)}</tbody>
        </table></div>
      )}
    </section>
  );
}
