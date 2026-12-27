import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { sendReportUpdateEmail } from "@/app/lib/email";
import { notifyAdmins, notifyUsers } from "@/app/lib/notifications";
import { recordAdminActivity } from "@/app/lib/admin-activity";
import {
  diffReportUpdate,
  parseReportUpdateInput,
  reportUpdateNotifiesStudent,
} from "@/app/lib/report-update-plan";

const reportAdminInclude = {
  student: { include: { user: true } },
  teacher: { include: { user: true } },
  events: { orderBy: { createdAt: "asc" as const } },
};

/** GET /api/admin/reports/:id — one report with its full history (incl. internal notes). */
async function handleGET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const { id } = await params;
    const reportId = Number.parseInt(id, 10);
    if (!Number.isInteger(reportId) || reportId <= 0) {
      return NextResponse.json({ message: "Invalid report id" }, { status: 400 });
    }
    const report = await prisma.report.findUnique({
      where: { id: reportId },
      include: reportAdminInclude,
    });
    if (!report) return NextResponse.json({ message: "Report not found" }, { status: 404 });
    return NextResponse.json({ report });
  } catch (error) {
    console.error("Admin report GET error:", error);
    return NextResponse.json({ message: "Failed to load report" }, { status: 500 });
  }
}

/**
 * PATCH /api/admin/reports/:id
 * Body: { status?: "new" | "reviewed" | "resolved", adminReply?: string, internalNote?: string }
 *
 * Persists the change, appends immutable history events, notifies the student
 * only for public changes (status/reply) and records the action in the shared
 * admin activity feed. Internal notes never trigger a student notification.
 */
async function handlePATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const reportId = Number.parseInt(id, 10);
    if (!Number.isInteger(reportId) || reportId <= 0) {
      return NextResponse.json({ message: "Invalid report id" }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const parsed = parseReportUpdateInput(body);
    if (!parsed.ok) {
      return NextResponse.json({ message: parsed.error }, { status: 400 });
    }
    const patch = parsed.value;

    const actorName = user.name ?? user.email ?? "Admin";
    const actor = { id: user.id, name: actorName, role: user.role };

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.report.findUnique({
        where: { id: reportId },
        include: reportAdminInclude,
      });
      if (!existing) return { notFound: true as const };

      const diff = diffReportUpdate(
        { status: existing.status, adminReply: existing.adminReply },
        patch,
      );
      if (!diff.hasChanges) {
        return { unchanged: true as const, report: existing, diff };
      }

      await tx.report.update({
        where: { id: reportId },
        data: {
          ...(diff.statusChange ? { status: diff.statusChange.to } : {}),
          ...(diff.replyChange ? { adminReply: diff.replyChange.to } : {}),
        },
      });

      if (diff.statusChange) {
        await tx.reportEvent.create({
          data: {
            reportId,
            actorUserId: user.id,
            actorName,
            kind: "status",
            fromValue: diff.statusChange.from,
            toValue: diff.statusChange.to,
          },
        });
      }
      if (diff.replyChange) {
        await tx.reportEvent.create({
          data: {
            reportId,
            actorUserId: user.id,
            actorName,
            kind: "reply",
            content: diff.replyChange.to,
          },
        });
      }
      if (diff.internalNote) {
        await tx.reportEvent.create({
          data: {
            reportId,
            actorUserId: user.id,
            actorName,
            kind: "internal_note",
            content: diff.internalNote,
            isInternal: true,
          },
        });
      }

      const parts: string[] = [];
      if (diff.statusChange) parts.push(`status ${diff.statusChange.from} → ${diff.statusChange.to}`);
      if (diff.replyChange) parts.push("replied to student");
      if (diff.internalNote) parts.push("added internal note");
      await recordAdminActivity(
        {
          actor,
          action: "report.updated",
          resourceType: "report",
          resourceId: reportId,
          summary: `Report #${reportId} (${existing.student.user.name}): ${parts.join(", ")}`,
          metadata: {
            status: diff.statusChange?.to ?? existing.status,
            replied: Boolean(diff.replyChange),
            internalNote: Boolean(diff.internalNote),
          },
        },
        tx,
      );

      const report = await tx.report.findUnique({
        where: { id: reportId },
        include: reportAdminInclude,
      });
      return { unchanged: false as const, report: report!, diff, existing };
    }, { timeout: 15_000 });

    if ("notFound" in result) {
      return NextResponse.json({ message: "Report not found" }, { status: 404 });
    }

    const { diff, report } = result;
    if (!diff.hasChanges) {
      return NextResponse.json({ message: "No changes to save", report, emailSent: false });
    }

    const existing = "existing" in result ? result.existing : null;
    const studentUser = existing?.student.user;
    const statusLabel = diff.statusChange
      ? diff.statusChange.to.charAt(0).toUpperCase() + diff.statusChange.to.slice(1)
      : null;

    let emailSent = false;
    if (existing && studentUser) {
      if (reportUpdateNotifiesStudent(diff)) {
        // Email on status changes (existing behaviour) and on a new public reply.
        try {
          const emailResult = await sendReportUpdateEmail({
            to: studentUser.email,
            name: studentUser.name,
            status: diff.statusChange?.to ?? existing.status,
            adminReply: diff.replyChange?.to ?? existing.adminReply ?? undefined,
          });
          emailSent = emailResult.success;
        } catch (error) {
          console.error("Report update email failed", error);
        }

        const notificationMessage = diff.replyChange
          ? `An administrator replied to your report "${existing.category}".`
          : `Your report "${existing.category}" is now ${statusLabel}.`;
        await notifyUsers({
          userIds: [studentUser.id],
          title: "Your report was updated",
          message: notificationMessage,
          type: "info",
          exceptUserId: user.id,
        });
      }

      if (diff.statusChange) {
        await notifyAdmins({
          title: "Report updated",
          message: `A report from ${studentUser.name} was marked ${statusLabel}.`,
          type: "info",
          exceptUserId: user.id,
        });
      }
    }

    return NextResponse.json({ message: "Report updated", report, emailSent });
  } catch (error) {
    console.error("Admin report PATCH error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

export const GET = withApiObservability("GET /api/admin/reports/[id]", handleGET);
export const PATCH = withApiObservability("PATCH /api/admin/reports/[id]", handlePATCH);
