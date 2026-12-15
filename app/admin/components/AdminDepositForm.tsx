"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FiAlertCircle, FiArrowDownLeft, FiArrowLeft, FiCheckCircle } from "react-icons/fi";
import { calculatePlatformDepositAmounts, formatCommissionPercent } from "@/app/lib/wallet-money";
import { amountToMinor, formatAmount } from "@/app/components/wallet/wallet-format";
import ProviderSelector from "@/app/components/wallet/ProviderSelector";

type Provider = { code: string; name: string; deposit: boolean; payout: boolean };

type DepositContext = {
  currency: string;
  decimalPlaces: number;
  developerCommissionBps: number;
  pawaPayProcessingFeeBps: number;
};

export default function AdminDepositForm() {
  const [context, setContext] = useState<DepositContext | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [provider, setProvider] = useState("");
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
    const providerPayload = await providerResponse.json();
    if (!providerResponse.ok) throw new Error(providerPayload.message || "Unable to load PawaPay providers.");
    return {
      currency: dashboard.currency,
      decimalPlaces: providerPayload.decimalPlaces ?? 0,
      developerCommissionBps: dashboard.feeRates.developerCommissionBps,
      pawaPayProcessingFeeBps: dashboard.feeRates.pawaPayProcessingFeeBps,
      providers: (providerPayload.providers ?? []).filter((item: Provider) => item.deposit),
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadContext()
      .then((result) => {
        if (cancelled) return;
        setContext(result);
        setProviders(result.providers);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Unable to load the deposit form.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [loadContext]);

  const minor = useMemo(() => (context ? amountToMinor(amount, context.decimalPlaces) : null), [amount, context]);
  const depositAmounts = useMemo(
    () => (minor && context ? calculatePlatformDepositAmounts(minor, context.developerCommissionBps, context.pawaPayProcessingFeeBps) : null),
    [minor, context],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!minor || !provider) {
      setError("Enter a valid deposit amount and select a payment provider.");
      return;
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    try {
      const response = await fetch("/api/admin/wallet/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, phoneNumber, provider, idempotencyKey: idempotencyKey.current }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to initiate platform deposit.");
      idempotencyKey.current = "";
      setAmount("");
      setNotice("Deposit initiated. Platform funds will update only after PawaPay confirms completion.");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to initiate platform deposit.");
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
          <div className="flex size-11 items-center justify-center rounded-2xl bg-pink-50 text-[#E91E63]"><FiArrowDownLeft className="size-5" /></div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Fund CoachPlus wallet</h1>
            <p className="text-sm text-slate-500">Mobile Money deposit via PawaPay.</p>
          </div>
        </div>
      </div>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><FiAlertCircle className="mt-0.5 shrink-0" />{error}</div>}
      {notice && <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"><FiCheckCircle className="mt-0.5 shrink-0" />{notice}</div>}

      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <label className="block text-xs font-medium text-slate-700">
          Amount to charge ({context?.currency})
          <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={context?.decimalPlaces ? "0.00" : "0"} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]" />
        </label>
        <label className="block text-xs font-medium text-slate-700">
          Mobile Money number
          <input required type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="Country code + phone number" className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none focus:border-[#E91E63]" />
        </label>
        {context && <ProviderSelector label="Choose Mobile Money provider" providers={providers} value={provider} onChange={setProvider} />}

        {context && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3.5 text-xs">
            <div className="flex justify-between gap-3 text-slate-600"><span>Platform funding after charges</span><strong className="text-slate-900">{depositAmounts ? formatAmount(depositAmounts.netAmount, context.currency, context.decimalPlaces) : "—"}</strong></div>
            <div className="flex justify-between gap-3 text-slate-600"><span>Charge</span><strong className="text-slate-900">{minor ? formatAmount((depositAmounts?.developerCommissionAmount ?? BigInt(0)) + (depositAmounts?.pawaPayProcessingFeeAmount ?? BigInt(0)), context.currency, context.decimalPlaces) : "—"}</strong></div>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 font-semibold text-slate-900"><span>Total charged</span><strong>{depositAmounts ? formatAmount(depositAmounts.totalRequestedAmount, context.currency, context.decimalPlaces) : "—"}</strong></div>
          </div>
        )}

        {providers.length === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-800">PawaPay deposit providers are not configured. Deposits are unavailable right now.</p>}

        <button type="submit" disabled={submitting || providers.length === 0} className="w-full rounded-xl bg-[#E91E63] px-4 py-3 text-sm font-semibold text-white hover:bg-[#d81b60] disabled:cursor-not-allowed disabled:opacity-50">
          {submitting ? "Submitting…" : "Start deposit"}
        </button>
        <p className="text-[11px] leading-relaxed text-slate-500">Configured rates: {formatCommissionPercent(context?.developerCommissionBps ?? 0)}% system charge + {formatCommissionPercent(context?.pawaPayProcessingFeeBps ?? 0)}% estimated PawaPay processing ({formatCommissionPercent((context?.developerCommissionBps ?? 0) + (context?.pawaPayProcessingFeeBps ?? 0))}% nominal total). Both charges are deducted from the amount charged; platform funds update only after PawaPay confirms completion. The PawaPay estimate must match your merchant agreement.</p>
      </form>
    </div>
  );
}
