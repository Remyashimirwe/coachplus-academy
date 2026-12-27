import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/app/lib/cron-auth";
import { processDueSubscriptionRenewals } from "@/app/lib/subscription-renewal";

const isAuthorized = isAuthorizedCronRequest;

/**
 * POST /api/admin/cron/subscription-renewals
 *
 * Initiates PawaPay renewal deposits for due active/past-due subscriptions.
 * Intended to be triggered by a scheduled cron job (CRON_SECRET or admin JWT).
 */
async function handlePOST(request: Request) {
  try {
    if (!(await isAuthorized(request))) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const result = await processDueSubscriptionRenewals();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Subscription renewal cron error:", error);
    return NextResponse.json(
      { message: "Failed to process subscription renewals" },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability(
  "POST /api/admin/cron/subscription-renewals",
  handlePOST,
);
