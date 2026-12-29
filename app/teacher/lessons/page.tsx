"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiExternalLink,
  FiLoader,
  FiXCircle,
} from "react-icons/fi";
import { formatMoney } from "../../components/TutorCard";

type Booking = {
  id: number;
  studentName?: string;
  studentImage?: string | null;
  subject?: string;
  status?: string;
  paymentStatus?: string | null;
  price?: number;
  currency?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  deliveryMode?: string;
  joinUrl?: string | null;
};

function formatWhen(value?: string) {
  if (!value) return "Time to be confirmed";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time to be confirmed";
  return date.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TeacherLessonsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<"upcoming" | "past" | "all">("upcoming");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/bookings", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load lessons");
      setError("");
      setBookings(Array.isArray(data.bookings) ? data.bookings : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load lessons");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const filtered = useMemo(() => {
    return bookings
      .filter((booking) => {
        const status = (booking.status || "").toLowerCase();
        const active = status === "pending" || status === "confirmed";
        const time = booking.scheduledAt ? new Date(booking.scheduledAt).getTime() : 0;
        const upcoming = active && (!time || time >= nowMs);
        if (filter === "upcoming") return upcoming;
        if (filter === "past") return !upcoming;
        return true;
      })
      .sort((a, b) => {
        const aTime = new Date(a.scheduledAt || 0).getTime();
        const bTime = new Date(b.scheduledAt || 0).getTime();
        return filter === "past" ? bTime - aTime : aTime - bTime;
      });
  }, [bookings, filter, nowMs]);

  const updateStatus = async (booking: Booking, status: "completed" | "cancelled") => {
    const prompt =
      status === "completed"
        ? "Mark this lesson as completed? Held earnings will be released."
        : "Cancel this lesson? The student will be notified according to the cancellation policy.";
    if (!window.confirm(prompt)) return;
    setBusyId(booking.id);
    setError("");
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not update the lesson");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the lesson");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A]">Schedule</h1>
          <p className="mt-1 text-sm text-slate-600">Manage your upcoming and past lessons.</p>
        </div>
        <Link href="/teacher/students" className="rounded-xl border border-[#16121A] px-4 py-2.5 text-sm font-semibold text-[#16121A] hover:bg-[#16121A] hover:text-white">
          View students
        </Link>
      </div>

      <div className="inline-flex rounded-xl bg-[#f1f0f4] p-1">
        {(["upcoming", "past", "all"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setFilter(option)}
            className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize transition ${
              filter === option ? "bg-white text-[#16121A] shadow-sm" : "text-slate-500"
            }`}
          >
            {option}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="Dismiss"><FiXCircle className="size-4" /></button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center rounded-2xl border border-slate-100 bg-white p-12">
          <FiLoader className="size-6 animate-spin text-[#E91E63]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <FiCalendar className="mx-auto size-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold">No {filter === "all" ? "" : filter} lessons</h2>
          <p className="mt-1 text-sm text-slate-500">
            Student bookings and trial lessons will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((booking) => {
            const status = (booking.status || "pending").toLowerCase();
            const busy = busyId === booking.id;
            return (
              <article key={booking.id} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-[#16121A]">
                      {booking.subject || "Lesson"} with {booking.studentName || "your student"}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {formatWhen(booking.scheduledAt)} · {booking.durationMinutes || 50} min · {booking.deliveryMode || "Online"}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[#16121A]">
                      {formatMoney(Number(booking.price || 0), booking.currency || "RWF")}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                      status === "confirmed"
                        ? "bg-emerald-100 text-emerald-700"
                        : status === "pending"
                          ? "bg-amber-100 text-amber-700"
                          : status === "completed"
                            ? "bg-sky-100 text-sky-700"
                            : "bg-slate-100 text-slate-500"
                    }`}
                  >
                    {status === "confirmed" ? <FiCheckCircle className="size-3.5" /> : status === "pending" ? <FiClock className="size-3.5" /> : null}
                    {status === "pending" ? "Awaiting payment" : status === "confirmed" ? "Confirmed" : status === "completed" ? "Completed" : "Cancelled"}
                  </span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {status === "confirmed" && (
                    <button
                      type="button"
                      onClick={() => updateStatus(booking, "completed")}
                      disabled={busy}
                      className="rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {busy ? "Updating..." : "Mark complete"}
                    </button>
                  )}
                  {booking.joinUrl && status === "confirmed" && (
                    <a
                      href={booking.joinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E91E63] px-4 py-2.5 text-sm font-semibold text-white"
                    >
                      Join lesson <FiExternalLink className="size-3.5" />
                    </a>
                  )}
                  {(status === "pending" || status === "confirmed") && (
                    <button
                      type="button"
                      onClick={() => updateStatus(booking, "cancelled")}
                      disabled={busy}
                      className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      Cancel lesson
                    </button>
                  )}
                  <Link href="/teacher/messages" className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
                    Message student
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
