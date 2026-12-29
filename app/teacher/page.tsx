"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FiAlertCircle,
  FiArrowRight,
  FiArrowUpRight,
  FiBookOpen,
  FiCalendar,
  FiCheckCircle,
  FiChevronRight,
  FiClock,
  FiDollarSign,
  FiEdit3,
  FiLoader,
  FiMail,
  FiMapPin,
  FiMessageCircle,
  FiPhone,
  FiPlus,
  FiRefreshCw,
  FiSettings,
  FiUsers,
  FiVideo,
  FiXCircle,
} from "react-icons/fi";
import { formatMoney } from "../components/TutorCard";
import { deriveVideoThumbnailUrl } from "../lib/video-thumbnail";

type TeacherSettings = {
  name?: string;
  email?: string;
  image?: string | null;
  phone?: string;
  country?: string;
  city?: string;
  village?: string;
  cell?: string;
  subjects?: string;
  availableDays?: string;
  availableHours?: string;
  studentCount?: number;
};

type TeachingProfile = {
  teacherId?: number;
  headline?: string;
  bio?: string;
  qualifications?: string;
  subjects?: string[];
  specialties?: string[];
  languages?: { name: string; level?: string }[];
  experienceYears?: number;
  experienceLabel?: string;
  pricePerLesson?: number;
  currency?: string;
  lessonDurationMinutes?: number;
  deliveryModes?: string[];
  introVideoUrl?: string;
  introVideoThumbnail?: string;
  profileComplete?: boolean;
};

type Student = {
  id: number;
  program?: string;
  subjects?: string;
  user?: { name?: string; email?: string; image?: string | null };
};

type Booking = {
  id: number;
  studentName?: string;
  studentImage?: string | null;
  subject?: string;
  status?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  price?: number;
  currency?: string;
};

type Conversation = {
  id: number;
  unreadCount?: number;
  peer?: { name?: string; photoUrl?: string | null; headline?: string };
  lastMessage?: { text?: string; author?: string; sentAt?: string } | null;
};

type WalletInfo = {
  availableBalance?: string | number;
  currency?: string;
};

type AvailabilitySlot = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive?: boolean;
};

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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

function initials(name?: string) {
  return (
    (name || "Teacher")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "T"
  );
}

function PersonAvatar({
  name,
  image,
  size = 50,
  square = false,
}: {
  name?: string;
  image?: string | null;
  size?: number;
  square?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const photo = (image || "").trim();
  if (photo && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photo}
        alt={name || "Teacher"}
        style={{ width: size, height: size }}
        onError={() => setBroken(true)}
        className={`${square ? "rounded-[14px]" : "rounded-full"} shrink-0 object-cover ring-2 ring-white shadow-sm`}
      />
    );
  }
  return (
    <span
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-[#E91E63] to-[#8B5CF6] font-semibold text-white shadow-sm ${
        square ? "rounded-[14px]" : "rounded-full"
      }`}
    >
      {initials(name)}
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
  const inner = (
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
        {inner}
      </a>
    );
  }
  return <div className="rounded-xl p-2">{inner}</div>;
}

export default function TeacherPage() {
  const [settings, setSettings] = useState<TeacherSettings | null>(null);
  const [teaching, setTeaching] = useState<TeachingProfile | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [available, setAvailable] = useState<AvailabilitySlot[]>([]);
  const [walletLocked, setWalletLocked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, []);

  const load = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    const safeJson = async (url: string, fallback: unknown) => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) return { status: res.status, data: fallback };
        return { status: 200, data: await res.json() };
      } catch {
        return { status: 0, data: fallback };
      }
    };
    const [profileRes, teachingRes, studentsRes, bookingsRes, convRes, walletRes, availRes] =
      await Promise.all([
        safeJson("/api/teacher/settings", null),
        safeJson("/api/teacher/profile", null),
        safeJson("/api/teacher/students", []),
        safeJson("/api/bookings", { bookings: [] }),
        safeJson("/api/conversations", { conversations: [] }),
        safeJson("/api/teacher/wallet", {}),
        safeJson("/api/teacher/availability", { availabilities: [] }),
      ]);
    const availData = availRes.data as { availabilities?: AvailabilitySlot[] };
    setAvailable(Array.isArray(availData?.availabilities) ? availData.availabilities : []);
    setSettings((profileRes.data as TeacherSettings) || {});
    setTeaching((teachingRes.data as TeachingProfile) || {});
    setStudents(Array.isArray(studentsRes.data) ? (studentsRes.data as Student[]) : []);
    const bookingData = bookingsRes.data as Booking[] | { bookings?: Booking[] };
    setBookings(
      Array.isArray(bookingData)
        ? bookingData
        : Array.isArray(bookingData?.bookings)
          ? bookingData.bookings
          : [],
    );
    const convData = convRes.data as { conversations?: Conversation[] };
    setConversations(Array.isArray(convData?.conversations) ? convData.conversations : []);
    if (walletRes.status === 200) {
      const walletPayload = walletRes.data as { wallet?: WalletInfo };
      setWallet(walletPayload?.wallet || null);
    } else if (
      walletRes.status === 423 ||
      walletRes.status === 403 ||
      walletRes.status === 401
    ) {
      setWalletLocked(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const upcoming = useMemo(() => {
    return bookings
      .filter((booking) => {
        const status = (booking.status || "").toLowerCase();
        if (status !== "pending" && status !== "confirmed") return false;
        const time = booking.scheduledAt ? new Date(booking.scheduledAt).getTime() : 0;
        return !time || time >= nowMs;
      })
      .sort(
        (a, b) =>
          new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime(),
      );
  }, [bookings, nowMs]);

  const unread = conversations.reduce((sum, item) => sum + Number(item.unreadCount || 0), 0);
  const displayName = (settings?.name || "Teacher").trim() || "Teacher";
  const firstName = displayName.split(/\s+/)[0] || "Teacher";
  const location = [settings?.village, settings?.city, settings?.country].filter(Boolean).join(", ");
  const nextLesson = upcoming[0];
  const availableBalance = Number(wallet?.availableBalance || 0);
  const currency = wallet?.currency || teaching?.currency || "RWF";
  const subjects = (teaching?.subjects || []).filter(Boolean);
  const deliveryModes = (teaching?.deliveryModes || []).filter(Boolean);
  const specialties = (teaching?.specialties || []).filter(Boolean);
  const profileComplete =
    teaching?.profileComplete ??
    Boolean(teaching?.bio?.trim() && teaching?.introVideoUrl?.trim());
  const videoThumbnail =
    (teaching?.introVideoThumbnail || "").trim() ||
    deriveVideoThumbnailUrl(teaching?.introVideoUrl) ||
    "";
  const scheduleSummary = [...available]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
    .map(
      (slot) =>
        `${DAY_SHORT[slot.dayOfWeek] ?? "Day"} ${slot.startTime}-${slot.endTime}`,
    )
    .join(", ");

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/teacher/settings" aria-label="Open profile">
            <PersonAvatar name={displayName} image={settings?.image} size={50} square />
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
            href="/teacher/settings"
            className="hidden items-center gap-2 rounded-2xl border border-[#F1E4EA] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#16121A] shadow-sm transition hover:border-[#E91E63]/40 sm:inline-flex"
          >
            <FiEdit3 className="size-4 text-[#E91E63]" /> Edit profile
          </Link>
          <Link
            href="/teacher/messages"
            className="relative grid size-12 place-items-center rounded-2xl border border-[#F1E4EA] bg-white text-[#16121A] shadow-sm transition hover:border-[#E91E63]/40"
            aria-label="Messages"
          >
            <FiMessageCircle className="size-5" />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-[#E91E63] px-1 text-[9px] font-bold text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
        </div>
      </div>

      {!profileComplete && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-amber-600 shadow-sm">
              <FiAlertCircle className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#21121f]">
                Complete your teaching profile
              </p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                Add a bio (20+ characters), a YouTube intro video and a video thumbnail so students can discover and book you.
              </p>
            </div>
          </div>
          <Link
            href="/teacher/settings"
            className="shrink-0 rounded-xl bg-[#16121A] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#2a2430]"
          >
            Complete profile
          </Link>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span className="min-w-0 flex-1">{error}</span>
          <button
            type="button"
            onClick={() => {
              setError("");
              void load();
            }}
            className="inline-flex items-center gap-1.5 font-semibold"
          >
            <FiRefreshCw className="size-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.85fr)]">
        <div className="min-w-0 space-y-4">
          {/* Next lesson card */}
          <section className="rounded-[22px] bg-gradient-to-br from-[#2A1B2D] to-[#8E2357] p-5 text-white shadow-[0_10px_22px_rgba(142,35,87,0.26)]">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-white/80">
                {nextLesson ? "Next lesson" : "Schedule"}
              </span>
              <FiCalendar className="size-5 text-white/70" />
            </div>
            <h2 className="mt-3 text-[20px] font-semibold leading-tight tracking-[-0.4px]">
              {nextLesson ? nextLesson.subject || "Lesson" : "No upcoming lessons"}
            </h2>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-white/75">
              {nextLesson
                ? [
                    nextLesson.studentName ? `with ${nextLesson.studentName}` : "",
                    formatWhen(nextLesson.scheduledAt),
                    `${nextLesson.durationMinutes || 50} min`,
                  ]
                    .filter(Boolean)
                    .join(" • ")
                : "Confirmed and pending lessons will appear here."}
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
                {nextLesson?.price ? (
                  <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-white">
                    {formatMoney(Number(nextLesson.price), nextLesson.currency || currency)}
                  </span>
                ) : null}
              </div>
              <Link
                href="/teacher/lessons"
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-white"
              >
                Open schedule
                <FiArrowRight className="size-4" />
              </Link>
            </div>
          </section>

          {/* Stats */}
          <div className="grid grid-cols-2 gap-3">
            <StatCard
              href="/teacher/students"
              icon={<FiUsers className="size-[18px]" />}
              iconClass="bg-[#FFF0F5] text-[#E91E63]"
              value={students.length}
              label="Students"
            />
            <StatCard
              href="/teacher/lessons"
              icon={<FiCalendar className="size-[18px]" />}
              iconClass="bg-violet-100 text-violet-600"
              value={upcoming.length}
              label="Upcoming lessons"
            />
            <StatCard
              href="/teacher/wallet"
              icon={<FiDollarSign className="size-[18px]" />}
              iconClass="bg-emerald-100 text-emerald-600"
              value={walletLocked ? "Locked" : formatMoney(availableBalance, currency)}
              label="Available earnings"
            />
            <StatCard
              href="/teacher/messages"
              icon={<FiMessageCircle className="size-[18px]" />}
              iconClass="bg-sky-100 text-sky-600"
              value={unread}
              label="Unread messages"
            />
          </div>

          {/* Quick actions */}
          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/teacher/students"
              className="flex items-center gap-3 rounded-[16px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-[#FFF0F5] text-[#E91E63]">
                <FiUsers className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[#21121f]">
                My students
              </span>
              <FiChevronRight className="size-4 text-slate-400" />
            </Link>
            <Link
              href="/teacher/settings"
              className="flex items-center gap-3 rounded-[16px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-sky-50 text-sky-600">
                <FiSettings className="size-4" />
              </span>
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[#21121f]">
                Edit profile
              </span>
              <FiChevronRight className="size-4 text-slate-400" />
            </Link>
          </div>

          {/* Upcoming lessons */}
          {upcoming.length > 0 && (
            <section>
              <SectionHeader title="Upcoming lessons" actionLabel="View schedule" href="/teacher/lessons" />
              <div className="mt-2 space-y-2">
                {upcoming.slice(0, 3).map((lesson) => {
                  const confirmed = (lesson.status || "").toLowerCase() === "confirmed";
                  return (
                    <Link
                      key={lesson.id}
                      href="/teacher/lessons"
                      className="flex items-start gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
                    >
                      <PersonAvatar name={lesson.studentName} image={lesson.studentImage} size={44} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-[#16121A]">
                          {lesson.subject || "Lesson"}
                        </p>
                        <p className="truncate text-[11.5px] text-slate-500">
                          with {lesson.studentName || "Student"}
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
                              {formatMoney(Number(lesson.price), lesson.currency || currency)}
                            </span>
                          )}
                        </div>
                      </div>
                      <FiChevronRight className="mt-2 size-4 shrink-0 text-slate-400" />
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Students */}
          <section>
            <SectionHeader title="Your students" actionLabel="View all" href="/teacher/students" />
            <div className="mt-2 space-y-2">
              {students.slice(0, 3).map((student) => (
                <Link
                  key={student.id}
                  href="/teacher/students"
                  className="flex items-center gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
                >
                  <PersonAvatar
                    name={student.user?.name || "Student"}
                    image={student.user?.image}
                    size={42}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[#16121A]">
                      {student.user?.name || "Student"}
                    </p>
                    <p className="truncate text-[11.5px] text-slate-500">
                      {student.program || student.subjects || student.user?.email || "Student"}
                    </p>
                  </div>
                  <FiChevronRight className="size-4 shrink-0 text-slate-400" />
                </Link>
              ))}
              {students.length === 0 && (
                <Link
                  href="/teacher/students"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-dashed border-[#F1E4EA] bg-white p-4 text-[12.5px] text-slate-500 transition hover:border-[#E91E63]/40"
                >
                  <span>No students assigned yet. New students will appear here.</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#C2185B]">
                    <FiPlus className="size-3.5" /> View students
                  </span>
                </Link>
              )}
            </div>
          </section>

          {/* Recent messages */}
          <section>
            <SectionHeader title="Recent messages" actionLabel="Open inbox" href="/teacher/messages" />
            <div className="mt-2 space-y-2">
              {conversations.slice(0, 2).map((conversation) => (
                <Link
                  key={conversation.id}
                  href={`/teacher/messages?c=${conversation.id}`}
                  className="flex items-center gap-3 rounded-[18px] border border-[#F1E4EA] bg-white p-3.5 transition hover:border-[#E91E63]/40"
                >
                  <PersonAvatar
                    name={conversation.peer?.name || "Student"}
                    image={conversation.peer?.photoUrl}
                    size={40}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-[#16121A]">
                      {conversation.peer?.name || "Student"}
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
                  No messages yet. Student conversations will show up here.
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Right profile column */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24">
          <section className="overflow-hidden rounded-[22px] border border-[#F1E4EA] bg-white shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="bg-gradient-to-r from-[#FFF0F5] to-[#F5F3FF] px-5 pb-5 pt-6 text-center">
              <div className="flex justify-center">
                <PersonAvatar name={displayName} image={settings?.image} size={76} square />
              </div>
              <h2 className="mt-3 truncate text-[18px] font-semibold tracking-[-0.3px] text-[#21121f]">
                {displayName}
              </h2>
              {settings?.email && (
                <p className="mt-0.5 truncate text-[12px] text-slate-500">{settings.email}</p>
              )}
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#C2185B] shadow-sm">
                  <FiBookOpen className="size-3" /> Teacher
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold shadow-sm ${
                    profileComplete
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {profileComplete ? (
                    <FiCheckCircle className="size-3" />
                  ) : (
                    <FiXCircle className="size-3" />
                  )}
                  {profileComplete ? "Profile complete" : "Profile incomplete"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  href="/teacher/settings"
                  className="inline-flex items-center gap-2 rounded-[10px] border border-[#D9D2D8] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#21121f] transition hover:border-[#E91E63]/50 hover:text-[#C2185B]"
                >
                  <FiEdit3 className="size-3.5" /> Edit profile
                </Link>
                {teaching?.teacherId && (
                  <Link
                    href={`/tutors/${teaching.teacherId}`}
                    className="inline-flex items-center gap-2 rounded-[10px] border border-[#D9D2D8] bg-white px-4 py-2 text-[12.5px] font-semibold text-[#21121f] transition hover:border-[#E91E63]/50 hover:text-[#C2185B]"
                  >
                    <FiArrowUpRight className="size-3.5" /> Public profile
                  </Link>
                )}
              </div>
            </div>

            <div className="space-y-0.5 p-3">
              <ProfileRow
                icon={<FiMail className="size-4" />}
                label="Email"
                value={settings?.email || "Not added"}
                href={settings?.email ? `mailto:${settings.email}` : undefined}
              />
              <ProfileRow
                icon={<FiPhone className="size-4" />}
                label="Phone"
                value={settings?.phone?.trim() || "Not added yet"}
                href={settings?.phone ? `tel:${settings.phone}` : undefined}
              />
              <ProfileRow
                icon={<FiMapPin className="size-4" />}
                label="Location"
                value={location || "Not added yet"}
              />
              <ProfileRow
                icon={<FiBookOpen className="size-4" />}
                label="Subjects"
                value={subjects.length ? subjects.join(", ") : settings?.subjects?.trim() || "Not added yet"}
              />
              <ProfileRow
                icon={<FiCheckCircle className="size-4" />}
                label="Headline"
                value={teaching?.headline?.trim() || "Not added yet"}
              />
              <ProfileRow
                icon={<FiClock className="size-4" />}
                label="Experience"
                value={
                  teaching?.experienceLabel?.trim() ||
                  (teaching?.experienceYears ? `${teaching.experienceYears} years` : "Not added yet")
                }
              />
              <ProfileRow
                icon={<FiDollarSign className="size-4" />}
                label="Lesson price"
                value={
                  teaching?.pricePerLesson
                    ? `${formatMoney(teaching.pricePerLesson, teaching.currency || "RWF")} · ${teaching.lessonDurationMinutes || 50} min`
                    : "Not set"
                }
              />
              <ProfileRow
                icon={<FiVideo className="size-4" />}
                label="Teaching mode"
                value={
                  deliveryModes.length
                    ? deliveryModes.join(", ")
                    : "Not chosen yet"
                }
              />
              <ProfileRow
                icon={<FiCalendar className="size-4" />}
                label="Weekly schedule"
                value={scheduleSummary || "No weekly availability yet"}
              />
              <ProfileRow
                icon={<FiUsers className="size-4" />}
                label="Specialties"
                value={specialties.length ? specialties.join(", ") : "Not added yet"}
              />
              <div className="p-2">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F1E4EA] bg-[#FFFBFD] p-2.5">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                      Intro video
                    </p>
                    <p className="mt-0.5 text-[13px] font-medium text-[#21121f]">
                      {teaching?.introVideoUrl ? "Video added" : "Not added yet"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {teaching?.introVideoThumbnail
                        ? "Custom thumbnail uploaded"
                        : videoThumbnail
                          ? "Auto frame from your video"
                          : "Thumbnail will appear here"}
                    </p>
                  </div>
                  {videoThumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={videoThumbnail}
                      alt="Intro video thumbnail"
                      className="h-[52px] w-[92px] shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-[#FFF0F5] text-[#E91E63]">
                      <FiVideo className="size-5" />
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-[#F1E4EA] p-3">
              <Link
                href="/teacher/settings"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#FFF0F5] px-3 py-2.5 text-[12px] font-semibold text-[#C2185B] transition hover:bg-[#FFE0EC]"
              >
                <FiSettings className="size-3.5" /> Settings
              </Link>
              <Link
                href="/teacher/wallet"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#F1E4EA] px-3 py-2.5 text-[12px] font-semibold text-[#21121f] transition hover:bg-[#FFFBFD]"
              >
                <FiDollarSign className="size-3.5" /> Earnings
              </Link>
            </div>
          </section>

          <section className="rounded-[22px] border border-[#F1E4EA] bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#21121f]">
              <FiMapPin className="size-4 text-[#E91E63]" /> Quick links
            </div>
            <div className="mt-3 grid gap-2">
              <Link
                href="/teacher/lessons"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                Schedule <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/teacher/students"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                My students <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/teacher/attendance"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                My attendance <FiChevronRight className="size-4 text-slate-400" />
              </Link>
              <Link
                href="/teacher/wallet"
                className="flex items-center justify-between rounded-xl border border-[#F1E4EA] px-3.5 py-2.5 text-[12.5px] font-medium text-slate-700 transition hover:border-[#E91E63]/40 hover:text-[#C2185B]"
              >
                Wallet & earnings <FiChevronRight className="size-4 text-slate-400" />
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
