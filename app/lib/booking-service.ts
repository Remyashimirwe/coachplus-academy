export const BOOKING_MIN_LEAD_MS = 5 * 60 * 1000;
export const BOOKING_MAX_ADVANCE_DAYS = 120;
export const ACTIVE_BOOKING_STATUSES = ["pending", "confirmed"] as const;
/** Break kept free before and after every lesson so tutors can reset. */
export const BOOKING_BUFFER_MINUTES = 10;
/** Students must reschedule at least this long before the lesson starts. */
export const STUDENT_RESCHEDULE_MIN_NOTICE_MS = 12 * 60 * 60 * 1000;
/**
 * How long an unpaid pending booking may hold a slot while the student is
 * actively paying. Abandoned or timed-out checkout requests expire and release
 * the slot; only paid/confirmed bookings remain reserved indefinitely.
 */
export const UNPAID_BOOKING_HOLD_MS = 15 * 60 * 1000;

export function unpaidBookingHoldCutoff(now = new Date()) {
  return new Date(now.getTime() - UNPAID_BOOKING_HOLD_MS);
}

export function isUnpaidBookingHoldActive(
  booking: { status: string; createdAt?: Date | string | null },
  now = new Date(),
) {
  if (booking.status !== "pending") return false;
  if (!booking.createdAt) return false;
  const created = new Date(booking.createdAt).getTime();
  if (Number.isNaN(created)) return false;
  return created >= unpaidBookingHoldCutoff(now).getTime();
}

export class BookingServiceError extends Error {
  readonly status: number;
  readonly extra?: Record<string, unknown>;

  constructor(message: string, status = 400, extra?: Record<string, unknown>) {
    super(message);
    this.name = "BookingServiceError";
    this.status = status;
    this.extra = extra;
  }
}

export interface WeeklyAvailabilitySlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive?: boolean;
}

export interface AvailabilityExceptionSlot {
  date: Date;
  isBlocked: boolean;
}

export interface BookingSlot {
  id?: number;
  scheduledAt: Date;
  durationMinutes: number;
}

export interface TutorPricingProfile {
  pricePerLesson: bigint;
  lessonDurationMinutes: number;
}

/**
 * Server-authoritative booking price and currency for a tutor.
 *
 * When a shorter/longer lesson length is requested (for example the 25 minute
 * trial option), the tutor's base lesson price is scaled proportionally and
 * rounded to the nearest minor unit.
 */
export function resolveBookingPrice(
  profile: TutorPricingProfile | null | undefined,
  currency: string,
  requestedDurationMinutes?: number,
) {
  if (!profile) {
    throw new BookingServiceError(
      "This tutor is not accepting bookings right now.",
      404,
    );
  }
  if (profile.pricePerLesson <= BigInt(0)) {
    throw new BookingServiceError(
      "This tutor has not set a lesson price yet.",
      409,
    );
  }
  const baseDuration =
    Number.isFinite(profile.lessonDurationMinutes) &&
    profile.lessonDurationMinutes > 0
      ? Math.trunc(profile.lessonDurationMinutes)
      : 50;
  const durationMinutes =
    typeof requestedDurationMinutes === "number" &&
    Number.isFinite(requestedDurationMinutes) &&
    requestedDurationMinutes >= 15 &&
    requestedDurationMinutes <= 480
      ? Math.trunc(requestedDurationMinutes)
      : baseDuration;
  let price = profile.pricePerLesson;
  if (durationMinutes !== baseDuration) {
    const base = BigInt(baseDuration);
    price =
      (profile.pricePerLesson * BigInt(durationMinutes) + base / BigInt(2)) /
      base;
    if (price <= BigInt(0)) price = BigInt(1);
  }
  return {
    price,
    currency: currency.toUpperCase(),
    durationMinutes,
  };
}

/** Parses "HH:mm" into minutes since midnight. */
export function parseClockMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 24 || minutes < 0 || minutes > 59) return null;
  if (hours === 24 && minutes > 0) return null;
  return hours * 60 + minutes;
}

export function validateBookingWindow(
  scheduledAt: Date,
  now = new Date(),
  timezone = "Africa/Kigali",
) {
  if (Number.isNaN(scheduledAt.getTime())) {
    return "Choose a valid lesson time.";
  }
  if (scheduledAt.getTime() < now.getTime() + BOOKING_MIN_LEAD_MS) {
    return "Choose a lesson time at least 5 minutes from now.";
  }
  const maxAdvanceMs = BOOKING_MAX_ADVANCE_DAYS * 24 * 60 * 60 * 1000;
  if (scheduledAt.getTime() > now.getTime() + maxAdvanceMs) {
    return `Lessons can be booked up to ${BOOKING_MAX_ADVANCE_DAYS} days in advance.`;
  }
  if (!isValidTimeZone(timezone)) {
    return "Choose a valid timezone.";
  }
  return null;
}

function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function zonedDateTimeParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  const hour = Number(get("hour")) % 24;
  return {
    dayOfWeek: WEEKDAY_INDEX[get("weekday")] ?? 0,
    minutes: hour * 60 + Number(get("minute")),
    dateKey: `${get("year")}-${get("month")}-${get("day")}`,
  };
}

/**
 * Checks a requested lesson slot against the tutor's recurring weekly
 * availability and blocked date exceptions. A tutor with no active weekly
 * slots accepts bookings at any time (their calendar is simply not configured
 * yet); once slots exist they are enforced.
 */
export function isWithinTutorAvailability(input: {
  scheduledAt: Date;
  durationMinutes: number;
  timezone: string;
  slots: WeeklyAvailabilitySlot[];
  exceptions?: AvailabilityExceptionSlot[];
}) {
  const { scheduledAt, durationMinutes, timezone, slots } = input;
  const exceptions = input.exceptions ?? [];

  if (!isValidTimeZone(timezone)) {
    return { allowed: false, reason: "Choose a valid timezone." };
  }

  const parts = zonedDateTimeParts(scheduledAt, timezone);
  const blocked = exceptions.some(
    (exception) =>
      exception.isBlocked &&
      zonedDateTimeParts(exception.date, timezone).dateKey === parts.dateKey,
  );
  if (blocked) {
    return {
      allowed: false,
      reason: "The tutor is unavailable on the selected date.",
      code: "DATE_BLOCKED",
    };
  }

  const activeSlots = slots.filter((slot) => slot.isActive !== false);
  if (activeSlots.length === 0) return { allowed: true as const };

  const fits = activeSlots.some((slot) => {
    if (slot.dayOfWeek !== parts.dayOfWeek) return false;
    const start = parseClockMinutes(slot.startTime);
    const end = parseClockMinutes(slot.endTime);
    if (start === null || end === null || end <= start) return false;
    return start <= parts.minutes && parts.minutes + durationMinutes <= end;
  });

  if (!fits) {
    return {
      allowed: false,
      reason: "This time is outside the tutor's available hours.",
      code: "OUTSIDE_AVAILABILITY",
    };
  }
  return { allowed: true as const };
}

/**
 * Finds an existing booking that clashes with [start, start + duration). When
 * `bufferMinutes` is set, lessons must also leave at least that many minutes
 * free between them.
 */
export function findConflictingBooking(
  start: Date,
  durationMinutes: number,
  existing: BookingSlot[],
  bufferMinutes = 0,
) {
  const bufferMs = bufferMinutes * 60_000;
  const startMs = start.getTime();
  const endMs = startMs + durationMinutes * 60_000;
  return (
    existing.find((booking) => {
      const bookingStart = booking.scheduledAt.getTime();
      const bookingEnd = bookingStart + booking.durationMinutes * 60_000;
      return bookingStart < endMs + bufferMs && bookingEnd + bufferMs > startMs;
    }) ?? null
  );
}

/**
 * A card-paid lesson cancelled by the tutor or an admin always returns a lesson
 * credit. A student cancelling inside the notice window forfeits it.
 */
export function isCancellationCreditEligible(input: {
  scheduledAt: Date;
  cancelledBy: string;
  now?: Date;
}) {
  if (input.cancelledBy !== "STUDENT") return true;
  const now = input.now ?? new Date();
  return input.scheduledAt.getTime() - now.getTime() >= STUDENT_RESCHEDULE_MIN_NOTICE_MS;
}

/**
 * Students cannot move a lesson that starts within the notice window. Teachers
 * and admins are not restricted by this rule.
 */
export function validateRescheduleNotice(
  currentStart: Date,
  role: string,
  now = new Date(),
) {
  if (role !== "STUDENT") return null;
  if (currentStart.getTime() - now.getTime() < STUDENT_RESCHEDULE_MIN_NOTICE_MS) {
    return "Students can only reschedule a lesson at least 12 hours before it starts. Please contact your tutor.";
  }
  return null;
}
