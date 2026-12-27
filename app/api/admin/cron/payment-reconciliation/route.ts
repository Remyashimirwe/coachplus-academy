import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/app/lib/cron-auth";
import { reconcileStalePaymentTransactions } from "@/app/lib/payment-reconciliation";

const isAuthorized = isAuthorizedCronRequest;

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
