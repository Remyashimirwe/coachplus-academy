import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { recordAdminActivity } from "@/app/lib/admin-activity";
import { sendApplicationApprovedEmail, sendCustomApplicationEmail } from "@/app/lib/email";
import { notifyAdmins, notifyUsers } from "@/app/lib/notifications";
import { SITE_URL } from "@/app/lib/site-url";
import { renderApplicationEmailTemplate } from "@/app/lib/teacherApplicationEmailDraft";
import { loadSavedApplicationEmailTemplate } from "@/app/lib/teacherApplicationEmailTemplates";
import crypto from "node:crypto";

const APP_URL = SITE_URL;
const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

async function handlePOST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUserFromRequest(request);
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  const { id } = await params;
  const applicationId = Number(id);
  if (!Number.isFinite(applicationId)) {
    return NextResponse.json({ message: "Invalid application id" }, { status: 400 });
  }

  const application = await db.teacherApplication.findUnique({
    where: { id: applicationId },
  });

  if (!application) {
    return NextResponse.json({ message: "Application not found" }, { status: 404 });
  }

  if (application.status === "approved") {
    return NextResponse.json({ message: "This application has already been approved" }, { status: 400 });
  }
  if (application.status === "rejected") {
    return NextResponse.json({ message: "This application was rejected and cannot receive another application email." }, { status: 409 });
  }

  const existingUser = await db.user.findUnique({ where: { email: application.email } });
  if (existingUser && !(existingUser.role === "TEACHER" && existingUser.isFirstLogin && existingUser.inviteToken)) {
    return NextResponse.json(
      { message: "A user with this email already exists. Please manage them from Invite User / Assign Student instead." },
      { status: 400 }
    );
  }

  try {
    const inviteToken = existingUser?.inviteToken || crypto.randomBytes(32).toString("hex");
    const inviteTokenExpiresAt = new Date(Date.now() + INVITE_EXPIRY_MS);
    const teacherUser = existingUser
      ? await db.user.update({
          where: { id: existingUser.id },
          data: { inviteToken, inviteTokenExpiresAt, isFirstLogin: true },
        })
      : await db.user.create({
          data: {
            name: application.fullName,
            email: application.email,
            role: "TEACHER",
            isFirstLogin: true,
            inviteToken,
            inviteTokenExpiresAt,
            teacherProfile: {
              create: {
                phone: application.phone,
                country: application.country,
                city: application.district,
                village: application.village,
                cell: application.cell,
                subjects: application.subjects,
                availableDays: application.availableDays,
                availableHours: application.availableHours,
              },
            },
          },
        });

    const inviteUrl = `${APP_URL}/accept-invite?token=${inviteToken}`;
    const coachingModes = application.teachOnline === "Yes"
      ? "Online, Home, or Center"
      : "Home or Center";
    const hasCustomDraft = application.pendingStatus === "approved" &&
      Boolean(application.pendingEmailSubject && application.pendingEmailBody);
    const savedApprovalTemplate = hasCustomDraft
      ? null
      : await loadSavedApplicationEmailTemplate("approved");
    const approvalDraft = hasCustomDraft
      ? { subject: application.pendingEmailSubject!, body: application.pendingEmailBody! }
      : savedApprovalTemplate
        ? renderApplicationEmailTemplate(savedApprovalTemplate, application)
        : null;
    const emailResult = approvalDraft
      ? await sendCustomApplicationEmail({
          to: application.email,
          subject: approvalDraft.subject,
          body: approvalDraft.body.includes("{{INVITE_LINK}}")
            ? approvalDraft.body.replaceAll("{{INVITE_LINK}}", inviteUrl)
            : `${approvalDraft.body}\n\nSet up your teacher account: ${inviteUrl}`,
        })
      : await sendApplicationApprovedEmail({
          to: application.email,
          name: application.fullName,
          inviteUrl,
          subjects: application.subjects,
          coachingModes,
          portalOrAppLink: `${APP_URL}/teacher`,
          guidelinesLink: `${APP_URL}/terms-of-service`,
        });

    const updatedApp = await db.teacherApplication.update({
      where: { id: applicationId },
      data: {
        status: "approved",
        stageUpdatedAt: new Date(),
        emailScheduledAt: null,
        emailScheduledFor: null,
        pendingStatus: null,
        pendingEmailSubject: null,
        pendingEmailBody: null,
      },
    });

    await Promise.allSettled([
      notifyUsers({
        userIds: [teacherUser.id],
        title: "Welcome to CoachPlus Academy",
        message: emailResult.success
          ? "Your teacher application was approved. Check your email to set up your account."
          : "Your teacher application was approved. Ask your administrator for your invitation link to set up your account.",
        type: "success",
      }),
      notifyAdmins({
        title: "Teacher application approved",
        message: emailResult.success
          ? `${application.fullName} was approved as a teacher.`
          : `${application.fullName} was approved, but the invitation email could not be sent.`,
        type: emailResult.success ? "success" : "warning",
      }),
    ]);

    await recordAdminActivity({
      actor: { id: user.id, name: user.name ?? user.email, role: user.role },
      action: "teacher_application.approved",
      resourceType: "teacher_application",
      resourceId: applicationId,
      summary: `Approved teacher application: ${application.fullName}`,
    });

    return NextResponse.json({
      message: emailResult.success
        ? "Approval email sent and teacher account created."
        : "Application approved, but the invitation email could not be sent. Share the invite link or code with the teacher.",
      emailSent: emailResult.success,
      application: updatedApp,
      ...(emailResult.success ? {} : { inviteUrl, inviteToken }),
    });
  } catch (error: any) {
    if (error.code === "P2002") {
      return NextResponse.json({ message: "Email already exists" }, { status: 400 });
    }
    return NextResponse.json({ message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/admin/teacher-applications/[id]/approve", handlePOST);
