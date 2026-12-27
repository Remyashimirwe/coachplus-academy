import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { getAdminFinancialReport } from "@/app/lib/admin-finance";

/** GET /api/admin/finance — read-only financial report across existing ledgers/tables. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(await getAdminFinancialReport());
  } catch (error) {
    console.error("Admin finance GET error:", error);
    return NextResponse.json({ message: "Failed to build the financial report" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/finance", handleGET);
