import { randomUUID } from "node:crypto";

/**
 * PawaPay v2 requires every transaction id (depositId, payoutId, refundId) to
 * be a 36-character UUID. Generate them on the backend so the Flutter client
 * can never send a short/custom id and break a real payment.
 */
export function createPawaPayId() {
  return randomUUID();
}

export function isPawaPayId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === 36 &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
