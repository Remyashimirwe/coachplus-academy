"use client";

import Link from "next/link";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FiExternalLink, FiLogOut, FiMenu, FiX } from "react-icons/fi";
import type { IconType } from "react-icons";
import posthog from "posthog-js";
import { logout } from "@/app/lib/auth-actions";

export type AppNavItem = {
  id: string;
  label: string;
  shortLabel?: string;
  icon: IconType;
  href: string;
  section?: string;
  aliases?: string[];
};

type AppUser = {
  name: string;
  role: string;
  email: string;
  image?: string | null;
};

function Avatar({ user, className = "size-10" }: { user: AppUser; className?: string }) {
  const [broken, setBroken] = useState(false);
  const photo = (user.image || "").trim();
  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt={user.name}
        onError={() => setBroken(true)}
        className={`${className} rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      className={`${className} flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF8A65] via-[#E91E63] to-[#8E24AA] text-sm font-bold text-white`}
    >
      {(user.name || "U").trim().charAt(0).toUpperCase()}
    </span>
  );
}

function isActivePath(pathname: string, href: string, aliases: string[] = []) {
  const cleanPath = pathname.replace(/^\/(en|fr)(?=\/|$)/, "") || "/";
  if (href === "/student" || href === "/teacher") return cleanPath === href;
  const matches = [href, ...aliases];
  return matches.some(
    (path) => cleanPath === path || cleanPath.startsWith(`${path}/`),
  );
}

export default function AppShell({
  children,
  user,
  navItems,
  workspaceLabel,
}: {
  children: ReactNode;
  user: AppUser;
  navItems: AppNavItem[];
  workspaceLabel: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [displayUser, setDisplayUser] = useState<AppUser>(user);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await fetch("/api/account", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled || !data) return;
        setDisplayUser({
          name: data.name ?? user.name,
          email: data.email ?? user.email,
          role: data.role ?? user.role,
          image: data.image ?? null,
        });
      } catch {
        // Keep the server-rendered user when account refresh fails.
      }
    };
    void refresh();
    const onUpdated = () => void refresh();
    window.addEventListener("account:updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("account:updated", onUpdated);
    };
  }, [user]);

  useEffect(() => {
    const timer = setTimeout(() => setMobileOpen(false), 0);
    return () => clearTimeout(timer);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = original;
    };
  }, [mobileOpen]);

  const activeItem = useMemo(
    () =>
      navItems.find((item) => isActivePath(pathname, item.href, item.aliases)) ??
      navItems[0],
    [navItems, pathname],
  );

  const groups = useMemo(() => {
    const map = new Map<string, AppNavItem[]>();
    for (const item of navItems) {
      const section = item.section || "Main";
      const list = map.get(section) || [];
      list.push(item);
      map.set(section, list);
    }
    return Array.from(map.entries());
  }, [navItems]);

  const handleLogout = async () => {
    posthog.reset();
    await logout();
    router.push("/login");
    router.refresh();
  };

  const sidebar = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-[72px] items-center justify-between border-b border-slate-100 px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <img src="/logo.png" alt="CoachPlus Academy" className="size-9 object-contain" />
          <span className="text-[15.3px] font-bold tracking-[-0.04em] text-[#16121A]">
            CoachPlus <span className="text-[#E91E63]">Academy</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close menu"
        >
          <FiX className="size-5" />
        </button>
      </div>

      <div className="border-b border-slate-100 px-5 py-4">
        <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">
          {workspaceLabel}
        </p>
        <div className="mt-3 flex items-center gap-3 rounded-2xl bg-[#fff7fa] p-3">
          <Avatar user={displayUser} className="size-10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#16121A]">{displayUser.name}</p>
            <p className="truncate text-[9.9px] text-slate-500">{displayUser.email}</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {groups.map(([section, items]) => (
          <div key={section}>
            <p className="px-3 pb-1.5 text-[9px] font-bold uppercase tracking-[0.15em] text-slate-400">
              {section}
            </p>
            <div className="space-y-1">
              {items.map((item) => {
                const active = activeItem?.id === item.id;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                      active
                        ? "bg-[#FFE4EF] text-[#16121A]"
                        : "text-slate-600 hover:bg-slate-50 hover:text-[#16121A]"
                    }`}
                  >
                    <Icon className={`size-[18px] ${active ? "text-[#C2185B]" : "text-slate-400"}`} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-1 border-t border-slate-100 p-3">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-[#16121A]"
        >
          <FiExternalLink className="size-[18px] text-slate-400" />
          Visit live site
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600"
        >
          <FiLogOut className="size-[18px]" />
          Sign out
        </button>
      </div>
    </div>
  );

  const mobileNav = navItems.slice(0, 5);

  return (
    <div className="min-h-screen bg-[#FBFAFC] text-[#16121A]">
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[264px] border-r border-slate-100 lg:block">
        {sidebar}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-[286px] max-w-[86vw] shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 lg:hidden"
                aria-label="Open menu"
              >
                <FiMenu className="size-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold text-[#16121A]">
                  {activeItem?.label || workspaceLabel}
                </h1>
                <p className="truncate text-[9.9px] text-slate-400">
                  CoachPlus Academy · {workspaceLabel}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Avatar user={displayUser} className="size-9" />
              <div className="hidden min-w-0 sm:block">
                <p className="max-w-[160px] truncate text-xs font-bold text-[#16121A]">
                  {displayUser.name}
                </p>
                <p className="text-[9px] uppercase tracking-wide text-slate-400">
                  {displayUser.role}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1280px] px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-10">
          {children}
        </main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-100 bg-white/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-xl lg:hidden">
        <div className="flex items-center justify-around">
          {mobileNav.map((item) => {
            const active = activeItem?.id === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                href={item.href}
                className={`flex min-w-[58px] flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[9px] font-semibold ${
                  active ? "text-[#C2185B]" : "text-slate-500"
                }`}
              >
                <Icon className="size-5" />
                <span className="max-w-[72px] truncate">{item.shortLabel ?? item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
