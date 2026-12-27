import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { listAdminCreditAccounts } from "@/app/lib/admin-finance";

/** GET /api/admin/credits?search=&teacherId= — lesson credit accounts overview. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const params = new URL(request.url).searchParams;
    const search = params.get("search") ?? undefined;
    const teacherIdRaw = params.get("teacherId");
    const teacherId = teacherIdRaw ? Number.parseInt(teacherIdRaw, 10) : undefined;
    const data = await listAdminCreditAccounts({
      search,
      teacherId: Number.isFinite(teacherId) ? teacherId : undefined,
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Admin credits GET error:", error);
    return NextResponse.json({ message: "Failed to load lesson credits" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/credits", handleGET);
