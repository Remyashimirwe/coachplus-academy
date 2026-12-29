"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { useRouter } from "next/navigation";
import {
  FiArrowLeft,
  FiArrowRight,
  FiAward,
  FiBookOpen,
  FiLoader,
  FiLogOut,
  FiSearch,
} from "react-icons/fi";
import { t, useSiteLocale } from "@/app/lib/site-i18n";

type Program = {
  id: number;
  title: string;
  level: string;
  text: string;
  subjects?: { name: string; topics?: { name: string }[] }[];
};

type Me = {
  id: number;
  name?: string;
  email?: string;
  role?: string;
  onboardingComplete?: boolean;
};

export default function OnboardingPage() {
  const locale = useSiteLocale();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [loadingMe, setLoadingMe] = useState(true);
  const [step, setStep] = useState<"role" | "area">("role");
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loadingPrograms, setLoadingPrograms] = useState(false);
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("All");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!res.ok) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        if (cancelled) return;
        const user = data.user as Me;
        setMe(user);
        if (user.onboardingComplete && user.role) {
          router.replace(isAdminRole(user.role) ? "/admin" : user.role === "TEACHER" ? "/teacher" : "/student");
        }
      } catch {
        if (!cancelled) setError("We could not load your account. Please refresh and try again.");
      } finally {
        if (!cancelled) setLoadingMe(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const openStudentAreas = async () => {
    setStep("area");
    setError("");
    if (programs.length > 0) return;
    setLoadingPrograms(true);
    try {
      const res = await fetch("/api/programs", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not load programs.");
      setPrograms(Array.isArray(data.programs) ? data.programs : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load programs.");
    } finally {
      setLoadingPrograms(false);
    }
  };

  const levels = useMemo(
    () => ["All", ...Array.from(new Set(programs.map((p) => p.level).filter(Boolean))).sort()],
    [programs],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return programs.filter((p) => {
      if (level !== "All" && p.level !== level) return false;
      if (!q) return true;
      const haystack = [
        p.title,
        p.text,
        ...(p.subjects || []).flatMap((s) => [s.name, ...(s.topics || []).map((topic) => topic.name)]),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [programs, search, level]);

  const chooseProgram = async (program: Program) => {
    if (savingId != null) return;
    setSavingId(program.id);
    setError("");
    try {
      const res = await fetch("/api/auth/onboarding/student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          program: program.title,
          subjects: (program.subjects || []).map((s) => s.name).join(", "),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save your choice.");
      router.replace("/student");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your choice.");
      setSavingId(null);
    }
  };

  const chooseTeacher = async () => {
    if (savingTeacher) return;
    setSavingTeacher(true);
    setError("");
    try {
      const res = await fetch("/api/auth/onboarding/teacher", {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save your choice.");
      // Teacher accounts are only created after admin review; send the person
      // straight to the application form and keep the student account for now.
      router.push("/become-a-teacher");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your choice.");
      setSavingTeacher(false);
    }
  };

  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  };

  if (loadingMe) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#FFFBFD] px-4">
        <Image
          src="/logo.png"
          alt="CoachPlus Academy"
          width={56}
          height={56}
          priority
          className="size-14 rounded-2xl object-cover shadow-lg shadow-[#E91E63]/15 ring-1 ring-[#E91E63]/10"
        />
        <FiLoader className="size-6 animate-spin text-[#E91E63]" />
      </main>
    );
  }

  const firstName = me?.name?.trim().split(/\s+/)[0];

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#FFFBFD] px-4 py-8 text-[#21121f] sm:px-6 sm:py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,87,51,0.10),transparent_34%),radial-gradient(circle_at_top_right,rgba(123,31,162,0.10),transparent_36%)]" />
      <div className="relative mx-auto w-full max-w-3xl">
        <header className="mb-6 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="CoachPlus Academy"
              width={44}
              height={44}
              priority
              className="size-11 rounded-2xl object-cover shadow-sm ring-1 ring-[#E91E63]/10"
            />
            <span className="text-[17px] font-bold tracking-[-0.03em] text-[#21121f]">
              CoachPlus <span className="text-[#E91E63]">Academy</span>
            </span>
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 rounded-full border border-[#F1E4EA] bg-white px-4 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-[#E91E63]/40 hover:text-[#E91E63]"
          >
            <FiLogOut className="size-3.5" />
            {t(locale, "Sign out")}
          </button>
        </header>

        <div className="overflow-hidden rounded-[28px] border border-[#F1E4EA] bg-white shadow-[0_24px_70px_rgba(33,18,31,0.08)]">
          <div className="h-1 w-full bg-gradient-to-r from-[#FF5733] via-[#E91E63] to-[#7B1FA2]" />

          <div className="p-6 sm:p-9">
            <div className="mb-7 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.14em]">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${
                  step === "role"
                    ? "bg-[#FFF0F5] text-[#C2185B]"
                    : "bg-[#E9F9F2] text-emerald-700"
                }`}
              >
                <span className="grid size-4 place-items-center rounded-full bg-current text-[8px] text-white">
                  1
                </span>
                {t(locale, "Account type")}
              </span>
              <span className="h-px flex-1 bg-slate-200" />
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${
                  step === "area"
                    ? "bg-[#FFF0F5] text-[#C2185B]"
                    : "bg-slate-100 text-slate-400"
                }`}
              >
                <span
                  className={`grid size-4 place-items-center rounded-full text-[8px] ${
                    step === "area" ? "bg-current text-white" : "bg-slate-300 text-white"
                  }`}
                >
                  2
                </span>
                {t(locale, "Learning area")}
              </span>
            </div>

            {step === "role" ? (
              <>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#E91E63]">
                  {t(locale, "Welcome to CoachPlus Academy")}
                  {firstName ? `, ${firstName}` : ""}
                </p>
                <h1 className="mt-2 text-[27px] font-extrabold leading-tight tracking-[-0.04em] text-[#21121f] sm:text-[32px]">
                  {t(locale, "How will you use CoachPlus Academy?")}
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-500">
                  {t(locale, "Choose the option that fits you best. You can always contact support if you picked the wrong one.")}
                </p>

                <div className="mt-7 grid gap-4 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={openStudentAreas}
                    className="group relative overflow-hidden rounded-3xl border border-[#F1E4EA] bg-[#FFFBFD] p-5 text-left transition-all hover:-translate-y-0.5 hover:border-[#E91E63] hover:shadow-[0_18px_45px_rgba(233,30,99,0.12)] sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-[#FF5733] to-[#E91E63] text-white shadow-md shadow-[#E91E63]/20">
                        <FiBookOpen className="size-6" />
                      </span>
                      <span className="grid size-8 place-items-center rounded-full border border-[#F1E4EA] bg-white text-slate-400 transition group-hover:border-[#E91E63] group-hover:bg-[#E91E63] group-hover:text-white">
                        <FiArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                    <h2 className="mt-4 text-lg font-extrabold text-[#21121f]">
                      {t(locale, "I'm a Student")}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-500">
                      {t(locale, "I want to find a teacher and get support in a subject or program.")}
                    </p>
                    <span className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#E91E63]">
                      {t(locale, "Continue")}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={savingTeacher}
                    onClick={chooseTeacher}
                    className="group relative overflow-hidden rounded-3xl border border-[#F1E4EA] bg-[#FFFBFD] p-5 text-left transition-all hover:-translate-y-0.5 hover:border-[#21121f] hover:shadow-[0_18px_45px_rgba(33,18,31,0.10)] disabled:opacity-60 sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="grid size-12 place-items-center rounded-2xl bg-[#21121f] text-white shadow-md shadow-[#21121f]/15">
                        <FiAward className="size-6" />
                      </span>
                      <span className="grid size-8 place-items-center rounded-full border border-[#F1E4EA] bg-white text-slate-400 transition group-hover:border-[#21121f] group-hover:bg-[#21121f] group-hover:text-white">
                        <FiArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                    <h2 className="mt-4 text-lg font-extrabold text-[#21121f]">
                      {t(locale, "I'm a Teacher")}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-slate-500">
                      {t(locale, "I want to teach on CoachPlus. Teacher applications are reviewed by our team.")}
                    </p>
                    <span className="mt-4 inline-flex items-center gap-2 text-xs font-bold text-[#21121f]">
                      {savingTeacher ? t(locale, "Please wait...") : t(locale, "Apply to teach")}
                    </span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setStep("role");
                    setError("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#F1E4EA] bg-white px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:border-[#E91E63]/40 hover:text-[#E91E63]"
                >
                  <FiArrowLeft className="size-3.5" />
                  {t(locale, "Back")}
                </button>
                <h1 className="mt-4 text-[25px] font-extrabold leading-tight tracking-[-0.04em] text-[#21121f] sm:text-[30px]">
                  {t(locale, "What area do you want support in?")}
                </h1>
                <p className="mt-2 text-sm text-slate-500">
                  {t(locale, "Search or filter the programs below, then choose the one that fits you.")}
                </p>

                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <div className="relative flex-1">
                    <FiSearch className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={t(locale, "Search programs, subjects or topics...")}
                      className="h-12 w-full rounded-2xl border border-[#F1E4EA] bg-[#FFFBFD] pl-11 pr-4 text-sm text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:bg-white focus:ring-2 focus:ring-[#E91E63]/15"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {levels.map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLevel(l)}
                      className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
                        level === l
                          ? "border-[#E91E63] bg-[#E91E63] text-white shadow-sm shadow-[#E91E63]/25"
                          : "border-[#F1E4EA] bg-white text-slate-600 hover:border-[#E91E63]/40 hover:text-[#E91E63]"
                      }`}
                    >
                      {l === "All" ? t(locale, "All") : l}
                    </button>
                  ))}
                </div>

                {error && (
                  <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
                    {error}
                  </p>
                )}

                <div className="mt-5 max-h-[52vh] space-y-2.5 overflow-y-auto pr-1">
                  {loadingPrograms ? (
                    <div className="flex justify-center py-12">
                      <FiLoader className="size-6 animate-spin text-[#E91E63]" />
                    </div>
                  ) : filtered.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-[#F1E4EA] py-10 text-center text-sm text-slate-500">
                      {t(locale, "No programs match your search.")}
                    </p>
                  ) : (
                    filtered.map((program) => (
                      <button
                        key={program.id}
                        type="button"
                        disabled={savingId != null}
                        onClick={() => chooseProgram(program)}
                        className="group flex w-full items-center gap-4 rounded-2xl border border-[#F1E4EA] bg-[#FFFBFD] p-4 text-left transition hover:border-[#E91E63] hover:bg-white hover:shadow-[0_10px_30px_rgba(233,30,99,0.08)] disabled:opacity-60"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#21121f]">{program.title}</span>
                            {program.level && (
                              <span className="rounded-full bg-[#FFF0F5] px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#C2185B]">
                                {program.level}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-slate-500">
                            {program.text}
                          </p>
                        </div>
                        {savingId === program.id ? (
                          <FiLoader className="size-5 shrink-0 animate-spin text-[#E91E63]" />
                        ) : (
                          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-[#F1E4EA] bg-white text-slate-400 transition group-hover:border-[#E91E63] group-hover:bg-[#E91E63] group-hover:text-white">
                            <FiArrowRight className="size-4" />
                          </span>
                        )}
                      </button>
                    ))
                  )}
                </div>
              </>
            )}

            {step === "role" && error && (
              <p className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-600">
                {error}
              </p>
            )}
          </div>
        </div>

        <p className="mt-5 text-center text-[11px] text-slate-400">
          &copy; 2026 CoachPlus Academy
        </p>
      </div>
    </main>
  );
}
