import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { listAdminActivity } from "@/app/lib/admin-activity";

/** GET /api/admin/activity?limit=30: shared admin activity feed (web + mobile). */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const limitRaw = new URL(request.url).searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : 30;
    const rows = await listAdminActivity(Number.isFinite(limit) ? limit : 30);
    return NextResponse.json({
      activity: rows.map((row) => ({
        id: row.id,
        actorUserId: row.actorUserId,
        actorName: row.actorName,
        actorRole: row.actorRole,
        action: row.action,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        summary: row.summary,
        metadata: row.metadata,
        createdAt: row.createdAt,
      })),
    });
  } catch (error) {
    console.error("Admin activity GET error:", error);
    return NextResponse.json({ message: "Failed to load activity" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/activity", handleGET);
