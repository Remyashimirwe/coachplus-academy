"use client";

import { useCallback, useEffect, useState } from "react";
import { FiDownload, FiLoader } from "react-icons/fi";

type AuditEntry = {
  id: number;
  createdAt: string;
  actor: string;
  role: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
};

export default function AdminAuditPage() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");

  const load = useCallback(async (actorQuery: string, actionQuery: string) => {
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (actorQuery.trim()) params.set("actor", actorQuery.trim());
      if (actionQuery.trim()) params.set("action", actionQuery.trim());
      const res = await fetch(`/api/admin/audit?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to load audit log");
        return;
      }
      setEntries(Array.isArray(data.entries) ? data.entries : []);
    } catch {
      setError("Failed to load audit log");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initial() {
      try {
        const res = await fetch("/api/admin/audit?limit=200");
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) setError(data.message || "Failed to load audit log");
        else setEntries(Array.isArray(data.entries) ? data.entries : []);
      } catch {
        if (!cancelled) setError("Failed to load audit log");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initial();
    return () => {
      cancelled = true;
    };
  }, []);

  const exportParams = new URLSearchParams({ format: "csv", limit: "500" });
  if (actor.trim()) exportParams.set("actor", actor.trim());
  if (action.trim()) exportParams.set("action", action.trim());

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Audit Log</h1>
          <p className="text-slate-500 mt-1 text-sm">
            Every recorded administrator action with actor, action, affected resource and timestamp.
          </p>
        </div>
        <a
          href={`/api/admin/audit?${exportParams.toString()}`}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold hover:bg-slate-800"
        >
          <FiDownload /> Export CSV
        </a>
      </div>

      <div className="flex flex-wrap gap-2">
        <input value={actor} onChange={(e) => setActor(e.target.value)} placeholder="Actor name" className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 outline-none" />
        <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="Action (e.g. refund, credit, report)" className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 outline-none" />
        <button onClick={() => load(actor, action)} className="rounded-xl bg-slate-900 text-white px-4 py-2.5 text-xs font-semibold">Search</button>
      </div>

      {error && <div className="rounded-2xl border border-rose-100 bg-white p-5 text-sm text-rose-700">{error}</div>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading audit log...</div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">No audit records match.</div>
      ) : (
        <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-[11.5px]">
            <thead>
              <tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400">
                <th className="pb-2 pr-4 font-semibold">Time</th>
                <th className="pb-2 pr-4 font-semibold">Actor</th>
                <th className="pb-2 pr-4 font-semibold">Action</th>
                <th className="pb-2 pr-4 font-semibold">Resource</th>
                <th className="pb-2 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2 pr-4 text-slate-500 whitespace-nowrap">{new Date(entry.createdAt).toLocaleString()}</td>
                  <td className="py-2 pr-4 text-slate-800">{entry.actor || "System"}<span className="text-slate-400"> · {entry.role}</span></td>
                  <td className="py-2 pr-4 font-semibold text-slate-700 whitespace-nowrap">{entry.action}</td>
                  <td className="py-2 pr-4 text-slate-500 whitespace-nowrap">{entry.resourceType}{entry.resourceId ? ` #${entry.resourceId}` : ""}</td>
                  <td className="py-2 text-slate-600">{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
