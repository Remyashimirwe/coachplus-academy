"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  FiArrowRight,
  FiCalendar,
  FiCheckCircle,
  FiCreditCard,
  FiSearch,
  FiShield,
  FiTrendingUp,
  FiVideo,
} from "react-icons/fi";
import TutorCard, { TutorAvatar, TutorSummary } from "./TutorCard";
import TutorVideo from "./TutorVideo";
import { useSiteLocale } from "../lib/site-i18n";

type Program = {
  id: number;
  title: string;
  titleFr?: string | null;
  level: string;
  text: string;
  image: string | null;
};

function youtubeId(url?: string | null) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

function FeaturedTutors() {
  const router = useRouter();
  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [messagingId, setMessagingId] = useState("");
  const [previewOffset, setPreviewOffset] = useState(0);
  const tutorsListRef = useRef<HTMLDivElement>(null);

  const messageTutor = async (tutor: TutorSummary) => {
    if (!tutor.userId || messagingId) return;
    setMessagingId(tutor.id);
    try {
      const accountRes = await fetch("/api/account", { cache: "no-store" });
      if (accountRes.status === 401) {
        router.push(`/login?next=${encodeURIComponent("/tutors")}`);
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
      window.alert(err instanceof Error ? err.message : "Could not start conversation");
    } finally {
      setMessagingId("");
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/tutors?limit=4", { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (!cancelled) {
          const list = Array.isArray(data.tutors) ? (data.tutors as TutorSummary[]) : [];
          setTutors(list);
          setSelectedId(list[0]?.id || "");
        }
      } catch {
        if (!cancelled) setTutors([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedTutor =
    tutors.find((tutor) => tutor.id === selectedId) || tutors[0] || null;

  useEffect(() => {
    const updateOffset = () => {
      const list = tutorsListRef.current;
      if (!list || !selectedTutor) {
        setPreviewOffset(0);
        return;
      }
      const first = list.querySelector<HTMLElement>("[data-tutor-id]");
      const active = list.querySelector<HTMLElement>(
        `[data-tutor-id="${CSS.escape(String(selectedTutor.id))}"]`,
      );
      if (!first || !active) {
        setPreviewOffset(0);
        return;
      }
      setPreviewOffset(
        Math.max(0, active.getBoundingClientRect().top - first.getBoundingClientRect().top),
      );
    };
    updateOffset();
    const observer = new ResizeObserver(updateOffset);
    if (tutorsListRef.current) observer.observe(tutorsListRef.current);
    window.addEventListener("resize", updateOffset);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateOffset);
    };
  }, [selectedTutor, tutors, loading]);

  return (
    <section className="bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-6 lg:px-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">
              Meet your next tutor
            </p>
            <h2 className="mt-2 text-[27px] font-extrabold tracking-[-0.045em] text-[#16121A] sm:text-[34.2px]">
              Find a tutor who gets you
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
              Verified local and online tutors for school subjects, languages, exam prep and practical skills.
            </p>
          </div>
          <Link
            href="/tutors"
            className="inline-flex items-center gap-2 rounded-xl border border-[#21121f] px-5 py-3 text-sm font-semibold text-[#21121f] transition hover:bg-[#21121f] hover:text-white"
          >
            Browse all tutors <FiArrowRight className="size-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-4">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-[220px] animate-pulse rounded-2xl border border-slate-200 bg-slate-50" />
              ))}
            </div>
            <div className="hidden h-[380px] animate-pulse rounded-2xl border border-slate-200 bg-slate-50 lg:block" />
          </div>
        ) : tutors.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-[#fff9fb] p-10 text-center">
            <h3 className="text-lg font-bold text-[#16121A]">New verified tutors are joining soon</h3>
            <p className="mt-2 text-sm text-slate-600">
              Tell us what you want to learn and our team will match you with the right teacher.
            </p>
            <Link
              href="/programs"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#E91E63] px-5 py-3 text-sm font-semibold text-white"
            >
              Browse programs <FiArrowRight className="size-4" />
            </Link>
          </div>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div ref={tutorsListRef} className="space-y-4">
              {tutors.map((tutor) => (
                <TutorCard
                  key={tutor.id}
                  tutor={tutor}
                  selected={tutor.id === selectedTutor?.id}
                  onSelect={(item) => setSelectedId(item.id)}
                  onMessage={messageTutor}
                  messaging={messagingId === tutor.id}
                />
              ))}
            </div>

            <div className="hidden self-stretch lg:block">
              {selectedTutor && (
                <aside
                  className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-[0_10px_35px_rgba(15,23,42,0.07)] transition-[margin-top] duration-300 ease-out"
                  style={{ marginTop: previewOffset }}
                >
                <div className="relative h-[176px] overflow-hidden rounded-xl bg-slate-100">
                  {youtubeId(selectedTutor.introVideoUrl) ? (
                    <TutorVideo
                      key={`${selectedTutor.introVideoUrl}-${selectedTutor.introVideoThumbnail || ""}`}
                      url={selectedTutor.introVideoUrl}
                      title={`${selectedTutor.name} intro video`}
                      thumbnailUrl={selectedTutor.introVideoThumbnail}
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#fff0f5] to-[#f5f3ff]">
                      <TutorAvatar
                        tutor={selectedTutor}
                        className="size-16 rounded-full"
                        textClassName="text-xl"
                      />
                    </div>
                  )}
                </div>
                <div className="mt-3 space-y-2.5">
                  <Link
                    href={`/tutors/${encodeURIComponent(selectedTutor.id)}`}
                    className="flex h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-[14px] font-[500] text-[#21121f] transition hover:border-[#21121f]"
                  >
                    View full schedule
                  </Link>
                  <Link
                    href={`/tutors/${encodeURIComponent(selectedTutor.id)}`}
                    className="flex h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-3 text-[14px] font-[500] text-[#21121f] transition hover:border-[#21121f]"
                  >
                    See {selectedTutor.name.split(" ")[0]}&apos;s profile
                  </Link>
                </div>
                </aside>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    {
      icon: FiSearch,
      title: "Find your tutor",
      text: "Search by subject, price, availability or lesson type and compare verified profiles.",
    },
    {
      icon: FiCalendar,
      title: "Book a trial lesson",
      text: "Pick a time that works for you and book a 25 or 50-minute one-on-one lesson.",
    },
    {
      icon: FiCreditCard,
      title: "Pay with mobile money",
      text: "Complete checkout securely with Airtel Money or MTN Mobile Money.",
    },
    {
      icon: FiTrendingUp,
      title: "Track your progress",
      text: "Keep every lesson, schedule and message in one place on web and mobile.",
    },
  ];

  return (
    <section id="how-it-works" className="scroll-mt-24 overflow-hidden bg-[#FFF1F6] py-16 sm:py-20">
      <div className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 sm:px-6 lg:grid-cols-[0.92fr_1.08fr] lg:px-8">
        <div className="relative mx-auto w-full max-w-[520px]">
          <div className="relative aspect-[4/4.6] overflow-hidden rounded-[32px] bg-[#e9e7ff] shadow-[0_25px_60px_rgba(70,20,55,0.16)]">
            <Image
              src="/image2.jpeg"
              alt="CoachPlus students learning together"
              fill
              sizes="(min-width: 1024px) 520px, 90vw"
              className="object-cover object-center"
            />
          </div>
          <div className="absolute -bottom-5 -right-2 w-[220px] rounded-2xl border border-slate-100 bg-white p-4 shadow-xl sm:right-4 sm:w-[250px]">
            <div className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-xl bg-[#E9F9F2] text-emerald-600">
                <FiCheckCircle className="size-5" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#16121A]">Lessons that fit you</p>
                <p className="text-[9.9px] text-slate-500">Online or at home</p>
              </div>
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">How CoachPlus works</p>
          <h2 className="mt-2 text-[27px] font-extrabold leading-[1.08] tracking-[-0.045em] text-[#16121A] sm:text-[36px]">
            From finding a tutor to your first lesson in minutes.
          </h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {steps.map((step, index) => (
              <div key={step.title} className="rounded-2xl border border-white bg-white/80 p-5 shadow-[0_8px_30px_rgba(80,20,55,0.05)]">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-xl bg-[#FFE1EC] text-[#C2185B]">
                    <step.icon className="size-5" />
                  </span>
                  <span className="text-xs font-bold text-slate-400">0{index + 1}</span>
                </div>
                <h3 className="mt-4 text-base font-bold text-[#16121A]">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function WhyCoachPlus() {
  const points = [
    {
      icon: FiShield,
      title: "Verified teachers",
      text: "Every tutor profile is reviewed for qualifications, experience and teaching quality.",
    },
    {
      icon: FiVideo,
      title: "Online or in-person",
      text: "Choose live online lessons, home coaching or a physical class that suits your routine.",
    },
    {
      icon: FiCreditCard,
      title: "Mobile money checkout",
      text: "Pay with Airtel Money or MTN Mobile Money. Your booking confirms only after payment is verified.",
    },
  ];

  return (
    <section id="why-us" className="scroll-mt-24 bg-white py-16 sm:py-20">
      <div className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">Why CoachPlus Academy</p>
          <h2 className="mt-2 text-[27px] font-extrabold leading-[1.08] tracking-[-0.045em] text-[#16121A] sm:text-[36px]">
            Learning that moves with you, on every device.
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
            Everything you do in the CoachPlus mobile app is available on the website - discover tutors, manage lessons, message your tutor and pay securely.
          </p>
          <div className="mt-7 space-y-4">
            {points.map((point) => (
              <div key={point.title} className="flex items-start gap-4 rounded-2xl border border-slate-100 bg-[#fbfafc] p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#fff0f5] text-[#E91E63]">
                  <point.icon className="size-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#16121A]">{point.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">{point.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-[540px]">
          <div className="relative aspect-[4/4.2] overflow-hidden rounded-[32px] bg-[#f0efff] shadow-[0_25px_60px_rgba(70,20,55,0.14)]">
            <Image
              src="/image3.PNG"
              alt="Student celebrating progress on CoachPlus Academy"
              fill
              sizes="(min-width: 1024px) 540px, 90vw"
              className="object-cover object-center"
            />
          </div>
          <div className="absolute left-3 top-5 rounded-2xl bg-white px-4 py-3 shadow-xl">
            <p className="text-[9.9px] font-semibold text-slate-500">Progress</p>
            <p className="text-2xl font-extrabold text-[#16121A]">+24%</p>
            <p className="text-[9px] text-emerald-600">Lesson confidence</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function ProgramShowcase({ programs }: { programs: Program[] }) {
  const locale = useSiteLocale();
  if (programs.length === 0) return null;
  return (
    <section className="bg-[#f8f7fb] py-16">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">Explore programs</p>
            <h2 className="mt-2 text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A] sm:text-[32.4px]">
              Find support for every learning goal
            </h2>
          </div>
          <Link href="/programs" className="text-sm font-semibold text-[#16121A] underline underline-offset-4">
            View all programs
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {programs.slice(0, 6).map((program) => (
            <Link
              key={program.id}
              href={`/programs/${program.id}`}
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:border-[#E91E63] hover:shadow-lg"
            >
              <div className="relative aspect-[16/9] bg-slate-100">
                <img
                  src={program.image || "/image2.jpeg"}
                  alt={program.title}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <span className="absolute left-3 top-3 rounded-lg bg-white/95 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wide text-[#C2185B]">
                  {program.level || "Program"}
                </span>
              </div>
              <div className="p-4">
                <h3 className="text-base font-bold text-[#16121A] group-hover:text-[#C2185B]">
                  {locale === "fr" && program.titleFr ? program.titleFr : program.title}
                </h3>
                <p className="mt-1.5 line-clamp-2 text-sm text-slate-500">{program.text}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  const locale = useSiteLocale();
  return (
    <section className="bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#FF5733] via-[#E91E63] to-[#7B1FA2] px-6 py-10 text-white shadow-[0_20px_50px_rgba(123,31,162,0.18)] sm:px-10 sm:py-12">
          <div className="pointer-events-none absolute inset-0 bg-black/40" />
          <div className="pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-white/5 blur-3xl" />
          <div className="pointer-events-none absolute -right-12 -top-20 size-64 rounded-full bg-white/10 blur-3xl" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0))]" />
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <h2 className="max-w-2xl text-[25.2px] font-semibold leading-tight tracking-[-0.04em] sm:text-[32.4px]">
                {locale === "fr"
                  ? "Votre progression commence avec le bon tuteur."
                  : "Your progress starts with the right tutor."}
              </h2>
              <p className="mt-2 max-w-xl text-sm font-medium text-white/85 sm:text-base">
                Browse verified teachers, book your first lesson, and pay with mobile money.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/tutors"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-[#21121f] shadow-lg shadow-black/15 transition hover:bg-[#21121f] hover:text-white"
              >
                Find your tutor <FiArrowRight className="size-4" />
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center rounded-xl border-2 border-white px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white hover:text-[#21121f]"
              >
                Create account
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function LandingSections({ programs }: { programs: Program[] }) {
  return (
    <>
      <FeaturedTutors />
      <HowItWorks />
      <ProgramShowcase programs={programs} />
      <WhyCoachPlus />
      <FinalCta />
    </>
  );
}
