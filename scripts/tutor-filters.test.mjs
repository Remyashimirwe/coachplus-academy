import assert from "node:assert/strict";
import test from "node:test";
import {
  availableSlotsFromHours,
  canonicalTimeSlot,
  matchesTimeSlots,
  parseCsvList,
} from "../app/lib/tutor-filters.ts";

test("parses comma-separated filter values without duplicates", () => {
  assert.deepEqual(parseCsvList(" Monday, Wednesday,  friday , monday "), [
    "Monday",
    "Wednesday",
    "friday",
  ]);
  assert.deepEqual(parseCsvList(""), []);
  assert.deepEqual(parseCsvList(null), []);
});

test("normalizes known booking slots and rejects unknown ones", () => {
  assert.equal(canonicalTimeSlot("morning"), "Morning");
  assert.equal(canonicalTimeSlot(" EVENING "), "Evening");
  assert.equal(canonicalTimeSlot("midnight"), null);
});

test("derives booking slots from teacher available hours", () => {
  assert.deepEqual(availableSlotsFromHours("09:00 - 17:00"), [
    "Morning",
    "Afternoon",
  ]);
  assert.deepEqual(availableSlotsFromHours("14:00 - 20:00"), [
    "Afternoon",
    "Evening",
  ]);
  assert.deepEqual(availableSlotsFromHours("07:00 - 11:30"), ["Morning"]);
  assert.deepEqual(availableSlotsFromHours("18:30 - 21:00"), ["Evening"]);
  // Unparseable legacy text does not hide the tutor from any slot.
  assert.deepEqual(availableSlotsFromHours(""), [
    "Morning",
    "Afternoon",
    "Evening",
  ]);
  assert.deepEqual(availableSlotsFromHours("weekdays only"), [
    "Morning",
    "Afternoon",
    "Evening",
  ]);
});

test("matches any selected booking time slot", () => {
  assert.equal(matchesTimeSlots("09:00 - 12:00", ["Morning"]), true);
  assert.equal(matchesTimeSlots("09:00 - 12:00", ["Evening"]), false);
  assert.equal(matchesTimeSlots("14:00 - 20:00", ["Evening"]), true);
  assert.equal(matchesTimeSlots("14:00 - 20:00", ["Morning", "Evening"]), true);
  assert.equal(matchesTimeSlots("10:00 - 11:00", []), true);
});
