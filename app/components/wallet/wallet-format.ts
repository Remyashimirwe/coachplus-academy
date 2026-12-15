/** Money helpers shared by the wallet dashboard and the dedicated wallet forms. */

export function amountToMinor(input: string, decimalPlaces: number) {
  const pattern = decimalPlaces === 0
    ? /^(?:0|[1-9]\d{0,14})$/
    : new RegExp(`^(?:0|[1-9]\\d{0,14})(?:\\.\\d{1,${decimalPlaces}})?$`);
  if (!pattern.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const minor = BigInt(whole) * scale + BigInt((fraction + "0".repeat(decimalPlaces)).slice(0, decimalPlaces) || "0");
  return minor > BigInt(0) ? minor : null;
}

export function formatAmount(value: string | bigint, currency: string, decimalPlaces: number): string {
  const amount = typeof value === "bigint" ? value : BigInt(value || "0");
  if (amount < BigInt(0)) return `-${formatAmount(-amount, currency, decimalPlaces)}`;
  const scale = BigInt(10) ** BigInt(decimalPlaces);
  const fraction = (amount % scale).toString().padStart(decimalPlaces, "0");
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).formatToParts(amount / scale).map((part) => part.type === "fraction" ? fraction : part.value).join("");
}
