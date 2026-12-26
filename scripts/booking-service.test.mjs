import assert from "node:assert/strict";
import test from "node:test";
import {
  BookingServiceError,
  findConflictingBooking,
  isWithinTutorAvailability,
  parseClockMinutes,
  resolveBookingPrice,
  validateBookingWindow,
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
