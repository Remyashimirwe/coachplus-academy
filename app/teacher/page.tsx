"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  FiArrowRight,
  FiCalendar,
  FiCheckCircle,
  FiClock,
  FiDollarSign,
  FiLoader,
  FiMapPin,
  FiMessageCircle,
  FiSettings,
  FiUsers,
} from "react-icons/fi";
import { formatMoney } from "../components/TutorCard";

type TeacherProfile = {
  name?: string;
  email?: string;
  image?: string | null;
  phone?: string;
  country?: string;
  city?: string;
  village?: string;
  cell?: string;
  subjects?: string;
  studentCount?: number;
};

type Student = {
  id: number;
  user?: { name?: string; email?: string };
  program?: string;
  subjects?: string;
};

type Booking = {
  id: number;
  studentName?: string;
  subject?: string;
  status?: string;
  scheduledAt?: string;
  durationMinutes?: number;
  price?: number;
  currency?: string;
};

type Conversation = {
  id: number;
  peer?: { name?: string; headline?: string; photoUrl?: string | null };
  lastMessage?: { text?: string } | null;
  unreadCount?: number;
};

type WalletInfo = {
  availableBalance?: string;
  pendingBalance?: string;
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

export default function TeacherPage() {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [walletLocked, setWalletLocked] = useState(false);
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
          if (!res.ok) return { __status: res.status, data: fallback };
          return { __status: 200, data: await res.json() };
        } catch {
          return { __status: 0, data: fallback };
        }
      };
      const [profileRes, studentsRes, bookingsRes, convRes, walletRes] = await Promise.all([
        safeJson("/api/teacher/settings", {}),
        safeJson("/api/teacher/students", []),
        safeJson("/api/bookings", []),
        safeJson("/api/conversations", {}),
        safeJson("/api/teacher/wallet", {}),
      ]);
      if (cancelled) return;
      setProfile((profileRes.data as TeacherProfile) || null);
      setStudents(Array.isArray(studentsRes.data) ? (studentsRes.data as Student[]) : []);
      setBookings(Array.isArray(bookingsRes.data) ? (bookingsRes.data as Booking[]) : []);
      const convPayload = convRes.data as { conversations?: Conversation[] };
      setConversations(Array.isArray(convPayload?.conversations) ? convPayload.conversations : []);
      if (walletRes.__status === 200) {
        const walletPayload = walletRes.data as { wallet?: WalletInfo };
        setWallet(walletPayload?.wallet || null);
      } else if (walletRes.__status === 423 || walletRes.__status === 401) {
        setWalletLocked(true);
      }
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
        const time = booking.scheduledAt ? new Date(booking.scheduledAt).getTime() : 0;
        return (status === "pending" || status === "confirmed") && (!time || time >= nowMs);
      })
      .sort((a, b) => new Date(a.scheduledAt || 0).getTime() - new Date(b.scheduledAt || 0).getTime());
  }, [bookings, nowMs]);

  const unread = conversations.reduce((sum, item) => sum + Number(item.unreadCount || 0), 0);
  const firstName = (profile?.name || "Teacher").trim().split(/\s+/)[0] || "Teacher";
  const location = [profile?.city, profile?.country].filter(Boolean).join(", ");
  const availableBalance = Number(wallet?.availableBalance || 0);
  const currency = wallet?.currency || "RWF";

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
            Your teaching dashboard
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
            <span>{profile?.email}</span>
            {location && (
              <span className="inline-flex items-center gap-1">
                <FiMapPin className="size-3.5" /> {location}
              </span>
            )}
          </p>
        </div>
        <Link href="/teacher/settings" className="inline-flex items-center gap-2 rounded-xl border border-[#16121A] px-4 py-2.5 text-sm font-semibold text-[#16121A] hover:bg-[#16121A] hover:text-white">
          <FiSettings className="size-4" /> Edit profile
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-[#fff0f5] text-[#C2185B]"><FiCalendar className="size-5" /></div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{upcoming.length}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Upcoming lessons</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-violet-50 text-violet-600"><FiUsers className="size-5" /></div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{students.length}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Students</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-sky-50 text-sky-600"><FiMessageCircle className="size-5" /></div>
          <p className="mt-3 text-2xl font-extrabold leading-none">{unread}</p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Unread messages</p>
        </div>
        <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
          <div className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><FiDollarSign className="size-5" /></div>
          <p className="mt-3 text-xl font-extrabold leading-none">
            {walletLocked ? "Locked" : formatMoney(availableBalance, currency)}
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-500">Wallet available</p>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)] sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-[#16121A]">Upcoming lessons</h2>
            <Link href="/teacher/lessons" className="inline-flex items-center gap-1 text-xs font-bold text-[#C2185B]">
              Full schedule <FiArrowRight className="size-3.5" />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-200 p-8 text-center">
              <FiCalendar className="mx-auto size-9 text-slate-300" />
              <p className="mt-3 font-bold text-[#16121A]">No upcoming lessons yet</p>
              <p className="mt-1 text-sm text-slate-500">New bookings from students will show up here.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {upcoming.slice(0, 4).map((booking) => (
                <div key={booking.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-[#fbfafc] p-4">
                  <div>
                    <p className="text-sm font-bold text-[#16121A]">
                      {booking.subject || "Lesson"} with {booking.studentName || "Student"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatWhen(booking.scheduledAt)} · {booking.durationMinutes || 50} min
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-[9.9px] font-bold ${booking.status === "confirmed" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                    {booking.status === "confirmed" ? "Confirmed" : "Awaiting payment"}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Link href="/teacher/lessons" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiClock className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Manage schedule</p>
              <p className="mt-1 text-[9.9px] text-slate-500">Complete or cancel lessons</p>
            </Link>
            <Link href="/teacher/messages" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiMessageCircle className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Messages</p>
              <p className="mt-1 text-[9.9px] text-slate-500">Talk to students and parents</p>
            </Link>
            <Link href="/teacher/wallet" className="rounded-2xl border border-slate-100 p-4 transition hover:border-[#FFB3D1] hover:bg-[#fff9fb]">
              <FiDollarSign className="size-5 text-[#C2185B]" />
              <p className="mt-2 text-sm font-bold">Earnings & wallet</p>
              <p className="mt-1 text-[9.9px] text-slate-500">
                {walletLocked ? "Unlock your wallet" : "Withdraw to mobile money"}
              </p>
            </Link>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">My students</h2>
              <Link href="/teacher/students" className="text-xs font-bold text-[#C2185B]">View all</Link>
            </div>
            <div className="mt-3 space-y-2">
              {students.slice(0, 4).map((student) => (
                <Link key={student.id} href="/teacher/students" className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 transition hover:bg-slate-50">
                  <span className="grid size-9 place-items-center rounded-full bg-[#fff0f5] text-sm font-bold text-[#C2185B]">
                    {(student.user?.name || "S").charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{student.user?.name || "Student"}</p>
                    <p className="truncate text-[9.9px] text-slate-500">{student.program || student.subjects || student.user?.email}</p>
                  </div>
                </Link>
              ))}
              {students.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No students assigned yet.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_6px_22px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">Recent messages</h2>
              <Link href="/teacher/messages" className="text-xs font-bold text-[#C2185B]">Inbox</Link>
            </div>
            <div className="mt-3 space-y-2">
              {conversations.slice(0, 3).map((conversation) => (
                <Link key={conversation.id} href="/teacher/messages" className="flex items-center gap-3 rounded-xl border border-slate-100 p-3 hover:bg-slate-50">
                  <span className="grid size-9 place-items-center rounded-full bg-[#f5f3ff] text-sm font-bold text-violet-700">
                    {(conversation.peer?.name || "S").charAt(0)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{conversation.peer?.name || "Student"}</p>
                    <p className="truncate text-[9.9px] text-slate-500">{conversation.lastMessage?.text || "Start a conversation"}</p>
                  </div>
                  {!!conversation.unreadCount && (
                    <span className="grid size-5 place-items-center rounded-full bg-[#E91E63] text-[9px] font-bold text-white">{conversation.unreadCount}</span>
                  )}
                </Link>
              ))}
              {conversations.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  No messages yet.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>

      <div className="rounded-2xl border border-[#FFD1E2] bg-[#FFF5F9] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[#C2185B] shadow-sm">
              <FiCheckCircle className="size-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#16121A]">Keep your teaching profile complete</p>
              <p className="mt-0.5 text-xs text-slate-600">
                A strong bio, YouTube intro and updated availability help students choose you.
              </p>
            </div>
          </div>
          <Link href="/teacher/settings" className="rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white">
            Update teaching profile
          </Link>
        </div>
      </div>
    </div>
  );
}
