import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCommission,
  calculatePlatformDepositAmounts,
  calculateWithdrawalAmounts,
  formatCommissionPercent,
  formatMinorUnits,
  formatPawaAmount,
  parseCommissionBasisPoints,
  parseMoneyToMinorUnits,
} from "../app/lib/wallet-money.ts";
import { sumPawaPayWalletBalances, subtractDeveloperCommission } from "../app/lib/pawapay-wallet-balance.ts";
import { formatAmount } from "../app/components/wallet/wallet-format.ts";

test("parses and formats currencies using their minor units", () => {
  assert.equal(parseMoneyToMinorUnits("1200", "RWF"), 1200n);
  assert.equal(formatMinorUnits(1200n, "RWF"), "1200");
  assert.equal(parseMoneyToMinorUnits("12.34", "USD"), 1234n);
  assert.equal(formatMinorUnits(1234n, "USD"), "12.34");
  assert.equal(formatPawaAmount(100n, "USD"), "1");
  assert.equal(formatPawaAmount(1_200n, "USD"), "12");
  assert.equal(formatPawaAmount(1_230n, "USD"), "12.3");
  assert.equal(formatPawaAmount(1_234n, "USD"), "12.34");
});

test("rejects malformed or over-precision amounts", () => {
  assert.throws(() => parseMoneyToMinorUnits("1.5", "RWF"), /whole amount/);
  assert.throws(() => parseMoneyToMinorUnits("1.001", "USD"), /decimal places/);
  assert.throws(() => parseMoneyToMinorUnits("-1", "USD"), /decimal places/);
  assert.throws(() => parseMoneyToMinorUnits("0", "RWF"), /greater than zero/);
});

test("calculates and rounds commissions to the smallest currency unit", () => {
  assert.equal(parseCommissionBasisPoints("2.5"), 250);
  assert.equal(calculateCommission(10_000n, 250), 250n);
  assert.equal(calculateCommission(1n, 5000), 1n);
  assert.equal(formatCommissionPercent(250), "2.5");
  assert.throws(() => parseCommissionBasisPoints("100"), /99.99/);
});

test("calculates platform deposit charges from the payer amount and teacher withdrawal commission", () => {
  assert.deepEqual(calculatePlatformDepositAmounts(10_000n, 50), {
    developerCommissionAmount: 50n,
    pawaPayProcessingFeeAmount: 0n,
    netAmount: 9_950n,
    totalRequestedAmount: 10_000n,
  });
  assert.deepEqual(calculateWithdrawalAmounts(10_000n, 50), {
    developerCommissionAmount: 50n,
    netAmount: 9_950n,
  });
  assert.deepEqual(calculateWithdrawalAmounts(1n, 0), {
    developerCommissionAmount: 0n,
    netAmount: 1n,
  });
});

test("deducts configured deposit charges from the amount PawaPay collects", () => {
  assert.deepEqual(calculatePlatformDepositAmounts(10_000n, 100, 200), {
    developerCommissionAmount: 100n,
    pawaPayProcessingFeeAmount: 200n,
    netAmount: 9_700n,
    totalRequestedAmount: 10_000n,
  });
  assert.deepEqual(calculatePlatformDepositAmounts(10_000n, 50, 310), {
    developerCommissionAmount: 50n,
    pawaPayProcessingFeeAmount: 310n,
    netAmount: 9_640n,
    totalRequestedAmount: 10_000n,
  });
  assert.deepEqual(calculatePlatformDepositAmounts(101n, 0, 310), {
    developerCommissionAmount: 0n,
    pawaPayProcessingFeeAmount: 3n,
    netAmount: 98n,
    totalRequestedAmount: 101n,
  });
});

test("uses the matching PawaPay wallet balances less unpaid developer commission", () => {
  const balance = sumPawaPayWalletBalances({
    balances: [
      { country: "RWA", currency: "RWF", provider: "MTN_MOMO_RWA", balance: "10000" },
      { country: "RWA", currency: "RWF", provider: "AIRTEL_RWA", balance: "50" },
      { country: "UGA", currency: "UGX", provider: "", balance: "900000" },
      { country: "RWA", currency: "USD", provider: "", balance: "100.00" },
    ],
  }, "RWA", "RWF", 0);

  assert.equal(balance, 10_050n);
  assert.equal(subtractDeveloperCommission(balance, 50n), 10_000n);
  assert.equal(formatAmount(subtractDeveloperCommission(50n, 100n), "RWF", 0), "-RWF 50");
});

test("parses decimal wallet balances exactly and rejects missing or invalid matches", () => {
  assert.equal(sumPawaPayWalletBalances({
    balances: [{ country: "USA", currency: "USD", provider: "", balance: "12.34" }],
  }, "USA", "USD", 2), 1_234n);
  assert.equal(sumPawaPayWalletBalances({ balances: [] }, "RWA", "RWF", 0), null);
  assert.throws(() => sumPawaPayWalletBalances({
    balances: [{ country: "RWA", currency: "RWF", balance: "12.5" }],
  }, "RWA", "RWF", 0), /unsupported precision/);
  assert.throws(() => sumPawaPayWalletBalances({ balances: "invalid" }, "RWA", "RWF", 0), /invalid wallet balance response/);
});