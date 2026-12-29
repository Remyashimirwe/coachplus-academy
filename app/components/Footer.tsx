"use client";

import Link from "next/link";
import Image from "next/image";
import { CONTACT_PHONE, CONTACT_PHONE_DISPLAY, WHATSAPP_PHONE } from "@/app/lib/constants";

import { useState, useEffect } from "react";
import { FaWhatsapp, FaPhoneAlt } from "react-icons/fa";
import { FiArrowUpRight, FiCode, FiMail } from "react-icons/fi";
import { getSession } from "@/app/lib/auth-actions";
import PlayStoreButton from "./PlayStoreButton";
import { t, useSiteLocale } from "../lib/site-i18n";

const DEVELOPER_NAME = "Remy Ashimirwe";
const DEVELOPER_EMAIL = "remyashim@outlook.com";

const footerGroups = [
  {
    title: "Platform",
    links: [
      { label: "Home", href: "/" },
      { label: "Find tutors", href: "/tutors" },
      { label: "Categories", href: "/programs" },
      { label: "How It Works", href: "/how-it-works" },
      { label: "Why Choose Us", href: "/why-choose-us" },
      { label: "Become a Teacher", href: "/become-a-teacher" },
      { label: "Application Status", href: "/application-status" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy-policy" },
      { label: "Terms of Service", href: "/terms-of-service" },
      { label: "Cookie Policy", href: "/cookie-policy" },
    ],
  },
];

export default function Footer() {
  const locale = useSiteLocale();
  const [user, setUser] = useState<{ email?: string; role?: string } | null>(null);

  useEffect(() => {
    const fetchSession = async () => {
      const session = await getSession();
      if (session) setUser(session.user);
    };
    fetchSession();
  }, []);

  return (
    <footer className="relative overflow-hidden bg-[#120d16] text-white">
      <div className="h-1 w-full bg-gradient-to-r from-[#FF5733] via-[#E91E63] to-[#7B1FA2]" />
      <div className="pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-[#E91E63]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-0 size-80 rounded-full bg-[#7B1FA2]/15 blur-3xl" />

      <div className="relative mx-auto max-w-7xl px-5 py-14 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.45fr_1fr_0.8fr_1.15fr]">
          <div>
            <Link href="/" className="group flex w-fit items-center gap-3">
              <Image
                src="/logo.png"
                alt="CoachPlus Academy"
                width={44}
                height={44}
                sizes="44px"
                className="size-11 rounded-2xl object-contain ring-1 ring-white/15 transition-transform group-hover:scale-105"
              />
              <span className="text-[21px] font-semibold tracking-tight text-white">
                CoachPlus <span className="text-[#FF6B8E]">Academy</span>
              </span>
            </Link>
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-white/55">
              {t(locale, "Your Success Starts with the Right Coach.")}
            </p>
            <div className="mt-6">
              <p className="mb-3 text-xs font-medium text-white/45">
                {t(locale, "Learn on the go — get the CoachPlus app.")}
              </p>
              <PlayStoreButton variant="outline" className="min-h-[46px] px-4" />
            </div>
          </div>

          {footerGroups.map((group) => {
            const filteredLinks = user && group.title === "Platform"
              ? group.links.filter(link => link.label !== "How It Works" && link.label !== "Why Choose Us")
              : group.links;

            return (
              <div key={group.title}>
                <h3 className="mb-5 text-xs font-semibold uppercase tracking-[0.18em] text-white/40">
                  {t(locale, group.title)}
                </h3>
                <ul className="flex flex-col gap-3">
                  {filteredLinks.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className="group inline-flex items-center gap-1 text-sm text-white/65 transition hover:text-white"
                      >
                        {t(locale, link.label)}
                        <FiArrowUpRight className="size-3 opacity-0 transition group-hover:opacity-60" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-sm">
            <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-white/40">
              {t(locale, "Contact")}
            </h3>
            <div className="mt-4 space-y-3">
              <a
                href={`tel:${CONTACT_PHONE}`}
                className="flex items-center gap-3 text-sm text-white/70 transition hover:text-white"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-[#FF8FB3]">
                  <FaPhoneAlt className="size-3.5" />
                </span>
                <span>{CONTACT_PHONE_DISPLAY}</span>
              </a>
              <a
                href={`https://wa.me/${WHATSAPP_PHONE}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 text-sm text-white/70 transition hover:text-white"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/10 text-[#25D366]">
                  <FaWhatsapp className="size-4" />
                </span>
                <span>WhatsApp</span>
              </a>
            </div>

            <div className="mt-5 border-t border-white/10 pt-4">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/35">
                <FiCode className="size-3" /> {t(locale, "Developer")}
              </p>
              <a
                href={`mailto:${DEVELOPER_EMAIL}`}
                className="group mt-2 flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 transition hover:border-[#E91E63]/60 hover:bg-[#E91E63]/10"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-white">
                    {DEVELOPER_NAME}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 text-[11px] text-white/45">
                    <FiMail className="size-3" />
                    {DEVELOPER_EMAIL}
                  </span>
                </span>
                <FiArrowUpRight className="size-4 shrink-0 text-white/40 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#FF8FB3]" />
              </a>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-white/40 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
          <p>&copy; 2026 CoachPlus Academy. {t(locale, "All rights reserved.")}</p>
          <p className="flex items-center gap-1.5">
            <span>{t(locale, "Designed & developed by")}</span>
            <a
              href={`mailto:${DEVELOPER_EMAIL}`}
              className="font-semibold text-white/75 underline decoration-[#E91E63]/50 underline-offset-4 transition hover:text-[#FF8FB3]"
            >
              {DEVELOPER_NAME}
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}
