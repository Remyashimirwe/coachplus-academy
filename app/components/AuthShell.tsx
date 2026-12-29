"use client";

import Image from "next/image";
import Link from "next/link";
import { ReactNode } from "react";

export default function AuthShell({
  children,
  mode,
}: {
  children: ReactNode;
  mode: "login" | "register";
}) {
  const isLogin = mode === "login";
  return (
    <main className="min-h-screen bg-[#FFFBFD] text-[#21121f] lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <section className="relative hidden min-h-screen overflow-hidden bg-gradient-to-br from-[#FF5733] via-[#E91E63] to-[#7B1FA2] p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-black/40" />
        <div className="pointer-events-none absolute -left-32 top-24 size-96 rounded-full bg-white/5 blur-3xl" />
        <div className="pointer-events-none absolute -right-20 bottom-0 size-80 rounded-full bg-[#7B1FA2]/30 blur-3xl" />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-[linear-gradient(180deg,rgba(255,255,255,0.06),rgba(255,255,255,0))]" />
        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="CoachPlus Academy"
              width={48}
              height={48}
              className="size-12 rounded-2xl object-cover shadow-lg ring-1 ring-white/30"
            />
            <span className="text-[18px] font-bold tracking-[-0.04em] text-white">
              CoachPlus <span className="text-[#FFD1E2]">Academy</span>
            </span>
          </Link>
          <Link
            href="/tutors"
            className="rounded-full border border-white/35 bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur transition hover:bg-white hover:text-[#21121f]"
          >
            Find a tutor
          </Link>
        </div>

        <div className="relative z-10 flex flex-1 flex-col justify-center gap-5 py-4">
          <div className="overflow-hidden rounded-[24px] border border-white/30 bg-white/10 p-1.5 shadow-[0_24px_60px_rgba(33,18,31,0.25)] backdrop-blur-sm">
            <div className="relative h-[260px] overflow-hidden rounded-[18px] bg-[#f4f1ff] xl:h-[320px]">
              <Image
                src="/image2.jpeg"
                alt="CoachPlus learners"
                fill
                sizes="(min-width: 1024px) 520px, 0px"
                className="object-cover object-[center_38%]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#21121f]/45 via-transparent to-transparent" />
              <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-3 py-1 text-[9px] font-semibold text-[#21121f] shadow-sm">
                CoachPlus Academy
              </span>
            </div>
          </div>

          <div className="max-w-[560px]">
            <h1 className="text-[34.2px] font-bold leading-[1.04] tracking-[-0.05em] xl:text-[41.4px]">
              {isLogin
                ? "Welcome back. Keep your progress moving."
                : "Start learning with the right tutor."}
            </h1>
            <p className="mt-3 max-w-[480px] text-sm leading-relaxed text-white/85">
              {isLogin
                ? "Sign in to manage lessons, message your tutor, track credits and book your next session."
                : "Create your account to find verified teachers, schedule trial lessons and pay with mobile money."}
            </p>
          </div>
        </div>
      </section>

      <section className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-10 sm:px-8">
        <div className="pointer-events-none absolute -right-32 top-0 size-80 rounded-full bg-[#E91E63]/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-24 bottom-0 size-72 rounded-full bg-[#7B1FA2]/10 blur-3xl" />
        <div className="relative z-10 w-full max-w-[460px]">
          <div className="mb-6 flex items-center justify-between lg:hidden">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/logo.png"
                alt="CoachPlus Academy"
                width={40}
                height={40}
                className="size-10 rounded-xl object-cover shadow-sm"
              />
              <span className="text-[15.3px] font-bold tracking-[-0.04em] text-[#21121f]">
                CoachPlus <span className="text-[#E91E63]">Academy</span>
              </span>
            </Link>
            <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-[#21121f]">
              Back home
            </Link>
          </div>
          <div className="rounded-[28px] border border-slate-200/80 bg-white p-6 shadow-[0_24px_70px_rgba(33,18,31,0.09)] sm:p-8">
            {children}
          </div>
        </div>
      </section>
    </main>
  );
}
