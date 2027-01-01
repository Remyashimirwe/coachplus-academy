import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import type { ApplicationEmailStage } from "@/app/lib/teacherApplicationEmailDraft";
import { getTeacherApplicationEmailDraft } from "@/app/lib/teacherApplicationEmailTemplates";

const STAGES = new Set([
  "shortlisted",
  "assessment_scheduled",
  "documents_needed",
  "approved",
  "rejected",
]);

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const applicationId = Number(id);
  if (!Number.isInteger(applicationId) || applicationId < 1) {
    return NextResponse.json({ message: "Invalid application id" }, { status: 400 });
  }

  const application = await db.teacherApplication.findUnique({ where: { id: applicationId } });
  if (!application) {
    return NextResponse.json({ message: "Application not found" }, { status: 404 });
  }

  const { stage } = await request.json();
  if (typeof stage !== "string" || !STAGES.has(stage)) {
    return NextResponse.json({ message: "Choose a valid email stage" }, { status: 400 });
  }

  const defaults = await getTeacherApplicationEmailDraft(stage as ApplicationEmailStage, application);
  const hasSavedDraft = application.pendingStatus === stage &&
    Boolean(application.pendingEmailSubject && application.pendingEmailBody);

  return NextResponse.json({
    stage,
    recipient: application.email,
    subject: hasSavedDraft ? application.pendingEmailSubject : defaults.subject,
    body: hasSavedDraft ? application.pendingEmailBody : defaults.body,
    queued: application.pendingStatus === stage,
    saved: hasSavedDraft,
  });
}

export const POST = withApiObservability("POST /api/admin/teacher-applications/[id]/preview-email", handlePOST);
