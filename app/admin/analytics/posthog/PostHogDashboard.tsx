"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FiActivity, FiArrowLeft, FiExternalLink, FiRefreshCw } from "react-icons/fi";

type CountRow = { page?: string; referrer?: string; day?: string; pageviews: number; visitors?: number; visits?: number };
type PostHogData = { pageviews: number; visitors: number; pages: CountRow[]; referrers: CountRow[]; daily: CountRow[] };

const number = new Intl.NumberFormat();

export default function PostHogDashboard() {
  const [data, setData] = useState<PostHogData | null>(null);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/analytics/posthog", { cache: "no-store" });
      const body = await response.json();
      if (response.status === 503 && body.code === "NOT_CONFIGURED") {
        setConfigured(false);
        setData(null);
        return;
      }
      if (!response.ok) throw new Error(body.message || "Could not load PostHog data.");
      setConfigured(true);
      setData(body);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load PostHog data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const maxDailyViews = Math.max(1, ...(data?.daily.map((row) => Number(row.pageviews)) ?? [1]));

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/settings" className="mb-3 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-[#E91E63]"><FiArrowLeft /> Back to Settings</Link>
          <h1 className="text-lg font-semibold text-slate-900 sm:text-xl">PostHog Website Analytics</h1>
          <p className="mt-1 text-sm text-slate-500">Visitor activity over the last 28 days</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-300 disabled:opacity-50"><FiRefreshCw className={loading ? "animate-spin" : ""} /> Refresh</button>
          <a href="https://us.posthog.com/project/778127" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700">Open PostHog <FiExternalLink /></a>
        </div>
      </div>

      {loading ? (
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">Loading PostHog data…</div>
      ) : !configured ? (
        <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <div className="flex items-start gap-4">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><FiActivity className="size-5" /></div>
            <div>
              <h2 className="font-semibold text-amber-950">Add read access for the dashboard</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-amber-900/80">Website page-view capture is configured from the public project key. To display these reports here, create a separate PostHog personal API key limited to <strong>query:read</strong>, then add it to Railway as <code className="rounded bg-amber-100 px-1">POSTHOG_PERSONAL_API_KEY</code>. The project ID is already configured.</p>
            </div>
          </div>
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">{error}</div>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Metric label="Page views" value={number.format(data.pageviews)} accent="bg-amber-500" />
            <Metric label="Unique visitors" value={number.format(data.visitors)} accent="bg-sky-600" />
          </div>
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-5 text-sm font-semibold text-slate-900">Daily page views</h2>
            {data.daily.length === 0 ? <p className="py-8 text-center text-xs text-slate-400">No page views received yet. New events can take a few minutes to appear.</p> : (
              <div className="flex h-48 items-end gap-1 overflow-x-auto border-b border-slate-100 pb-2">
                {data.daily.map((row) => {
                  const views = Number(row.pageviews);
                  return <div key={row.day} title={`${row.day}: ${number.format(views)} views`} className="group flex h-full min-w-2 flex-1 flex-col justify-end"><div className="w-full rounded-t bg-amber-400 transition-colors group-hover:bg-amber-600" style={{ height: `${Math.max(3, (views / maxDailyViews) * 100)}%` }} /></div>;
                })}
              </div>
            )}
            {data.daily.length > 1 && <div className="mt-2 flex justify-between text-[10px] text-slate-400"><span>{data.daily[0].day}</span><span>{data.daily[data.daily.length - 1].day}</span></div>}
          </section>
          <div className="grid gap-6 xl:grid-cols-2">
            <Rows title="Popular pages" rows={data.pages} labelKey="page" metricKey="pageviews" metricLabel="Views" />
            <Rows title="Top referrers" rows={data.referrers} labelKey="referrer" metricKey="visits" metricLabel="Visits" />
          </div>
          <p className="text-[11px] leading-5 text-slate-400">PostHog reports events collected by the website. Analytics may be affected by browser tracking protection or consent settings.</p>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-2 text-xs font-medium text-slate-500"><span className={`size-2 rounded-full ${accent}`} />{label}</div><p className="mt-3 text-2xl font-semibold tracking-tight text-slate-900">{value}</p></section>;
}

function Rows({ title, rows, labelKey, metricKey, metricLabel }: { title: string; rows: CountRow[]; labelKey: "page" | "referrer"; metricKey: "pageviews" | "visits"; metricLabel: string }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-100 px-6 py-5"><h2 className="text-sm font-semibold text-slate-900">{title}</h2></div>
      {rows.length === 0 ? <p className="p-8 text-center text-xs text-slate-400">No data for this period.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-6 py-3 font-semibold">{labelKey === "page" ? "Page" : "Source"}</th><th className="px-4 py-3 text-right font-semibold">{metricLabel}</th></tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row, index) => <tr key={`${row[labelKey] ?? "unknown"}-${index}`}><td className="max-w-[320px] truncate px-6 py-3.5 text-slate-700" title={row[labelKey]}>{row[labelKey] || "Direct / unknown"}</td><td className="px-4 py-3.5 text-right tabular-nums text-slate-600">{number.format(Number(row[metricKey] ?? 0))}</td></tr>)}</tbody></table></div>}
    </section>
  );
}
