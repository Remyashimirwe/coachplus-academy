import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { buildLegacyCreditReport } from "@/app/lib/legacy-credit-plan";

/**
 * GET /api/admin/credits/legacy-review
 *
 * Read-only dry run for legacy lesson credit balances (teacherId NULL). It
 * proposes teacher assignments and lists ambiguous balances for review. It never
 * changes balances; assignments require a separate, explicitly approved step.
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const legacyAccounts = await prisma.lessonCreditAccount.findMany({
      where: { teacherId: null },
      select: { id: true, studentId: true, balance: true },
      orderBy: { id: "asc" },
    });
    const studentIds = [...new Set(legacyAccounts.map((account) => account.studentId))];
    const subscriptions = studentIds.length
      ? await prisma.subscription.findMany({
          where: { studentId: { in: studentIds } },
          select: { id: true, studentId: true, teacherId: true, status: true, credits: true },
        })
      : [];

    const report = buildLegacyCreditReport(
      legacyAccounts,
      subscriptions.map((sub) => ({
        studentId: sub.studentId,
        subscriptionId: sub.id,
        teacherId: sub.teacherId,
        status: sub.status,
        credits: sub.credits,
      })),
      new Date(),
    );

    return NextResponse.json({ dryRun: true, ...report });
  } catch (error) {
    console.error("Legacy credit review error:", error);
    return NextResponse.json({ message: "Failed to build legacy credit report" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/credits/legacy-review", handleGET);
