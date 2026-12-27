import assert from "node:assert/strict";
import test from "node:test";
import { isCronRequestAllowed } from "../app/lib/cron-auth-plan.ts";

const base = {
  secret: "cron-secret",
  authorization: "",
  vercelCronHeader: null,
  onVercel: false,
  isAdmin: false,
};

test("accepts the configured cron secret", () => {
  assert.equal(isCronRequestAllowed({ ...base, authorization: "Bearer cron-secret" }), true);
  assert.equal(isCronRequestAllowed({ ...base, authorization: "Bearer wrong" }), false);
});

test("does not accept the Vercel cron header outside Vercel", () => {
  assert.equal(isCronRequestAllowed({ ...base, vercelCronHeader: "1" }), false);
  assert.equal(isCronRequestAllowed({ ...base, vercelCronHeader: "1", onVercel: true }), true);
});

test("an unset secret never authorises an empty bearer token", () => {
  assert.equal(isCronRequestAllowed({ ...base, secret: undefined, authorization: "Bearer " }), false);
  assert.equal(isCronRequestAllowed({ ...base, secret: "   ", authorization: "Bearer " }), false);
});

test("admin sessions are allowed for manual runs", () => {
  assert.equal(isCronRequestAllowed({ ...base, isAdmin: true }), true);
});
