"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { FiLogOut, FiMenu, FiUser, FiX } from "react-icons/fi";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { getSession, logout } from "@/app/lib/auth-actions";

const navLinks = [
  { label: "Find tutors", href: "/tutors" },
  { label: "Programs", href: "/programs" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Become a tutor", href: "/become-a-teacher" },
];

type Locale = "en" | "fr";
type NavUser = { name: string; email: string; role: string };

function persistLocale(nextLocale: Locale) {
  document.cookie = `site-locale=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax${
    window.location.protocol === "https:" ? "; Secure" : ""
  }`;
  document.documentElement.lang = nextLocale;
  window.dispatchEvent(new Event("site-locale-change"));
}

const navLabels: Record<Locale, Record<string, string>> = {
  en: {
    "Find tutors": "Find tutors",
    Programs: "Programs",
    "How it works": "How it works",
    "Become a tutor": "Become a tutor",
    "Log in": "Log in",
  },
  fr: {
    "Find tutors": "Trouver un tuteur",
    Programs: "Programmes",
    "How it works": "Comment ça marche",
    "Become a tutor": "Devenir tuteur",
    "Log in": "Connexion",
  },
};

function localeFromPath(pathname: string): Locale | null {
  const match = pathname.match(/^\/(en|fr)(?=\/|$)/)?.[1];
  return match === "en" || match === "fr" ? match : null;
}

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState<NavUser | null>(null);
  const [locale, setLocale] = useState<Locale>("en");
  const activePath = pathname.replace(/^\/(en|fr)(?=\/|$)/, "") || "/";

  useEffect(() => {
    const timer = setTimeout(() => {
      const pathLocale = localeFromPath(pathname);
      const cookieLocale = document.cookie
        .split("; ")
        .find((cookie) => cookie.startsWith("site-locale="))
        ?.split("=")[1];
      const preferred = pathLocale ?? (cookieLocale === "fr" ? "fr" : "en");
      setLocale(preferred);
      document.documentElement.lang = preferred;
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    const fetchSession = async () => {
      const session = await getSession();
      if (session?.user) {
        setUser(session.user);
        const distinctId = String(session.user.id);
        if (posthog.get_distinct_id() !== distinctId) {
          posthog.identify(distinctId, {
            email: session.user.email,
            name: session.user.name,
            role: session.user.role,
          });
        }
      } else {
        setUser(null);
      }
    };
    fetchSession();
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [menuOpen]);

  const switchLanguage = (nextLocale: Locale) => {
    persistLocale(nextLocale);
    setLocale(nextLocale);
    router.push(`/${nextLocale}${activePath === "/" ? "" : activePath}`);
  };

  const handleLogout = async () => {
    posthog.reset();
    await logout();
    setUser(null);
    router.push("/");
    router.refresh();
  };

  const hiddenRoutes = [
    "/admin",
    "/teacher",
    "/student",
    "/setup-password",
    "/accept-invite",
    "/onboarding",
    "/login",
    "/register",
    "/checkout",
  ];
  const shouldHide = hiddenRoutes.some(
    (route) => activePath === route || activePath.startsWith(`${route}/`),
  );
  if (shouldHide) return null;

  const isHomePage = activePath === "/";
  const overHero = isHomePage && !scrolled;
  const isActive = (href: string) => {
    if (href === "/") return activePath === "/";
    if (href.startsWith("/#")) return isHomePage;
    return activePath === href || activePath.startsWith(`${href}/`);
  };
  const dashboardHref = user
    ? isAdminRole(user.role)
      ? "/admin"
      : user.role === "TEACHER"
        ? "/teacher"
        : "/student"
    : "/login";

  return (
    <header
      className={`fixed inset-x-0 top-0 z-[60] transition-all duration-300 ${
        overHero
          ? "bg-transparent"
          : "border-b border-slate-100 bg-white/95 shadow-[0_2px_18px_rgba(15,23,42,0.06)] backdrop-blur-xl"
      }`}
    >
      <nav className="mx-auto flex h-[72px] max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <Image
            src="/logo.png"
            alt="CoachPlus Academy"
            width={44}
            height={44}
            sizes="40px"
            className="size-9 rounded-xl object-cover shadow-sm ring-1 ring-white/30 sm:size-10"
          />
          <span
            className={`text-[17.1px] font-bold tracking-[-0.04em] transition-colors ${
              overHero ? "text-white" : "text-[#21121f]"
            }`}
          >
            CoachPlus{" "}
            <span className={overHero ? "text-[#FFD1E2]" : "text-[#E91E63]"}>
              Academy
            </span>
          </span>
        </Link>

        <div className="hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`rounded-lg px-3.5 py-2 text-[12.6px] font-semibold transition ${
                isActive(link.href)
                  ? overHero
                    ? "text-white underline decoration-2 underline-offset-[10px]"
                    : "text-[#21121f] underline decoration-2 decoration-[#E91E63] underline-offset-[10px]"
                  : overHero
                    ? "text-white/85 hover:bg-white/10 hover:text-white"
                    : "text-[#21121f]/80 hover:text-[#21121f]"
              }`}
            >
              {navLabels[locale][link.label] ?? link.label}
            </Link>
          ))}
        </div>

        <div className="hidden items-center gap-2.5 lg:flex">
          <div
            className={`flex items-center rounded-lg border p-0.5 ${
              overHero
                ? "border-white/35 bg-white/10"
                : "border-slate-200 bg-white"
            }`}
          >
            {(["en", "fr"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-label={option === "en" ? "English" : "Français"}
                aria-pressed={locale === option}
                onClick={() => switchLanguage(option)}
                className={`rounded-md px-2.5 py-1.5 text-[10.8px] font-bold transition ${
                  locale === option
                    ? overHero
                      ? "bg-white text-[#21121f]"
                      : "bg-[#21121f] text-white"
                    : overHero
                      ? "text-white/90 hover:bg-white/10"
                      : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                {option.toUpperCase()}
              </button>
            ))}
          </div>

          {user ? (
            <>
              <Link
                href={dashboardHref}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
                  overHero
                    ? "border-white text-white hover:bg-white hover:text-[#21121f]"
                    : "border-[#21121f] text-[#21121f] hover:bg-[#21121f] hover:text-white"
                }`}
              >
                <FiUser className="size-4" />
                <span className="max-w-[120px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                title="Logout"
                className={`rounded-xl p-2.5 transition ${
                  overHero
                    ? "text-white/90 hover:bg-white/10 hover:text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-red-600"
                }`}
              >
                <FiLogOut className="size-5" />
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className={`inline-flex items-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold transition ${
                overHero
                  ? "border-white text-white hover:bg-white hover:text-[#21121f]"
                  : "border-[#21121f] text-[#21121f] hover:bg-[#21121f] hover:text-white"
              }`}
            >
              <FiUser className="size-4" />
              {navLabels[locale]["Log in"]}
            </Link>
          )}
        </div>

        <button
          type="button"
          aria-label="Open menu"
          onClick={() => setMenuOpen((open) => !open)}
          className={`rounded-lg border p-2 lg:hidden ${
            overHero
              ? "border-white/40 bg-white/10 text-white"
              : "border-slate-200 bg-white text-[#21121f]"
          }`}
        >
          {menuOpen ? <FiX className="size-5" /> : <FiMenu className="size-5" />}
        </button>
      </nav>

      {menuOpen && (
        <div className="border-t border-slate-100 bg-white px-4 py-5 shadow-xl lg:hidden">
          <div className="flex flex-col gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 text-base font-semibold text-[#16121A] hover:bg-slate-50"
              >
                {navLabels[locale][link.label] ?? link.label}
              </Link>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
            <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
              {(["en", "fr"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => switchLanguage(option)}
                  className={`rounded-md px-3 py-2 text-xs font-bold ${
                    locale === option
                      ? "bg-[#16121A] text-white"
                      : "text-slate-500"
                  }`}
                >
                  {option.toUpperCase()}
                </button>
              ))}
            </div>
            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  href={dashboardHref}
                  onClick={() => setMenuOpen(false)}
                  className="rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-xl border border-slate-200 p-2.5 text-slate-600"
                  aria-label="Logout"
                >
                  <FiLogOut className="size-5" />
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl border border-[#16121A] px-4 py-2.5 text-sm font-semibold text-[#16121A]"
              >
                {navLabels[locale]["Log in"]}
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
