import assert from "node:assert/strict";
import test from "node:test";
import {
  BOOKING_BUFFER_MINUTES,
  BookingServiceError,
  findConflictingBooking,
  isCancellationCreditEligible,
  isWithinTutorAvailability,
  parseClockMinutes,
  resolveBookingPrice,
  unpaidBookingHoldCutoff,
  isUnpaidBookingHoldActive,
  UNPAID_BOOKING_HOLD_MS,
  validateBookingWindow,
  validateRescheduleNotice,
} from "../app/lib/booking-service.ts";

test("derives booking price and duration from the tutor profile", () => {
  const pricing = resolveBookingPrice(
    { pricePerLesson: 12000n, lessonDurationMinutes: 50 },
    "rwf",
  );
  assert.deepEqual(pricing, {
    price: 12000n,
    currency: "RWF",
    durationMinutes: 50,
  });

  assert.deepEqual(
    resolveBookingPrice(
      { pricePerLesson: 12000n, lessonDurationMinutes: 50 },
      "RWF",
      25,
    ),
    { price: 6000n, currency: "RWF", durationMinutes: 25 },
  );
  assert.deepEqual(
    resolveBookingPrice(
      { pricePerLesson: 12000n, lessonDurationMinutes: 50 },
      "RWF",
      50,
    ),
    { price: 12000n, currency: "RWF", durationMinutes: 50 },
  );

  assert.throws(
    () => resolveBookingPrice(null, "RWF"),
    (error) =>
      error instanceof BookingServiceError &&
      error.status === 404 &&
      /not accepting bookings/.test(error.message),
  );
  assert.throws(
    () =>
      resolveBookingPrice(
        { pricePerLesson: 0n, lessonDurationMinutes: 50 },
        "RWF",
      ),
    (error) =>
      error instanceof BookingServiceError &&
      error.status === 409 &&
      /has not set a lesson price/.test(error.message),
  );
});

test("parses clock times and validates the booking window", () => {
  assert.equal(parseClockMinutes("09:00"), 540);
  assert.equal(parseClockMinutes("17:30"), 1050);
  assert.equal(parseClockMinutes("24:00"), 1440);
  assert.equal(parseClockMinutes("24:10"), null);
  assert.equal(parseClockMinutes("9am"), null);

  const now = new Date("2026-12-26T10:00:00.000Z");
  assert.equal(
    validateBookingWindow(new Date("2026-12-26T10:10:00.000Z"), now, "Africa/Kigali"),
    null,
  );
  assert.match(
    validateBookingWindow(new Date("2026-12-26T10:02:00.000Z"), now, "Africa/Kigali"),
    /at least 5 minutes from now/,
  );
  assert.match(
    validateBookingWindow(new Date("2027-05-01T10:00:00.000Z"), now, "Africa/Kigali"),
    /up to 120 days/,
  );
  assert.match(
    validateBookingWindow(new Date("2026-12-26T10:10:00.000Z"), now, "Not/AZone"),
    /valid timezone/,
  );
});

test("enforces tutor weekly availability and blocked dates in the tutor timezone", () => {
  const monday1700Kigali = new Date("2026-12-28T15:00:00.000Z");
  const slots = [
    { dayOfWeek: 1, startTime: "09:00", endTime: "18:00", isActive: true },
    { dayOfWeek: 2, startTime: "09:00", endTime: "12:00", isActive: false },
  ];

  assert.deepEqual(
    isWithinTutorAvailability({
      scheduledAt: monday1700Kigali,
      durationMinutes: 50,
      timezone: "Africa/Kigali",
      slots: [],
    }),
    { allowed: true },
  );

  assert.deepEqual(
    isWithinTutorAvailability({
      scheduledAt: monday1700Kigali,
      durationMinutes: 50,
      timezone: "Africa/Kigali",
      slots,
    }),
    { allowed: true },
  );

  const tooLate = isWithinTutorAvailability({
    scheduledAt: monday1700Kigali,
    durationMinutes: 90,
    timezone: "Africa/Kigali",
    slots,
  });
  assert.equal(tooLate.allowed, false);
  assert.equal(tooLate.code, "OUTSIDE_AVAILABILITY");

  const blocked = isWithinTutorAvailability({
    scheduledAt: monday1700Kigali,
    durationMinutes: 50,
    timezone: "Africa/Kigali",
    slots,
    exceptions: [{ date: new Date("2026-12-28T00:00:00.000Z"), isBlocked: true }],
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.code, "DATE_BLOCKED");
});

test("keeps a buffer between back-to-back lessons", () => {
  const existing = [
    {
      id: 1,
      scheduledAt: new Date("2026-12-28T15:00:00.000Z"),
      durationMinutes: 50,
    },
  ];
  const buffered = (start) =>
    findConflictingBooking(
      new Date(start),
      50,
      existing,
      BOOKING_BUFFER_MINUTES,
    )?.id ?? null;

  assert.equal(BOOKING_BUFFER_MINUTES, 10);
  // Existing lesson: 15:00–15:50. Ten minutes must stay free on each side.
  assert.equal(buffered("2026-12-28T14:00:00.000Z"), null);
  assert.equal(buffered("2026-12-28T14:01:00.000Z"), 1);
  assert.equal(buffered("2026-12-28T15:55:00.000Z"), 1);
  assert.equal(buffered("2026-12-28T16:00:00.000Z"), null);
});

test("enforces a 12 hour notice window for student reschedules only", () => {
  const now = new Date("2026-12-28T08:00:00.000Z");
  const soon = new Date("2026-12-28T15:00:00.000Z");
  const later = new Date("2026-12-29T09:00:00.000Z");

  assert.match(
    validateRescheduleNotice(soon, "STUDENT", now) ?? "",
    /12 hours/,
  );
  assert.equal(validateRescheduleNotice(later, "STUDENT", now), null);
  assert.equal(validateRescheduleNotice(soon, "TEACHER", now), null);
  assert.equal(validateRescheduleNotice(soon, "ADMIN", now), null);
});

test("credits card-paid cancellations by tutors always, and by students only outside the notice window", () => {
  const now = new Date("2026-12-28T08:00:00.000Z");
  const soon = new Date("2026-12-28T15:00:00.000Z");
  const later = new Date("2026-12-29T09:00:00.000Z");

  assert.equal(isCancellationCreditEligible({ scheduledAt: soon, cancelledBy: "TEACHER", now }), true);
  assert.equal(isCancellationCreditEligible({ scheduledAt: soon, cancelledBy: "ADMIN", now }), true);
  assert.equal(isCancellationCreditEligible({ scheduledAt: soon, cancelledBy: "STUDENT", now }), false);
  assert.equal(isCancellationCreditEligible({ scheduledAt: later, cancelledBy: "STUDENT", now }), true);
});

test("detects overlapping pending/confirmed bookings by real duration", () => {
  const existing = [
    {
      id: 1,
      scheduledAt: new Date("2026-12-28T15:00:00.000Z"),
      durationMinutes: 50,
    },
  ];
  assert.equal(
    findConflictingBooking(
      new Date("2026-12-28T15:30:00.000Z"),
      50,
      existing,
    )?.id,
    1,
  );
  assert.equal(
    findConflictingBooking(
      new Date("2026-12-28T14:30:00.000Z"),
      50,
      existing,
    )?.id,
    1,
  );
  assert.equal(
    findConflictingBooking(
      new Date("2026-12-28T15:50:00.000Z"),
      50,
      existing,
    ),
    null,
  );
});

test("unpaid pending holds expire after the checkout window so slots are released", () => {
  const now = new Date("2026-12-29T10:00:00.000Z");
  const fresh = new Date(now.getTime() - 60_000);
  const stale = new Date(now.getTime() - UNPAID_BOOKING_HOLD_MS - 1_000);

  assert.equal(
    unpaidBookingHoldCutoff(now).getTime(),
    now.getTime() - UNPAID_BOOKING_HOLD_MS,
  );
  assert.equal(isUnpaidBookingHoldActive({ status: "pending", createdAt: fresh }, now), true);
  assert.equal(isUnpaidBookingHoldActive({ status: "pending", createdAt: stale }, now), false);
  assert.equal(isUnpaidBookingHoldActive({ status: "confirmed", createdAt: stale }, now), false);
  assert.equal(isUnpaidBookingHoldActive({ status: "cancelled", createdAt: fresh }, now), false);
});
