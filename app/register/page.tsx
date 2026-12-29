"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FiAward,
  FiArrowRight,
  FiBookOpen,
  FiCheckCircle,
  FiEye,
  FiEyeOff,
  FiLock,
  FiMail,
  FiUser,
} from "react-icons/fi";
import AuthShell from "@/app/components/AuthShell";
import OtpStep from "@/app/components/OtpStep";
import SocialAuthButtons from "@/app/components/SocialAuthButtons";
import { t, useSiteLocale } from "@/app/lib/site-i18n";

const ROLES = [
  {
    id: "STUDENT",
    label: "Student",
    description: "Find a tutor and book lessons",
    icon: FiBookOpen,
  },
  {
    id: "TEACHER",
    label: "Teacher",
    description: "Apply to teach on CoachPlus",
    icon: FiAward,
  },
] as const;

type RoleId = (typeof ROLES)[number]["id"];

export default function RegisterPage() {
  const locale = useSiteLocale();
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<RoleId>("STUDENT");
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<"form" | "otp" | "submitted">("form");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password !== confirm) {
      setError(t(locale, "Passwords do not match."));
      return;
    }
    if (password.length < 8) {
      setError(t(locale, "Password must be at least 8 characters."));
      return;
    }
    if (!agreed) {
      setError(t(locale, "Please accept the terms to continue."));
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password, role, agreedToTerms: agreed }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(t(locale, data.error || "Couldn't create your account. Please try again."));
        return;
      }

      if (data.requiresApproval) {
        setStage("submitted");
        return;
      }
      setStage("otp");
    } catch {
      setError(t(locale, "Couldn't reach the server. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  }

  function finishLogin(info: {
    isFirstLogin?: boolean;
    onboardingComplete?: boolean;
    role?: string;
  }) {
    const finalRole = info.role || role;
    if (info.onboardingComplete === false) {
      router.push("/onboarding");
    } else {
      router.push(finalRole === "TEACHER" ? "/teacher" : "/student");
    }
    router.refresh();
  }

  return (
    <AuthShell mode="register">
      {stage === "submitted" ? (
        <div className="flex flex-col items-center py-6 text-center">
          <div className="grid size-16 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
            <FiCheckCircle className="size-8" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-[-0.03em] text-[#21121f]">
            {t(locale, "Application received")}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            {t(locale, "Thanks ")}
            {name.split(" ")[0] || t(locale, "there")}
            {t(
              locale,
              " — our team will review your teaching application and email you once a decision is made. There is no account to sign into yet.",
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-6 py-3 text-sm font-bold text-white"
            >
              {t(locale, "Back Home")}
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center rounded-xl border border-slate-300 px-6 py-3 text-sm font-semibold text-[#21121f]"
            >
              {t(locale, "Log in")}
            </Link>
          </div>
        </div>
      ) : stage === "otp" ? (
        <OtpStep
          email={email}
          purpose="register"
          role={role}
          onVerified={finishLogin}
          onBack={() => setStage("form")}
        />
      ) : (
        <>
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">
              Join CoachPlus Academy
            </p>
            <h1 className="mt-2 text-[28.8px] font-extrabold tracking-[-0.04em] text-[#21121f]">
              {t(locale, "Create your account")}
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {t(locale, "Join CoachPlus Academy in a couple of minutes")}
            </p>
          </div>

          <SocialAuthButtons compact />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {ROLES.map((item) => {
                const active = role === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setRole(item.id)}
                    className={`rounded-2xl border-2 p-3.5 text-left transition ${
                      active
                        ? "border-[#E91E63] bg-[#FFF0F5] shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <span
                      className={`grid size-9 place-items-center rounded-xl ${
                        active
                          ? "bg-gradient-to-br from-[#FF5733] to-[#E91E63] text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className={`mt-2 block text-sm font-bold ${active ? "text-[#C2185B]" : "text-[#21121f]"}`}>
                      {t(locale, item.label)}
                    </span>
                    <span className="mt-0.5 block text-[9px] leading-snug text-slate-500">
                      {item.description}
                    </span>
                  </button>
                );
              })}
            </div>

            {role === "TEACHER" && (
              <p className="rounded-xl border border-[#FFD1E2] bg-[#FFF7FA] px-3.5 py-3 text-xs leading-relaxed text-slate-600">
                {t(
                  locale,
                  "Teaching applications are reviewed by our team before an account is created, so you will receive an email once you are approved.",
                )}
              </p>
            )}

            <div>
              <label htmlFor="name" className="mb-1.5 block text-sm font-semibold text-[#21121f]">
                {t(locale, "Full name")}
              </label>
              <div className="relative">
                <FiUser className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="name"
                  type="text"
                  required
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your full name"
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-[#21121f]">
                {t(locale, "Email")}
              </label>
              <div className="relative">
                <FiMail className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-[#21121f]">
                  {t(locale, "Password")}
                </label>
                <div className="relative">
                  <FiLock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-10 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={t(locale, showPassword ? "Hide password" : "Show password")}
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-[#E91E63]"
                  >
                    {showPassword ? <FiEyeOff className="size-4.5" /> : <FiEye className="size-4.5" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="confirm" className="mb-1.5 block text-sm font-semibold text-[#21121f]">
                  {t(locale, "Confirm password")}
                </label>
                <div className="relative">
                  <FiLock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="confirm"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Repeat password"
                    className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-500">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-[#E91E63]"
              />
              <span>
                {t(locale, "I agree to the ")}{" "}
                <Link href="/terms-of-service" className="font-semibold text-[#E91E63] hover:underline">
                  {t(locale, "Terms of Service")}
                </Link>{" "}
                {t(locale, " and ")}{" "}
                <Link href="/privacy-policy" className="font-semibold text-[#E91E63] hover:underline">
                  {t(locale, "Privacy Policy")}
                </Link>
                .
              </span>
            </label>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-5 text-sm font-bold text-white shadow-lg shadow-[#E91E63]/20 transition hover:brightness-105 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : (
                <>
                  {t(locale, "Create account")}
                  <FiArrowRight className="size-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-500">
            {t(locale, "Already have an account?")}{" "}
            <Link href="/login" className="font-semibold text-[#E91E63] hover:underline">
              {t(locale, "Sign in")}
            </Link>
          </p>
        </>
      )}
    </AuthShell>
  );
}
