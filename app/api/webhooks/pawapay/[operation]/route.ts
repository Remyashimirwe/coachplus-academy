import { NextResponse } from "next/server";
import { withApiObservability } from "@/app/lib/api-observability";
import { getPawaTransactionStatus } from "@/app/lib/pawapay";
import {
  PAWAPAY_CALLBACK_OPERATIONS,
  getPawaPayCallbackId,
  type PawaPayCallbackOperation,
} from "@/app/lib/pawapay-webhook-payload";
import { reconcilePawaPayWalletCallback } from "@/app/lib/wallet-service";
import { applyRefundCallback } from "@/app/lib/refund-service";

type RouteContext = { params: Promise<{ operation: string }> };

function isCallbackOperation(value: string): value is PawaPayCallbackOperation {
  return PAWAPAY_CALLBACK_OPERATIONS.some((operation) => operation === value);
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { operation } = await params;
  if (!isCallbackOperation(operation)) return NextResponse.json({ message: "Unknown PawaPay callback operation." }, { status: 404 });

  return NextResponse.json({
    service: "pawapay-webhook",
    operation,
    ready: true,
    note: operation === "deposits" || operation === "payouts"
      ? "Callbacks are verified against PawaPay and update matching CoachPlus wallet transactions."
      : operation === "refunds"
        ? "Callbacks are verified against PawaPay and update matching CoachPlus refund requests."
        : "Callbacks are verified against PawaPay; CoachPlus does not yet store or apply this operation to its ledger.",
  });
}

async function handlePOST(request: Request, { params }: RouteContext) {
  const { operation } = await params;
  if (!isCallbackOperation(operation)) return NextResponse.json({ message: "Unknown PawaPay callback operation." }, { status: 404 });

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 65_536) return NextResponse.json({ message: "Callback payload is too large." }, { status: 413 });

  let payload: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > 65_536) {
      return NextResponse.json({ message: "Callback payload is too large." }, { status: 413 });
    }
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ message: "Invalid callback payload." }, { status: 400 });
  }

  const pawaPayId = getPawaPayCallbackId(operation, payload);
  if (!pawaPayId) return NextResponse.json({ message: "Callback transaction ID is missing or invalid." }, { status: 400 });

  try {
    if (operation === "deposits" || operation === "payouts") {
      const result = await reconcilePawaPayWalletCallback(operation, pawaPayId);
      return NextResponse.json({ received: true, verified: true, ...result });
    }

    if (operation === "refunds") {
      const result = await applyRefundCallback(pawaPayId);
      return NextResponse.json({ received: true, verified: true, ...result, ledgerUpdated: result.matched });
    }

    const statusPayload = await getPawaTransactionStatus("CHECKOUT", pawaPayId);
    const status = typeof statusPayload.status === "string" ? statusPayload.status : "UNKNOWN";
    if (status === "NOT_FOUND" || status === "UNKNOWN") {
      return NextResponse.json({ message: "PawaPay could not confirm the callback transaction." }, { status: 502 });
    }

    return NextResponse.json({ received: true, verified: true, status, ledgerUpdated: false });
  } catch (error) {
    console.error(`PawaPay ${operation} callback could not be verified`, error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ message: "Callback could not be verified; PawaPay should retry delivery." }, { status: 503 });
  }
}

export const POST = withApiObservability("POST /api/webhooks/pawapay/[operation]", handlePOST);