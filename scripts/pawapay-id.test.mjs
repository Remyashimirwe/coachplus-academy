import assert from "node:assert/strict";
import test from "node:test";
import { createPawaPayId, isPawaPayId } from "../app/lib/pawapay-id.ts";

test("PawaPay transaction ids are always 36-character UUIDs", () => {
  const first = createPawaPayId();
  const second = createPawaPayId();
  assert.equal(first.length, 36);
  assert.equal(second.length, 36);
  assert.notEqual(first, second);
  assert.match(
    first,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(isPawaPayId(first), true);
  assert.equal(isPawaPayId(second), true);
});

test("rejects legacy prefixed or malformed deposit ids", () => {
  assert.equal(isPawaPayId("deposit-cp-123-456"), false);
  assert.equal(isPawaPayId("not-a-uuid"), false);
  assert.equal(isPawaPayId("x".repeat(36)), false);
  assert.equal(isPawaPayId(null), false);
});
