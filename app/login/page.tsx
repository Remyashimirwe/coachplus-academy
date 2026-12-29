"use client";

import { useEffect, useState } from "react";
import { isAdminRole } from "@/app/lib/admin-permissions";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiEye, FiEyeOff, FiLock, FiMail } from "react-icons/fi";
import posthog from "posthog-js";
import AuthShell from "@/app/components/AuthShell";
import OtpStep from "@/app/components/OtpStep";
import SocialAuthButtons from "@/app/components/SocialAuthButtons";
import { t, useSiteLocale } from "@/app/lib/site-i18n";

function safeNextPath(fallback: string) {
  if (typeof window === "undefined") return fallback;
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  return next;
}

function destinationForRole(role: string) {
  if (isAdminRole(role)) return "/admin";
  if (role === "TEACHER") return "/teacher";
  return "/student";
}

export default function LoginPage() {
  const locale = useSiteLocale();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [stage, setStage] = useState<"credentials" | "otp">("credentials");
  const [pendingEmail, setPendingEmail] = useState("");
  const router = useRouter();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("oauth_error");
    if (!oauthError) return;
    const messages: Record<string, string> = {
      unsupported: "That sign-in provider is not supported.",
      google_not_configured: "Google sign-in is not configured yet.",
      facebook_not_configured: "Facebook sign-in is not configured yet.",
      apple_not_configured: "Apple sign-in is not configured yet.",
    };
    const timer = setTimeout(() => {
      setError(messages[oauthError] || "We could not complete social sign-in. Please try again.");
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const finishLogin = (info: {
    isFirstLogin: boolean;
    onboardingComplete?: boolean;
    role?: string;
  }) => {
    const role = info.role || "STUDENT";
    const destination = destinationForRole(role);
    if (info.isFirstLogin) {
      router.push("/setup-password");
    } else if (info.onboardingComplete === false) {
      router.push("/onboarding");
    } else {
      router.push(safeNextPath(destination));
    }
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.message || data.error || "Invalid credentials");
        return;
      }

      if (data.requiresVerification) {
        setPendingEmail(data.email || email);
        setStage("otp");
        return;
      }

      if (data.user?.id) {
        posthog.identify(String(data.user.id), {
          email: data.user.email,
          name: data.user.name,
          role: data.user.role,
        });
        posthog.capture("user_logged_in", {
          role: data.user.role,
          authentication_method: "password_fallback",
        });
      }
      finishLogin({
        isFirstLogin: data.isFirstLogin === true,
        onboardingComplete: data.onboardingComplete !== false,
        role: data.user?.role,
      });
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell mode="login">
      {stage === "otp" ? (
        <OtpStep
          email={pendingEmail}
          onVerified={finishLogin}
          onBack={() => {
            setStage("credentials");
            setError("");
          }}
        />
      ) : (
        <>
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#E91E63]">
              Welcome back
            </p>
            <h1 className="mt-2 text-[28.8px] font-extrabold tracking-[-0.04em] text-[#21121f]">
              {t(locale, "Log in")}
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {t(locale, "Sign in")} to continue your learning journey.
            </p>
          </div>

          <SocialAuthButtons compact />

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                  placeholder={t(locale, "Your email")}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3.5 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-semibold text-[#21121f]">
                  {t(locale, "Password")}
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-semibold text-[#E91E63] hover:underline"
                >
                  {t(locale, "Forgot your password?")}
                </Link>
              </div>
              <div className="relative">
                <FiLock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t(locale, "Your password")}
                  className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-11 text-[13.5px] text-[#21121f] outline-none transition placeholder:text-slate-400 focus:border-[#E91E63] focus:ring-2 focus:ring-[#E91E63]/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={t(locale, "Toggle password visibility")}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-400 hover:text-[#E91E63]"
                >
                  {showPassword ? <FiEyeOff className="size-5" /> : <FiEye className="size-5" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-5 text-sm font-bold text-white shadow-lg shadow-[#E91E63]/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
              ) : (
                t(locale, "Log in")
              )}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
            <Link href="/register" className="font-semibold text-[#E91E63] hover:underline">
              {t(locale, "Sign up as a student")}
            </Link>{" "}
            {t(locale, "or")}{" "}
            <Link href="/become-a-teacher" className="font-semibold text-[#E91E63] hover:underline">
              {t(locale, "Sign up as a tutor")}
            </Link>
          </div>
        </>
      )}
    </AuthShell>
  );
}
