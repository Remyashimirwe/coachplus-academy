"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiCheckCircle,
  FiAlertCircle,
  FiClock,
  FiRefreshCw,
  FiRotateCcw,
  FiX,
  FiLoader,
} from "react-icons/fi";

type RefundEvent = {
  id: number;
  action: string;
  detail: string;
  actorUserId: number | null;
  createdAt: string;
};

type RefundRow = {
  id: number;
  studentId: number;
  bookingId: number;
  amount: string;
  currency: string;
  reason: string;
  status: string;
  statusLabel?: string;
  decisionNote: string;
  failureMessage: string | null;
  pawaRefundId: string | null;
  pawaStatus: string | null;
  providerTransactionId: string | null;
  completedAt: string | null;
  createdAt: string;
  events?: RefundEvent[];
  student?: { id: number; name: string; email: string } | null;
  booking?: { id: number; subject: string; status: string; scheduledAt: string } | null;
  payment?: {
    walletTransactionId: string;
    pawaPayId: string | null;
    providerTransactionId: string | null;
    pawaPayStatus: string | null;
  } | null;
};

const ZERO_DECIMAL = new Set(["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "RWF", "UGX", "VND", "XAF", "XOF"]);

function formatAmount(minor: string, currency: string) {
  const value = Number(minor);
  if (!Number.isFinite(value)) return `${currency} ${minor}`;
  const major = ZERO_DECIMAL.has(currency.toUpperCase()) ? value : value / 100;
  return `${currency} ${major.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function statusLabel(status: string, fallback?: string) {
  if (fallback) return fallback;
  switch (status) {
    case "requested": return "Awaiting admin review";
    case "approved": return "Approved â€” awaiting refund processing";
    case "processing": return "Refund in progress";
    case "completed": return "Refunded";
    case "failed": return "Refund failed";
    case "rejected": return "Declined";
    default: return status;
  }
}

const STATUS_STYLES: Record<string, string> = {
  requested: "bg-amber-100 text-amber-700 border-amber-200",
  approved: "bg-sky-100 text-sky-700 border-sky-200",
  processing: "bg-indigo-100 text-indigo-700 border-indigo-200",
  completed: "bg-emerald-100 text-emerald-700 border-emerald-200",
  failed: "bg-rose-100 text-rose-700 border-rose-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
};

function eventLabel(action: string) {
  switch (action) {
    case "requested": return "Student requested a refund";
    case "approved": return "Admin approved";
    case "rejected": return "Admin declined";
    case "refund_started": return "Refund sent to PawaPay";
    case "provider_status": return "Provider status updated";
    case "refund_completed": return "Provider confirmed refund completed";
    case "refund_failed": return "Refund failed";
    case "manual_settlement_required": return "Manual settlement required";
    default: return action.replace(/_/g, " ");
  }
}

export default function AdminRefundsPage() {
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [executionEnabled, setExecutionEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("ALL");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ success: boolean; text: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/refunds");
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || "Failed to load refund requests");
        return;
      }
      setRefunds(Array.isArray(data.refunds) ? data.refunds : []);
      setExecutionEnabled(data.executionEnabled === true);
      setError(null);
    } catch {
      setError("Failed to load refund requests");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function initialLoad() {
      try {
        const res = await fetch("/api/admin/refunds");
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(data.message || "Failed to load refund requests");
          return;
        }
        setRefunds(Array.isArray(data.refunds) ? data.refunds : []);
        setExecutionEnabled(data.executionEnabled === true);
        setError(null);
      } catch {
        if (!cancelled) setError("Failed to load refund requests");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    initialLoad();
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    const count = (status: string) => refunds.filter((r) => r.status === status).length;
    return {
      total: refunds.length,
      requested: count("requested"),
      approved: count("approved"),
      processing: count("processing"),
      completed: count("completed"),
      failed: count("failed"),
      rejected: count("rejected"),
    };
  }, [refunds]);

  const filtered = refunds.filter((r) => filter === "ALL" || r.status === filter);

  async function decide(refund: RefundRow, decision: "approve" | "reject") {
    setBusy(`${refund.id}:${decision}`);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/refunds/${refund.id}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: notes[refund.id] || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ success: false, text: data.message || "Failed to update refund" });
        return;
      }
      const resulting = data.result?.status || data.refund?.status;
      if (decision === "reject") {
        setNotice({ success: true, text: `Refund #${refund.id} declined.` });
      } else if (resulting === "approved") {
        setNotice({
          success: true,
          text: `Refund #${refund.id} approved. PawaPay execution is disabled, so no money has been sent yet.`,
        });
      } else if (resulting === "failed") {
        setNotice({ success: false, text: `Refund #${refund.id} was rejected by PawaPay and marked failed.` });
      } else {
        setNotice({ success: true, text: `Refund #${refund.id} approved and submitted to PawaPay. Waiting for confirmation.` });
      }
      setNotes((prev) => ({ ...prev, [refund.id]: "" }));
      await reload();
    } catch {
      setNotice({ success: false, text: "Failed to update refund" });
    } finally {
      setBusy(null);
    }
  }

  async function sync(refund: RefundRow) {
    setBusy(`${refund.id}:sync`);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/refunds/${refund.id}/sync`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ success: false, text: data.message || "Could not check refund status" });
        return;
      }
      const status = data.result?.status || "";
      setNotice({
        success: true,
        text:
          status === "completed"
            ? `Refund #${refund.id} confirmed completed by PawaPay.`
            : status === "failed"
              ? `Refund #${refund.id} failed at PawaPay.`
              : `Refund #${refund.id} checked with PawaPay: ${status}`,
      });
      await reload();
    } catch {
      setNotice({ success: false, text: "Could not reach PawaPay to check the refund status" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-slate-900">Refunds</h1>
        <p className="text-slate-500 mt-1 text-sm">
          Review student money-back requests. Approval is not a completed refund until PawaPay confirms it.
        </p>
      </div>

      {!executionEnabled && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
          PawaPay refund execution is disabled on the server. Approving records the decision and notifies the student,
          but no money is sent until refund execution is enabled and verified.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          { label: "Total", value: stats.total, tone: "bg-white border-slate-100 text-slate-900" },
          { label: "Requested", value: stats.requested, tone: "bg-amber-50 border-amber-100 text-amber-700" },
          { label: "Approved", value: stats.approved, tone: "bg-sky-50 border-sky-100 text-sky-700" },
          { label: "Processing", value: stats.processing, tone: "bg-indigo-50 border-indigo-100 text-indigo-700" },
          { label: "Completed", value: stats.completed, tone: "bg-emerald-50 border-emerald-100 text-emerald-700" },
          { label: "Failed / declined", value: stats.failed + stats.rejected, tone: "bg-rose-50 border-rose-100 text-rose-700" },
        ].map((item) => (
          <div key={item.label} className={`rounded-2xl border p-4 shadow-sm ${item.tone}`}>
            <p className="text-base font-bold">{item.value}</p>
            <p className="text-[11px] font-semibold opacity-80 mt-0.5">{item.label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {["ALL", "requested", "approved", "processing", "completed", "failed", "rejected"].map((value) => (
          <button
            key={value}
            onClick={() => setFilter(value)}
            className={`rounded-xl px-4 py-2 text-[11px] font-semibold capitalize transition-all ${
              filter === value
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:border-slate-300"
            }`}
          >
            {value === "ALL" ? "All" : value}
          </button>
        ))}
      </div>

      {notice && (
        <p className={`text-xs font-semibold flex items-center gap-2 ${notice.success ? "text-emerald-600" : "text-rose-600"}`}>
          {notice.success ? <FiCheckCircle /> : <FiAlertCircle />}
          {notice.text}
        </p>
      )}
      {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500"><FiLoader className="animate-spin" /> Loading refund requests...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-100 bg-white p-8 text-center text-sm text-slate-500">
          No refund requests in this state.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((refund) => (
            <div key={refund.id} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    Refund #{refund.id} Â· {formatAmount(refund.amount, refund.currency)}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {refund.student ? `${refund.student.name} (${refund.student.email})` : `Student #${refund.studentId}`}
                    {" Â· "}Lesson #{refund.bookingId}
                    {refund.booking ? ` Â· ${refund.booking.subject} (${refund.booking.status})` : ""}
                  </p>
                </div>
                <span className={`rounded-full border px-3 py-1 text-[10px] font-semibold ${STATUS_STYLES[refund.status] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                  {statusLabel(refund.status, refund.statusLabel)}
                </span>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase mb-1">Student reason</p>
                  <p className="text-[12.5px] text-slate-700 whitespace-pre-wrap">{refund.reason}</p>
                  {refund.decisionNote && (
                    <p className="mt-2 text-[11.5px] text-slate-600"><strong>Reviewer note:</strong> {refund.decisionNote}</p>
                  )}
                  {refund.failureMessage && (
                    <p className="mt-2 text-[11.5px] text-rose-600"><strong>Failure:</strong> {refund.failureMessage}</p>
                  )}
                </div>
                <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3 text-[11.5px] text-slate-600 space-y-1">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase">Provider references</p>
                  <p>Original payment: <span className="font-mono text-slate-800">{refund.payment?.pawaPayId || "â€”"}</span></p>
                  <p>Refund ID: <span className="font-mono text-slate-800">{refund.pawaRefundId || "â€”"}</span></p>
                  <p>Provider transaction: <span className="font-mono text-slate-800">{refund.providerTransactionId || "â€”"}</span></p>
                  <p>Provider status: <span className="font-semibold text-slate-800">{refund.pawaStatus || "â€”"}</span></p>
                  {refund.completedAt && (
                    <p>Completed: {new Date(refund.completedAt).toLocaleString()}</p>
                  )}
                </div>
              </div>

              {(refund.events?.length ?? 0) > 0 && (
                <div className="mt-3">
                  <p className="text-[10px] font-semibold text-slate-400 uppercase mb-1.5">Audit history (immutable)</p>
                  <div className="space-y-1.5">
                    {refund.events?.map((event) => (
                      <div key={event.id} className="flex flex-wrap items-baseline gap-2 text-[11.5px]">
                        <FiClock className="text-slate-300 size-3" />
                        <span className="font-semibold text-slate-700">{eventLabel(event.action)}</span>
                        {event.detail && <span className="text-slate-500 break-words">{event.detail}</span>}
                        <span className="text-slate-400">{new Date(event.createdAt).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {refund.status === "requested" && (
                <div className="mt-4 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={notes[refund.id] || ""}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [refund.id]: e.target.value }))}
                    placeholder="Note for the student (optional)"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-[#E91E63]/20"
                  />
                  <button
                    onClick={() => decide(refund, "approve")}
                    disabled={!!busy}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 text-white px-4 py-2.5 text-xs font-semibold hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {busy === `${refund.id}:approve` ? <FiLoader className="animate-spin" /> : <FiCheckCircle />}
                    {executionEnabled ? "Approve & send to PawaPay" : "Approve (no payment sent)"}
                  </button>
                  <button
                    onClick={() => decide(refund, "reject")}
                    disabled={!!busy}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-slate-600 px-4 py-2.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busy === `${refund.id}:reject` ? <FiLoader className="animate-spin" /> : <FiX />}
                    Decline
                  </button>
                </div>
              )}

              {refund.status === "approved" && (
                <p className="mt-3 text-[11.5px] text-sky-700 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                  Approved, but not yet paid. {executionEnabled
                    ? "No provider refund has been started for this request."
                    : "PawaPay refund execution is disabled, so nothing has been sent."}
                </p>
              )}

              {refund.status === "processing" && (
                <div className="mt-3">
                  <button
                    onClick={() => sync(refund)}
                    disabled={!!busy}
                    className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 px-4 py-2 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-50"
                  >
                    {busy === `${refund.id}:sync` ? <FiLoader className="animate-spin" /> : <FiRefreshCw />}
                    Check status with PawaPay
                  </button>
                </div>
              )}

              {refund.status === "completed" && (
                <p className="mt-3 text-[11.5px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 inline-flex items-center gap-2">
                  <FiRotateCcw className="size-3.5" /> PawaPay confirmed the refund was sent to the student.
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}


