"use client";

import { useEffect, useMemo, useState } from "react";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FiArrowRight, FiBookOpen, FiAward, FiSearch, FiLoader, FiLogOut } from "react-icons/fi";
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
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#fffaf7] via-[#fff0f4] to-[#f5f3ff]">
        <FiLoader className="size-7 animate-spin text-[#E91E63]" />
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gradient-to-br from-[#fffaf7] via-[#fff0f4] to-[#f5f3ff] px-4 py-10 text-[#0f172a]">
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-[#E91E63]">
            <span className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#e91e63] to-[#8b5cf6] text-sm font-black text-white">C+</span>
            CoachPlus
          </Link>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-slate-300"
          >
            <FiLogOut className="size-4" />
            {t(locale, "Sign out")}
          </button>
        </div>

        {step === "role" ? (
          <div className="rounded-[32px] border border-white/80 bg-white/85 p-6 shadow-2xl shadow-rose-900/10 backdrop-blur sm:p-10">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-[#E91E63]">
              {t(locale, "Welcome to CoachPlus")}{me?.name ? `, ${me.name.split(" ")[0]}` : ""}
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight">
              {t(locale, "How will you use CoachPlus?")}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              {t(locale, "Choose the option that fits you best. You can always contact support if you picked the wrong one.")}
            </p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <button
                type="button"
                onClick={openStudentAreas}
                className="group rounded-3xl border-2 border-slate-200 bg-white p-6 text-left transition-all hover:-translate-y-0.5 hover:border-[#E91E63] hover:shadow-xl hover:shadow-rose-500/10"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-rose-50 text-[#E91E63]">
                  <FiBookOpen className="size-6" />
                </span>
                <h2 className="mt-4 text-lg font-extrabold">{t(locale, "I'm a Student")}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {t(locale, "I want to find a teacher and get support in a subject or program.")}
                </p>
                <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#E91E63]">
                  {t(locale, "Continue")} <FiArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>

              <button
                type="button"
                disabled={savingTeacher}
                onClick={chooseTeacher}
                className="group rounded-3xl border-2 border-slate-200 bg-white p-6 text-left transition-all hover:-translate-y-0.5 hover:border-slate-900 hover:shadow-xl hover:shadow-slate-900/10 disabled:opacity-60"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-800">
                  <FiAward className="size-6" />
                </span>
                <h2 className="mt-4 text-lg font-extrabold">{t(locale, "I'm a Teacher")}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {t(locale, "I want to teach on CoachPlus. Teacher applications are reviewed by our team.")}
                </p>
                <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-slate-800">
                  {savingTeacher ? t(locale, "Please wait...") : t(locale, "Apply to teach")} <FiArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                </span>
              </button>
            </div>
            {error && <p className="mt-4 text-sm font-medium text-red-600">{error}</p>}
          </div>
        ) : (
          <div className="rounded-[32px] border border-white/80 bg-white/85 p-6 shadow-2xl shadow-rose-900/10 backdrop-blur sm:p-10">
            <button
              type="button"
              onClick={() => {
                setStep("role");
                setError("");
              }}
              className="text-sm font-semibold text-slate-500 hover:text-[#E91E63]"
            >
              ← {t(locale, "Back")}
            </button>
            <h1 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">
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
                  className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-4 text-sm outline-none transition focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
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
                      ? "border-[#E91E63] bg-[#E91E63] text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {l === "All" ? t(locale, "All") : l}
                </button>
              ))}
            </div>

            {error && <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-600">{error}</p>}

            <div className="mt-6 max-h-[55vh] space-y-3 overflow-y-auto pr-1">
              {loadingPrograms ? (
                <div className="flex justify-center py-12">
                  <FiLoader className="size-6 animate-spin text-[#E91E63]" />
                </div>
              ) : filtered.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
                  {t(locale, "No programs match your search.")}
                </p>
              ) : (
                filtered.map((program) => (
                  <button
                    key={program.id}
                    type="button"
                    disabled={savingId != null}
                    onClick={() => chooseProgram(program)}
                    className="flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-[#E91E63] hover:shadow-lg hover:shadow-rose-500/5 disabled:opacity-60"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#0f172a]">{program.title}</span>
                        {program.level && (
                          <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#E91E63]">
                            {program.level}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-sm text-slate-500">{program.text}</p>
                    </div>
                    {savingId === program.id ? (
                      <FiLoader className="size-5 shrink-0 animate-spin text-[#E91E63]" />
                    ) : (
                      <FiArrowRight className="size-5 shrink-0 text-slate-400" />
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
