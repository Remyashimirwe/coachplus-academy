"use client";

import { t, useSiteLocale } from "@/app/lib/site-i18n";

function startOAuth(provider: "google" | "facebook" | "apple") {
  const next = new URLSearchParams(window.location.search).get("next");
  const safeNext =
    next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const query = safeNext ? `?next=${encodeURIComponent(safeNext)}` : "";
  window.location.href = `/api/auth/oauth/${provider}${query}`;
}

export default function SocialAuthButtons({ compact = false }: { compact?: boolean }) {
  const locale = useSiteLocale();
  const buttonClass = `flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white font-semibold text-[#21121f] shadow-sm transition hover:border-[#E91E63]/50 hover:bg-[#FFF7FA] active:scale-[0.99] ${
    compact ? "h-11 text-sm" : "h-12 text-sm"
  }`;

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => startOAuth("google")}
        className={buttonClass}
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <path fill="#4285F4" d="M21.35 11.1h-9.18v2.98h5.18c-.22 1.12-.9 2.07-1.92 2.71v2.25h3.1c1.82-1.67 2.87-4.14 2.87-7.06 0-.66-.06-1.3-.17-1.88z" />
          <path fill="#34A853" d="M12.17 22c2.6 0 4.78-.86 6.37-2.34l-3.1-2.4c-.86.58-1.96.92-3.27.92-2.52 0-4.65-1.7-5.41-3.99H3.55v2.48A9.97 9.97 0 0 0 12.17 22z" />
          <path fill="#FBBC05" d="M6.76 14.19a5.99 5.99 0 0 1 0-3.84V7.87H3.55a9.99 9.99 0 0 0 0 8.95l3.21-2.63z" />
          <path fill="#EA4335" d="M12.17 5.82c1.41 0 2.68.49 3.68 1.44l2.76-2.76C16.95 2.95 14.77 2 12.17 2A9.97 9.97 0 0 0 3.55 7.87l3.21 2.48c.76-2.29 2.89-3.99 5.41-3.99z" />
        </svg>
        <span>{t(locale, "Continue with Google")}</span>
      </button>

      <button
        type="button"
        onClick={() => startOAuth("facebook")}
        className={buttonClass}
      >
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <circle cx="12" cy="12" r="12" fill="#1877F2" />
          <path
            fill="#fff"
            d="M15.9 12.55h-2.38v6.95h-2.9v-6.95H8.9V10h1.72V8.72c0-2.04.94-3.16 3.25-3.16h1.93v2.56h-1.38c-.73 0-.82.27-.82.8V10h2.25l-.3 2.55z"
          />
        </svg>
        <span>{t(locale, "Continue with Facebook")}</span>
      </button>

      <button
        type="button"
        onClick={() => startOAuth("apple")}
        className={buttonClass}
      >
        <svg viewBox="0 0 24 24" className="size-5 fill-[#21121f]" aria-hidden="true">
          <path d="M16.365 12.79c-.02-2.06 1.68-3.05 1.76-3.1-0.96-1.4-2.45-1.59-2.98-1.61-1.27-.13-2.48.75-3.12.75-.64 0-1.63-.73-2.68-.71-1.38.02-2.65.8-3.36 2.03-1.43 2.48-.37 6.16 1.03 8.18.68.99 1.49 2.1 2.55 2.06 1.02-.04 1.41-.66 2.65-.66s1.59.66 2.68.64c1.11-.02 1.81-1 2.48-1.99.78-1.14 1.1-2.25 1.12-2.31-.02-.01-2.15-.83-2.17-3.28zM14.32 6.63c.56-.68.94-1.63.84-2.57-.81.03-1.79.54-2.37 1.22-.52.6-.98 1.57-.86 2.5.9.07 1.83-.46 2.39-1.15z" />
        </svg>
        <span>{t(locale, "Continue with Apple")}</span>
      </button>

      <div className="flex items-center gap-3 py-1">
        <span className="h-px flex-1 bg-slate-200" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
          {t(locale, "or")}
        </span>
        <span className="h-px flex-1 bg-slate-200" />
      </div>
    </div>
  );
}
