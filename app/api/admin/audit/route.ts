import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { listAuditEntries } from "@/app/lib/admin-reporting";
import { csvFilename, rowsToCsv } from "@/app/lib/csv-export";

/** GET /api/admin/audit?limit=&actor=&action=&format=csv — administrative audit log. */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const params = new URL(request.url).searchParams;
    const limitRaw = Number.parseInt(params.get("limit") ?? "100", 10);
    const entries = await listAuditEntries({
      limit: Number.isFinite(limitRaw) ? limitRaw : 100,
      actor: params.get("actor") ?? undefined,
      action: params.get("action") ?? undefined,
    });
    const rows = entries.map((entry) => ({
      id: entry.id,
      createdAt: entry.createdAt.toISOString(),
      actor: entry.actorName,
      role: entry.actorRole,
      action: entry.action,
      resourceType: entry.resourceType ?? "",
      resourceId: entry.resourceId ?? "",
      summary: entry.summary,
    }));
    if (params.get("format") === "csv") {
      const columns = ["id", "createdAt", "actor", "role", "action", "resourceType", "resourceId", "summary"];
      return new NextResponse(rowsToCsv(columns, rows), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${csvFilename("audit-log")}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json({ entries: rows });
  } catch (error) {
    console.error("Admin audit GET error:", error);
    return NextResponse.json({ message: "Failed to load the audit log" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/audit", handleGET);
