import "server-only";

import { currencyDecimalPlaces, getWalletCurrency } from "@/app/lib/wallet-money";
import { sumPawaPayWalletBalances } from "@/app/lib/pawapay-wallet-balance";
import { hasProviderOperation, type PawaOperation } from "@/app/lib/pawapay-provider-config";

const DEFAULT_BASE_URL = "https://api.sandbox.pawapay.io";
const ALLOWED_HOSTS = new Set(["api.sandbox.pawapay.io", "api.pawapay.io"]);
const PROVIDER_CACHE_MS = 60_000;

export class PawaPayError extends Error {
  constructor(message: string, readonly httpStatus?: number) {
    super(message);
    this.name = "PawaPayError";
  }
}

export function isPawaPayConfigured() {
  return Boolean(process.env.PAWAPAY_API_TOKEN?.trim());
}

export function assertPawaPayConfigured() {
  if (!isPawaPayConfigured()) {
    throw new PawaPayError("PawaPay is not configured. Add the server-side API token before processing payments.", 503);
  }
}

function getBaseUrl() {
  const raw = process.env.PAWAPAY_BASE_URL?.trim() || DEFAULT_BASE_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PawaPayError("PAWAPAY_BASE_URL is invalid.", 503);
  }
  if (url.protocol !== "https:" || !ALLOWED_HOSTS.has(url.hostname) || url.pathname !== "/") {
    throw new PawaPayError("PAWAPAY_BASE_URL must use the official PawaPay sandbox or production API host.", 503);
  }
  return url.origin;
}

function getToken() {
  assertPawaPayConfigured();
  return process.env.PAWAPAY_API_TOKEN!.trim();
}

function getCountry() {
  const country = process.env.PAWAPAY_COUNTRY?.trim().toUpperCase() || "RWA";
  if (!/^[A-Z]{3}$/.test(country)) throw new PawaPayError("PAWAPAY_COUNTRY must be a three-letter ISO country code.", 503);
  return country;
}

async function requestPawaPay(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(`${getBaseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getToken()}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });

  const text = await response.text();
  let payload: unknown;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {};
  }
  if (Array.isArray(payload)) payload = payload[0] ?? {};
  const data = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};

  if (!response.ok) {
    const failure = data.failureReason && typeof data.failureReason === "object"
      ? data.failureReason as Record<string, unknown>
      : {};
    const message = typeof failure.failureMessage === "string"
      ? failure.failureMessage.slice(0, 240)
      : typeof data.failureReason === "string" && data.failureReason.trim()
        ? data.failureReason.trim().slice(0, 240)
        : typeof data.failureMessage === "string" && data.failureMessage.trim()
          ? data.failureMessage.trim().slice(0, 240)
          : `PawaPay returned HTTP ${response.status}.`;
    throw new PawaPayError(message, response.status);
  }
  return data;
}

let providerCache: { expiresAt: number; providers: Array<{ code: string; name: string; deposit: boolean; payout: boolean }> } | null = null;

export async function getPawaProviders() {
  assertPawaPayConfigured();
  if (providerCache && providerCache.expiresAt > Date.now()) return providerCache.providers;

  const country = getCountry();
  const currency = getWalletCurrency();
  const configuration = await requestPawaPay("/v2/active-conf");
  const countries = Array.isArray(configuration.countries) ? configuration.countries : [];
  const selectedCountry = countries.find((entry) =>
    entry && typeof entry === "object" && (entry as Record<string, unknown>).country === country,
  ) as Record<string, unknown> | undefined;
  const rawProviders = selectedCountry && Array.isArray(selectedCountry.providers) ? selectedCountry.providers : [];
  const providers = rawProviders.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const provider = entry as Record<string, unknown>;
    if (typeof provider.provider !== "string") return [];
    return [{
      code: provider.provider,
      name: typeof provider.displayName === "string" ? provider.displayName : provider.provider,
      deposit: hasProviderOperation(provider, currency, "DEPOSIT"),
      payout: hasProviderOperation(provider, currency, "PAYOUT"),
    }];
  });

  providerCache = { expiresAt: Date.now() + PROVIDER_CACHE_MS, providers };
  return providers;
}

export async function getPawaWalletBalance() {
  assertPawaPayConfigured();
  const country = getCountry();
  const currency = getWalletCurrency();
  const response = await requestPawaPay(`/v2/wallet-balances?country=${encodeURIComponent(country)}`);
  const balance = sumPawaPayWalletBalances(response, country, currency, currencyDecimalPlaces(currency));
  if (balance === null) {
    throw new PawaPayError(`No PawaPay wallet balance is configured for ${country}/${currency}.`, 502);
  }
  return { balance, country, currency, checkedAt: new Date().toISOString() };
}

export async function assertProviderSupports(providerCode: string, operation: PawaOperation) {
  const providers = await getPawaProviders();
  const provider = providers.find((candidate) => candidate.code === providerCode);
  if (!provider || !provider[operation === "DEPOSIT" ? "deposit" : "payout"]) {
    throw new PawaPayError(`The selected provider does not support ${operation.toLowerCase()} in the configured country and currency.`, 400);
  }
  return provider;
}

export async function initiateDeposit(input: {
  depositId: string;
  phoneNumber: string;
  provider: string;
  amount: string;
  currency: string;
  reference: string;
}) {
  return requestPawaPay("/v2/deposits", {
    method: "POST",
    body: JSON.stringify({
      depositId: input.depositId,
      payer: { type: "MMO", accountDetails: { phoneNumber: input.phoneNumber, provider: input.provider } },
      amount: input.amount,
      currency: input.currency,
      clientReferenceId: input.reference,
      customerMessage: "CoachPlus Deposit",
      metadata: [{ walletTransactionId: input.reference }],
    }),
  });
}

export async function initiatePayout(input: {
  payoutId: string;
  phoneNumber: string;
  provider: string;
  amount: string;
  currency: string;
  reference: string;
}) {
  return requestPawaPay("/v2/payouts", {
    method: "POST",
    body: JSON.stringify({
      payoutId: input.payoutId,
      recipient: { type: "MMO", accountDetails: { phoneNumber: input.phoneNumber, provider: input.provider } },
      amount: input.amount,
      currency: input.currency,
      clientReferenceId: input.reference,
      customerMessage: "CoachPlus payout",
      metadata: [{ walletTransactionId: input.reference }],
    }),
  });
}

/**
 * Starts a refund of a completed deposit. Verified against PawaPay v2 docs:
 * POST /v2/refunds with refundId + depositId, optional amount/currency for a
 * partial refund. `refundId` must be stored by the caller before this call.
 */
export async function initiateRefund(input: {
  refundId: string;
  depositId: string;
  amount: string;
  currency: string;
}) {
  return requestPawaPay("/v2/refunds", {
    method: "POST",
    body: JSON.stringify({
      refundId: input.refundId,
      depositId: input.depositId,
      amount: input.amount,
      currency: input.currency,
    }),
  });
}

export async function getPawaTransactionStatus(type: "PLATFORM_DEPOSIT" | "TEACHER_WITHDRAWAL" | "REFUND" | "CHECKOUT", pawaPayId: string) {
  const resource = {
    PLATFORM_DEPOSIT: "deposits",
    TEACHER_WITHDRAWAL: "payouts",
    REFUND: "refunds",
    CHECKOUT: "checkouts",
  }[type];
  const response = await requestPawaPay(`/v2/${resource}/${encodeURIComponent(pawaPayId)}`);
  if (response.status === "FOUND" && response.data && typeof response.data === "object") {
    return response.data as Record<string, unknown>;
  }
  return response;
}