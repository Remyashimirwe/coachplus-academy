"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiArrowRight,
  FiArrowUpRight,
  FiBookOpen,
  FiCalendar,
  FiCheckCircle,
  FiChevronRight,
  FiCreditCard,
  FiEdit3,
  FiLoader,
  FiMail,
  FiMapPin,
  FiPhone,
  FiRefreshCw,
  FiSettings,
  FiStar,
  FiUsers,
  FiVideo,
  FiMessageCircle,
  FiInfo,
  FiClock,
  FiXCircle,
} from "react-icons/fi";
import { TutorAvatar, TutorSummary, formatMoney } from "../components/TutorCard";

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

type StudentProfile = {
  name?: string;
  email?: string;
  image?: string | null;
  phone?: string;
  program?: string;
  subjects?: string;
  learningMode?: string;
  preferredDays?: string;
  preferredTime?: string;
  teacherName?: string | null;
};

type AttendanceRow = { id?: number; status?: string; date?: string };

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

function StudentAvatar({
  name,
  image,
  size = 50,
}: {
  name?: string;
  image?: string | null;
  size?: number;
}) {
  const [broken, setBroken] = useState(false);
  const photo = (image || "").trim();
  const initial = (name || "Student").trim().charAt(0).toUpperCase() || "S";
  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt={name || "Student"}
        style={{ width: size, height: size }}
        onError={() => setBroken(true)}
        className="shrink-0 rounded-[14px] object-cover ring-2 ring-white shadow-sm"
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
      className="flex shrink-0 items-center justify-center rounded-[14px] bg-[#8B5CF6] font-semibold text-white shadow-sm"
    >
      {initial}
    </span>
  );
}

function StatCard({
  href,
  icon,
  iconClass,
  value,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  iconClass: string;
  value: string | number;
  label: string;
}) {
  return (
    <Link
      href={href}
      className="rounded-[18px] border border-[#F1E4EA] bg-white p-4 shadow-[0_5px_14px_rgba(15,23,42,0.035)] transition hover:-translate-y-0.5 hover:border-[#E91E63]/40 hover:shadow-[0_10px_24px_rgba(233,30,99,0.08)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`grid size-9 place-items-center rounded-[11px] ${iconClass}`}>
          {icon}
        </span>
        <FiArrowUpRight className="size-4 text-slate-400" />
      </div>
      <p className="mt-3 truncate text-[19px] font-semibold leading-none tracking-[-0.4px] text-[#16121A]">
        {value}
      </p>
      <p className="mt-1.5 truncate text-[11.5px] font-medium text-slate-500">{label}</p>
    </Link>
  );
}

function ProfileRow({
  icon,
  label,
  value,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  href?: string;
}) {
  const content = (
    <span className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-[#FFF0F5] text-[#C2185B]">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          {label}
        </span>
        <span className="mt-0.5 block break-words text-[13px] font-medium leading-snug text-[#21121f]">
          {value}
        </span>
      </span>
    </span>
  );
  if (href) {
    return (
      <a href={href} className="block rounded-xl p-2 transition hover:bg-[#FFFBFD]">
        {content}
      </a>
    );
  }
  return <div className="rounded-xl p-2">{content}</div>;
}

export default function StudentPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [credits, setCredits] = useState(0);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(0);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    const safeJson = async (url: string, fallback: unknown) => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) {
          if (res.status === 404 && fallback === null) return fallback;
          return fallback;
        }
        return await res.json();
      } catch {
        return fallback;
      }
    };
    const [bookingsData, creditsData, subsData, convData, tutorsData, profileData, attendanceData] =
      await Promise.all([
        safeJson("/api/bookings", { bookings: [] }),
        safeJson("/api/credits", { balance: 0 }),
        safeJson("/api/subscriptions", { subscriptions: [] }),
        safeJson("/api/conversations", { conversations: [] }),
        safeJson("/api/tutors?limit=5", { tutors: [] }),
        safeJson("/api/student/settings", null),
        safeJson("/api/student/attendance", []),
      ]);
    const bookingList = Array.isArray(bookingsData)
      ? bookingsData
      : Array.isArray((bookingsData as { bookings?: Booking[] })?.bookings)
        ? (bookingsData as { bookings: Booking[] }).bookings
        : [];
    setBookings(bookingList);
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
    setTutors(
      Array.isArray((tutorsData as { tutors?: TutorSummary[] })?.tutors)
        ? (tutorsData as { tutors: TutorSummary[] }).tutors
        : [],
    );
    setProfile((profileData as StudentProfile) || null);
    setAttendance(Array.isArray(attendanceData) ? (attendanceData as AttendanceRow[]) : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) void load();
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load]);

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
  const presentCount = attendance.filter((item) => (item.status || "").toUpperCase() === "PRESENT").length;
  const attendanceRate = attendance.length ? Math.round((presentCount / attendance.length) * 100) : 0;
  const displayName = (profile?.name || "Student").trim() || "Student";
  const firstName = displayName.split(/\s+/)[0] || "Student";
  const nextLesson = upcoming[0];

  const planLabel = useMemo(() => {
    const plan = highlightedSubscription;
    if (!plan) return "Choose a plan for weekly lessons";
    const teacher = (plan.teacherName || "").trim();
    if (plan.status === "pending_payment") {
      return `Payment pending${teacher ? ` • ${teacher}` : ""}`;
    }
    if (plan.status === "past_due") {
      return `Payment failed${teacher ? ` • ${teacher}` : ""}`;
    }
    if (plan.weeklyLessons) {
      return `${plan.weeklyLessons} lesson${plan.weeklyLessons === 1 ? "" : "s"}/week${teacher ? ` • ${teacher}` : ""}`;
    }
    return teacher || "Active plan";
  }, [highlightedSubscription]);

  const subscriptionValue = activeSubscription
    ? "Active"
    : highlightedSubscription
      ? "Pending"
      : "None";

  const cancelLesson = async (booking: Booking) => {
    if (!window.confirm("Cancel this lesson? This frees the time slot for other students.")) return;
    setBusyId(booking.id);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not cancel the lesson");
      await load(false);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Could not cancel the lesson");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center rounded-2xl border border-[#F1E4EA] bg-white px-6 text-center">
        <FiXCircle className="size-10 text-rose-500" />
        <p className="mt-3 max-w-md text-sm text-slate-600">{error}</p>
        <button
          type="button"
          onClick={() => {
            setError("");
            void load();
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#E91E63] px-4 py-2.5 text-sm font-semibold text-white"
        >
          <FiRefreshCw className="size-4" /> Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/student/settings" aria-label="Open profile">
            <StudentAvatar name={displayName} image={profile?.image} size={50} />
          </Link>
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{greeting()}</p>
            <h1 className="truncate text-[23px] font-semibold leading-tight tracking-[-0.5px] text-[#16121A]">
              {firstName}
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/student/find-tutor"
            className="hidden items-center gap-2 rounded-2xl border border-[#F1E4EA] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#16121A] shadow-sm transition hover:border-[#E91E63]/40 sm:inline-flex"
          >
            <FiUsers className="size-4 text-[#E91E63]" /> Find a tutor
          </Link>
          <Link
            href="/student/messages"
            className="relative grid size-12 place-items-center rounded-2xl border border-[#F1E4EA] bg-white text-[#16121A] shadow-sm transition hover:border-[#E91E63]/40"
            aria-label="Messages"
          >
            <FiMessageCircle className="size-5" />
            {unreadMessages > 0 && (
              <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-[#E91E63] px-1 text-[9px] font-bold text-white">
                {unreadMessages > 99 ? "99+" : unreadMessages}
              </span>
            )}
          </Link>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-4">
          {/* Next lesson card */}
          <section
            className={`rounded-[22px] p-5 text-white shadow-[0_10px_22px_rgba(233,30,99,0.24)] ${
              nextLesson
                ? "bg-gradient-to-br from-[#E91E63] to-[#8B5CF6]"
                : "bg-gradient-to-br from-[#2A1B2D] to-[#6D28D9]"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-white/80">
                {nextLesson ? "Next lesson" : "Get started"}
              </span>
              <FiCalendar className="size-5 text-white/70" />
            </div>
            <h2 className="mt-3 text-[20px] font-semibold leading-tight tracking-[-0.4px]">
              {nextLesson ? nextLesson.subject || "Lesson" : "No upcoming lessons"}
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/75">
              {nextLesson
                ? [
                    nextLesson.teacherName ? `with ${nextLesson.teacherName}` : "",
                    formatWhen(nextLesson.scheduledAt),
                    `${nextLesson.durationMinutes || 50} min`,
                  ]
                    .filter(Boolean)
                    .join(" • ")
                : "Book a trial lesson with a tutor to get started."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {nextLesson && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                      nextLesson.status === "confirmed"
                        ? "bg-emerald-500/25 text-emerald-100"
                        : "bg-amber-500/25 text-amber-100"
                    }`}
                  >
                    {nextLesson.status === "confirmed" ? "Confirmed" : "Payment pending"}
                  </span>
                )}
                {nextLesson?.joinUrl && nextLesson.status === "confirmed" && (
                  <a
                    href={nextLesson.joinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-white/20 px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-white/30"
                  >
                    Join
                  </a>
                )}
                {nextLesson?.status === "pending" && (
                  <Link
                    href="/student/lessons"
                    className="rounded-lg bg-white/20 px-3 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-white/30"
                  >
                    Pay now
                  </Link>
                )}
              </div>
              <Link
                href={nextLesson ? "/student/lessons" : "/student/find-tutor"}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-white"
              >
                {nextLesson ? "View schedule" : "Find a tutor"}
                <FiArrowRight className="size-4" />
              </Link>
            </div>
          </section>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard
              href="/student/lessons"
              icon={<FiCalendar className="size-[18px]" />}
              iconClass="bg-violet-100 text-violet-600"
              value={upcoming.length}
              label="Upcoming lessons"
            />
            <StatCard
              href="/student/subscriptions"
              icon={<FiCreditCard className="size-[18px]" />}
              iconClass="bg-[#FFF0F5] text-[#E91E63]"
              value={credits}
              label="Lesson credits"
            />
            <StatCard
              href="/student/subscriptions"
              icon={<FiStar className="size-[18px]" />}
              iconClass="bg-emerald-100 text-emerald-600"
              value={subscriptionValue}
              label="Subscription"
            />
            <StatCard
              href="/student/messages"
              icon={<FiMessageCircle className="size-[18px]" />}
              iconClass="bg-sky-100 text-sky-600"
              value={unreadMessages}
              label="Unread messages"
            />
          </div>

          {/* Credits / subscription card */}
          <Link
            href="/student/subscriptions"
            className={`block rounded-[22px] p-5 text-white shadow-[0_8px_18px_rgba(109,40,217,0.2)] transition hover:brightness-105 ${
              activeSubscription
                ? "bg-gradient-to-br from-[#0E9F6E] to-[#0B7A55]"
                : "bg-gradient-to-br from-[#2A1B2D] to-[#6D28D9]"
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-white/15">
                <FiCreditCard className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] font-medium text-white/70">Lesson credits</p>
                <p className="mt-0.5 truncate text-[17px] font-semibold">
                  {credits} credit{credits === 1 ? "" : "s"} available
                </p>
              </div>
              <FiChevronRight className="size-5 text-white/70" />
            </div>
            <div className="my-3 h-px bg-white/15" />
            <div className="flex items-center gap-2 text-[12px] font-medium text-white">
              {activeSubscription ? (
                <FiCheckCircle className="size-4 shrink-0 text-white/80" />
              ) : (
                <FiInfo className="size-4 shrink-0 text-white/80" />
              )}
              <span className="min-w-0 flex-1 truncate">
                {activeSubscription ? `Subscription active • ${planLabel}` : planLabel}
              </span>
              <span className="shrink-0 font-bold">Manage</span>
            </div>
          </Link>

          {/* Upcoming lessons */}
          {upcoming.length > 0 && (
            <section>
              <SectionHeader title="Upcoming lessons" actionLabel="View schedule" href="/student/lessons" />
              <div className="mt-2 space-y-2">
                {upcoming.slice(0, 3).map((lesson) => {
                  const confirmed = (lesson.status || "").toLowerCase() === "confirmed";
                  return (
                    <div
                      key={lesson.id}
                      className="flex items-start gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-3.5"
                    >
                      <TutorAvatar
                        tutor={{ name: lesson.teacherName || "Tutor", photoUrl: lesson.teacherImage }}
                        className="size-11 rounded-xl"
                        textClassName="text-sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-[#16121A]">
                          {lesson.subject || "Lesson"}
                        </p>
                        <p className="truncate text-[11.5px] text-slate-500">
                          with {lesson.teacherName || "your tutor"}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-500">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <FiClock className="size-3.5" /> {formatWhen(lesson.scheduledAt)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              confirmed
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {confirmed ? "Confirmed" : "Payment pending"}
                          </span>
                          {!!lesson.price && (
                            <span className="font-semibold text-[#16121A]">
                              {formatMoney(Number(lesson.price), lesson.currency || "RWF")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!confirmed && (
                          <button
                            type="button"
                            disabled={busyId === lesson.id}
                            onClick={() => void cancelLesson(lesson)}
                            className="rounded-lg px-2 py-1.5 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                          >
                            {busyId === lesson.id ? "..." : "Cancel"}
                          </button>
                        )}
                        <Link
                          href="/student/lessons"
                          aria-label="Open lesson"
                          className="grid size-8 place-items-center rounded-full text-slate-400 hover:bg-slate-50"
                        >
                          <FiChevronRight className="size-4" />
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Recommended tutors */}
          <section>
            <SectionHeader
              title="Recommended tutors"
              actionLabel="Browse all"
              href="/student/find-tutor"
            />
            {tutors.length === 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-4">
                <p className="min-w-0 flex-1 text-[12.5px] leading-relaxed text-slate-500">
                  No recommended tutors yet. Browse approved tutors to find your match.
                </p>
                <Link
                  href="/student/find-tutor"
                  className="rounded-lg border border-[#F1E4EA] px-3 py-2 text-xs font-semibold text-[#21121f]"
                >
                  Find a tutor
                </Link>
              </div>
            ) : (
              <div className="scrollbar-hidden -mx-1 mt-2 flex snap-x gap-2.5 overflow-x-auto px-1 pb-2">
                {tutors.map((tutor) => (
                  <Link
                    key={tutor.id}
                    href={`/student/tutors/${encodeURIComponent(tutor.id)}`}
                    className="w-[225px] shrink-0 snap-start rounded-[18px] border border-[#F1E4EA] bg-white p-3.5 shadow-[0_5px_14px_rgba(15,23,42,0.035)] transition hover:border-[#E91E63]/40 hover:shadow-[0_10px_24px_rgba(233,30,99,0.08)]"
                  >
                    <div className="flex items-center gap-2.5">
                      <TutorAvatar
                        tutor={tutor}
                        className="size-11 rounded-full"
                        textClassName="text-base"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-[#16121A]">
                          {tutor.name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">
                          {tutor.headline || tutor.primarySubject || "Verified tutor"}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#16121A]">
                        <FiStar className="size-3.5 fill-[#f5a623] text-[#f5a623]" />
                        {(tutor.rating || 0).toString()}
                      </span>
                      <span className="font-semibold text-[#16121A]">
                        {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
                      </span>
                      {!!tutor.studentCount && (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <FiUsers className="size-3" /> {tutor.studentCount}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 truncate text-[11px] text-slate-500">
                      {tutor.primarySubject || "Tutor"}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Recent messages */}
          <section>
            <SectionHeader title="Recent messages" actionLabel="Open inbox" href="/student/messages" />
            <div className="mt-2 space-y-2">
              {conversations.slice(0, 2).map((conversation) => (
                <Link
                  key={conversation.id}
                  href={`/student/messages?c=${conversation.id}`}
                  className="flex items-center gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FF8A65] via-[#E91E63] to-[#8E24AA] text-sm font-semibold text-white">
                    {(conversation.peer?.name || "T").trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[#16121A]">
                      {conversation.peer?.name || "Tutor"}
                    </p>
                    <p className="truncate text-[11.5px] text-slate-500">
                      {conversation.lastMessage?.text || "Start a conversation"}
                    </p>
                  </div>
                  {!!conversation.unreadCount && (
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#E91E63] px-1.5 text-[10px] font-semibold text-white">
                      {conversation.unreadCount > 99 ? "99+" : conversation.unreadCount}
                    </span>
                  )}
                  <FiChevronRight className="size-4 shrink-0 text-slate-400" />
                </Link>
              ))}
              {conversations.length === 0 && (
                <div className="rounded-[18px] border border-dashed border-[#F1E4EA] bg-white p-5 text-center text-[12.5px] text-slate-500">
                  No messages yet. Open a tutor profile and tap Message to start chatting.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right column: profile summary */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24">
          <section className="overflow-hidden rounded-[22px] border border-[#F1E4EA] bg-white shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="bg-gradient-to-r from-[#FFF0F5] to-[#F5F3FF] px-5 pb-5 pt-6 text-center">
              <div className="flex justify-center">
                <StudentAvatar name={displayName} image={profile?.image} size={76} />
              </div>
              <h2 className="mt-3 truncate text-[18px] font-semibold tracking-[-0.3px] text-[#21121f]">
                {displayName}
              </h2>
              {profile?.email && (
                <p className="mt-0.5 truncate text-[12px] text-slate-500">{profile.email}</p>
              )}
              <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C2185B] shadow-sm">
                <FiBookOpen className="size-3" /> Student
              </span>
              <div className="mt-4">
                <Link
                  href="/student/settings"
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#D9D2D8] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#21121f] transition hover:border-[#E91E63]/50 hover:text-[#C2185B]"
                >
                  <FiEdit3 className="size-3.5" /> Edit profile
                </Link>
              </div>
            </div>

            <div className="space-y-0.5 p-3">
              <ProfileRow
                icon={<FiMail className="size-4" />}
                label="Email"
                value={profile?.email || "Not added"}
                href={profile?.email ? `mailto:${profile.email}` : undefined}
              />
              <ProfileRow
                icon={<FiPhone className="size-4" />}
                label="Phone"
                value={profile?.phone?.trim() || "Not added yet"}
                href={profile?.phone ? `tel:${profile.phone}` : undefined}
              />
              <ProfileRow
                icon={<FiBookOpen className="size-4" />}
                label="Learning area"
                value={profile?.program?.trim() || "Not chosen yet"}
              />
              <ProfileRow
                icon={<FiSettings className="size-4" />}
                label="Subjects"
                value={profile?.subjects?.trim() || "Not chosen yet"}
              />
              <ProfileRow
                icon={<FiVideo className="size-4" />}
                label="Learning mode"
                value={profile?.learningMode?.trim() || "Not chosen yet"}
              />
              <ProfileRow
                icon={<FiCalendar className="size-4" />}
                label="Preferred days"
                value={profile?.preferredDays?.trim() || "No schedule yet"}
              />
              <ProfileRow
                icon={<FiClock className="size-4" />}
                label="Preferred time"
                value={profile?.preferredTime?.trim() || "No schedule yet"}
              />
              <ProfileRow
                icon={<FiUsers className="size-4" />}
                label="Assigned teacher"
                value={profile?.teacherName?.trim() || "No teacher assigned yet"}
              />
              <ProfileRow
                icon={<FiCheckCircle className="size-4" />}
                label="Attendance"
                value={
                  attendance.length
                    ? `${attendanceRate}% (${presentCount}/${attendance.length} sessions)`
                    : "No attendance records yet"
                }
              />
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#F1E4EA] p-3">
              <Link
                href="/student/settings"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FFF0F5] px-3 py-2.5 text-[12px] font-semibold text-[#C2185B] transition hover:bg-[#FFE0EC]"
              >
                <FiSettings className="size-3.5" /> Settings
              </Link>
              <Link
                href="/student/attendance"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#F1E4EA] px-3 py-2.5 text-[12px] font-semibold text-[#21121f] transition hover:bg-[#FFFBFD]"
              >
                <FiCheckCircle className="size-3.5" /> Attendance
              </Link>
            </div>
          </section>

          <section className="rounded-[22px] border border-[#F1E4EA] bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#21121f]">
              <FiMapPin className="size-4 text-[#E91E63]" /> Quick links
            </div>
            <div className="mt-3 grid gap-2">
              <Link
                href="/student/find-tutor"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                Find a tutor <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/student/lessons"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                Schedule <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/student/subscriptions"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                My subscriptions <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/student/report"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                Report a teacher <FiChevronRight className="size-4 text-slate-400" />
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

function SectionHeader({
  title,
  actionLabel,
  href,
}: {
  title: string;
  actionLabel: string;
  href: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-[16px] font-semibold tracking-[-0.3px] text-[#16121A]">{title}</h2>
      <Link
        href={href}
        className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#E91E63] hover:underline"
      >
        {actionLabel} <FiArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}
