import assert from "node:assert/strict";
import test from "node:test";
import { normalizeInviteToken } from "../app/lib/invite-token.ts";

test("accepts a raw invite token", () => {
  assert.equal(normalizeInviteToken("  abc123def456  "), "abc123def456");
});

test("extracts token from a full invitation URL pasted on a phone", () => {
  assert.equal(
    normalizeInviteToken(
      "https://coachplusacademy.com/accept-invite?token=abc123def456",
    ),
    "abc123def456",
  );
  assert.equal(
    normalizeInviteToken("https://www.coachplusacademy.com/accept-invite?token=a%2Bb"),
    "a+b",
  );
});

test("handles schemeless links and empty values", () => {
  assert.equal(
    normalizeInviteToken("coachplusacademy.com/accept-invite?token=xyz789"),
    "xyz789",
  );
  assert.equal(normalizeInviteToken(""), "");
  assert.equal(normalizeInviteToken(null), "");
});
