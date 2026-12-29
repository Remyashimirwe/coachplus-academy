"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiArrowLeft, FiCheckCircle } from "react-icons/fi";
import { amountToMinor, formatAmount } from "@/app/components/wallet/wallet-format";

type TeacherOption = { id: number; name: string; email: string };

type EarningsContext = { currency: string; decimalPlaces: number; teachers: TeacherOption[] };

export default function AdminEarningsForm() {
  const [context, setContext] = useState<EarningsContext | null>(null);
  const [teacherId, setTeacherId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const idempotencyKey = useRef("");

  const loadContext = useCallback(async () => {
    const [dashboardResponse, providerResponse] = await Promise.all([
      fetch("/api/admin/wallet"),
      fetch("/api/wallet/providers"),
    ]);
    const dashboard = await dashboardResponse.json();
    if (!dashboardResponse.ok) throw new Error(dashboard.message || "Unable to load wallet settings.");
    const providerPayload = await providerResponse.json().catch(() => ({}));
    return {
      currency: dashboard.currency,
      decimalPlaces: typeof providerPayload.decimalPlaces === "number" ? providerPayload.decimalPlaces : 0,
      teachers: (dashboard.teachers ?? []) as TeacherOption[],
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadContext()
      .then((result) => {
        if (!cancelled) setContext(result);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load the earnings form.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [loadContext]);

  const minor = useMemo(() => (context ? amountToMinor(amount, context.decimalPlaces) : null), [amount, context]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!minor || !teacherId || description.trim().length < 3) {
      setError("Select a teacher, enter a valid amount, and provide a reason.");
      return;
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    try {
      const response = await fetch("/api/admin/wallet/earnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teacherId, amount, description, idempotencyKey: idempotencyKey.current }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to credit teacher earnings.");
      idempotencyKey.current = "";
      setAmount("");
      setDescription("");
      setNotice("Earnings credited and recorded in the ledger.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to credit teacher earnings.");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="flex min-h-64 items-center justify-center"><div className="size-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#E91E63]" /></div>;

  return (
    <div className="mx-auto max-w-xl space-y-6 pb-10">
      <div>
        <Link href="/admin/wallet" className="inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-900">
          <FiArrowLeft /> Back to wallet
        </Link>
        <div className="mt-4 flex items-center gap-3">
          <div className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600"><FiCheckCircle className="size-5" /></div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Credit teacher earnings</h1>
            <p className="text-sm text-slate-500">Create an auditable wallet credit.</p>
          </div>
        </div>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><FiAlertCircle className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><FiCheckCircle className="mt-0.5 shrink-0" />{notice}</div>}

      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <label className="block text-xs font-medium text-slate-700">
          Teacher
          <select required value={teacherId} onChange={(event) => setTeacherId(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]">
            <option value="">Select teacher</option>
            {context?.teachers.map((teacher) => <option key={teacher.id} value={teacher.id}>{teacher.name} — {teacher.email}</option>)}
          </select>
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Amount ({context?.currency})
          <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={context?.decimalPlaces ? "0.00" : "0"} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]" />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Reason
          <textarea required minLength={3} maxLength={240} value={description} onChange={(event) => setDescription(event.target.value)} rows={2} placeholder="For example: May teaching earnings" className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]" />
        </label>

        {context && (
          <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
            {minor ? `Teacher wallet will be credited ${formatAmount(minor, context.currency, context.decimalPlaces)}.` : "The reason and amount are recorded as a double-entry ledger transaction."}
          </div>
        )}

        {context && context.teachers.length === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">No teacher wallets exist yet, so there is nobody to credit.</p>}

        <button type="submit" disabled={submitting || (context?.teachers.length ?? 0) === 0} className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? "Saving…" : "Credit earnings"}
        </button>
        <p className="text-[9.9px] leading-relaxed text-slate-500">Credits are recorded as teacher compensation expense and cannot be made as an unrecorded balance edit.</p>
      </form>
    </div>
  );
}
