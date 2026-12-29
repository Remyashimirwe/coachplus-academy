"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  FiArrowRight,
  FiCheckCircle,
  FiChevronLeft,
  FiChevronRight,
  FiStar,
  FiVideo,
} from "react-icons/fi";
import { localizedContent, useSiteLocale } from "../lib/site-i18n";

type HeroProgram = {
  id: number;
  title: string;
  titleFr?: string | null;
  level?: string | null;
  text?: string | null;
  image?: string | null;
};

const SLIDE_IMAGES = [
  "/slide1%20(1).jpeg",
  "/slide1%20(2).jpeg",
  "/slide1%20(3).jpeg",
];

const FALLBACK_PROGRAMS: HeroProgram[] = [
  { id: -1, title: "Primary School(National Curriculum)", level: "Primary" },
  { id: -2, title: "Secondary School(National Curriculum)", level: "Secondary" },
  { id: -3, title: "Musical Instruments", level: "Music" },
  { id: -4, title: "Cambridge Early Years", level: "Cambridge" },
  { id: -5, title: "Cambridge Primary", level: "Cambridge" },
  { id: -6, title: "Cambridge Lower Secondary", level: "Cambridge" },
];

const AUTOPLAY_DELAY = 4500;

function programTitle(program: HeroProgram, locale: string) {
  try {
    return (
      localizedContent(locale as "en" | "fr", program.title, program.titleFr) ||
      program.title
    );
  } catch {
    return program.title;
  }
}

function ProgramsSlideshow({ programs }: { programs: HeroProgram[] }) {
  const locale = useSiteLocale();
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const [paused, setPaused] = useState(false);

  const total = programs.length || 1;
  const active = programs[index % total] || programs[0];
  const slideImage = SLIDE_IMAGES[index % SLIDE_IMAGES.length];

  useEffect(() => {
    if (programs.length < 2 || paused) return;
    const timer = setInterval(() => {
      setDirection(1);
      setIndex((prev) => (prev + 1) % programs.length);
    }, AUTOPLAY_DELAY);
    return () => clearInterval(timer);
  }, [programs.length, paused]);

  const goTo = (nextIndex: number) => {
    if (programs.length === 0) return;
    setDirection(nextIndex >= index ? 1 : -1);
    setIndex(((nextIndex % programs.length) + programs.length) % programs.length);
  };

  return (
    <div
      className="relative overflow-hidden rounded-[32px] border-4 border-white/20 bg-white/10 p-1.5 shadow-2xl backdrop-blur-md"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-[24px] bg-[#21121f]">
        <AnimatePresence initial={false} custom={direction} mode="popLayout">
          <motion.div
            key={`${active.id}-${index}`}
            custom={direction}
            initial={{ opacity: 0, x: direction * 70, scale: 1.04 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -direction * 70, scale: 0.97 }}
            transition={{ duration: 0.55, ease: "easeInOut" }}
            className="absolute inset-0"
          >
            <Link
              href={`/programs/${active.id}`}
              className="absolute inset-0 block"
              aria-label={programTitle(active, locale)}
            >
              <Image
                src={slideImage}
                alt={programTitle(active, locale)}
                fill
                priority={index === 0}
                sizes="(min-width: 1024px) 560px, 90vw"
                className="object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#21121f]/90 via-[#21121f]/25 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-tr from-[#E91E63]/25 via-transparent to-[#FF5733]/10" />
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.15, duration: 0.45 }}
                className="absolute inset-x-0 bottom-0 p-5 sm:p-7"
              >
                {active.level && (
                  <span className="mb-2 inline-flex rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-white backdrop-blur">
                    {active.level}
                  </span>
                )}
                <h2 className="line-clamp-2 text-[22px] font-semibold leading-tight text-white drop-shadow-md sm:text-[26px]">
                  {programTitle(active, locale)}
                </h2>
                {active.text && (
                  <p className="mt-1.5 line-clamp-2 max-w-md text-[12.5px] leading-relaxed text-white/80">
                    {active.text}
                  </p>
                )}
              </motion.div>
            </Link>
          </motion.div>
        </AnimatePresence>

        {programs.length > 1 && (
          <>
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                goTo(index - 1);
              }}
              aria-label="Previous program"
              className="absolute left-3 top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/40"
            >
              <FiChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                goTo(index + 1);
              }}
              aria-label="Next program"
              className="absolute right-3 top-1/2 z-10 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md transition hover:bg-white/40"
            >
              <FiChevronRight className="size-5" />
            </button>
            <div className="absolute right-4 top-4 z-10 rounded-full bg-black/35 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur">
              {index + 1} / {programs.length}
            </div>
          </>
        )}
      </div>

      {programs.length > 1 && (
        <div className="mt-3 flex items-center justify-center gap-1.5 px-1 pb-1">
          {programs.length <= 12 ? (
            programs.map((program, i) => (
              <button
                key={program.id}
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  goTo(i);
                }}
                aria-label={`Show ${programTitle(program, locale)}`}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index
                    ? "w-6 bg-white"
                    : "w-1.5 bg-white/40 hover:bg-white/70"
                }`}
              />
            ))
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-white transition-all duration-500"
                style={{ width: `${((index + 1) / programs.length) * 100}%` }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function Hero({ programs = [] }: { programs?: HeroProgram[] }) {
  const locale = useSiteLocale();
  const slideshowPrograms = programs.length > 0 ? programs : FALLBACK_PROGRAMS;

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-gradient-to-br from-[#FF5733] via-[#E91E63] to-[#7B1FA2] pb-20 pt-24 text-white md:pb-28 md:pt-28"
    >
      {/* Original brand background from before the hero edit */}
      <div className="absolute inset-0 bg-black/40" />
      <div className="absolute -left-32 top-24 size-96 rounded-full bg-white/5 blur-3xl" />
      <div className="absolute -right-20 bottom-0 size-80 rounded-full bg-[#7B1FA2]/30 blur-3xl" />
      <div className="absolute inset-x-0 top-0 h-32 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0))]" />

      <div className="relative z-10 mx-auto grid min-h-[440px] max-w-7xl items-center gap-10 px-5 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:px-8">
        <div className="relative z-10 max-w-[680px]">
          <h1 className="text-[37.8px] font-extrabold leading-[1.02] tracking-[-0.045em] text-white drop-shadow-[0_2px_12px_rgba(33,18,31,0.2)] sm:text-[50px] lg:text-[61px]">
            Learn with a tutor who turns
            <br className="hidden sm:block" /> lessons into real progress.
          </h1>
          <p className="mt-5 max-w-[560px] text-base font-medium leading-relaxed text-white/90 sm:text-lg">
            {locale === "fr"
              ? "Réservez des cours particuliers en ligne ou à domicile avec des enseignants vérifiés au Rwanda. Payez facilement avec Airtel Money ou MTN Mobile Money."
              : "Book one-on-one lessons online or at home with verified teachers in Rwanda. Choose your tutor, schedule a trial lesson, and pay easily with Airtel Money or MTN Mobile Money."}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/tutors"
              className="inline-flex min-h-[52px] items-center gap-2 rounded-xl bg-white px-7 text-[14px] font-semibold text-[#21121f] shadow-lg shadow-black/15 transition hover:-translate-y-0.5 hover:bg-[#21121f] hover:text-white"
            >
              Find your tutor
              <FiArrowRight className="size-4" />
            </Link>
            <Link
              href="/become-a-teacher"
              className="inline-flex min-h-[52px] items-center rounded-xl border-2 border-white px-6 text-[14px] font-semibold text-white transition hover:bg-white hover:text-[#21121f]"
            >
              Become a tutor
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3 text-[12.5px] font-medium text-white/90">
            <span className="inline-flex items-center gap-2">
              <FiCheckCircle className="size-4" /> Verified local teachers
            </span>
            <span className="inline-flex items-center gap-2">
              <FiVideo className="size-4" /> Online & in-person
            </span>
            <span className="inline-flex items-center gap-2">
              <FiStar className="size-4" /> 1-on-1 trial lessons
            </span>
          </div>
        </div>

        <div className="relative z-10 mx-auto w-full max-w-[560px] lg:max-w-none">
          <ProgramsSlideshow programs={slideshowPrograms} />
        </div>
      </div>

      {/* Bottom wave transition */}
      <div className="pointer-events-none absolute bottom-0 left-0 z-10 w-full overflow-hidden leading-[0]">
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="relative block h-[60px] w-full fill-white"
        >
          <path d="M321.39,56.44c58-10.79,114.16-30.13,172-41.86,82.39-16.72,168.19-17.73,250.45-.39C823.78,31,906.67,72,985.66,92.83c70.05,18.48,146.53,26.09,214.34,3V120H0V95.8C59.71,118.43,243.93,70.9,321.39,56.44Z" />
        </svg>
      </div>
    </section>
  );
}
