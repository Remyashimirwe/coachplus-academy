export const TUTOR_TIME_SLOTS = ["Morning", "Afternoon", "Evening"] as const;

const SLOT_WINDOWS: Record<(typeof TUTOR_TIME_SLOTS)[number], [number, number]> = {
  Morning: [6 * 60, 12 * 60],
  Afternoon: [12 * 60, 18 * 60],
  Evening: [18 * 60, 24 * 60],
};

/** Splits a comma-separated query/filter value into unique clean entries. */
export function parseCsvList(value?: string | null): string[] {
  if (!value) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of value.split(",")) {
    const clean = part.trim();
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      result.push(clean);
    }
  }
  return result;
}

export function canonicalTimeSlot(value?: string | null): string | null {
  const needle = (value ?? "").trim().toLowerCase();
  if (!needle) return null;
  for (const slot of TUTOR_TIME_SLOTS) {
    if (slot.toLowerCase() === needle) return slot;
  }
  return null;
}

function clockMinutes(hours: string, minutes: string): number | null {
  const h = Number.parseInt(hours, 10);
  const m = Number.parseInt(minutes, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h < 0 || h > 24 || m < 0 || m > 59) return null;
  const total = h * 60 + m;
  return total >= 0 && total <= 24 * 60 ? total : null;
}

/**
 * Derives the broad booking slots covered by a teacher's free-text hours
 * (for example "09:00 - 17:00" -> Morning + Afternoon). When no parseable
 * range exists we keep all slots so legacy profiles are not hidden.
 */
export function availableSlotsFromHours(value?: string | null): string[] {
  const text = (value ?? "").trim();
  if (!text) return [...TUTOR_TIME_SLOTS];

  const covered = new Set<string>();
  const pattern =
    /(\d{1,2}):(\d{2})\s*(?:-|–|—|to)\s*(\d{1,2}):(\d{2})/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const start = clockMinutes(match[1], match[2]);
    const end = clockMinutes(match[3], match[4]);
    if (start === null || end === null || end <= start) continue;
    for (const slot of TUTOR_TIME_SLOTS) {
      const [slotStart, slotEnd] = SLOT_WINDOWS[slot];
      if (start < slotEnd && end > slotStart) covered.add(slot);
    }
  }

  if (covered.size === 0) return [...TUTOR_TIME_SLOTS];
  return TUTOR_TIME_SLOTS.filter((slot) => covered.has(slot));
}

export function matchesTimeSlots(
  availableHours: string | null | undefined,
  selectedSlots: string[],
): boolean {
  const wanted = selectedSlots
    .map(canonicalTimeSlot)
    .filter((slot): slot is string => slot !== null);
  if (wanted.length === 0) return true;
  const slots = availableSlotsFromHours(availableHours);
  return wanted.some((slot) => slots.includes(slot));
}
