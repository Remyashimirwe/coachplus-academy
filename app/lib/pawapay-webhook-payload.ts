export const PAWAPAY_CALLBACK_OPERATIONS = ["deposits", "payouts", "refunds", "checkouts"] as const;

export type PawaPayCallbackOperation = (typeof PAWAPAY_CALLBACK_OPERATIONS)[number];

const callbackIdFields: Record<PawaPayCallbackOperation, string> = {
  deposits: "depositId",
  payouts: "payoutId",
  refunds: "refundId",
  checkouts: "checkoutId",
};

export function getPawaPayCallbackId(operation: PawaPayCallbackOperation, payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const value = (payload as Record<string, unknown>)[callbackIdFields[operation]];
  if (typeof value !== "string") return null;

  const id = value.trim();
  return id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9._:-]+$/.test(id) ? id : null;
}