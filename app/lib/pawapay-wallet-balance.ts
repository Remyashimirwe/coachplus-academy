function parseBalanceMinorUnits(value: unknown, decimalPlaces: number) {
  if (typeof value !== "string" || value.length > 32) {
    throw new Error("PawaPay returned an invalid wallet balance.");
  }

  const match = /^(0|[1-9]\d{0,14})(?:\.(\d+))?$/.exec(value.trim());
  if (!match) {
    throw new Error("PawaPay returned an invalid wallet balance.");
  }

  const whole = match[1];
  const fraction = match[2] ?? "";

  if (fraction.length > decimalPlaces && /[1-9]/.test(fraction.slice(decimalPlaces))) {
    throw new Error("PawaPay returned a wallet balance with unsupported precision.");
  }

  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const minorFraction = fraction.slice(0, decimalPlaces).padEnd(decimalPlaces, "0");
  return BigInt(whole) * scale + BigInt(minorFraction || "0");
}

export function sumPawaPayWalletBalances(payload: unknown, country: string, currency: string, decimalPlaces: number) {
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 2) {
    throw new Error("PawaPay wallet currency precision is invalid.");
  }
  if (!payload || typeof payload !== "object") {
    throw new Error("PawaPay returned an invalid wallet balance response.");
  }

  const entries = (payload as Record<string, unknown>).balances;
  if (!Array.isArray(entries)) throw new Error("PawaPay returned an invalid wallet balance response.");

  const balances = entries.filter((entry) =>
    entry && typeof entry === "object" &&
    (entry as Record<string, unknown>).country === country &&
    (entry as Record<string, unknown>).currency === currency,
  );
  if (balances.length === 0) return null;

  return balances.reduce<bigint>((total, entry) =>
    total + parseBalanceMinorUnits((entry as Record<string, unknown>).balance, decimalPlaces), BigInt(0));
}

export function subtractDeveloperCommission(balance: bigint, developerCommissionPayable: bigint) {
  return balance - developerCommissionPayable;
}