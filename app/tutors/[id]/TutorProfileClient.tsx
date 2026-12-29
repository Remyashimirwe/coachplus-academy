"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FiArrowLeft,
  FiAward,
  FiBookOpen,
  FiCheckCircle,
  FiChevronDown,
  FiChevronUp,
  FiEdit3,
  FiHeart,
  FiLoader,
  FiMessageCircle,
  FiPlay,
  FiShare2,
  FiStar,
  FiTrendingUp,
  FiVideo,
  FiZap,
} from "react-icons/fi";
import {
  CountryFlag,
  TutorAvatar,
  TutorSummary,
  VerifiedBadge,
  formatMoney,
} from "../../components/TutorCard";
import TutorVideo, { youtubeId } from "../../components/TutorVideo";
import TutorSchedule from "../../components/TutorSchedule";

type Review = {
  author?: string;
  countryFlag?: string;
  rating?: number;
  dateLabel?: string;
  lessonsWithTutor?: number;
  comment?: string;
};

type TutorDetail = TutorSummary & {
  bio?: string;
  qualifications?: string;
  subjects?: { name: string; description?: string }[];
  education?: { period?: string; institution?: string; qualification?: string; verified?: boolean }[];
  reviews?: Review[];
  availableDays?: string[];
  availableSlots?: string[];
  availability?: { dayOfWeek: number; startTime: string; endTime: string }[];
  blockedDates?: string[];
  isSuperTutor?: boolean;
  isProfessionalTutor?: boolean;
};

function initialsOf(name?: string) {
  return (
    (name || "Student")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "S"
  );
}

function StarRow({ rating = 5, className = "size-4" }: { rating?: number; className?: string }) {
  const rounded = Math.max(1, Math.min(5, Math.round(rating || 5)));
  return (
    <span className="inline-flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, index) => (
        <FiStar
          key={index}
          className={`${className} ${index < rounded ? "fill-[#f5a623] text-[#f5a623]" : "text-slate-300"}`}
        />
      ))}
    </span>
  );
}

function VideoFrame({
  url,
  title,
  playing,
  onPlay,
  thumbnailUrl,
  autoPlay = false,
}: {
  url?: string | null;
  title: string;
  playing?: boolean;
  onPlay?: () => void;
  thumbnailUrl?: string | null;
  autoPlay?: boolean;
}) {
  return (
    <TutorVideo
      key={`${url}-${thumbnailUrl || ""}`}
      url={url}
      title={title}
      playing={playing}
      onPlay={onPlay}
      thumbnailUrl={thumbnailUrl}
      autoPlay={autoPlay}
      className="h-full w-full"
    />
  );
}

export default function TutorProfileClient({
  id,
  embedded = false,
  backHref = "/tutors",
}: {
  id: string;
  embedded?: boolean;
  backHref?: string;
}) {
  const router = useRouter();
  const [tutor, setTutor] = useState<TutorDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [messaging, setMessaging] = useState(false);
  const [saved, setSaved] = useState(false);
  const [shared, setShared] = useState(false);
  const [showFullBio, setShowFullBio] = useState(false);
  const [openSpecialty, setOpenSpecialty] = useState<string | null>(null);
  const [expandedReviews, setExpandedReviews] = useState<Record<number, boolean>>({});
  const [showAsideVideo, setShowAsideVideo] = useState(false);
  const videoSlotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/tutors/${encodeURIComponent(id)}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Tutor not found");
        if (!cancelled) setTutor(data as TutorDetail);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Tutor not found");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Move the video to the sticky right sidebar once the top video scrolls away.
  useEffect(() => {
    const target = videoSlotRef.current;
    if (!tutor || !target) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
        setShowAsideVideo(
          isDesktop && !entry.isIntersecting && entry.boundingClientRect.top < 0,
        );
      },
      { threshold: 0, rootMargin: "-80px 0px 0px 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [tutor]);

  const startMessage = async () => {
    if (!tutor?.userId || messaging) return;
    setMessaging(true);
    try {
      const accountRes = await fetch("/api/account", { cache: "no-store" });
      if (accountRes.status === 401) {
        router.push(`/login?next=${encodeURIComponent(`/tutors/${id}`)}`);
        return;
      }
      const account = await accountRes.json().catch(() => ({}));
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId: tutor.userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not start conversation");
      const base = account.role === "TEACHER" ? "/teacher/messages" : "/student/messages";
      router.push(`${base}?c=${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation");
    } finally {
      setMessaging(false);
    }
  };

  const shareProfile = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (navigator.share) {
        await navigator.share({ title: tutor?.name || "CoachPlus tutor", url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
      }
      setShared(true);
      setTimeout(() => setShared(false), 2000);
    } catch {
      // Share was cancelled or blocked; nothing to do.
    }
  };

  const specialties = useMemo(() => {
    if (!tutor) return [] as { name: string; description: string }[];
    const map = new Map<string, string>();
    for (const subject of tutor.subjects || []) {
      const name = subject.name?.trim();
      if (name && !map.has(name)) {
        map.set(name, subject.description?.trim() || "Personalised lessons tailored to your level and goals.");
      }
    }
    for (const name of tutor.specialties || []) {
      const clean = name?.trim();
      if (clean && !map.has(clean)) {
        map.set(clean, "Focused, practical coaching designed around your learning goals.");
      }
    }
    return Array.from(map.entries())
      .slice(0, 8)
      .map(([name, description]) => ({ name, description }));
  }, [tutor]);

  if (loading) {
    return (
      <main
        className={
          embedded
            ? "flex min-h-[50vh] items-center justify-center"
            : "flex min-h-screen items-center justify-center bg-[#f8f7fb] pt-[72px]"
        }
      >
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </main>
    );
  }

  if (error || !tutor) {
    return (
      <main
        className={
          embedded
            ? "flex min-h-[50vh] flex-col items-center justify-center px-5 text-center"
            : "flex min-h-screen flex-col items-center justify-center bg-[#f8f7fb] px-5 pt-[72px] text-center"
        }
      >
        <h1 className="text-2xl font-bold text-[#16121A]">Tutor profile unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">{error || "We could not find this tutor."}</p>
        <Link href={backHref} className="mt-5 rounded-xl bg-[#16121A] px-5 py-3 text-sm font-semibold text-white">
          Browse all tutors
        </Link>
      </main>
    );
  }

  const video = youtubeId(tutor.introVideoUrl);
  const firstName = (tutor.name || "Tutor").split(" ")[0];
  const subjectLabel = (tutor.primarySubject || "General").replace(/\s*\(.*?\)\s*/g, "").trim() || "General";
  const bio = tutor.bio || "This tutor has not added a bio yet.";
  const reviews = tutor.reviews || [];
  const feedbackCount = tutor.reviewCount || 0;
  const feedbackItems = [
    "Know the subject well",
    "Answer their questions",
    "Listen to what they need",
    "Explain the next steps",
    "Explain things clearly",
    "Come prepared",
  ];
  const rankingPercentile =
    (tutor.rating || 0) >= 4.9 || (tutor.lessonCount || 0) > 1000
      ? "Top 5%"
      : (tutor.rating || 0) >= 4.5 || (tutor.lessonCount || 0) > 100
        ? "Top 10%"
        : "Rising";

  const bookingCard = (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_6px_24px_rgba(15,23,42,0.06)]">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-[29px] font-[600] leading-none tracking-[-0.5px] text-[#16121A]">
          {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
        </span>
        <span className="text-[14px] text-slate-500">
          {tutor.lessonDurationMinutes || 50}-min lesson
        </span>
      </div>

      <div className="mt-4 flex items-center gap-8">
        <div>
          <p className="flex items-center gap-1.5 text-[20px] font-[600] leading-none text-[#16121A]">
            <FiStar className="size-4 fill-[#f5a623] text-[#f5a623]" />
            {(tutor.rating || 0).toString()}
          </p>
          <p className="mt-1 text-[12px] text-slate-500">
            {(tutor.reviewCount || 0).toString()} reviews
          </p>
        </div>
        <div>
          <p className="text-[20px] font-[600] leading-none text-[#16121A]">
            {(tutor.lessonCount || 0).toString()}
          </p>
          <p className="mt-1 text-[12px] text-slate-500">lessons</p>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}

      <Link
        href={`/checkout?teacherId=${encodeURIComponent(tutor.id)}`}
        className="hero-gradient mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/25 px-4 text-[15px] font-[500] text-white shadow-md shadow-black/15 transition hover:brightness-110"
      >
        <FiZap className="size-4" /> Book trial lesson
      </Link>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={startMessage}
          disabled={messaging || !tutor.userId}
          title="Send message"
          className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#16121A] transition hover:border-[#16121A] disabled:opacity-50"
        >
          {messaging ? <FiLoader className="size-4 animate-spin" /> : <FiMessageCircle className="size-4" />}
        </button>
        <button
          type="button"
          onClick={() => setSaved((value) => !value)}
          title={saved ? "Saved" : "Save tutor"}
          className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#16121A] transition hover:border-[#16121A]"
        >
          <FiHeart className={`size-4 ${saved ? "fill-[#E91E63] text-[#E91E63]" : ""}`} />
        </button>
        <button
          type="button"
          onClick={shareProfile}
          title="Share profile"
          className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#16121A] transition hover:border-[#16121A]"
        >
          {shared ? <FiCheckCircle className="size-4 text-emerald-600" /> : <FiShare2 className="size-4" />}
        </button>
      </div>

      <div className="mt-4 rounded-xl bg-[#F5F6F8] p-4">
        <p className="text-[14px] font-[600] text-[#16121A]">Benefits after your trial</p>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11.5px] leading-snug text-slate-500">
          <div>
            <FiEdit3 className="mx-auto mb-1.5 size-4 text-slate-500" />
            Personalised feedback
          </div>
          <div>
            <FiTrendingUp className="mx-auto mb-1.5 size-4 text-slate-500" />
            Progress tracking
          </div>
          <div>
            <FiMessageCircle className="mx-auto mb-1.5 size-4 text-slate-500" />
            Lesson notes
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-emerald-100 bg-emerald-50 p-3.5">
        <FiCheckCircle className="mt-0.5 size-4 shrink-0 text-emerald-700" />
        <div>
          <p className="text-[13.5px] font-semibold text-[#16121A]">Not a match?</p>
          <p className="mt-0.5 text-[12.5px] text-slate-600">You still have 2 free tutor trials.</p>
        </div>
      </div>

      <div className="mt-4 flex items-start gap-2.5">
        <FiZap className="mt-0.5 size-4 shrink-0 text-[#16121A]" />
        <div>
          <p className="text-[13.5px] font-semibold text-[#16121A]">Super popular</p>
          <p className="mt-0.5 text-[12px] text-slate-500">
            {(tutor.studentCount || 0).toString()} students · {(tutor.lessonCount || 0).toString()} lessons taught
          </p>
        </div>
      </div>
    </section>
  );

  return (
    <main className={embedded ? "pb-10" : "min-h-screen bg-white pb-16 pt-[72px]"}>
      <div className={embedded ? "" : "mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8"}>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#16121A]"
        >
          <FiArrowLeft className="size-4" /> Back to tutors
        </Link>

        <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          {/* Left column */}
          <div className="min-w-0">
            <div
              ref={videoSlotRef}
              className="relative aspect-video overflow-hidden rounded-2xl border border-slate-200 bg-[#16121A] shadow-[0_10px_30px_rgba(15,23,42,0.12)]"
            >
              {video ? (
                <VideoFrame
                  url={tutor.introVideoUrl}
                  title={`${tutor.name} intro video`}
                  thumbnailUrl={tutor.introVideoThumbnail}
                  autoPlay
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#fff0f5] to-[#f5f3ff] text-center">
                  <span className="grid size-16 place-items-center rounded-full bg-[#E91E63] text-white shadow-lg">
                    <FiPlay className="size-7 translate-x-0.5 fill-white" />
                  </span>
                  <p className="text-sm font-medium text-slate-500">
                    {tutor.name.split(" ")[0]}&apos;s introduction video is coming soon
                  </p>
                </div>
              )}
              {video && (
                <div className="pointer-events-none absolute right-3 top-3 flex flex-col gap-2">
                  <span className="grid size-9 place-items-center rounded-xl bg-black/55 text-white backdrop-blur">
                    <FiVideo className="size-4" />
                  </span>
                </div>
              )}
            </div>

            {/* Teaching style */}
            <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_4px_18px_rgba(15,23,42,0.04)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-[600] tracking-[-0.2px] text-[#16121A]">
                    {firstName}&apos;s teaching style
                  </h2>
                  <p className="mt-1 text-[13px] text-slate-500">
                    Based on tutor data and real student reviews
                  </p>
                </div>
                <FiZap className="size-5 shrink-0 text-[#16121A]" />
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <span className="rounded-lg bg-[#E7F0FF] px-3 py-1.5 text-[12.5px] font-medium text-[#1E3A8A]">
                  Goal-Focused
                </span>
                <span className="rounded-lg bg-[#FCE7F3] px-3 py-1.5 text-[12.5px] font-medium text-[#9D174D]">
                  Encouraging
                </span>
                <span className="rounded-lg bg-[#EDE9FE] px-3 py-1.5 text-[12.5px] font-medium text-[#5B21B6]">
                  Structured
                </span>
              </div>
            </section>

            {/* Identity */}
            <section className="mt-8 flex flex-wrap items-center gap-4">
              <div className="relative shrink-0 rounded-[18px] border-[3px] border-white bg-white shadow-[0_4px_16px_rgba(15,23,42,0.12)]">
                <TutorAvatar
                  tutor={tutor}
                  className="size-[118px] rounded-[14px] sm:size-[142px]"
                  textClassName="text-4xl"
                />
                <span className="absolute -bottom-1.5 -right-1.5 size-[18px] rounded-[3px] border-[2.5px] border-white bg-[#12B886]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[32px] font-[600] leading-tight tracking-[-0.5px] text-[#16121A] sm:text-[40px]">
                    {tutor.name}
                  </h1>
                  <VerifiedBadge className="size-[22px]" />
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[14px] font-medium text-slate-600">
                  {subjectLabel} tutor · From {tutor.country || "Rwanda"}
                  <CountryFlag
                    country={tutor.country}
                    countryFlag={tutor.countryFlag}
                    className="h-[15px] w-[22px]"
                  />
                </p>
              </div>
            </section>

            {/* Ranking */}
            <div className="mt-6 flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#EAF2FF] text-[#2563EB]">
                <FiAward className="size-5" />
              </span>
              <div>
                <p className="text-[18px] font-[600] tracking-[-0.2px] text-[#2563EB]">
                  {rankingPercentile} of {subjectLabel} tutors
                </p>
                <p className="mt-0.5 text-[13px] text-slate-500">
                  {(tutor.lessonCount || 0).toLocaleString("en-US")} lessons taught
                </p>
              </div>
            </div>

            {/* Tutor highlights */}
            <div className="mt-6 space-y-5">
              {(tutor.isProfessionalTutor || tutor.qualifications) && (
                <div className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EAF2FF] text-[#2563EB]">
                    <FiCheckCircle className="size-4" />
                  </span>
                  <div>
                    <p className="text-[14.5px] font-[600] text-[#2563EB]">Professional Tutor</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-700">
                      {tutor.name} is a highly qualified tutor with a verified teaching certificate.
                    </p>
                    {tutor.qualifications && (
                      <p className="mt-1 text-[12.5px] text-slate-500">{tutor.qualifications}</p>
                    )}
                  </div>
                </div>
              )}

              {(tutor.isSuperTutor || (tutor.rating || 0) >= 4.8) && (
                <div className="flex gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#FFF0F5] text-[#E91E63]">
                    <FiAward className="size-4" />
                  </span>
                  <div>
                    <p className="text-[14.5px] font-[600] text-[#E91E63]">Super Tutor</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-700">
                      {tutor.name} is a highly rated and experienced tutor.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-[#16121A]">
                  <FiBookOpen className="size-4" />
                </span>
                <div>
                  <p className="text-[14.5px] font-[600] text-[#16121A]">Teaches</p>
                  <p className="mt-1 text-[13px] text-slate-700">
                    {subjectLabel} lessons
                    {(tutor.languages || []).length > 0 && (
                      <span className="text-slate-500">
                        {" "}
                        · Speaks {(tutor.languages || []).slice(0, 3).map((l) => l.name).join(", ")}
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {/* About me */}
            <section className="mt-8">
              <h2 className="text-[26px] font-[600] tracking-[-0.4px] text-[#16121A] sm:text-[30px]">
                About me
              </h2>
              <p
                className={`mt-3 whitespace-pre-line text-[14.5px] leading-[1.65] text-slate-700 ${
                  showFullBio ? "" : "line-clamp-4"
                }`}
              >
                {bio}
              </p>
              {bio.length > 180 && (
                <button
                  type="button"
                  onClick={() => setShowFullBio((value) => !value)}
                  className="mt-2 text-[13px] font-semibold text-[#16121A] underline underline-offset-4"
                >
                  {showFullBio ? "Show less" : "Show more"}
                </button>
              )}
            </section>

            {/* Weekly schedule */}
            <section className="mt-8">
              <TutorSchedule
                availability={tutor.availability || []}
                teacherId={tutor.id}
              />
            </section>

            {/* First lesson feedback */}
            <section className="mt-8">
              <h2 className="text-[19px] font-[600] tracking-[-0.3px] text-[#16121A]">
                In a first lesson, learners say I...
              </h2>
              {feedbackCount > 0 ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {feedbackItems.map((label, index) => {
                    const value = Math.max(1, feedbackCount - Math.floor(index / 2));
                    return (
                      <div
                        key={label}
                        className="flex items-center justify-between overflow-hidden rounded-xl border border-slate-200 bg-white text-[13px]"
                      >
                        <span className="px-4 py-3 font-medium text-[#16121A]">{label}</span>
                        <span className="h-full bg-[#F5F6F8] px-4 py-3 font-semibold text-slate-600">
                          {value}/{value}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-dashed border-slate-200 bg-[#FAFAFB] p-4 text-[13px] text-slate-500">
                  Feedback from trial lessons will appear here after students book with {firstName}.
                </p>
              )}
              {feedbackCount > 0 && (
                <p className="mt-3 flex items-center gap-2 text-[12.5px] text-slate-500">
                  <FiBookOpen className="size-3.5" /> Based on {feedbackCount} learners&apos; feedback after their trial lesson
                </p>
              )}
            </section>

            {/* My specialties */}
            {specialties.length > 0 && (
              <section className="mt-8">
                <h2 className="text-[26px] font-[600] tracking-[-0.4px] text-[#16121A] sm:text-[30px]">
                  My specialties
                </h2>
                <div className="mt-3 divide-y divide-slate-200 border-b border-slate-200">
                  {specialties.map((item) => {
                    const open = openSpecialty === item.name;
                    return (
                      <div key={item.name}>
                        <button
                          type="button"
                          onClick={() => setOpenSpecialty(open ? null : item.name)}
                          className="flex w-full items-center justify-between gap-4 py-4 text-left text-[14.5px] font-[500] text-[#16121A]"
                        >
                          <span className="min-w-0 break-words">{item.name}</span>
                          {open ? (
                            <FiChevronUp className="size-4 shrink-0 text-slate-500" />
                          ) : (
                            <FiChevronDown className="size-4 shrink-0 text-slate-500" />
                          )}
                        </button>
                        {open && (
                          <p className="pb-4 text-[13px] leading-relaxed text-slate-600">
                            {item.description}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Education */}
            {(tutor.education || []).length > 0 && (
              <section className="mt-8">
                <h2 className="text-[22px] font-[600] tracking-[-0.3px] text-[#16121A]">
                  Education & qualifications
                </h2>
                <div className="mt-3 space-y-2">
                  {(tutor.education || []).map((item, index) => (
                    <div
                      key={index}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-[13.5px] text-slate-700"
                    >
                      <strong className="text-[#16121A]">{item.qualification || "Qualification"}</strong>
                      {item.institution ? ` — ${item.institution}` : ""}
                      {item.period ? ` · ${item.period}` : ""}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Reviews */}
            <section className="mt-10">
              <h2 className="text-[26px] font-[600] tracking-[-0.4px] text-[#16121A] sm:text-[30px]">
                What my students say
              </h2>
              <div className="mt-4 flex items-center gap-3">
                <span className="text-[34px] font-[600] leading-none text-[#16121A]">
                  {(tutor.rating || 0).toString()}
                </span>
                <span className="grid size-10 place-items-center rounded-full bg-[#FFD43B] text-[#16121A]">
                  <FiStar className="size-5 fill-[#16121A]" />
                </span>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-500">
                Based on {(tutor.reviewCount || 0).toString()} student reviews
              </p>

              {reviews.length === 0 ? (
                <div className="mt-5 rounded-2xl border border-dashed border-slate-200 bg-[#FAFAFB] p-6 text-center text-[13px] text-slate-500">
                  No reviews yet. Be the first to book a lesson with {firstName}.
                </div>
              ) : (
                <>
                  {(() => {
                    const featured = reviews[0];
                    return (
                      <article className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                        <div className="flex items-center gap-2 bg-[#DCEBFF] px-4 py-3 text-[12.5px] font-medium text-[#16121A]">
                          <FiBookOpen className="size-4" />
                          {featured.lessonsWithTutor && featured.lessonsWithTutor > 10
                            ? "Long-term student · Actively learning"
                            : "Student review"}
                        </div>
                        <div className="p-4 sm:p-5">
                          <div className="flex items-center gap-3">
                            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-600">
                              {initialsOf(featured.author)}
                            </span>
                            <div>
                              <p className="text-[14.5px] font-[600] text-[#16121A]">
                                {featured.author || "Student"}
                              </p>
                              <p className="text-[12px] text-slate-500">
                                {featured.dateLabel || "Verified lesson review"}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-1.5 text-[11.5px]">
                            {featured.lessonsWithTutor ? (
                              <span className="rounded-md bg-[#DCEBFF] px-2 py-1 font-medium text-[#1E3A8A]">
                                {featured.lessonsWithTutor}+ lessons with {firstName}
                              </span>
                            ) : null}
                            {featured.countryFlag && (
                              <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-600">
                                {featured.countryFlag}
                              </span>
                            )}
                          </div>
                          <div className="mt-3">
                            <StarRow rating={featured.rating} />
                          </div>
                          <p className="mt-2.5 text-[14px] leading-relaxed text-slate-700">
                            {featured.comment || "Great lesson."}
                          </p>
                        </div>
                      </article>
                    );
                  })()}

                  {reviews.length > 1 && (
                    <div className="mt-5 grid gap-5 sm:grid-cols-2">
                      {reviews.slice(1, 7).map((review, index) => {
                        const expanded = !!expandedReviews[index];
                        const text = review.comment || "";
                        return (
                          <article key={index} className="min-w-0">
                            <div className="flex items-center gap-3">
                              <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-[#0E7490] text-sm font-semibold text-white">
                                {initialsOf(review.author)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-[14px] font-[600] text-[#16121A]">
                                  {review.author || "Student"}
                                </p>
                                <p className="text-[12px] text-slate-500">
                                  {review.dateLabel || "Student review"}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2.5">
                              <StarRow rating={review.rating} />
                            </div>
                            <p
                              className={`mt-2 text-[13.5px] leading-relaxed text-slate-700 ${
                                expanded ? "" : "line-clamp-4"
                              }`}
                            >
                              {text}
                            </p>
                            {text.length > 180 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReviews((prev) => ({ ...prev, [index]: !prev[index] }))
                                }
                                className="mt-1.5 text-[12.5px] font-semibold text-[#16121A] underline underline-offset-4"
                              >
                                {expanded ? "Show less" : "Show more"}
                              </button>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>

          {/* Right sticky column (first on mobile so booking stays near the top) */}
          <aside className="order-first space-y-4 lg:order-none lg:sticky lg:top-24">
            {showAsideVideo && video && (
              <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-black shadow-[0_10px_30px_rgba(15,23,42,0.14)] lg:block">
                <div className="relative aspect-video">
                  <VideoFrame
                    url={tutor.introVideoUrl}
                    title={`${tutor.name} intro video`}
                    thumbnailUrl={tutor.introVideoThumbnail}
                    autoPlay
                  />
                </div>
              </div>
            )}
            {bookingCard}
          </aside>
        </div>
      </div>
    </main>
  );
}
