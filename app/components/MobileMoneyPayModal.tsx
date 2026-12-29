"use client";

import { useEffect, useRef, useState } from "react";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiLoader,
  FiPhone,
  FiShield,
  FiX,
} from "react-icons/fi";
import { formatMoney } from "./TutorCard";

type Provider = {
  code: string;
  name: string;
  logo: string;
};

const PROVIDERS: Provider[] = [
  { code: "AIRTEL_RWA", name: "Airtel Money", logo: "/wallet-providers/airtel-africa.svg" },
  { code: "MTN_MOMO_RWA", name: "MTN Mobile Money", logo: "/wallet-providers/mtn.svg" },
];

function normalizePhone(raw: string) {
  let phone = raw.replace(/[^\d]/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (/^07\d{8}$/.test(phone)) phone = `250${phone.slice(1)}`;
  else if (/^7\d{8}$/.test(phone)) phone = `250${phone}`;
  return phone;
}

function newReference() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `web-${crypto.randomUUID()}`;
  }
  return `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function MobileMoneyPayModal({
  title,
  description,
  amount,
  currency,
  bookingId,
  subscriptionId,
  onClose,
  onPaid,
}: {
  title?: string;
  description: string;
  amount: number;
  currency: string;
  bookingId?: number;
  subscriptionId?: number;
  onClose: (paid: boolean) => void;
  onPaid?: () => void;
}) {
  const [provider, setProvider] = useState<Provider | null>(null);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "paying" | "pending" | "success">("idle");
  const [depositId, setDepositId] = useState("");
  const [message, setMessage] = useState("");
  const paidRef = useRef(false);

  useEffect(() => {
    return () => {
      if (!paidRef.current && bookingId) {
        fetch(`/api/bookings/${bookingId}`, { method: "DELETE", keepalive: true }).catch(() => {});
      }
    };
  }, [bookingId]);

  const verify = async (id: string) => {
    const res = await fetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ depositId: id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || "Payment verification failed.");
    return data as { success?: boolean; status?: string; message?: string };
  };

  const finishSuccess = (text: string) => {
    paidRef.current = true;
    setPhase("success");
    setMessage(text);
    onPaid?.();
    setTimeout(() => onClose(true), 900);
  };

  const runVerification = async (id: string) => {
    for (let attempt = 0; attempt < 15; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const data = await verify(id);
      if (data.success === true && data.status === "COMPLETED") {
        finishSuccess(data.message || "Payment confirmed.");
        return;
      }
      if (data.status === "FAILED") {
        setPhase("idle");
        setError(data.message || "Payment failed. Please try again.");
        return;
      }
    }
    setPhase("pending");
    setError("Payment is still pending. Complete the prompt on your phone, then tap Verify payment.");
  };

  const pay = async () => {
    if (phase === "paying" || phase === "success") return;
    if (phase === "pending" && depositId) {
      setError("");
      setPhase("paying");
      try {
        const data = await verify(depositId);
        if (data.success === true && data.status === "COMPLETED") {
          finishSuccess(data.message || "Payment confirmed.");
          return;
        }
        if (data.status === "FAILED") {
          setPhase("idle");
          setError(data.message || "Payment failed. Please try again.");
          return;
        }
        setPhase("pending");
        setError("Payment is still pending. Complete the prompt on your phone, then tap Verify payment.");
      } catch (err) {
        setPhase("pending");
        setError(err instanceof Error ? err.message : "Payment verification failed.");
      }
      return;
    }
    if (!provider) {
      setError("Choose Airtel Money or MTN Mobile Money.");
      return;
    }
    const normalized = normalizePhone(phone);
    if (!/^2507\d{8}$/.test(normalized)) {
      setError("Enter a valid Rwandan mobile money number, for example 0788 123 456.");
      return;
    }
    setError("");
    setPhase("paying");
    try {
      const res = await fetch("/api/payments/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Math.round(amount),
          currency,
          phoneNumber: normalized,
          provider: provider.code,
          reference: newReference(),
          ...(bookingId ? { bookingId } : {}),
          ...(subscriptionId ? { subscriptionId } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success !== true) {
        throw new Error(data.message || "Payment could not be started. Please try again.");
      }
      const id = String(data.depositId || "");
      if (!id) throw new Error("Payment reference missing.");
      setDepositId(id);
      await runVerification(id);
    } catch (err) {
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Payment failed. Please try again.");
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="w-full max-w-[520px] rounded-t-[28px] bg-white p-5 shadow-2xl sm:rounded-[28px] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold tracking-[-0.03em] text-[#16121A]">
              {title || "Complete payment"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <button
            type="button"
            onClick={() => onClose(paidRef.current)}
            disabled={phase === "paying"}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
            aria-label="Close payment"
          >
            <FiX className="size-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#fff7fa] px-4 py-3">
          <span className="text-sm font-semibold text-slate-600">Total</span>
          <span className="text-xl font-extrabold text-[#16121A]">{formatMoney(amount, currency)}</span>
        </div>

        {phase === "success" ? (
          <div className="mt-6 text-center">
            <div className="mx-auto grid size-14 place-items-center rounded-full bg-emerald-100 text-emerald-600">
              <FiCheckCircle className="size-7" />
            </div>
            <p className="mt-3 font-bold text-[#16121A]">{message || "Payment confirmed."}</p>
          </div>
        ) : (
          <>
            <p className="mt-5 text-sm font-bold text-[#16121A]">Mobile money provider</p>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {PROVIDERS.map((item) => {
                const selected = provider?.code === item.code;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      setProvider(item);
                      setError("");
                    }}
                    disabled={phase === "paying"}
                    className={`flex items-center gap-2.5 rounded-xl border-2 px-3 py-3 text-left transition ${
                      selected ? "border-[#16121A] bg-[#f7f7f8]" : "border-slate-200 hover:border-slate-400"
                    }`}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white p-1.5">
                      <img src={item.logo} alt={item.name} className="h-full w-full object-contain" />
                    </span>
                    <span className="min-w-0 truncate text-xs font-bold text-[#16121A]">{item.name}</span>
                  </button>
                );
              })}
            </div>

            <label className="mt-4 block text-sm font-bold text-[#16121A]">Mobile money number</label>
            <div className="mt-2 flex h-12 items-center rounded-xl border border-[#9ca3af] px-3.5 focus-within:border-[#16121A]">
              <FiPhone className="mr-2 size-4 text-slate-500" />
              <span className="mr-2 border-r border-slate-200 pr-2 text-sm font-semibold text-slate-500">+250</span>
              <input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (error) setError("");
                }}
                inputMode="tel"
                placeholder="78 812 3456"
                className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] outline-none"
              />
            </div>

            {error && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-700">
                <FiAlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              onClick={pay}
              disabled={phase === "paying"}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16121A] text-sm font-semibold text-white disabled:opacity-60"
            >
              {phase === "paying" ? (
                <>
                  <FiLoader className="size-4 animate-spin" /> Processing...
                </>
              ) : phase === "pending" ? (
                "Verify payment"
              ) : (
                `Pay ${formatMoney(amount, currency)}`
              )}
            </button>
            <p className="mt-3 flex items-center gap-1.5 text-[9.9px] text-slate-500">
              <FiShield className="size-3.5" /> Secure mobile money payment. You may receive a prompt on your phone.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
