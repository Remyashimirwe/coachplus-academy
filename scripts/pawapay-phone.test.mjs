import assert from "node:assert/strict";
import test from "node:test";
import { normalizePawaPayPhoneNumber } from "../app/lib/pawapay-phone.ts";

test("normalizes Rwandan local mobile numbers to PawaPay MSISDN format", () => {
  assert.equal(normalizePawaPayPhoneNumber("0738 216 300"), "250738216300");
  assert.equal(normalizePawaPayPhoneNumber("738216300"), "250738216300");
  assert.equal(normalizePawaPayPhoneNumber("+250 738 216 300"), "250738216300");
  assert.equal(normalizePawaPayPhoneNumber("00250738216300"), "250738216300");
  assert.equal(normalizePawaPayPhoneNumber("250738216300"), "250738216300");
});

test("rejects empty or non-numeric phone input", () => {
  assert.equal(normalizePawaPayPhoneNumber(""), "");
  assert.equal(normalizePawaPayPhoneNumber(null), "");
  assert.equal(normalizePawaPayPhoneNumber("abc"), "");
});
