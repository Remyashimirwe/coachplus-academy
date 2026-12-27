/** Pure validation rules for audited admin credit adjustments. */

export const CREDIT_ADJUSTMENT_MAX_ABS = 500;
export const CREDIT_ADJUSTMENT_REASON_MIN = 5;
export const CREDIT_ADJUSTMENT_REASON_MAX = 300;

export interface CreditAdjustmentInput {
  accountId: number;
  delta: number;
  reason: string;
}

export type CreditAdjustmentParseResult =
  | { ok: true; value: CreditAdjustmentInput }
  | { ok: false; error: string };

export function parseCreditAdjustmentInput(body: unknown): CreditAdjustmentParseResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Invalid request body." };
  }
  const raw = body as Record<string, unknown>;
  const accountId = typeof raw.accountId === "number" ? raw.accountId : Number.parseInt(String(raw.accountId ?? ""), 10);
  if (!Number.isInteger(accountId) || accountId <= 0) {
    return { ok: false, error: "A valid credit account is required." };
  }
  const delta = typeof raw.delta === "number" ? raw.delta : Number.parseInt(String(raw.delta ?? ""), 10);
  if (!Number.isInteger(delta) || delta === 0) {
    return { ok: false, error: "Enter a non-zero whole number of credits." };
  }
  if (Math.abs(delta) > CREDIT_ADJUSTMENT_MAX_ABS) {
    return { ok: false, error: `Adjustments are limited to ${CREDIT_ADJUSTMENT_MAX_ABS} credits at a time.` };
  }
  if (typeof raw.reason !== "string") {
    return { ok: false, error: "A reason is required for every credit adjustment." };
  }
  const reason = raw.reason.trim();
  if (reason.length < CREDIT_ADJUSTMENT_REASON_MIN) {
    return { ok: false, error: `Explain the reason in at least ${CREDIT_ADJUSTMENT_REASON_MIN} characters.` };
  }
  if (reason.length > CREDIT_ADJUSTMENT_REASON_MAX) {
    return { ok: false, error: `Reason must be ${CREDIT_ADJUSTMENT_REASON_MAX} characters or fewer.` };
  }
  return { ok: true, value: { accountId, delta, reason } };
}
