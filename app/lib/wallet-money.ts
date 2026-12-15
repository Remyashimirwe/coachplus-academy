export const DEFAULT_WALLET_CURRENCY = "RWF";

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "ISK",
  "JPY",
  "KMF",
  "KRW",
  "RWF",
  "UGX",
  "VND",
  "XAF",
  "XOF",
]);

export function getWalletCurrency() {
  const currency = process.env.PAWAPAY_CURRENCY?.trim().toUpperCase() || DEFAULT_WALLET_CURRENCY;
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("PAWAPAY_CURRENCY must be a three-letter ISO 4217 code.");
  }
  return currency;
}

export function currencyDecimalPlaces(currency: string) {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

export function parseMoneyToMinorUnits(value: unknown, currency: string): bigint {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error("Enter a valid amount.");
  }

  const input = String(value).trim();
  const decimalPlaces = currencyDecimalPlaces(currency);
  const pattern = decimalPlaces === 0
    ? /^(?:0|[1-9]\d{0,14})$/
    : new RegExp(`^(?:0|[1-9]\\d{0,14})(?:\\.\\d{1,${decimalPlaces}})?$`);

  if (!pattern.test(input)) {
    throw new Error(decimalPlaces === 0
      ? `Enter a whole amount in ${currency}.`
      : `Enter an amount with no more than ${decimalPlaces} decimal places.`);
  }

  const [whole, fraction = ""] = input.split(".");
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const minor = BigInt(whole) * scale + BigInt((fraction + "0".repeat(decimalPlaces)).slice(0, decimalPlaces) || "0");
  if (minor <= BigInt(0)) throw new Error("Amount must be greater than zero.");
  return minor;
}

export function formatMinorUnits(amount: bigint, currency: string) {
  const decimalPlaces = currencyDecimalPlaces(currency);
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const whole = amount / scale;
  if (decimalPlaces === 0) return whole.toString();
  const fraction = (amount % scale).toString().padStart(decimalPlaces, "0");
  return `${whole}.${fraction}`;
}

export function formatPawaAmount(amount: bigint, currency: string) {
  return formatMinorUnits(amount, currency).replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

export function parseCommissionBasisPoints(value: unknown) {
  const input = String(value ?? "").trim();
  if (!/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/.test(input)) {
    throw new Error("Commission must be between 0 and 99.99 percent.");
  }
  const [whole, fraction = ""] = input.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(basisPoints) || basisPoints > 9999) {
    throw new Error("Commission must be between 0 and 99.99 percent.");
  }
  return basisPoints;
}

export function formatCommissionPercent(basisPoints: number) {
  return (basisPoints / 100).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
}

export function calculateCommission(amount: bigint, basisPoints: number) {
  return (amount * BigInt(basisPoints) + BigInt(5_000)) / BigInt(10_000);
}

export function calculatePlatformDepositAmounts(amount: bigint, developerCommissionBps: number, pawaPayProcessingFeeBps = 0) {
  const developerCommissionAmount = calculateCommission(amount, developerCommissionBps);
  const amountBeforePawaPayFee = amount + developerCommissionAmount;
  if (!Number.isInteger(pawaPayProcessingFeeBps) || pawaPayProcessingFeeBps < 0 || pawaPayProcessingFeeBps >= 10_000) {
    throw new Error("PawaPay processing fee must be between 0 and 99.99 percent.");
  }

  const denominator = BigInt(10_000 - pawaPayProcessingFeeBps);
  let totalRequestedAmount = (amountBeforePawaPayFee * BigInt(10_000) + denominator - BigInt(1)) / denominator;
  while (totalRequestedAmount - calculateCommission(totalRequestedAmount, pawaPayProcessingFeeBps) < amountBeforePawaPayFee) {
    totalRequestedAmount += BigInt(1);
  }
  while (totalRequestedAmount > amountBeforePawaPayFee) {
    const lowerAmount = totalRequestedAmount - BigInt(1);
    if (lowerAmount - calculateCommission(lowerAmount, pawaPayProcessingFeeBps) < amountBeforePawaPayFee) break;
    totalRequestedAmount = lowerAmount;
  }

  return {
    developerCommissionAmount,
    pawaPayProcessingFeeAmount: calculateCommission(totalRequestedAmount, pawaPayProcessingFeeBps),
    totalRequestedAmount,
  };
}

export function calculateWithdrawalAmounts(amount: bigint, developerCommissionBps: number) {
  const developerCommissionAmount = calculateCommission(amount, developerCommissionBps);
  return {
    developerCommissionAmount,
    netAmount: amount - developerCommissionAmount,
  };
}
