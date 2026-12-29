"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  FiAward,
  FiGlobe,
  FiMessageCircle,
  FiStar,
} from "react-icons/fi";
import { PiSealCheckBold } from "react-icons/pi";
import { resolveCountryCode, resolveCountryFlag } from "@/app/lib/country-flag";

export function VerifiedBadge({ className = "size-[18px]" }: { className?: string }) {
  return (
    <PiSealCheckBold
      className={`${className} shrink-0 text-[#0E9F6E]`}
      aria-label="Verified tutor"
    />
  );
}

export function CountryFlag({
  country,
  countryFlag,
  className = "h-[16px] w-[23px]",
}: {
  country?: string | null;
  countryFlag?: string | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const code = resolveCountryCode(country, countryFlag);
  if (code && !broken) {
    return (
      <img
        src={`https://flagcdn.com/w40/${code}.png`}
        alt={country || "Country flag"}
        title={country || undefined}
        onError={() => setBroken(true)}
        className={`${className} shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_rgba(15,23,42,0.08)]`}
      />
    );
  }
  return (
    <span className="leading-none" title={country || undefined}>
      {resolveCountryFlag(country, countryFlag)}
    </span>
  );
}

export type TutorSummary = {
  id: string;
  userId?: number;
  name: string;
  headline?: string;
  subheadline?: string;
  bio?: string;
  country?: string;
  countryFlag?: string;
  photoUrl?: string | null;
  introVideoUrl?: string | null;
  introVideoThumbnail?: string | null;
  primarySubject?: string;
  specialties?: string[];
  languages?: { name: string; level?: string }[];
  pricePerLesson?: number;
  currency?: string;
  lessonDurationMinutes?: number;
  rating?: number;
  reviewCount?: number;
  studentCount?: number;
  lessonCount?: number;
  experienceLabel?: string;
  experienceYears?: number;
  deliveryModes?: string[];
  availability?: { dayOfWeek: number; startTime: string; endTime: string }[];
  blockedDates?: string[];
};

export function formatMoney(amount: number, currency = "RWF") {
  return `${currency} ${Math.round(amount).toLocaleString("en-US")}`;
}

export function TutorAvatar({
  tutor,
  className = "size-24 rounded-2xl",
  textClassName = "text-2xl",
}: {
  tutor: Pick<TutorSummary, "name" | "photoUrl">;
  className?: string;
  textClassName?: string;
}) {
  const [broken, setBroken] = useState(false);
  const photo = (tutor.photoUrl || "").trim();
  const initials = tutor.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("") || "T";

  if (photo && !broken) {
    return (
      <img
        src={photo}
        alt={tutor.name}
        onError={() => setBroken(true)}
        className={`${className} bg-slate-100 object-cover object-top`}
      />
    );
  }
  return (
    <div
      className={`${className} ${textClassName} flex shrink-0 items-center justify-center bg-gradient-to-br from-[#FF8A65] via-[#E91E63] to-[#8E24AA] font-bold text-white`}
    >
      {initials}
    </div>
  );
}

export default function TutorCard({
  tutor,
  selected = false,
  onSelect,
  onMessage,
  messaging = false,
  profileBasePath = "/tutors",
}: {
  tutor: TutorSummary;
  selected?: boolean;
  onSelect?: (tutor: TutorSummary) => void;
  onMessage?: (tutor: TutorSummary) => void;
  messaging?: boolean;
  profileBasePath?: string;
}) {
  const router = useRouter();
  const experience =
    tutor.experienceLabel ||
    (tutor.experienceYears ? `${tutor.experienceYears}+ years experience` : "");
  const languageNames = (tutor.languages || [])
    .slice(0, 3)
    .map((language) => language.name)
    .filter(Boolean);
  const bio =
    (tutor.bio || "").trim() ||
    (tutor.headline || "").trim() ||
    "Personalised one-on-one lessons built around your goals.";
  const profileHref = `${profileBasePath}/${encodeURIComponent(tutor.id)}`;

  return (
    <article
      data-tutor-id={tutor.id}
      onClick={() => {
        onSelect?.(tutor);
        router.push(profileHref);
      }}
      onMouseEnter={() => onSelect?.(tutor)}
      onTouchStart={() => onSelect?.(tutor)}
      className={`font-poppins flex flex-col gap-4 rounded-2xl border bg-white p-4 transition sm:flex-row sm:p-5 ${
        selected
          ? "border-[#16121A] shadow-[0_10px_30px_rgba(15,23,42,0.10)]"
          : "border-slate-200 hover:border-slate-300 hover:shadow-[0_10px_30px_rgba(15,23,42,0.06)]"
      } ${onSelect ? "cursor-pointer" : ""}`}
    >
      {/* Square profile photo with the status square, like the reference */}
      <div className="relative shrink-0 self-start rounded-[18px] border-[3px] border-white bg-white shadow-[0_4px_16px_rgba(15,23,42,0.12)]">
        <TutorAvatar
          tutor={tutor}
          className="h-[168px] w-[168px] rounded-[14px] sm:h-[176px] sm:w-[176px]"
          textClassName="text-5xl"
        />
        <span className="absolute -bottom-1.5 -right-1.5 size-[18px] rounded-[3px] border-[2.5px] border-white bg-[#12B886]" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 md:flex-row md:justify-between md:gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[24px] font-[600] leading-tight tracking-[-0.3px] text-[#16121A]">
              {tutor.name}
            </h3>
            <VerifiedBadge className="size-[19px]" />
            {(tutor.countryFlag || tutor.country) && (
              <CountryFlag country={tutor.country} countryFlag={tutor.countryFlag} />
            )}
          </div>

          {(experience || tutor.country) && (
            <p className="mt-2 flex items-center gap-1.5 text-[14px] font-[500] text-[#16121A]">
              <FiAward className="size-4 shrink-0 text-[#16121A]" />
              <span className="truncate">
                {[experience, tutor.country].filter(Boolean).join(" · ")}
              </span>
            </p>
          )}

          {languageNames.length > 0 && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[14px] font-[400] text-[#4b4b57]">
              <FiGlobe className="size-4 shrink-0" />
              <span className="truncate">Speaks {languageNames.join(", ")}</span>
            </p>
          )}

          <p className="mt-3.5 line-clamp-3 text-[15.5px] font-[400] leading-[1.5] text-[#21121f]">
            {bio}
          </p>

          <Link
            href={profileHref}
            onClick={(event) => event.stopPropagation()}
            className="mt-2.5 inline-block text-[14px] font-[500] text-[#16121A] underline decoration-[#16121A]/50 underline-offset-[5px] transition hover:text-[#C2185B]"
          >
            Learn more
          </Link>
        </div>

        <div className="flex w-full shrink-0 flex-col gap-3 md:w-[195px]">
          <div>
            <p className="text-[28px] font-[600] leading-none tracking-[-0.6px] text-[#16121A]">
              {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
            </p>
            <p className="mt-1.5 text-[13px] font-[400] text-[#4b4b57]">
              {tutor.lessonDurationMinutes || 50}-min lesson
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-3">
            <div className="min-w-0 text-center">
              <p className="flex items-center justify-center gap-1 text-[22px] font-[600] leading-none text-[#16121A]">
                {(tutor.rating || 0).toString()}
                <FiStar className="size-4 fill-[#f5a623] text-[#f5a623]" />
              </p>
              <p className="mt-1.5 truncate text-[11.5px] font-[400] text-[#4b4b57]">
                {(tutor.reviewCount || 0).toString()} reviews
              </p>
            </div>
            <div className="min-w-0 text-center">
              <p className="text-[22px] font-[600] leading-none text-[#16121A]">
                {(tutor.studentCount || 0).toString()}
              </p>
              <p className="mt-1.5 truncate text-[11.5px] font-[400] text-[#4b4b57]">
                students
              </p>
            </div>
            <div className="min-w-0 text-center">
              <p className="text-[22px] font-[600] leading-none text-[#16121A]">
                {(tutor.lessonCount || 0).toString()}
              </p>
              <p className="mt-1.5 truncate text-[11.5px] font-[400] text-[#4b4b57]">
                lessons
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Link
              href={`/checkout?teacherId=${encodeURIComponent(tutor.id)}`}
              onClick={(event) => event.stopPropagation()}
              className="hero-gradient inline-flex h-12 items-center justify-center rounded-xl border border-white/25 px-4 text-[14.5px] font-[500] text-white shadow-md shadow-black/15 transition hover:brightness-110"
            >
              Book trial lesson
            </Link>
            {onMessage && (
              <button
                type="button"
                disabled={messaging}
                onClick={(event) => {
                  event.stopPropagation();
                  onMessage(tutor);
                }}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-[14.5px] font-[500] text-[#21121f] transition hover:border-[#21121f] hover:bg-[#FFFBFD] disabled:opacity-60"
              >
                <FiMessageCircle className="size-4" />
                {messaging ? "Opening chat..." : "Send message"}
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
