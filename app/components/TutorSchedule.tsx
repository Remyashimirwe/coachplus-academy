"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  FiChevronLeft,
  FiChevronRight,
  FiGlobe,
  FiInfo,
} from "react-icons/fi";

export type AvailabilitySlot = {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive?: boolean;
};

const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function toMinutes(time: string) {
  const [h, m] = time.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function formatMinutes(minutes: number) {
  const h = String(Math.floor(minutes / 60) % 24).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function slotsForDay(
  availability: AvailabilitySlot[],
  dayOfWeek: number,
  durationMinutes: number,
): string[] {
  const slots = new Set<number>();
  for (const slot of availability) {
    if (!slot.isActive && slot.isActive !== undefined) continue;
    if (slot.dayOfWeek !== dayOfWeek) continue;
    const start = toMinutes(slot.startTime);
    const end = toMinutes(slot.endTime);
    if (start == null || end == null || end <= start) continue;
    for (let minute = start; minute < end; minute += 30) {
      slots.add(minute);
    }
  }
  return Array.from(slots)
    .sort((a, b) => a - b)
    .map(formatMinutes);
}

export default function TutorSchedule({
  availability,
  teacherId,
  className = "",
}: {
  availability: AvailabilitySlot[];
  teacherId?: string;
  className?: string;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const [duration, setDuration] = useState<50 | 25>(50);
  const [weekStart, setWeekStart] = useState<Date>(() => startOfDay(new Date()));

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  );

  const rangeLabel = useMemo(() => {
    const first = days[0];
    const last = days[6];
    const left = `${MONTH_LABELS[first.getMonth()]} ${first.getDate()}, ${first.getFullYear()}`;
    const right = `${MONTH_LABELS[last.getMonth()]} ${last.getDate()}, ${last.getFullYear()}`;
    return `${left} – ${right}`;
  }, [days]);

  const hasAnySlots = availability.some((slot) => slot.isActive !== false);

  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_4px_18px_rgba(15,23,42,0.04)] sm:p-6 ${className}`}>
      <h2 className="text-[26px] font-semibold tracking-[-0.4px] text-[#16121A]">Schedule</h2>

      <div className="mt-4 flex items-start gap-3 rounded-xl bg-[#DCEBFF] px-4 py-3 text-[13.5px] leading-relaxed text-[#16121A]">
        <FiInfo className="mt-0.5 size-4 shrink-0 text-slate-600" />
        <p>
          Choose the time for your first lesson. The timings are displayed in your local
          timezone.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-[#F5F6F8] p-1">
        {[25, 50].map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setDuration(option as 25 | 50)}
            className={`h-10 rounded-lg text-[14px] font-medium transition ${
              duration === option
                ? "border border-slate-300 bg-white text-[#16121A] shadow-sm"
                : "border border-transparent text-slate-600 hover:text-[#16121A]"
            }`}
          >
            {option} mins
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 overflow-hidden rounded-lg bg-[#F5F6F8]">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setWeekStart((current) => addDays(current, -7))}
              className="grid w-10 place-items-center text-slate-600 transition hover:bg-slate-200"
            >
              <FiChevronLeft className="size-4" />
            </button>
            <span className="w-px bg-slate-300" />
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setWeekStart((current) => addDays(current, 7))}
              className="grid w-10 place-items-center text-slate-600 transition hover:bg-slate-200"
            >
              <FiChevronRight className="size-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setWeekStart(today)}
            className="text-left text-[15px] font-semibold text-[#16121A]"
            title="Back to this week"
          >
            {rangeLabel}
          </button>
        </div>
        <div className="flex h-11 min-w-[170px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left">
          <FiGlobe className="size-4 shrink-0 text-slate-500" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-[#16121A]">
              Africa/Kigali
            </span>
            <span className="block text-[10px] text-slate-500">GMT +2:00</span>
          </span>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-7 gap-1 sm:gap-2">
        {days.map((day) => {
          const dayOfWeek = day.getDay();
          const slots = slotsForDay(availability, dayOfWeek, duration);
          const isToday = toIsoDate(day) === toIsoDate(today);
          const isPast = day < today;
          return (
            <div key={toIsoDate(day)} className="min-w-0 text-center">
              <div
                className={`h-[3px] rounded-full ${
                  slots.length > 0 ? "bg-[#FF8FB3]" : "bg-slate-200"
                }`}
              />
              <p
                className={`mt-3 text-[12px] ${
                  isToday ? "font-semibold text-[#16121A]" : "text-slate-500"
                }`}
              >
                {DAY_LABELS[dayOfWeek]}
              </p>
              <p
                className={`text-[16px] ${
                  isToday ? "font-semibold text-[#16121A]" : "text-slate-700"
                }`}
              >
                {day.getDate()}
              </p>
              <div className="mt-3 flex flex-col items-center gap-2">
                {slots.map((slot) => {
                  if (isPast) {
                    return (
                      <span
                        key={slot}
                        className="text-[12.5px] text-slate-300 line-through"
                      >
                        {slot}
                      </span>
                    );
                  }
                  if (teacherId) {
                    return (
                      <Link
                        key={slot}
                        href={`/checkout?teacherId=${encodeURIComponent(teacherId)}&date=${toIsoDate(day)}&time=${slot}`}
                        className="text-[12.5px] font-medium text-[#16121A] underline decoration-[#16121A]/60 underline-offset-2 transition hover:text-[#C2185B]"
                      >
                        {slot}
                      </Link>
                    );
                  }
                  return (
                    <span
                      key={slot}
                      className="text-[12.5px] font-medium text-[#16121A] underline decoration-[#16121A]/60 underline-offset-2"
                    >
                      {slot}
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {!hasAnySlots && (
        <p className="mt-5 rounded-xl border border-dashed border-slate-200 bg-[#FAFAFB] p-4 text-center text-[13px] text-slate-500">
          No available times have been added yet.
        </p>
      )}
    </div>
  );
}
