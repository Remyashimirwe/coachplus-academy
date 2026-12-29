"use client";

import Image from "next/image";
import Link from "next/link";
import { FiArrowRight, FiCheckCircle, FiStar, FiVideo } from "react-icons/fi";
import { useSiteLocale } from "../lib/site-i18n";

export default function Hero({ programs = [] }: { programs?: { id: number; title: string }[] }) {
  const locale = useSiteLocale();
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-[#FF7BAC] pt-[72px] text-[#16121A]"
    >
      <div className="mx-auto grid max-w-[1320px] items-center gap-10 px-5 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.03fr_0.97fr] lg:gap-8 lg:px-8">
        <div className="relative z-10 max-w-[680px]">
          <div className="mb-7 inline-flex items-center gap-2 rounded-xl border-2 border-[#16121A] bg-transparent px-4 py-2 text-[15px] font-semibold tracking-[-0.02em]">
            <span>Progress takes two</span>
            <span className="text-xs">↗</span>
          </div>
          <h1 className="text-[42px] font-extrabold leading-[0.98] tracking-[-0.055em] text-[#16121A] sm:text-[58px] lg:text-[70px]">
            Learn with a tutor who turns
            <br className="hidden sm:block" /> lessons into real progress.
          </h1>
          <p className="mt-6 max-w-[540px] text-base font-medium leading-relaxed text-[#16121A]/80 sm:text-lg">
            {locale === "fr"
              ? "Réservez des cours particuliers en ligne ou à domicile avec des enseignants vérifiés au Rwanda. Payez facilement avec Airtel Money ou MTN Mobile Money."
              : "Book one-on-one lessons online or at home with verified teachers in Rwanda. Choose your tutor, schedule a trial lesson, and pay easily with Airtel Money or MTN Mobile Money."}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/tutors"
              className="inline-flex min-h-[52px] items-center gap-2 rounded-xl bg-[#16121A] px-7 text-[15px] font-semibold text-white transition hover:-translate-y-0.5 hover:bg-[#2a2430]"
            >
              Find your tutor
              <FiArrowRight className="size-4" />
            </Link>
            <Link
              href="/become-a-teacher"
              className="inline-flex min-h-[52px] items-center rounded-xl border-2 border-[#16121A] px-6 text-[15px] font-semibold text-[#16121A] transition hover:bg-[#16121A] hover:text-white"
            >
              Become a tutor
            </Link>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] font-medium text-[#16121A]/80">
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

        <div className="relative mx-auto w-full max-w-[560px] lg:max-w-none">
          <div className="relative mx-auto aspect-[4/4.45] w-[88%] overflow-hidden rounded-[28px] bg-[#f5f3ff] shadow-[0_30px_80px_rgba(65,20,45,0.22)] sm:w-[82%] lg:w-[86%]">
            <Image
              src="/image1.jpeg"
              alt="CoachPlus student booking a lesson on her phone"
              fill
              priority
              sizes="(min-width: 1024px) 500px, 90vw"
              className="object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#16121A]/15 via-transparent to-white/10" />
          </div>

          <div className="absolute left-0 top-[18%] hidden w-[190px] rounded-2xl border border-black/5 bg-white p-4 shadow-[0_18px_50px_rgba(65,20,45,0.18)] sm:block">
            <div className="flex items-center gap-2 text-[12px] font-bold text-[#16121A]">
              <span className="grid size-7 place-items-center rounded-lg bg-[#fff0f5] text-[#E91E63]">
                <FiCheckCircle className="size-4" />
              </span>
              Verified tutor
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
              Profiles reviewed for qualifications, experience and safer learning.
            </p>
          </div>

          <div className="absolute bottom-[8%] right-0 w-[200px] rounded-2xl border border-black/5 bg-white p-4 shadow-[0_18px_50px_rgba(65,20,45,0.18)] sm:w-[228px]">
            <p className="text-[12px] font-bold text-[#16121A]">Your learning plan</p>
            <div className="mt-3 space-y-2.5">
              <div>
                <div className="mb-1 flex justify-between text-[10px] font-semibold text-slate-500">
                  <span>Lesson goal</span>
                  <span>73%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full w-[73%] rounded-full bg-[#FF7BAC]" />
                </div>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#f7f7f8] px-2.5 py-2 text-[10px] font-semibold text-slate-600">
                <span>Speaking practice</span>
                <span className="text-[#E91E63]">+12%</span>
              </div>
            </div>
          </div>

          <div className="absolute right-[2%] top-[6%] hidden items-center gap-2 rounded-full bg-white px-3.5 py-2 text-[11px] font-bold text-[#16121A] shadow-lg md:flex">
            <span className="size-2 rounded-full bg-emerald-500" />
            Tutors available today
          </div>
        </div>
      </div>

      {programs.length > 0 && (
        <div className="border-t border-black/10 bg-[#FF8DB6]">
          <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-center gap-x-8 gap-y-2 px-5 py-4 text-[12px] font-semibold text-[#16121A]/75 sm:px-6 lg:px-8">
            {programs.slice(0, 6).map((program) => (
              <span key={program.id}>{program.title}</span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
