import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";

async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const applicationId = Number(id);
  if (!Number.isSafeInteger(applicationId) || applicationId < 1) {
    return NextResponse.json({ message: "Invalid application id" }, { status: 400 });
  }

  const application = await db.teacherApplication.findUnique({
    where: { id: applicationId },
    select: { status: true, documentsReuploadedAt: true, documents: true },
  });
  if (!application) {
    return NextResponse.json({ message: "Application not found" }, { status: 404 });
  }

  return NextResponse.json(application, {
    headers: { "Cache-Control": "no-store" },
  });
}

export const GET = withApiObservability("GET /api/admin/teacher-applications/[id]", handleGET);
