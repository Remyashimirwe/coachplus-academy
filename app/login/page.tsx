"use client";

import { useEffect, useState } from "react";
import { isAdminRole } from "@/app/lib/admin-permissions";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiEye, FiEyeOff } from "react-icons/fi";
import posthog from "posthog-js";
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
    <main className="min-h-screen bg-white px-5 py-10 text-[#16121A] sm:px-6">
      <div className="mx-auto w-full max-w-[440px] pt-2 sm:pt-8">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-[#16121A]">
          <img src="/festive.png" alt="CoachPlus Academy" className="size-8 rounded-lg object-contain" />
          CoachPlus Academy
        </Link>

        {stage === "otp" ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <OtpStep
              email={pendingEmail}
              onVerified={finishLogin}
              onBack={() => {
                setStage("credentials");
                setError("");
              }}
            />
          </div>
        ) : (
          <>
            <h1 className="text-[32px] font-bold tracking-[-0.03em] text-[#16121A]">
              {t(locale, "Log in")}
            </h1>
            <p className="mt-3 text-sm text-slate-600">
              <Link href="/register" className="underline underline-offset-2 hover:text-[#E91E63]">
                {t(locale, "Sign up as a student")}
              </Link>{" "}
              {t(locale, "or")}{" "}
              <Link href="/become-a-teacher" className="underline underline-offset-2 hover:text-[#E91E63]">
                {t(locale, "Sign up as a tutor")}
              </Link>
            </p>

            <div className="mt-7">
              <SocialAuthButtons />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-[#16121A]">
                  {t(locale, "Email")}
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t(locale, "Your email")}
                  className="h-12 w-full rounded-lg border border-[#9ca3af] bg-white px-3.5 text-[15px] text-[#16121A] placeholder:text-slate-400 outline-none transition focus:border-[#16121A] focus:ring-2 focus:ring-[#16121A]/10"
                />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-[#16121A]">
                  {t(locale, "Password")}
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t(locale, "Your password")}
                    className="h-12 w-full rounded-lg border border-[#9ca3af] bg-white px-3.5 pr-11 text-[15px] text-[#16121A] placeholder:text-slate-400 outline-none transition focus:border-[#16121A] focus:ring-2 focus:ring-[#16121A]/10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={t(locale, "Toggle password visibility")}
                    className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-slate-500 hover:text-[#16121A]"
                  >
                    {showPassword ? <FiEyeOff className="size-5" /> : <FiEye className="size-5" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm font-medium text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center rounded-lg bg-[#16121A] px-5 text-sm font-semibold text-white transition hover:bg-[#2a2430] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <span className="size-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                ) : (
                  t(locale, "Log in")
                )}
              </button>
            </form>

            <div className="mt-4 text-sm">
              <Link
                href="/forgot-password"
                className="underline underline-offset-2 text-[#16121A] hover:text-[#E91E63]"
              >
                {t(locale, "Forgot your password?")}
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
