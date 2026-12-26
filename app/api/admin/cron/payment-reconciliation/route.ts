import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { reconcileStalePaymentTransactions } from "@/app/lib/payment-reconciliation";

async function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const authorization = request.headers.get("authorization") ?? "";
  if (secret && authorization === `Bearer ${secret}`) return true;
  if (request.headers.get("x-vercel-cron") === "1") return true;
  const user = await getUserFromRequest(request);
  return Boolean(user && user.role === "ADMIN");
}

/**
 * POST /api/admin/cron/payment-reconciliation
 *
 * Re-checks PawaPay deposits and withdrawals that stopped moving, in case a
 * callback was lost. Authorised by CRON_SECRET, the Vercel cron header, or an
 * admin session.
 */
async function handlePOST(request: Request) {
  try {
    if (!(await isAuthorized(request))) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const result = await reconcileStalePaymentTransactions();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Payment reconciliation cron error:", error);
    return NextResponse.json(
      { message: "Failed to reconcile payments" },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability(
  "POST /api/admin/cron/payment-reconciliation",
  handlePOST,
);
