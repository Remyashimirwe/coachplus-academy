import assert from "node:assert/strict";
import test from "node:test";
import { hasProviderOperation } from "../app/lib/pawapay-provider-config.ts";

test("recognizes operations in PawaPay active configuration maps", () => {
  const provider = {
    currencies: [{
      currency: "RWF",
      operationTypes: {
        DEPOSIT: { authType: "USSD" },
        PAYOUT: { minAmount: "100" },
      },
    }],
  };

  assert.equal(hasProviderOperation(provider, "RWF", "DEPOSIT"), true);
  assert.equal(hasProviderOperation(provider, "RWF", "PAYOUT"), true);
});

test("supports legacy operation arrays and excludes closed operations", () => {
  const provider = {
    currencies: [{
      currency: "RWF",
      operationTypes: [
        { DEPOSIT: { status: "OPEN" } },
        { PAYOUT: { status: "CLOSED" } },
      ],
    }],
  };

  assert.equal(hasProviderOperation(provider, "RWF", "DEPOSIT"), true);
  assert.equal(hasProviderOperation(provider, "RWF", "PAYOUT"), false);
});