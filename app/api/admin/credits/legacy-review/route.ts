import { withApiObservability } from "@/app/lib/api-observability";
import { isAdminRole } from "@/app/lib/admin-permissions";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { buildLegacyCreditReport } from "@/app/lib/legacy-credit-plan";

/**
 * GET /api/admin/credits/legacy-review
 *
 * Read-only dry run for legacy lesson credit balances (teacherId NULL). It
 * traces balances back to subscription cycles, proposes tutor assignments and
 * lists unmatched, ambiguous and inconsistent balances for review. It never
 * changes balances; assignments require a separate, explicitly approved step.
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || !isAdminRole(user.role)) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const legacyAccounts = await prisma.lessonCreditAccount.findMany({
      where: { teacherId: null },
      select: {
        id: true,
        studentId: true,
        balance: true,
        transactions: {
          select: {
            id: true,
            creditAccountId: true,
            studentId: true,
            type: true,
            amount: true,
            reference: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { id: "asc" },
    });
    const studentIds = [...new Set(legacyAccounts.map((account) => account.studentId))];

    const subscriptions = studentIds.length
      ? await prisma.subscription.findMany({
          where: { studentId: { in: studentIds } },
          select: { id: true, studentId: true, teacherId: true, status: true, credits: true },
        })
      : [];
    const subscriptionIds = subscriptions.map((sub) => sub.id);
    const cycles = subscriptionIds.length
      ? await prisma.subscriptionCycle.findMany({
          where: { subscriptionId: { in: subscriptionIds } },
          select: { id: true, subscriptionId: true },
        })
      : [];

    const transactions = legacyAccounts.flatMap((account) =>
      account.transactions.map((txn) => ({
        id: txn.id,
        creditAccountId: txn.creditAccountId,
        studentId: txn.studentId,
        type: txn.type,
        amount: txn.amount,
        reference: txn.reference,
        createdAt: txn.createdAt.toISOString(),
      })),
    );

    const report = buildLegacyCreditReport(
      legacyAccounts.map((account) => ({
        id: account.id,
        studentId: account.studentId,
        balance: account.balance,
      })),
      subscriptions.map((sub) => ({
        studentId: sub.studentId,
        subscriptionId: sub.id,
        teacherId: sub.teacherId,
        status: sub.status,
        credits: sub.credits,
      })),
      new Date(),
      cycles,
      transactions,
    );

    // Enrich proposals with tutor names and the tutor's courses so the admin
    // can see who each balance would be assigned to. Subscriptions are
    // tutor-wide, so the proposed course is "Any course" (courseId 0) unless
    // the tutor only offers one course, which is listed for convenience.
    const teacherIds = [
      ...new Set(
        report.proposals
          .map((proposal) => proposal.teacherId)
          .filter((id): id is number => typeof id === "number"),
      ),
    ];
    const [teachers, courses] = teacherIds.length
      ? await Promise.all([
          prisma.teacher.findMany({
            where: { id: { in: teacherIds } },
            select: { id: true, user: { select: { name: true } } },
          }),
          prisma.course.findMany({
            where: { teacherId: { in: teacherIds } },
            select: { id: true, teacherId: true, title: true, subject: true, isPublished: true },
            orderBy: { title: "asc" },
          }),
        ])
      : [[], []];
    const teacherNameById = new Map(teachers.map((t) => [t.id, t.user.name ?? "Tutor"]));
    const studentNames = legacyAccounts.length
      ? await prisma.student.findMany({
          where: { id: { in: studentIds } },
          select: { id: true, user: { select: { name: true, email: true } } },
        })
      : [];
    const studentById = new Map(studentNames.map((s) => [s.id, s.user]));

    const proposals = report.proposals.map((proposal) => {
      const student = studentById.get(proposal.studentId);
      return {
        ...proposal,
        studentName: student?.name ?? "Student",
        studentEmail: student?.email ?? "",
        teacherName: proposal.teacherId != null ? teacherNameById.get(proposal.teacherId) ?? "Tutor" : null,
        courseLabel: "Any course",
        suggestedCourses:
          proposal.teacherId != null
            ? courses
                .filter((course) => course.teacherId === proposal.teacherId)
                .map((course) => ({
                  id: course.id,
                  title: course.title,
                  subject: course.subject,
                  isPublished: course.isPublished,
                }))
            : [],
      };
    });

    return NextResponse.json({ dryRun: true, ...report, proposals });
  } catch (error) {
    console.error("Legacy credit review error:", error);
    return NextResponse.json({ message: "Failed to build legacy credit report" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/admin/credits/legacy-review", handleGET);
