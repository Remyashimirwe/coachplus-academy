import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import {
  isApplicationEmailStage,
  listApplicationEmailTemplates,
  resetApplicationEmailTemplate,
  saveApplicationEmailTemplate,
} from "@/app/lib/teacherApplicationEmailTemplates";
import { APPLICATION_EMAIL_PLACEHOLDERS } from "@/app/lib/teacherApplicationEmailDraft";

async function handleGET(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    templates: await listApplicationEmailTemplates(),
    placeholders: APPLICATION_EMAIL_PLACEHOLDERS,
  });
}

async function handlePUT(request: Request) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => null)) as
    | { stage?: unknown; subject?: unknown; body?: unknown; reset?: unknown }
    | null;
  if (!body || !isApplicationEmailStage(body.stage)) {
    return NextResponse.json({ message: "Choose a valid email stage." }, { status: 400 });
  }
  const actor = { id: user.id, name: user.name ?? user.email, role: user.role };

  try {
    if (body.reset === true) {
      await resetApplicationEmailTemplate(body.stage, actor);
    } else {
      if (typeof body.subject !== "string" || typeof body.body !== "string") {
        return NextResponse.json({ message: "Add a subject and message." }, { status: 400 });
      }
      await saveApplicationEmailTemplate(
        body.stage,
        { subject: body.subject, body: body.body },
        actor,
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save the email.";
    return NextResponse.json({ message }, { status: 400 });
  }

  return NextResponse.json({ templates: await listApplicationEmailTemplates() });
}

export const GET = withApiObservability("GET /api/admin/teacher-application-email-templates", handleGET);
export const PUT = withApiObservability("PUT /api/admin/teacher-application-email-templates", handlePUT);
