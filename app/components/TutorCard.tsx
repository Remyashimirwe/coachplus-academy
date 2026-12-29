"use client";

import Link from "next/link";
import { useState } from "react";
import {
  FiAward,
  FiCheckCircle,
  FiGlobe,
  FiMessageCircle,
  FiStar,
} from "react-icons/fi";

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
        className={`${className} bg-slate-100 object-cover`}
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
      onClick={() => onSelect?.(tutor)}
      className={`flex flex-col gap-4 rounded-2xl border bg-white p-4 transition sm:flex-row sm:p-5 ${
        selected
          ? "border-[#16121A] shadow-[0_10px_30px_rgba(15,23,42,0.10)]"
          : "border-slate-200 hover:border-slate-300 hover:shadow-[0_10px_30px_rgba(15,23,42,0.06)]"
      } ${onSelect ? "cursor-pointer" : ""}`}
    >
      <div className="relative shrink-0 self-start">
        <TutorAvatar
          tutor={tutor}
          className="h-[150px] w-[128px] rounded-2xl sm:h-[192px] sm:w-[158px]"
          textClassName="text-4xl"
        />
        <span className="absolute bottom-2.5 right-2.5 size-3 rounded-sm border-2 border-white bg-emerald-500" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-4 md:flex-row md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[20px] font-semibold leading-tight tracking-[-0.4px] text-[#16121A]">
              {tutor.name}
            </h3>
            <FiCheckCircle className="size-4 shrink-0 text-[#16121A]" />
            {tutor.countryFlag && <span className="text-sm">{tutor.countryFlag}</span>}
          </div>

          {(experience || tutor.country) && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-[#16121A]">
              <FiAward className="size-3.5 shrink-0 text-[#E91E63]" />
              <span className="truncate">
                {[experience, tutor.country].filter(Boolean).join(" · ")}
              </span>
            </p>
          )}

          {languageNames.length > 0 && (
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-slate-500">
              <FiGlobe className="size-3.5 shrink-0" />
              <span className="truncate">Speaks {languageNames.join(", ")}</span>
            </p>
          )}

          <p className="mt-3 line-clamp-3 text-[13px] leading-[1.55] text-slate-700">
            {bio}
          </p>

          <Link
            href={profileHref}
            onClick={(event) => event.stopPropagation()}
            className="mt-2 inline-block text-[12.5px] font-semibold text-[#16121A] underline decoration-[#16121A]/40 underline-offset-4 transition hover:text-[#C2185B]"
          >
            Learn more
          </Link>
        </div>

        <div className="flex w-full shrink-0 flex-col gap-3 md:w-[205px]">
          <div>
            <p className="text-[22px] font-semibold leading-none tracking-[-0.5px] text-[#16121A]">
              {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
            </p>
            <p className="mt-1 text-[11.5px] text-slate-500">
              {tutor.lessonDurationMinutes || 50}-min lesson
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 border-y border-slate-100 py-2.5">
            <div className="min-w-0 text-center">
              <p className="flex items-center justify-center gap-1 text-[15px] font-semibold leading-none text-[#16121A]">
                {(tutor.rating || 0).toString()}
                <FiStar className="size-3.5 fill-[#f5a623] text-[#f5a623]" />
              </p>
              <p className="mt-1 truncate text-[10px] text-slate-500">
                {(tutor.reviewCount || 0).toString()} reviews
              </p>
            </div>
            <div className="min-w-0 text-center">
              <p className="text-[15px] font-semibold leading-none text-[#16121A]">
                {(tutor.studentCount || 0).toString()}
              </p>
              <p className="mt-1 truncate text-[10px] text-slate-500">students</p>
            </div>
            <div className="min-w-0 text-center">
              <p className="text-[15px] font-semibold leading-none text-[#16121A]">
                {(tutor.lessonCount || 0).toString()}
              </p>
              <p className="mt-1 truncate text-[10px] text-slate-500">lessons</p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Link
              href={`/checkout?teacherId=${encodeURIComponent(tutor.id)}`}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#21121f] bg-[#FFE4EF] px-4 text-[13px] font-semibold text-[#21121f] transition hover:bg-[#FFD1E2]"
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
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-[13px] font-semibold text-[#21121f] transition hover:border-[#21121f] hover:bg-[#FFFBFD] disabled:opacity-60"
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
