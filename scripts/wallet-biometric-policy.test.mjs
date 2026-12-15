import assert from "node:assert/strict";
import test from "node:test";
import { matchesWalletPairingChallenge } from "../app/lib/wallet-biometric-policy.ts";

test("accepts only the pairing ID resolved when the registration challenge was created", () => {
  assert.equal(matchesWalletPairingChallenge("pairing-123", "pairing-123"), true);
  assert.equal(matchesWalletPairingChallenge("pairing-123", "pairing-other"), false);
  assert.equal(matchesWalletPairingChallenge("pairing-123", null), false);
  assert.equal(matchesWalletPairingChallenge(undefined, null), true);
  assert.equal(matchesWalletPairingChallenge(undefined, "pairing-123"), false);
});