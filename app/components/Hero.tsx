"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { FiArrowRight, FiCheckCircle, FiStar, FiVideo } from "react-icons/fi";
import { localizedContent, useSiteLocale } from "../lib/site-i18n";

type HeroProgram = {
  id: number;
  title: string;
  titleFr?: string | null;
  level?: string | null;
  text?: string | null;
  image?: string | null;
};

const HERO_IMAGES = [
  "/image1.jpeg",
  "/slide1%20(1).jpeg",
  "/slide1%20(2).jpeg",
  "/slide1%20(3).jpeg",
];

const FALLBACK_PROGRAMS: HeroProgram[] = [
  { id: -1, title: "Primary School(National Curriculum)" },
  { id: -2, title: "Secondary School(National Curriculum)" },
  { id: -3, title: "Musical Instruments" },
  { id: -4, title: "Cambridge Early Years" },
  { id: -5, title: "Cambridge Primary" },
  { id: -6, title: "Cambridge Lower Secondary" },
];

const SLIDE_DELAY = 4500;

function programTitle(program: HeroProgram, locale: string) {
  return (
    localizedContent(locale as "en" | "fr", program.title, program.titleFr) ||
    program.title
  );
}

function HeroSlideshow() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % HERO_IMAGES.length);
    }, SLIDE_DELAY);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="relative mx-auto aspect-[4/4.45] w-[88%] overflow-hidden rounded-[28px] border-4 border-white/25 bg-[#f5f3ff] shadow-[0_30px_80px_rgba(33,18,31,0.32)] sm:w-[82%] lg:w-[86%]">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div
          key={HERO_IMAGES[index]}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.7, ease: "easeInOut" }}
          className="absolute inset-0"
        >
          <Image
            src={HERO_IMAGES[index]}
            alt="CoachPlus student booking a lesson on her phone"
            fill
            priority={index === 0}
            sizes="(min-width: 1024px) 500px, 90vw"
            className="object-cover object-top"
          />
        </motion.div>
      </AnimatePresence>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#21121f]/20 via-transparent to-white/10" />
      <div className="pointer-events-none absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5">
        {HERO_IMAGES.map((image, i) => (
          <span
            key={image}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              i === index ? "w-5 bg-white" : "w-1.5 bg-white/55"
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export default function Hero({ programs = [] }: { programs?: HeroProgram[] }) {
  const locale = useSiteLocale();
  const tickerPrograms = programs.length > 0 ? programs : FALLBACK_PROGRAMS;

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-gradient-to-br from-[#FF5733] via-[#E91E63] to-[#7B1FA2] pb-[46px] pt-[72px] text-white"
    >
      <div className="absolute inset-0 bg-black/40" />
      <div className="absolute -left-32 top-24 size-96 rounded-full bg-white/5 blur-3xl" />
      <div className="absolute -right-20 bottom-0 size-80 rounded-full bg-[#7B1FA2]/30 blur-3xl" />
      <div className="absolute inset-x-0 top-0 h-32 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0))]" />

      <div className="relative z-10 mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 lg:px-8">
        <div className="relative z-10 max-w-[680px]">
          <h1 className="text-[37.8px] font-semibold leading-[1.02] tracking-[-0.04em] text-white drop-shadow-[0_2px_12px_rgba(33,18,31,0.18)] sm:text-[52px] lg:text-[63px]">
            Learn with a tutor who turns
            <br className="hidden sm:block" /> lessons into real progress.
          </h1>
          <p className="mt-6 max-w-[540px] text-base font-medium leading-relaxed text-white/90 sm:text-lg">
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
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 text-[12.5px] font-medium text-white/90">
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
          <HeroSlideshow />

          <div className="absolute left-0 top-[18%] hidden w-[190px] rounded-2xl border border-white/50 bg-white/95 p-4 shadow-[0_18px_50px_rgba(33,18,31,0.24)] backdrop-blur sm:block">
            <div className="flex items-center gap-2 text-[10.8px] font-semibold text-[#21121f]">
              <span className="grid size-7 place-items-center rounded-lg bg-[#fff0f3] text-[#E91E63]">
                <FiCheckCircle className="size-4" />
              </span>
              Verified tutor
            </div>
            <p className="mt-2 text-[9.9px] leading-relaxed text-slate-600">
              Profiles reviewed for qualifications, experience and safer learning.
            </p>
          </div>

          <div className="absolute right-[2%] top-[6%] hidden items-center gap-2 rounded-full bg-white/95 px-3.5 py-2 text-[9.9px] font-semibold text-[#21121f] shadow-lg backdrop-blur md:flex">
            <span className="size-2 rounded-full bg-emerald-500" />
            Tutors available today
          </div>
        </div>
      </div>

      {/* Sliding program names — all programs loop across the hero strip */}
      {tickerPrograms.length > 0 && (
        <div className="relative z-10 border-t border-white/20 bg-[#21121f]/15">
          <div className="overflow-hidden py-4">
            <div className="animate-marquee flex w-max">
              {[0, 1].map((copy) => (
                <div
                  key={copy}
                  className="flex shrink-0 items-center gap-10 pr-10"
                  aria-hidden={copy === 1}
                >
                  {tickerPrograms.map((program) => (
                    <Link
                      key={`${copy}-${program.id}`}
                      href={program.id > 0 ? `/programs/${program.id}` : "/programs"}
                      className="whitespace-nowrap text-[11.7px] font-semibold text-white/90 transition hover:text-white"
                    >
                      {programTitle(program, locale)}
                    </Link>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom wave transition matching the reference background */}
      <div className="pointer-events-none absolute bottom-0 left-0 z-10 w-full overflow-hidden leading-[0]">
        <svg
          viewBox="0 0 1200 120"
          preserveAspectRatio="none"
          className="relative block h-[46px] w-full fill-white"
        >
          <path d="M321.39,56.44c58-10.79,114.16-30.13,172-41.86,82.39-16.72,168.19-17.73,250.45-.39C823.78,31,906.67,72,985.66,92.83c70.05,18.48,146.53,26.09,214.34,3V120H0V95.8C59.71,118.43,243.93,70.9,321.39,56.44Z" />
        </svg>
      </div>
    </section>
  );
}
