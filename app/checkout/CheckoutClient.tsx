"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FiAlertCircle,
  FiArrowLeft,
  FiCheckCircle,
  FiClock,
  FiLoader,
  FiPhone,
  FiShield,
  FiStar,
  FiUsers,
} from "react-icons/fi";
import { TutorAvatar, TutorSummary, formatMoney } from "../components/TutorCard";

type TutorDetail = TutorSummary & {
  availability?: { dayOfWeek: number; startTime: string; endTime: string }[];
  blockedDates?: string[];
  reviewCount?: number;
  studentCount?: number;
  lessonCount?: number;
  experienceYears?: number;
};

type Provider = {
  code: string;
  name: string;
  logo: string;
};

const PROVIDERS: Provider[] = [
  { code: "AIRTEL_RWA", name: "Airtel Money", logo: "/wallet-providers/airtel-africa.svg" },
  { code: "MTN_MOMO_RWA", name: "MTN Mobile Money", logo: "/wallet-providers/mtn.svg" },
];

const DAY_MS = 24 * 60 * 60 * 1000;

function kigaliDateString(offsetDays = 0) {
  const now = new Date(Date.now() + 2 * 60 * 60 * 1000 + offsetDays * DAY_MS);
  return now.toISOString().slice(0, 10);
}

function parseClock(value: string) {
  const [h, m] = value.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function formatClock(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function normalizePricePhone(raw: string) {
  let phone = raw.replace(/[^\d]/g, "");
  if (phone.startsWith("00")) phone = phone.slice(2);
  if (/^07\d{8}$/.test(phone)) phone = `250${phone.slice(1)}`;
  else if (/^7\d{8}$/.test(phone)) phone = `250${phone}`;
  return phone;
}

function randomReference() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `web-${crypto.randomUUID()}`;
  }
  return `web-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function datePartsInKigali(date: string) {
  const d = new Date(`${date}T12:00:00+02:00`);
  return {
    dayOfWeek: d.getUTCDay(),
    monthShort: d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" }).toUpperCase(),
    dayNumber: d.getUTCDate(),
    weekday: d.toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }),
  };
}

export default function CheckoutClient({
  teacherId,
  studentName,
  initialDate = "",
  initialTime = "",
}: {
  teacherId: string;
  studentName: string;
  initialDate?: string;
  initialTime?: string;
}) {
  const router = useRouter();
  const [tutor, setTutor] = useState<TutorDetail | null>(null);
  const [loading, setLoading] = useState(Boolean(teacherId));
  const [loadError, setLoadError] = useState(
    teacherId ? "" : "Choose a tutor first to start checkout.",
  );
  const [duration, setDuration] = useState(50);
  const [date, setDate] = useState(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : kigaliDateString(1),
  );
  const [selectedTime, setSelectedTime] = useState(initialTime);
  const [nowMs, setNowMs] = useState(0);
  const [creditBalance, setCreditBalance] = useState(0);
  const [useCredit, setUseCredit] = useState(false);
  const [provider, setProvider] = useState<Provider | null>(null);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"idle" | "paying" | "pending" | "success">("idle");
  const [pendingBookingId, setPendingBookingId] = useState<number | null>(null);
  const [pendingDepositId, setPendingDepositId] = useState("");
  const [successText, setSuccessText] = useState("");
  const activeBookingRef = useRef<number | null>(null);
  const paidRef = useRef(false);

  useEffect(() => {
    if (!teacherId) return;
    let cancelled = false;
    (async () => {
      try {
        const [tutorRes, creditsRes] = await Promise.all([
          fetch(`/api/tutors/${encodeURIComponent(teacherId)}`, { cache: "no-store" }),
          fetch(`/api/credits?teacherId=${encodeURIComponent(teacherId)}`, { cache: "no-store" }),
        ]);
        const tutorData = await tutorRes.json().catch(() => ({}));
        if (!tutorRes.ok) throw new Error(tutorData.error || "Could not load this tutor.");
        const creditsData = await creditsRes.json().catch(() => ({}));
        if (cancelled) return;
        setTutor(tutorData as TutorDetail);
        setDuration(
          Number(tutorData.lessonDurationMinutes) === 25 ? 25 : 50,
        );
        setCreditBalance(Number(creditsData.balance || 0));
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not load checkout.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teacherId]);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (activeBookingRef.current && !paidRef.current) {
        fetch(`/api/bookings/${activeBookingRef.current}`, {
          method: "DELETE",
          keepalive: true,
        }).catch(() => {});
      }
    };
  }, []);

  const availableSlots = useMemo(() => {
    if (!tutor || !date) return [];
    const selectedDate = datePartsInKigali(date);
    const blocked = (tutor.blockedDates || []).some((value) => {
      const parsed = new Date(value);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
    });
    if (blocked) return [];

    const windows = (tutor.availability || []).filter(
      (slot) => slot.dayOfWeek === selectedDate.dayOfWeek,
    );
    const slots: string[] = [];
    const nowCutoff = nowMs + 5 * 60 * 1000;

    if (windows.length === 0) {
      for (let minute = 8 * 60; minute + duration <= 20 * 60; minute += 30) {
        const candidate = `${date}T${formatClock(minute)}:00+02:00`;
        if (new Date(candidate).getTime() > nowCutoff) slots.push(formatClock(minute));
      }
      return slots;
    }

    for (const window of windows) {
      const start = parseClock(window.startTime);
      const end = parseClock(window.endTime);
      if (start === null || end === null) continue;
      for (let minute = start; minute + duration <= end; minute += 30) {
        const candidate = `${date}T${formatClock(minute)}:00+02:00`;
        if (new Date(candidate).getTime() > nowCutoff) slots.push(formatClock(minute));
      }
    }
    return Array.from(new Set(slots)).sort();
  }, [tutor, date, duration, nowMs]);

  const time = availableSlots.includes(selectedTime)
    ? selectedTime
    : availableSlots[0] || "";

  const baseDuration = Number(tutor?.lessonDurationMinutes) > 0 ? Number(tutor?.lessonDurationMinutes) : 50;
  const basePrice = Number(tutor?.pricePerLesson || 0);
  const displayPrice =
    duration === baseDuration
      ? basePrice
      : Math.max(1, Math.round((basePrice * duration) / baseDuration));
  const currency = tutor?.currency || "RWF";
  const selectedDateParts = date ? datePartsInKigali(date) : null;
  const providerPhone = normalizePricePhone(phone);

  const cancelPendingBooking = useCallback(async () => {
    const bookingId = activeBookingRef.current;
    activeBookingRef.current = null;
    paidRef.current = false;
    setPendingBookingId(null);
    setPendingDepositId("");
    if (bookingId) {
      await fetch(`/api/bookings/${bookingId}`, { method: "DELETE" }).catch(() => {});
    }
  }, []);

  const verifyPending = useCallback(async (depositId: string) => {
    const res = await fetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ depositId }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  }, []);

  const pollDeposit = useCallback(
    async (depositId: string) => {
      for (let attempt = 0; attempt < 15; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        const { ok, data } = await verifyPending(depositId);
        if (!ok) {
          throw new Error(data.message || "Payment verification failed.");
        }
        if (data.success === true && data.status === "COMPLETED") {
          paidRef.current = true;
          activeBookingRef.current = null;
          setPhase("success");
          setSuccessText(data.message || "Payment confirmed. Your lesson is booked.");
          return;
        }
        if (data.status === "FAILED") {
          await cancelPendingBooking();
          setPhase("idle");
          setError(data.message || "Payment failed. Please try again.");
          return;
        }
      }
      setPhase("pending");
      setError("Payment is still pending. Complete the prompt on your phone, then tap Verify payment.");
    },
    [cancelPendingBooking, verifyPending],
  );

  const pay = async () => {
    if (!tutor || phase === "paying" || phase === "success") return;
    if (phase === "pending" && pendingDepositId) {
      setError("");
      setPhase("paying");
      try {
        const { ok, data } = await verifyPending(pendingDepositId);
        if (!ok) throw new Error(data.message || "Payment verification failed.");
        if (data.success === true && data.status === "COMPLETED") {
          paidRef.current = true;
          activeBookingRef.current = null;
          setPhase("success");
          setSuccessText(data.message || "Payment confirmed. Your lesson is booked.");
          return;
        }
        if (data.status === "FAILED") {
          await cancelPendingBooking();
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

    if (!date || !time) {
      setError("Choose a date and time for your lesson.");
      return;
    }
    if (!useCredit) {
      if (!provider) {
        setError("Choose Airtel Money or MTN Mobile Money.");
        return;
      }
      if (!/^2507\d{8}$/.test(providerPhone)) {
        setError("Enter a valid Rwandan mobile money number, for example 0788 123 456.");
        return;
      }
    }

    setError("");
    setPhase("paying");

    const scheduledAt = new Date(`${date}T${time}:00+02:00`);
    if (Number.isNaN(scheduledAt.getTime())) {
      setPhase("idle");
      setError("Choose a valid lesson date and time.");
      return;
    }

    let bookingId: number | null = null;
    let serverPrice = displayPrice;
    let serverCurrency = currency;
    try {
      const bookingRes = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId: Number(tutor.id),
          subject: tutor.primarySubject || tutor.headline || "Lesson",
          lessonType: "trial",
          scheduledAt: scheduledAt.toISOString(),
          durationMinutes: duration,
          timezone: "Africa/Kigali",
          deliveryMode: "Online",
          payWithCredit: useCredit && creditBalance > 0,
        }),
      });
      const booking = await bookingRes.json().catch(() => ({}));
      if (!bookingRes.ok) {
        throw new Error(booking.message || "Could not create the booking.");
      }
      if (booking.paidWithCredit === true) {
        paidRef.current = true;
        setPhase("success");
        setSuccessText("Lesson booked with a lesson credit.");
        setTimeout(() => router.push("/student/lessons?booked=1"), 900);
        return;
      }
      bookingId = Number(booking.id);
      serverPrice = Number(booking.price || displayPrice);
      serverCurrency = String(booking.currency || currency);
      if (!bookingId || !Number.isFinite(serverPrice) || serverPrice <= 0) {
        throw new Error("Could not prepare the lesson payment.");
      }
      activeBookingRef.current = bookingId;
      setPendingBookingId(bookingId);

      const depositRes = await fetch("/api/payments/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Math.round(serverPrice),
          currency: serverCurrency,
          phoneNumber: providerPhone,
          provider: provider!.code,
          reference: randomReference(),
          bookingId,
        }),
      });
      const deposit = await depositRes.json().catch(() => ({}));
      if (!depositRes.ok || deposit.success !== true) {
        throw new Error(deposit.message || "Payment could not be started. Please try again.");
      }
      const depositId = String(deposit.depositId || "");
      if (!depositId) throw new Error("Payment reference missing.");
      setPendingDepositId(depositId);
      await pollDeposit(depositId);
    } catch (err) {
      if (bookingId && !paidRef.current) {
        await fetch(`/api/bookings/${bookingId}`, { method: "DELETE" }).catch(() => {});
        activeBookingRef.current = null;
        setPendingBookingId(null);
      }
      setPhase("idle");
      setError(err instanceof Error ? err.message : "Payment failed. Please try again.");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </div>
    );
  }

  if (loadError || !tutor || !teacherId) {
    return (
      <div className="mx-auto max-w-xl px-5 py-16 text-center">
        <FiAlertCircle className="mx-auto size-10 text-rose-500" />
        <h1 className="mt-4 text-2xl font-bold">{loadError || "Checkout is unavailable"}</h1>
        <Link href="/student/find-tutor" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#16121A] px-5 py-3 text-sm font-semibold text-white">
          <FiArrowLeft className="size-4" /> Browse tutors
        </Link>
      </div>
    );
  }

  if (phase === "success") {
    return (
      <div className="mx-auto max-w-lg px-5 py-20 text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-100 text-emerald-600">
          <FiCheckCircle className="size-8" />
        </div>
        <h1 className="mt-5 text-3xl font-extrabold tracking-[-0.04em]">You&apos;re booked!</h1>
        <p className="mt-2 text-sm text-slate-600">{successText}</p>
        <p className="mt-2 text-sm text-slate-500">
          {tutor.name} · {selectedDateParts?.weekday}, {date} at {time} (Kigali)
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/student/lessons" className="rounded-xl bg-[#16121A] px-5 py-3 text-sm font-semibold text-white">
            View my lessons
          </Link>
          <Link href="/student/find-tutor" className="rounded-xl border border-[#16121A] px-5 py-3 text-sm font-semibold text-[#16121A]">
            Find another tutor
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-8 sm:px-6">
      <Link href={`/student/tutors/${encodeURIComponent(tutor.id)}`} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#16121A]">
        <FiArrowLeft className="size-4" /> Back to tutor profile
      </Link>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
            <p className="text-sm font-bold text-[#16121A]">Your tutor</p>
            <div className="mt-3 flex items-start justify-between gap-3">
              <div>
                <h1 className="text-[21.6px] font-extrabold leading-tight tracking-[-0.04em]">{tutor.name}</h1>
                <p className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-slate-600">
                  <FiStar className="size-4 fill-[#f5a623] text-[#f5a623]" />
                  {tutor.rating || 0} ({tutor.reviewCount || 0} reviews)
                </p>
              </div>
              <TutorAvatar tutor={tutor} className="size-20 rounded-xl" textClassName="text-xl" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#f7f7f8] px-3 py-2.5">
                <FiUsers className="size-4 text-slate-500" />
                <p className="mt-1 text-lg font-extrabold leading-none">{tutor.studentCount || 0}</p>
                <p className="mt-0.5 text-[9px] text-slate-500">students</p>
              </div>
              <div className="rounded-xl bg-[#f7f7f8] px-3 py-2.5">
                <FiCheckCircle className="size-4 text-slate-500" />
                <p className="mt-1 text-lg font-extrabold leading-none">{tutor.lessonCount || 0}</p>
                <p className="mt-0.5 text-[9px] text-slate-500">lessons</p>
              </div>
              <div className="rounded-xl bg-[#f7f7f8] px-3 py-2.5">
                <FiClock className="size-4 text-slate-500" />
                <p className="mt-1 text-lg font-extrabold leading-none">{tutor.experienceYears || 1}</p>
                <p className="mt-0.5 text-[9px] text-slate-500">years teaching</p>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
            <h2 className="text-base font-bold">Trial lesson details</h2>
            <div className="mt-4 flex items-center gap-4">
              <div className="grid h-[72px] w-[62px] place-items-center rounded-xl border border-slate-200 bg-[#f8f7fb]">
                <span className="text-[9px] font-bold text-rose-500">{selectedDateParts?.monthShort || "---"}</span>
                <span className="text-2xl font-extrabold leading-none">{selectedDateParts?.dayNumber || "--"}</span>
              </div>
              <div className="min-w-0">
                <p className="text-lg font-bold">{time ? `${time} (${duration} min)` : "Choose a time"}</p>
                <p className="text-xs text-slate-500">{selectedDateParts?.weekday || "Select date"} · Africa/Kigali (GMT+2)</p>
              </div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-[9.9px] font-semibold text-slate-500">Date</span>
                <input
                  type="date"
                  value={date}
                  min={kigaliDateString(0)}
                  max={kigaliDateString(90)}
                  onChange={(e) => setDate(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#16121A]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[9.9px] font-semibold text-slate-500">Time slot</span>
                <select
                  value={time}
                  onChange={(e) => setSelectedTime(e.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-[#16121A]"
                >
                  {availableSlots.length === 0 ? (
                    <option value="">No slots on this day</option>
                  ) : (
                    availableSlots.map((slot) => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))
                  )}
                </select>
              </label>
            </div>
            {availableSlots.length === 0 && (
              <p className="mt-3 text-xs font-medium text-amber-700">
                This tutor is unavailable on that date. Try another day.
              </p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
            <h2 className="text-base font-bold">Checkout info</h2>
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#f1f0f4] p-1">
              {[25, 50].map((minutes) => {
                const price = Math.max(1, Math.round((basePrice * minutes) / baseDuration));
                const selected = duration === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    onClick={() => setDuration(minutes)}
                    className={`rounded-lg px-3 py-2.5 text-sm font-semibold transition ${
                      selected ? "bg-white text-[#16121A] shadow-sm" : "text-slate-500 hover:text-[#16121A]"
                    }`}
                  >
                    {minutes} mins · {formatMoney(price, currency)}
                  </button>
                );
              })}
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-slate-600">{duration}-min lesson</span>
                <span className="font-semibold">{formatMoney(displayPrice, currency)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-600">Processing fee</span>
                <span className="font-semibold text-slate-500">Included</span>
              </div>
              <div className="border-t border-slate-100 pt-2.5 flex justify-between gap-3 text-base font-extrabold">
                <span>Total</span>
                <span>{formatMoney(displayPrice, currency)}</span>
              </div>
            </div>
            {creditBalance > 0 && (
              <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-800">
                <input
                  type="checkbox"
                  checked={useCredit}
                  onChange={(e) => setUseCredit(e.target.checked)}
                  className="mt-0.5 accent-[#16121A]"
                />
                <span>
                  <strong>Use 1 lesson credit</strong> with {tutor.name.split(" ")[0]} ({creditBalance} available) — no mobile money payment needed.
                </span>
              </label>
            )}
          </section>
        </div>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,0.04)] sm:p-6">
            <h2 className="text-xl font-extrabold tracking-[-0.03em]">Choose how to pay</h2>
            <p className="mt-1 text-sm text-slate-500">
              {useCredit ? "Your lesson credit will be applied instantly." : "Pay with mobile money. You will approve the payment on your phone."}
            </p>

            {!useCredit && (
              <>
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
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
                        className={`flex items-center gap-3 rounded-xl border-2 px-4 py-4 text-left transition ${
                          selected
                            ? "border-[#16121A] bg-[#f7f7f8]"
                            : "border-slate-200 bg-white hover:border-slate-400"
                        }`}
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white p-2">
                          <img src={item.logo} alt={item.name} className="h-full w-full object-contain" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-[#16121A]">{item.name}</span>
                          <span className="block text-[9.9px] text-slate-500">Rwanda · RWF</span>
                        </span>
                        {selected && <FiCheckCircle className="size-5 shrink-0 text-[#16121A]" />}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5">
                  <label htmlFor="checkout-phone" className="mb-1.5 block text-sm font-semibold text-[#16121A]">
                    Mobile money number
                  </label>
                  <div className="flex h-12 items-center rounded-xl border border-[#9ca3af] bg-white px-3.5 focus-within:border-[#16121A] focus-within:ring-2 focus-within:ring-[#16121A]/10">
                    <FiPhone className="mr-2 size-4 shrink-0 text-slate-500" />
                    <span className="mr-2 border-r border-slate-200 pr-2 text-sm font-semibold text-slate-500">+250</span>
                    <input
                      id="checkout-phone"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        if (error) setError("");
                      }}
                      inputMode="tel"
                      placeholder="78 812 3456"
                      className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-[#16121A] outline-none placeholder:text-slate-400"
                    />
                  </div>
                  <p className="mt-1.5 text-[9.9px] text-slate-500">
                    Enter the number linked to {provider?.name || "your mobile money account"}. You can type 0788... or 250788...
                  </p>
                </div>
              </>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-700">
                <FiAlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {pendingBookingId && (
              <button
                type="button"
                onClick={async () => {
                  await cancelPendingBooking();
                  setPhase("idle");
                  setError("");
                }}
                className="mt-4 text-xs font-semibold text-slate-500 underline hover:text-rose-600"
              >
                Cancel this unpaid checkout and release the slot
              </button>
            )}

            <button
              type="button"
              onClick={pay}
              disabled={phase === "paying" || (!useCredit && availableSlots.length === 0)}
              className="mt-5 flex h-13 min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#16121A] px-5 text-sm font-semibold text-white transition hover:bg-[#2a2430] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {phase === "paying" ? (
                <>
                  <FiLoader className="size-4 animate-spin" /> Processing payment...
                </>
              ) : phase === "pending" ? (
                "Verify payment"
              ) : useCredit ? (
                "Book with 1 lesson credit"
              ) : (
                `Book lesson and pay · ${formatMoney(displayPrice, currency)}`
              )}
            </button>

            <p className="mt-4 text-[9.9px] leading-relaxed text-slate-500">
              By booking this lesson you agree to CoachPlus Academy&apos;s lesson and payment terms. Your booking is confirmed only after payment is verified.
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-[9.9px] text-slate-500">
              <FiShield className="size-3.5" /> Secure checkout · {studentName}
            </p>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">
            <h2 className="text-base font-extrabold">{tutor.name} is a great choice</h2>
            <p className="mt-1 text-sm text-slate-500">
              {tutor.primarySubject || tutor.headline} · {tutor.deliveryModes?.join(", ") || "Online"}
            </p>
            <div className="mt-4 rounded-xl bg-[#eef4ff] px-4 py-3 text-sm font-medium text-slate-700">
              Book a trial lesson first to discuss your goals and create a learning plan together.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
