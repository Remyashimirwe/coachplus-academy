"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { FiArrowDownLeft, FiArrowUpRight, FiClock, FiDollarSign, FiLock, FiRefreshCw } from "react-icons/fi";
import { calculateWithdrawalAmounts } from "@/app/lib/wallet-money";
import ProviderSelector from "@/app/components/wallet/ProviderSelector";

type WalletData = {
  wallet: {
    currency: string;
    availableBalance: string;
    pendingBalance: string;
    totalEarned: string;
    totalWithdrawn: string;
  };
  transactions: WalletTransaction[];
  nextCursor: string | null;
  settings: { manualWithdrawalApproval: boolean };
  feeRates: { developerCommissionBps: number };
};

type WalletTransaction = {
  id: string;
  type: string;
  status: string;
  amount: string;
  developerCommissionAmount: string;
  netAmount: string;
  currency: string;
  provider: string | null;
  phoneNumber: string | null;
  pawaPayId: string | null;
  providerTransactionId: string | null;
  pawaPayStatus: string | null;
  failureMessage: string | null;
  description: string | null;
  createdAt: string;
  completedAt: string | null;
};

type Provider = { code: string; name: string; payout: boolean };

function amountToMinor(input: string, decimalPlaces: number) {
  const pattern = decimalPlaces === 0 ? /^(?:0|[1-9]\d{0,14})$/ : new RegExp(`^(?:0|[1-9]\\d{0,14})(?:\\.\\d{1,${decimalPlaces}})?$`);
  if (!pattern.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const minor = BigInt(whole) * scale + BigInt((fraction + "0".repeat(decimalPlaces)).slice(0, decimalPlaces) || "0");
  return minor > BigInt(0) ? minor : null;
}

function formatAmount(value: string | bigint, currency: string, decimalPlaces: number) {
  const amount = typeof value === "bigint" ? value : BigInt(value || "0");
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const fraction = (amount % scale).toString().padStart(decimalPlaces, "0");
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).formatToParts(amount / scale).map((part) => part.type === "fraction" ? fraction : part.value).join("");
}

function statusStyle(status: string) {
  if (status === "SUCCESSFUL") return "bg-emerald-50 text-emerald-700";
  if (status === "FAILED" || status === "REJECTED") return "bg-rose-50 text-rose-700";
  return "bg-amber-50 text-amber-700";
}

function transactionLabel(type: string) {
  if (type === "TEACHER_WITHDRAWAL") return "Withdrawal";
  if (type === "TEACHER_EARNING") return "Earnings";
  return "Platform deposit";
}

export default function TeacherWalletView() {
  const [data, setData] = useState<WalletData | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [decimalPlaces, setDecimalPlaces] = useState(0);
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [provider, setProvider] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const idempotencyKey = useRef("");

  const loadWallet = async () => {
    const response = await fetch("/api/teacher/wallet");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message || "Unable to load your wallet.");
    setData(payload);
  };

  useEffect(() => {
    Promise.all([
      fetch("/api/teacher/wallet").then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Unable to load your wallet.");
        setData(payload);
      }),
      fetch("/api/wallet/providers").then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.message || "Unable to load Mobile Money providers.");
        setProviders(payload.providers.filter((item: Provider) => item.payout));
        setDecimalPlaces(payload.decimalPlaces ?? 0);
      }),
    ]).catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Unable to load wallet data."))
      .finally(() => setLoading(false));
  }, []);

  const amountMinor = useMemo(() => amountToMinor(amount, decimalPlaces), [amount, decimalPlaces]);
  const withdrawalAmounts = useMemo(
    () => (amountMinor && data ? calculateWithdrawalAmounts(amountMinor, data.feeRates.developerCommissionBps) : null),
    [amountMinor, data],
  );
  const developerCommissionMinor = withdrawalAmounts?.developerCommissionAmount ?? BigInt(0);
  const receiveMinor = withdrawalAmounts?.netAmount ?? BigInt(0);

  async function submitWithdrawal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!amountMinor || !data || !provider) {
      setError("Enter a valid amount and select a Mobile Money provider.");
      return;
    }
    if (receiveMinor <= BigInt(0)) {
      setError("The withdrawal amount must cover all applicable deductions.");
      return;
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
    try {
      const response = await fetch("/api/teacher/wallet/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount, phoneNumber, provider, idempotencyKey: idempotencyKey.current }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to create withdrawal request.");
      idempotencyKey.current = "";
      setAmount("");
      const transaction = payload.transaction as WalletTransaction;
      setNotice(transaction.status === "SUCCESSFUL"
        ? "Your withdrawal has been completed."
        : transaction.status === "FAILED" || transaction.status === "REJECTED"
          ? "The withdrawal did not complete; the reserved amount has been returned to your available balance."
          : transaction.status === "PROCESSING"
            ? "Withdrawal submitted. Your balance remains pending until PawaPay confirms the payout."
            : transaction.pawaPayStatus === "AWAITING_LIQUIDITY"
              ? "Your request is pending until platform liquidity is available. The admin team can review it."
              : "Withdrawal request created. Your funds are reserved while it awaits review.");
      await loadWallet();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unable to create withdrawal request.");
    } finally {
      setSubmitting(false);
    }
  }

  async function loadMore() {
    if (!data?.nextCursor) return;
    setLoadingMore(true);
    try {
      const response = await fetch(`/api/teacher/wallet?cursor=${encodeURIComponent(data.nextCursor)}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Unable to load more transactions.");
      setData({ ...data, transactions: [...data.transactions, ...payload.transactions], nextCursor: payload.nextCursor });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load more transactions.");
    } finally {
      setLoadingMore(false);
    }
  }

  if (loading) {
    return <div className="flex min-h-64 items-center justify-center"><div className="size-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#E91E63]" /></div>;
  }

  if (!data) {
    return <div className="rounded-2xl border border-rose-100 bg-white p-6 text-sm text-rose-700">{error || "Wallet is unavailable."}</div>;
  }

  const currency = data.wallet.currency;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#E91E63]">Teacher account</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-900">My Wallet</h1>
          <p className="mt-1 text-sm text-slate-500">View your earnings, available funds, and Mobile Money withdrawals.</p>
        </div>
        <Link href="/teacher/wallet/security" className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          <FiLock /> Wallet security
        </Link>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{notice}</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Available balance", value: data.wallet.availableBalance, icon: FiDollarSign, tone: "bg-pink-50 text-[#E91E63]" },
          { label: "Pending balance", value: data.wallet.pendingBalance, icon: FiClock, tone: "bg-amber-50 text-amber-600" },
          { label: "Total earnings", value: data.wallet.totalEarned, icon: FiArrowDownLeft, tone: "bg-emerald-50 text-emerald-600" },
          { label: "Total received", value: data.wallet.totalWithdrawn, icon: FiArrowUpRight, tone: "bg-blue-50 text-blue-600" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className={`mb-4 flex size-10 items-center justify-center rounded-xl ${item.tone}`}><item.icon className="size-5" /></div>
            <p className="text-xs font-medium text-slate-500">{item.label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">{formatAmount(item.value, currency, decimalPlaces)}</p>
          </div>
        ))}
      </section>

      <section className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <form onSubmit={submitWithdrawal} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-slate-900 text-white"><FiArrowUpRight className="size-5" /></div>
            <div><h2 className="font-semibold text-slate-900">Request a withdrawal</h2><p className="text-xs text-slate-500">Payouts are sent through PawaPay.</p></div>
          </div>
          <div className="space-y-4">
            <label className="block text-xs font-medium text-slate-700">Amount ({currency})
              <input required inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder={decimalPlaces ? "0.00" : "0"} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-[#E91E63] focus:ring-2 focus:ring-pink-100" />
            </label>
            <label className="block text-xs font-medium text-slate-700">Mobile Money number
              <input required type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="Country code + phone number" className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-[#E91E63] focus:ring-2 focus:ring-pink-100" />
            </label>
            <ProviderSelector label="Choose Mobile Money provider" providers={providers} value={provider} onChange={setProvider} />
            <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-xs">
              <div className="flex justify-between gap-4 text-slate-600"><span>Withdrawal amount</span><strong className="text-slate-900">{amountMinor ? formatAmount(amountMinor, currency, decimalPlaces) : "—"}</strong></div>
              <div className="flex justify-between gap-4 text-slate-600"><span>Developer commission</span><strong className="text-slate-900">{amountMinor ? formatAmount(developerCommissionMinor, currency, decimalPlaces) : "—"}</strong></div>
              <div className="flex justify-between gap-4 border-t border-slate-200 pt-2 font-semibold text-slate-900"><span>You receive</span><strong>{amountMinor && receiveMinor > BigInt(0) ? formatAmount(receiveMinor, currency, decimalPlaces) : "—"}</strong></div>
            </div>
            {data.settings.manualWithdrawalApproval && <p className="text-xs leading-relaxed text-slate-500">An administrator reviews requests before PawaPay processes them. The requested amount is held in your pending balance until the payout succeeds or fails.</p>}
            {!data.settings.manualWithdrawalApproval && <p className="text-xs leading-relaxed text-slate-500">Your request is submitted automatically. Funds remain pending until PawaPay confirms the final payout status.</p>}
            {providers.length === 0 && <p className="text-xs text-amber-700">Mobile Money providers are not available. Please contact an administrator.</p>}
            <button type="submit" disabled={submitting || providers.length === 0} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E91E63] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#d81b60] disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? <><FiRefreshCw className="animate-spin" /> Submitting…</> : "Confirm withdrawal"}
            </button>
          </div>
        </form>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div><h2 className="font-semibold text-slate-900">Transaction history</h2><p className="text-xs text-slate-500">Your wallet activity and payment statuses.</p></div>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{data.transactions.length} shown</span>
          </div>
          {data.transactions.length === 0 ? (
            <div className="rounded-xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">Your wallet transactions will appear here.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.transactions.map((transaction) => (
                <article key={transaction.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{transactionLabel(transaction.type)}</p>
                      <p className="mt-1 text-[11px] text-slate-500">{new Date(transaction.createdAt).toLocaleString()}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusStyle(transaction.status)}`}>{transaction.status}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                    <span className="text-slate-500">{transaction.type === "TEACHER_WITHDRAWAL" ? "Requested" : "Amount"}: <strong className="text-slate-700">{formatAmount(transaction.amount, currency, decimalPlaces)}</strong></span>
                    {transaction.type === "TEACHER_WITHDRAWAL" && <span className="text-slate-500">Receive: <strong className="text-slate-700">{formatAmount(transaction.netAmount, currency, decimalPlaces)}</strong></span>}
                  </div>
                  {transaction.type === "TEACHER_WITHDRAWAL" && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500"><span>Developer commission: {formatAmount(transaction.developerCommissionAmount, currency, decimalPlaces)}</span></div>}
                  {transaction.pawaPayId && <p className="mt-2 break-all text-[10px] text-slate-400">PawaPay reference: {transaction.pawaPayId}</p>}
                  {transaction.providerTransactionId && <p className="mt-1 break-all text-[10px] text-slate-400">Provider reference: {transaction.providerTransactionId}</p>}
                  {transaction.pawaPayStatus && <p className="mt-1 text-[10px] text-slate-400">Payment status: {transaction.pawaPayStatus}</p>}
                  {transaction.failureMessage && <p className="mt-2 text-xs text-rose-600">{transaction.failureMessage}</p>}
                  {transaction.description && <p className="mt-1 text-xs text-slate-500">{transaction.description}</p>}
                </article>
              ))}
            </div>
          )}
          {data.nextCursor && <button onClick={loadMore} disabled={loadingMore} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FiRefreshCw className={loadingMore ? "animate-spin" : ""} /> Load more</button>}
        </section>
      </section>
    </div>
  );
}