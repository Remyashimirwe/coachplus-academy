"use client";

import Link from "next/link";
import { useState } from "react";
import {
  FiArrowRight,
  FiBookOpen,
  FiCheckCircle,
  FiMessageCircle,
  FiStar,
  FiVideo,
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
  profileBasePath = "/tutors",
}: {
  tutor: TutorSummary;
  selected?: boolean;
  onSelect?: (tutor: TutorSummary) => void;
  onMessage?: (tutor: TutorSummary) => void;
  profileBasePath?: string;
}) {
  const subjects = [
    ...(tutor.primarySubject ? [tutor.primarySubject] : []),
    ...(tutor.specialties || []),
  ]
    .map((item) => item.trim())
    .filter(Boolean)
    .filter((item, index, arr) => arr.indexOf(item) === index)
    .slice(0, 3);
  const languages = (tutor.languages || [])
    .slice(0, 3)
    .map((language) => language.name)
    .filter(Boolean);

  return (
    <article
      onClick={() => onSelect?.(tutor)}
      className={`rounded-2xl border bg-white p-4 transition ${
        selected
          ? "border-[#16121A] shadow-[0_10px_30px_rgba(15,23,42,0.10)]"
          : "border-slate-200 hover:border-slate-300 hover:shadow-[0_10px_30px_rgba(15,23,42,0.06)]"
      } ${onSelect ? "cursor-pointer" : ""}`}
    >
      <div className="flex gap-4">
        <div className="relative shrink-0">
          <TutorAvatar
            tutor={tutor}
            className="h-[112px] w-[92px] rounded-xl sm:h-[124px] sm:w-[102px]"
          />
          <span className="absolute bottom-2 right-2 size-3 rounded-full border-2 border-white bg-emerald-500" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="truncate text-[15.3px] font-bold leading-tight text-[#16121A]">
                  {tutor.name}
                </h3>
                <FiCheckCircle className="size-4 shrink-0 text-[#16121A]" />
                {tutor.countryFlag && <span className="text-sm">{tutor.countryFlag}</span>}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11.7px] font-medium text-slate-600">
                <FiBookOpen className="size-3.5 shrink-0" />
                <span className="truncate">{tutor.primarySubject || tutor.headline || "Tutor"}</span>
              </p>
              {languages.length > 0 && (
                <p className="mt-1 truncate text-[10.8px] text-slate-500">
                  Speaks {languages.join(", ")}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[19.8px] font-extrabold leading-none text-[#16121A]">
                {formatMoney(tutor.pricePerLesson || 0, tutor.currency || "RWF")}
              </p>
              <p className="mt-1 text-[9.9px] font-medium text-slate-500">
                {tutor.lessonDurationMinutes || 50}-min lesson
              </p>
            </div>
          </div>

          <p className="mt-2 line-clamp-2 text-[11.7px] leading-relaxed text-slate-600">
            {tutor.headline || tutor.bio || "Personalised one-on-one lessons built around your goals."}
          </p>

          {subjects.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {subjects.map((subject) => (
                <span
                  key={subject}
                  className="max-w-full truncate rounded-full bg-[#fff0f5] px-2.5 py-1 text-[9px] font-semibold text-[#C2185B]"
                >
                  {subject}
                </span>
              ))}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[10.8px] text-slate-600">
            <span className="inline-flex items-center gap-1 font-bold text-[#16121A]">
              <FiStar className="size-3.5 fill-[#f5a623] text-[#f5a623]" />
              {(tutor.rating || 0).toString()}
            </span>
            <span>
              <strong className="text-[#16121A]">{tutor.reviewCount || 0}</strong> reviews
            </span>
            <span>
              <strong className="text-[#16121A]">{tutor.studentCount || 0}</strong> students
            </span>
            <span className="flex items-center gap-1">
              <FiVideo className="size-3.5" />
              {(tutor.deliveryModes || ["Online"]).slice(0, 2).join(", ")}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link
              href={`/checkout?teacherId=${encodeURIComponent(tutor.id)}`}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-4 py-2.5 text-[11.7px] font-semibold text-white transition hover:shadow-md hover:brightness-105"
            >
              Book trial lesson
              <FiArrowRight className="size-3.5" />
            </Link>
            <Link
              href={`${profileBasePath}/${encodeURIComponent(tutor.id)}`}
              onClick={(event) => event.stopPropagation()}
              className="inline-flex items-center rounded-lg border border-[#16121A] px-4 py-2.5 text-[11.7px] font-semibold text-[#16121A] transition hover:bg-[#16121A] hover:text-white"
            >
              See profile
            </Link>
            {onMessage && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onMessage(tutor);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-[11.7px] font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <FiMessageCircle className="size-3.5" />
                Message
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
