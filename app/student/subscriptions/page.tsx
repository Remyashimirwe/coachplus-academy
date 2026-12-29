"use client";

import { useCallback, useEffect, useState } from "react";
import { FiCreditCard, FiLoader } from "react-icons/fi";
import { formatMoney } from "../../components/TutorCard";
import MobileMoneyPayModal from "../../components/MobileMoneyPayModal";

type Subscription = {
  id: number;
  teacherName?: string;
  weeklyLessons?: number;
  pricePerPeriod?: number;
  currency?: string;
  status?: string;
  credits?: number;
  nextBillingAt?: string | null;
};

export default function StudentSubscriptionsPage() {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paying, setPaying] = useState<Subscription | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/subscriptions", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load subscriptions");
      setError("");
      setSubscriptions(Array.isArray(data.subscriptions) ? data.subscriptions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load subscriptions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A]">My subscriptions</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your lesson plans, credits and recurring billing.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center rounded-2xl border border-slate-100 bg-white p-12">
          <FiLoader className="size-6 animate-spin text-[#E91E63]" />
        </div>
      ) : subscriptions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FiCreditCard className="mx-auto size-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold">No subscriptions yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Subscribe to a tutor to get weekly lesson credits.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {subscriptions.map((subscription) => {
            const status = subscription.status || "pending_payment";
            const payable = status === "pending_payment" || status === "past_due";
            return (
              <article key={subscription.id} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#16121A]">
                      {subscription.weeklyLessons || 0} lessons/week
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      with {subscription.teacherName || "your tutor"}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[9.9px] font-bold ${
                      status === "active"
                        ? "bg-emerald-100 text-emerald-700"
                        : status === "paused"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {status === "pending_payment"
                      ? "Payment pending"
                      : status === "past_due"
                        ? "Past due"
                        : status.charAt(0).toUpperCase() + status.slice(1)}
                  </span>
                </div>
                <div className="mt-4 flex items-center justify-between rounded-xl bg-[#fbfafc] px-3.5 py-3 text-sm">
                  <span className="text-slate-500">Plan price</span>
                  <strong>{formatMoney(subscription.pricePerPeriod || 0, subscription.currency || "RWF")}</strong>
                </div>
                <div className="mt-2 flex items-center justify-between px-1 text-sm">
                  <span className="text-slate-500">Credits available</span>
                  <strong>{subscription.credits || 0}</strong>
                </div>
                {subscription.nextBillingAt && (
                  <p className="mt-2 px-1 text-xs text-slate-500">
                    Next billing: {new Date(subscription.nextBillingAt).toLocaleDateString()}
                  </p>
                )}
                {payable && (
                  <button
                    type="button"
                    onClick={() => setPaying(subscription)}
                    className="mt-4 w-full rounded-xl bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-4 py-2.5 text-sm font-semibold text-white hover:shadow-md hover:brightness-105"
                  >
                    Pay now
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      {paying && (
        <MobileMoneyPayModal
          title="Renew subscription"
          description={`${paying.weeklyLessons || 0} lessons/week with ${paying.teacherName || "your tutor"}`}
          amount={Number(paying.pricePerPeriod || 0)}
          currency={paying.currency || "RWF"}
          subscriptionId={paying.id}
          onClose={() => {
            setPaying(null);
            void load();
          }}
          onPaid={() => void load()}
        />
      )}
    </div>
  );
}
