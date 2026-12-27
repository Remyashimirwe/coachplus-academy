import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { buildInsight, isInsightType, INSIGHT_TYPES } from "@/app/lib/admin-reporting";
import { csvFilename, rowsToCsv } from "@/app/lib/csv-export";

type RouteContext = { params: Promise<{ type: string }> };

/** GET /api/admin/insights/:type?format=csv — business reports and Excel-compatible exports. */
async function handleGET(request: Request, { params }: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { type } = await params;
    if (!isInsightType(type)) {
      return NextResponse.json({ message: `Unknown report type. Use one of: ${INSIGHT_TYPES.join(", ")}.` }, { status: 400 });
    }
    const report = await buildInsight(type);
    const format = new URL(request.url).searchParams.get("format");
    if (format === "csv") {
      const csv = rowsToCsv(report.columns, report.rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${csvFilename(type)}"`,
          "Cache-Control": "no-store",
        },
      });
    }
    return NextResponse.json(report);
  } catch (error) {
    console.error("Admin insights error:", error);
    return NextResponse.json({ message: "Failed to build this report" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/insights/[type]", handleGET);
