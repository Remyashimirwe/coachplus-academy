"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  FiArrowLeft,
  FiBookOpen,
  FiLoader,
  FiMessageCircle,
  FiStar,
  FiVideo,
} from "react-icons/fi";
import {
  CountryFlag,
  TutorAvatar,
  TutorSummary,
  VerifiedBadge,
  formatMoney,
} from "../../components/TutorCard";

type TutorDetail = TutorSummary & {
  bio?: string;
  qualifications?: string;
  subjects?: { name: string; description?: string }[];
  education?: { period?: string; institution?: string; qualification?: string; verified?: boolean }[];
  reviews?: { author?: string; countryFlag?: string; rating?: number; dateLabel?: string; comment?: string }[];
  availableDays?: string[];
  availableSlots?: string[];
  availability?: { dayOfWeek: number; startTime: string; endTime: string }[];
  blockedDates?: string[];
};

function youtubeId(url?: string | null) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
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
  const subjects = tutor.subjects?.map((item) => item.name).filter(Boolean) || [];
  const reviews = tutor.reviews || [];

  return (
    <main className={embedded ? "pb-10" : "min-h-screen bg-[#f8f7fb] pb-16 pt-[72px]"}>
      <div className={embedded ? "" : "mx-auto max-w-[1120px] px-4 py-8 sm:px-6 lg:px-8"}>
        <Link href={backHref} className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-[#16121A]">
          <FiArrowLeft className="size-4" /> Back to tutors
        </Link>

        <section className="mt-5 grid gap-6 rounded-[28px] border border-slate-200 bg-white p-5 shadow-[0_10px_40px_rgba(15,23,42,0.06)] sm:p-7 lg:grid-cols-[1fr_320px]">
          <div>
            <div className="flex flex-wrap items-start gap-5">
              <div className="relative shrink-0 rounded-[18px] border-[3px] border-white bg-white shadow-[0_4px_16px_rgba(15,23,42,0.12)]">
                <TutorAvatar
                  tutor={tutor}
                  className="size-[156px] rounded-[14px] sm:size-[184px]"
                  textClassName="text-5xl"
                />
                <span className="absolute -bottom-1.5 -right-1.5 size-[18px] rounded-[3px] border-[2.5px] border-white bg-[#12B886]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[26px] font-[600] tracking-[-0.4px] text-[#16121A] sm:text-[32px]">
                    {tutor.name}
                  </h1>
                  <VerifiedBadge className="size-[21px] sm:size-[23px]" />
                  {(tutor.countryFlag || tutor.country) && (
                    <CountryFlag
                      country={tutor.country}
                      countryFlag={tutor.countryFlag}
                      className="h-[20px] w-[29px]"
                    />
                  )}
                </div>
                <p className="mt-1.5 text-[14px] font-[500] text-slate-600">
                  {tutor.headline || tutor.primarySubject || "Verified CoachPlus tutor"}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-600">
                  <span className="inline-flex items-center gap-1 font-bold text-[#16121A]">
                    <FiStar className="size-4 fill-[#f5a623] text-[#f5a623]" />
                    {tutor.rating || 0} ({tutor.reviewCount || 0} reviews)
                  </span>
                  <span>{tutor.studentCount || 0} students</span>
                  <span>{tutor.lessonCount || 0} lessons</span>
                  <span>{tutor.experienceLabel || `${tutor.experienceYears || 1}+ years experience`}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {(tutor.deliveryModes || ["Online"]).map((mode) => (
                    <span key={mode} className="rounded-full bg-[#fff0f5] px-3 py-1 text-xs font-semibold text-[#C2185B]">
                      {mode}
                    </span>
                  ))}
                  {(tutor.availableDays || []).slice(0, 5).map((day) => (
                    <span key={day} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600">
                      {day}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 rounded-2xl bg-[#fff9fb] p-5">
              <h2 className="text-base font-bold text-[#16121A]">About me</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {tutor.bio || "This tutor has not added a bio yet."}
              </p>
            </div>

            {subjects.length > 0 && (
              <div className="mt-6">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#16121A]">
                  <FiBookOpen className="size-4" /> Subjects & specialties
                </h2>
                <div className="mt-3 flex flex-wrap gap-2">
                  {subjects.map((subject) => (
                    <span key={subject} className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-700">
                      {subject}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(tutor.education || []).length > 0 && (
              <div className="mt-6">
                <h2 className="text-base font-bold text-[#16121A]">Education & qualifications</h2>
                <div className="mt-3 space-y-2">
                  {(tutor.education || []).map((item, index) => (
                    <div key={index} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
                      <strong>{item.qualification || "Qualification"}</strong>
                      {item.institution ? ` — ${item.institution}` : ""}
                      {item.period ? ` · ${item.period}` : ""}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6">
              <h2 className="text-base font-bold text-[#16121A]">Student reviews ({reviews.length})</h2>
              {reviews.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500">No reviews yet. Be the first to book a lesson.</p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {reviews.slice(0, 6).map((review, index) => (
                    <div key={index} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-[#16121A]">{review.author || "Student"}</p>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#16121A]">
                          <FiStar className="size-3 fill-[#f5a623] text-[#f5a623]" />
                          {review.rating || 5}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">{review.comment || ""}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="relative aspect-video bg-slate-100">
                {video ? (
                  <iframe
                    title={`${tutor.name} intro video`}
                    src={`https://www.youtube.com/embed/${video}`}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#fff0f5] to-[#f5f3ff] text-sm text-slate-500">
                    <FiVideo className="mr-2 size-5" /> Intro video not added
                  </div>
                )}
              </div>
              <div className="p-5">
                <p className="text-xs font-medium text-slate-500">Trial lesson from</p>
                <p className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-[#16121A]">
                  {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {tutor.lessonDurationMinutes || 50}-minute one-on-one lesson
                </p>
                <Link
                  href={`/checkout?teacherId=${encodeURIComponent(tutor.id)}`}
                  className="brand-gradient mt-4 flex h-12 w-full items-center justify-center rounded-xl border border-white/30 px-4 text-[15px] font-[500] text-white shadow-md shadow-[#E91E63]/20 transition hover:brightness-110"
                >
                  Book trial lesson
                </Link>
                <button
                  type="button"
                  onClick={startMessage}
                  disabled={messaging || !tutor.userId}
                  className="mt-2.5 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-[15px] font-[500] text-[#21121f] transition hover:border-[#21121f] disabled:opacity-60"
                >
                  <FiMessageCircle className="size-4" />
                  {messaging ? "Opening chat..." : "Send message"}
                </button>
              </div>
            </div>
            {tutor.qualifications && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h3 className="text-sm font-bold text-[#16121A]">Qualifications</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {tutor.qualifications}
                </p>
              </div>
            )}
          </aside>
        </section>
      </div>
    </main>
  );
}
