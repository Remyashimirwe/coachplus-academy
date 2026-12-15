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

test("applies only the developer commission to platform deposits and teacher withdrawals", () => {
  assert.deepEqual(calculatePlatformDepositAmounts(10_000n, 50), {
    developerCommissionAmount: 50n,
    pawaPayProcessingFeeAmount: 0n,
    totalRequestedAmount: 10_050n,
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

test("grosses up platform deposits so PawaPay fees are covered by the payer", () => {
  assert.deepEqual(calculatePlatformDepositAmounts(10_000n, 50, 310), {
    developerCommissionAmount: 50n,
    pawaPayProcessingFeeAmount: 322n,
    totalRequestedAmount: 10_372n,
  });
  assert.deepEqual(calculatePlatformDepositAmounts(101n, 0, 310), {
    developerCommissionAmount: 0n,
    pawaPayProcessingFeeAmount: 3n,
    totalRequestedAmount: 104n,
  });
});