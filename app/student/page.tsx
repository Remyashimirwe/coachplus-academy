"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  FiArrowRight,
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiCreditCard,
  FiLoader,
  FiMessageCircle,
  FiSearch,
  FiSettings,
  FiStar,
  FiUsers,
} from "react-icons/fi";
import { formatMoney, TutorAvatar, TutorSummary } from "../components/TutorCard";

type Booking = {
  id: number;
  teacherName?: string;
  teacherImage?: string | null;
  subject?: string;
  status?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  price?: number;
  currency?: string;
  joinUrl?: string | null;
};

type Conversation = {
  id: number;
  unreadCount?: number;
  peer?: { name?: string; photoUrl?: string | null; headline?: string };
  lastMessage?: { text?: string; author?: string; sentAt?: string } | null;
};

type Subscription = {
  id: number;
  teacherName?: string;
  weeklyLessons?: number;
  status?: string;
  credits?: number;
  currency?: string;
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

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default function StudentPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [credits, setCredits] = useState(0);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [profile, setProfile] = useState<{ name?: string; program?: string; subjects?: string; image?: string | null } | null>(null);
  const [attendance, setAttendance] = useState<{ status: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const safeJson = async (url: string, fallback: unknown) => {
        try {
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) return fallback;
          return await res.json();
        } catch {
          return fallback;
        }
      };
      const [bookingsData, creditsData, subsData, convData, tutorsData, profileData, attendanceData] =
        await Promise.all([
          safeJson("/api/bookings", []),
          safeJson("/api/credits", {}),
          safeJson("/api/subscriptions", {}),
          safeJson("/api/conversations", {}),
          safeJson("/api/tutors?limit=4", {}),
          safeJson("/api/student/settings", null),
          safeJson("/api/student/attendance", []),
        ]);
      if (cancelled) return;
      setBookings(Array.isArray(bookingsData) ? bookingsData : []);
      setCredits(Number((creditsData as { balance?: number })?.balance || 0));
      setSubscriptions(
        Array.isArray((subsData as { subscriptions?: Subscription[] })?.subscriptions)
          ? (subsData as { subscriptions: Subscription[] }).subscriptions
          : [],
      );
      setConversations(
        Array.isArray((convData as { conversations?: Conversation[] })?.conversations)
          ? (convData as { conversations: Conversation[] }).conversations
          : [],
      );
      setTutors(Array.isArray((tutorsData as { tutors?: TutorSummary[] })?.tutors) ? (tutorsData as { tutors: TutorSummary[] }).tutors : []);
      setProfile((profileData as typeof profile) || null);
      setAttendance(Array.isArray(attendanceData) ? attendanceData : []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const upcoming = useMemo(() => {
    return bookings
      .filter((booking) => {
        const status = (booking.status || "").toLowerCase();
        if (status !== "pending" && status !== "confirmed") return false;
        const time = booking.scheduledAt ? new Date(booking.scheduledAt).getTime() : 0;
        return !time || time >= nowMs;
      })
      .sort((a, b) => new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime());
  }, [bookings, nowMs]);

  const activeSubscription = subscriptions.find((sub) => sub.status === "active");
  const highlightedSubscription =
    activeSubscription ||
    subscriptions.find((sub) => sub.status === "pending_payment" || sub.status === "past_due");
  const unreadMessages = conversations.reduce((sum, item) => sum + Number(item.unreadCount || 0), 0);
  const presentCount = attendance.filter((item) => item.status === "PRESENT").length;
  const attendanceRate = attendance.length ? Math.round((presentCount / attendance.length) * 100) : 0;
  const firstName = (profile?.name || "Student").trim().split(/\s+/)[0] || "Student";
  const nextLesson = upcoming[0];

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[#C2185B]">{greeting()}, {firstName} 👋</p>
          <h1 className="mt-1 text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A] sm:text-[30.6px]">
            Your learning dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Keep track of lessons, credits and messages with your tutors.
          </p>
        </div>
        <Link
          href="/tutors"
          className="inline-flex items-center gap-2 rounded-xl bg-[#16121A] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#2a2430]"
        >
          <FiSearch className="size-4" /> Find a tutor
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-[#fff0f5] text-[#C2185B]">
            <FiCalendar className="size-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{upcoming.length}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Upcoming lessons</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
            <FiCreditCard className="size-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{credits}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Lesson credits</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-600">
            <FiMessageCircle className="size-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{unreadMessages}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Unread messages</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-sky-50 text-sky-600">
            <FiCheckCircle className="size-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{attendanceRate}%</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Attendance rate</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#16121A]">Next lesson</h2>
            <Link href="/student/lessons" className="inline-flex items-center gap-1 text-xs font-bold text-[#C2185B]">
              View schedule <FiArrowRight className="size-3.5" />
            </Link>
          </div>
          {nextLesson ? (
            <div className="mt-4 rounded-2xl bg-gradient-to-br from-[#fff0f5] to-[#f7f3ff] p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="grid size-12 place-items-center rounded-2xl bg-white text-[#C2185B] shadow-sm">
                    <FiClock className="size-5" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-[#16121A]">
                      {nextLesson.subject || "Lesson"} with {nextLesson.teacherName || "your tutor"}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {formatWhen(nextLesson.scheduledAt)} · {nextLesson.durationMinutes || 50} min
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-[9.9px] font-bold ${
                    nextLesson.status === "confirmed"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {nextLesson.status === "confirmed" ? "Confirmed" : "Payment pending"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {nextLesson.status === "pending" && (
                  <Link
                    href="/student/lessons"
                    className="rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white"
                  >
                    Pay now
                  </Link>
                )}
                {nextLesson.joinUrl && (
                  <a
                    href={nextLesson.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl border border-[#16121A] px-4 py-2.5 text-sm font-semibold text-[#16121A]"
                  >
                    Join lesson
                  </a>
                )}
                <Link
                  href="/student/lessons"
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700"
                >
                  Manage lesson
                </Link>
              </div>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-200 p-8 text-center">
              <FiCalendar className="mx-auto size-9 text-slate-300" />
              <p className="mt-3 font-bold text-[#16121A]">No upcoming lessons yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Find a tutor and book a trial lesson to get started.
              </p>
              <Link href="/tutors" className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white">
                Find your tutor <FiArrowRight className="size-4" />
              </Link>
            </div>
          )}

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Link href="/student/messages" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiMessageCircle className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Messages</p>
              <p className="mt-1 text-[9.9px] text-slate-500">
                {unreadMessages ? `${unreadMessages} unread` : "Chat with your tutor"}
              </p>
            </Link>
            <Link href="/student/settings" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiSettings className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Profile & settings</p>
              <p className="mt-1 text-[9.9px] text-slate-500">Learning mode & schedule</p>
            </Link>
            <Link href="/student/attendance" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiCheckCircle className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Attendance</p>
              <p className="mt-1 text-[9.9px] text-slate-500">{presentCount} sessions attended</p>
            </Link>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <h2 className="text-base font-bold">Plan & credits</h2>
            {highlightedSubscription ? (
              <div className="mt-3 rounded-2xl bg-[#f7f7fb] p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#16121A]">
                    {highlightedSubscription.weeklyLessons || 0} lesson
                    {(highlightedSubscription.weeklyLessons || 0) === 1 ? "" : "s"}/week
                  </p>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${
                      highlightedSubscription.status === "active"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {highlightedSubscription.status === "active" ? "Active" : highlightedSubscription.status === "pending_payment" ? "Payment pending" : "Past due"}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  with {highlightedSubscription.teacherName || "your tutor"} · {credits} credits available
                </p>
                {highlightedSubscription.status !== "active" && (
                  <p className="mt-2 text-xs font-medium text-amber-700">
                    Complete payment from your tutor checkout to activate this plan.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-500">
                No active subscription yet. You can book single lessons any time.
              </p>
            )}
            <div className="mt-3 flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-3">
              <span className="text-xs font-semibold text-slate-500">Available credits</span>
              <span className="text-lg font-extrabold text-[#16121A]">{credits}</span>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Recent messages</h2>
              <Link href="/student/messages" className="text-xs font-bold text-[#C2185B]">
                View all
              </Link>
            </div>
            <div className="mt-3 space-y-2">
              {conversations.slice(0, 3).map((conversation) => (
                <Link
                  key={conversation.id}
                  href="/student/messages"
                  className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:bg-slate-50"
                >
                  <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#fff0f5] text-sm font-bold text-[#C2185B]">
                    {(conversation.peer?.name || "T").charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{conversation.peer?.name || "Tutor"}</p>
                    <p className="truncate text-[9.9px] text-slate-500">
                      {conversation.lastMessage?.text || "Start a conversation"}
                    </p>
                  </div>
                  {!!conversation.unreadCount && (
                    <span className="grid size-5 place-items-center rounded-full bg-[#E91E63] text-[9px] font-bold text-white">
                      {conversation.unreadCount}
                    </span>
                  )}
                </Link>
              ))}
              {conversations.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No messages yet. Message a tutor from their profile.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Recommended tutors</h2>
            <p className="mt-0.5 text-sm text-slate-500">Verified teachers ready to help you reach your goals.</p>
          </div>
          <Link href="/tutors" className="inline-flex items-center gap-1 text-xs font-bold text-[#C2185B]">
            See all <FiArrowRight className="size-3.5" />
          </Link>
        </div>
        {tutors.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
            Browse the tutor directory to find your match.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tutors.map((tutor) => (
              <Link
                key={tutor.id}
                href={`/tutors/${tutor.id}`}
                className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:shadow-md"
              >
                <div className="flex items-center gap-3">
                  <TutorAvatar tutor={tutor} className="size-12 rounded-xl" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{tutor.name}</p>
                    <p className="truncate text-[9.9px] text-slate-500">{tutor.primarySubject || "Tutor"}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 font-bold">
                    <FiStar className="size-3.5 fill-[#f5a623] text-[#f5a623]" />
                    {tutor.rating || 0}
                  </span>
                  <span className="font-extrabold text-[#16121A]">
                    {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
                  </span>
                </div>
                <p className="mt-2 inline-flex items-center gap-1 text-[9.9px] font-semibold text-[#C2185B]">
                  <FiUsers className="size-3" /> {tutor.studentCount || 0} students
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
