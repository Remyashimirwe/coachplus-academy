"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FiFilter,
  FiSearch,
  FiStar,
  FiX,
} from "react-icons/fi";
import TutorCard, { TutorAvatar, TutorSummary, formatMoney } from "./TutorCard";

const subjectOptions = [
  "English",
  "Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "French",
  "Kinyarwanda",
  "Computer Science",
  "Cambridge",
  "Music",
  "Business",
  "Graphic Design",
];

const ratingOptions = [
  { label: "Any rating", value: "" },
  { label: "4.0+", value: "4" },
  { label: "4.5+", value: "4.5" },
];

function youtubeId(url?: string | null) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

export default function TutorDirectory({
  embedded = false,
  initialProgram = "",
  initialSubject = "",
  initialTopic = "",
}: {
  embedded?: boolean;
  initialProgram?: string;
  initialSubject?: string;
  initialTopic?: string;
}) {
  const router = useRouter();
  const [tutors, setTutors] = useState<TutorSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [program, setProgram] = useState(initialProgram);
  const [subject, setSubject] = useState(initialSubject);
  const [topic, setTopic] = useState(initialTopic);
  const [deliveryMode, setDeliveryMode] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minRating, setMinRating] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [sortBy, setSortBy] = useState("recommended");
  const [messagingId, setMessagingId] = useState("");
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const seq = ++requestSeq.current;
      const controller = new AbortController();
      const run = async () => {
        setLoading(true);
        setError("");
        try {
          const params = new URLSearchParams({ limit: "40" });
          if (search.trim()) params.set("search", search.trim());
          if (program) params.set("program", program);
          if (subject) params.set("subject", subject);
          if (topic) params.set("topic", topic);
          if (deliveryMode) params.set("deliveryMode", deliveryMode);
          if (maxPrice) params.set("maxPrice", maxPrice);
          if (minRating) params.set("minRating", minRating);
          if (timeSlot) params.set("timeSlots", timeSlot);
          const res = await fetch(`/api/tutors?${params.toString()}`, {
            signal: controller.signal,
            cache: "no-store",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || data.message || "Could not load tutors");
          if (seq !== requestSeq.current) return;
          const list = Array.isArray(data.tutors) ? (data.tutors as TutorSummary[]) : [];
          setTutors(list);
          setTotal(typeof data.total === "number" ? data.total : list.length);
          setSelectedId((current) =>
            list.some((tutor) => tutor.id === current) ? current : list[0]?.id || "",
          );
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") return;
          if (seq !== requestSeq.current) return;
          setError(err instanceof Error ? err.message : "Could not load tutors");
          setTutors([]);
          setTotal(0);
        } finally {
          if (seq === requestSeq.current) setLoading(false);
        }
      };
      run();
      return () => controller.abort();
    }, 250);
    return () => clearTimeout(timer);
  }, [search, program, subject, topic, deliveryMode, maxPrice, minRating, timeSlot]);

  const sortedTutors = useMemo(() => {
    const list = [...tutors];
    if (sortBy === "price-low") {
      list.sort((a, b) => (a.pricePerLesson || 0) - (b.pricePerLesson || 0));
    } else if (sortBy === "price-high") {
      list.sort((a, b) => (b.pricePerLesson || 0) - (a.pricePerLesson || 0));
    } else if (sortBy === "rating") {
      list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortBy === "experience") {
      list.sort((a, b) => (b.experienceYears || 0) - (a.experienceYears || 0));
    }
    return list;
  }, [tutors, sortBy]);

  const selectedTutor =
    sortedTutors.find((tutor) => tutor.id === selectedId) || sortedTutors[0] || null;
  const activeFilterCount = [search, program, subject, topic, deliveryMode, maxPrice, minRating, timeSlot].filter(Boolean).length;

  const clearFilters = () => {
    setSearch("");
    setProgram("");
    setSubject("");
    setTopic("");
    setDeliveryMode("");
    setMaxPrice("");
    setMinRating("");
    setTimeSlot("");
  };

  const messageTutor = async (tutor: TutorSummary) => {
    if (!tutor.userId || messagingId) return;
    setMessagingId(tutor.id);
    try {
      const accountRes = await fetch("/api/account", { cache: "no-store" });
      if (accountRes.status === 401) {
        router.push(`/login?next=${encodeURIComponent("/tutors")}`);
        return;
      }
      const account = await accountRes.json().catch(() => ({}));
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ peerId: tutor.userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not start conversation");
      const base = account.role === "TEACHER" ? "/teacher/messages" : "/student/messages";
      router.push(`${base}?c=${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start conversation");
    } finally {
      setMessagingId("");
    }
  };

  return (
    <div className={embedded ? "" : "bg-white"}>
      <div className={embedded ? "" : "mx-auto max-w-[1320px] px-4 py-8 sm:px-6 lg:px-8"}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[25.2px] font-extrabold tracking-[-0.04em] text-[#16121A] sm:text-[32.4px]">
              Find tutors who help you make real progress
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {loading ? "Finding the best tutors for you..." : `${total} tutor${total === 1 ? "" : "s"} available`}
            </p>
          </div>
          <Link
            href="/programs"
            className="rounded-xl border border-[#21121f] px-4 py-2.5 text-sm font-semibold text-[#21121f] transition hover:bg-[#21121f] hover:text-white"
          >
            Browse programs
          </Link>
        </div>

        {(program || subject || topic) && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-[#FFD1E2] bg-[#FFF5F9] px-4 py-3 text-sm">
            <span className="font-semibold text-[#9D174D]">Filtered by:</span>
            {program && (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#21121f] shadow-sm">
                Program: {program}
                <button type="button" onClick={() => setProgram("")} aria-label="Clear program filter">
                  <FiX className="size-3.5" />
                </button>
              </span>
            )}
            {subject && (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#21121f] shadow-sm">
                Subject: {subject}
                <button type="button" onClick={() => setSubject("")} aria-label="Clear subject filter">
                  <FiX className="size-3.5" />
                </button>
              </span>
            )}
            {topic && (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#21121f] shadow-sm">
                Topic: {topic}
                <button type="button" onClick={() => setTopic("")} aria-label="Clear topic filter">
                  <FiX className="size-3.5" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Primary filter row — Preply-style */}
        <div className="mb-3 grid gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-[0_8px_24px_rgba(15,23,42,0.04)] md:grid-cols-4">
          <label className="relative flex items-center rounded-xl border border-slate-200 px-3.5 focus-within:border-[#16121A]">
            <FiSearch className="size-4 shrink-0 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="What do you want to learn?"
              className="h-12 w-full bg-transparent px-2.5 text-sm text-[#16121A] outline-none placeholder:text-slate-500"
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                <FiX className="size-4 text-slate-400 hover:text-slate-700" />
              </button>
            )}
          </label>

          <label className="rounded-xl border border-slate-200 px-3.5 py-1.5">
            <span className="block text-[9px] font-medium text-slate-500">I want to learn</span>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="h-6 w-full bg-white text-sm font-semibold text-[#16121A] outline-none"
            >
              <option value="">Any subject</option>
              {subject && !subjectOptions.includes(subject) && (
                <option value={subject}>{subject}</option>
              )}
              {subjectOptions.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>

          <label className="rounded-xl border border-slate-200 px-3.5 py-1.5">
            <span className="block text-[9px] font-medium text-slate-500">Lesson type</span>
            <select
              value={deliveryMode}
              onChange={(e) => setDeliveryMode(e.target.value)}
              className="h-6 w-full bg-white text-sm font-semibold text-[#16121A] outline-none"
            >
              <option value="">Online or in person</option>
              <option value="Online">Online</option>
              <option value="Home coaching">Home coaching</option>
              <option value="Physical class">Physical class</option>
            </select>
          </label>

          <label className="rounded-xl border border-slate-200 px-3.5 py-1.5">
            <span className="block text-[9px] font-medium text-slate-500">Price per lesson</span>
            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="h-6 w-full bg-white text-sm font-semibold text-[#16121A] outline-none"
            >
              <option value="">Any price</option>
              <option value="8000">Up to RWF 8,000</option>
              <option value="12000">Up to RWF 12,000</option>
              <option value="20000">Up to RWF 20,000</option>
              <option value="35000">Up to RWF 35,000</option>
            </select>
          </label>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-2">
          <div className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-600">
            <FiFilter className="size-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="grid size-5 place-items-center rounded-full bg-[#E91E63] text-[9px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </div>
          <select
            value={timeSlot}
            onChange={(e) => setTimeSlot(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-[#16121A]"
          >
            <option value="">Select availability</option>
            <option value="Morning">Morning</option>
            <option value="Afternoon">Afternoon</option>
            <option value="Evening">Evening</option>
          </select>
          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-[#16121A]"
          >
            {ratingOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-[#16121A]"
          >
            <option value="recommended">Sort tutors: Recommended</option>
            <option value="rating">Top rated</option>
            <option value="price-low">Price: low to high</option>
            <option value="price-high">Price: high to low</option>
            <option value="experience">Most experienced</option>
          </select>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[#C2185B] hover:bg-[#fff0f5]"
            >
              <FiX className="size-4" /> Clear
            </button>
          )}
        </div>

        {error && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label="Dismiss">
              <FiX className="size-4" />
            </button>
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            {loading ? (
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-[220px] animate-pulse rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex gap-4">
                    <div className="h-28 w-24 rounded-xl bg-slate-100" />
                    <div className="flex-1 space-y-3">
                      <div className="h-5 w-1/2 rounded bg-slate-100" />
                      <div className="h-4 w-2/3 rounded bg-slate-100" />
                      <div className="h-4 w-full rounded bg-slate-100" />
                      <div className="h-9 w-40 rounded-lg bg-slate-100" />
                    </div>
                  </div>
                </div>
              ))
            ) : sortedTutors.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                <FiSearch className="mx-auto size-9 text-slate-300" />
                <h2 className="mt-4 text-lg font-bold text-[#16121A]">No tutors match your filters yet</h2>
                <p className="mt-2 text-sm text-slate-500">
                  Try another subject or clear a filter, or request a custom teacher match.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-xl bg-[#16121A] px-4 py-2.5 text-sm font-semibold text-white"
                  >
                    Clear filters
                  </button>
                  <Link
                    href="/programs"
                    className="rounded-xl border border-[#21121f] px-4 py-2.5 text-sm font-semibold text-[#21121f]"
                  >
                    Browse programs
                  </Link>
                </div>
              </div>
            ) : (
              sortedTutors.map((tutor) => (
                <TutorCard
                  key={tutor.id}
                  tutor={tutor}
                  selected={tutor.id === selectedTutor?.id}
                  onSelect={(item) => setSelectedId(item.id)}
                  onMessage={messageTutor}
                />
              ))
            )}
          </div>

          {selectedTutor && (
            <aside className="sticky top-24 hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_10px_35px_rgba(15,23,42,0.07)] lg:block">
              <div className="relative h-[129px] overflow-hidden bg-slate-100">
                {youtubeId(selectedTutor.introVideoUrl) ? (
                  <iframe
                    title={`${selectedTutor.name} intro video`}
                    src={`https://www.youtube.com/embed/${youtubeId(selectedTutor.introVideoUrl)}`}
                    className="h-full w-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#fff0f5] to-[#f5f3ff]">
                    <TutorAvatar
                      tutor={selectedTutor}
                      className="size-16 rounded-full"
                      textClassName="text-xl"
                    />
                  </div>
                )}
                <span className="absolute left-2.5 top-2.5 max-w-[calc(100%-1.25rem)] truncate rounded-md bg-white/90 px-2 py-0.5 text-[9px] font-semibold text-[#16121A] shadow">
                  {selectedTutor.primarySubject || "Tutor"}
                </span>
              </div>
              <div className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="min-w-0 truncate text-[15px] font-bold text-[#16121A]">{selectedTutor.name}</h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-[#16121A]">
                    <FiStar className="size-3 fill-[#f5a623] text-[#f5a623]" />
                    {selectedTutor.rating || 0}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-500">
                  {selectedTutor.experienceLabel || `${selectedTutor.experienceYears || 1}+ years experience`}
                  {(selectedTutor.bio || selectedTutor.headline) && (
                    <>
                      {" · "}
                      <span className="text-slate-600">{selectedTutor.bio || selectedTutor.headline}</span>
                    </>
                  )}
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg bg-[#fff7fa] px-3 py-1.5">
                  <span className="text-[10px] font-medium text-slate-500">Trial lesson from</span>
                  <span className="text-base font-bold text-[#16121A]">
                    {formatMoney(selectedTutor.pricePerLesson || 0, selectedTutor.currency || "RWF")}
                  </span>
                </div>
                <Link
                  href={`/checkout?teacherId=${encodeURIComponent(selectedTutor.id)}`}
                  className="mt-2.5 flex h-9 w-full items-center justify-center rounded-lg bg-gradient-to-r from-[#FF5733] to-[#E91E63] px-3 text-xs font-semibold text-white transition hover:shadow-md hover:brightness-105"
                >
                  Book trial lesson
                </Link>
                <div className="mt-2 flex gap-2">
                  <Link
                    href={`/tutors/${encodeURIComponent(selectedTutor.id)}`}
                    className={`flex h-9 items-center justify-center rounded-lg border border-[#16121A] px-3 text-xs font-semibold text-[#16121A] transition hover:bg-[#16121A] hover:text-white ${selectedTutor.userId ? "flex-1" : "w-full"}`}
                  >
                    See {selectedTutor.name.split(" ")[0]}&apos;s profile
                  </Link>
                  {selectedTutor.userId && (
                    <button
                      type="button"
                      disabled={messagingId === selectedTutor.id}
                      onClick={() => messageTutor(selectedTutor)}
                      className="flex h-9 flex-1 items-center justify-center rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
                    >
                      {messagingId === selectedTutor.id ? "Opening chat..." : "Send message"}
                    </button>
                  )}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
