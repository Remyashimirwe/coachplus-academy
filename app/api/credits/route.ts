import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { CREDIT_COURSE_ANY } from "@/app/lib/subscription-service";

/**
 * GET /api/credits
 * Get the signed-in student's lesson credits. Credits are spendable only with
 * the teacher they were bought for, so `balance` is the total across teacher
 * accounts and `accounts` lists each teacher separately.
 * Query: ?teacherId= (balance for one teacher), ?limit= (default 20)
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      Math.max(Number.parseInt(searchParams.get("limit") ?? "20", 10) || 20, 1),
      100,
    );
    const teacherIdRaw = searchParams.get("teacherId");
    const teacherId = teacherIdRaw ? Number.parseInt(teacherIdRaw, 10) : null;

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!student) {
      return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
    }

    const accounts = await prisma.lessonCreditAccount.findMany({
      where: { studentId: student.id },
      include: { teacher: { select: { user: { select: { name: true } } } } },
      orderBy: { id: "asc" },
    });
    const teacherAccounts = accounts.filter(
      (account) => account.teacherId !== null && account.courseId === CREDIT_COURSE_ANY,
    );
    const legacyBalance = accounts
      .filter((account) => account.teacherId === null)
      .reduce((sum, account) => sum + account.balance, 0);

    const transactions = await prisma.lessonCreditTransaction.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const scoped = teacherId && teacherId > 0
      ? teacherAccounts.filter((account) => account.teacherId === teacherId)
      : teacherAccounts;

    return NextResponse.json({
      studentId: student.id,
      balance: scoped.reduce((sum, account) => sum + account.balance, 0),
      legacyBalance,
      currency: "RWF",
      accounts: teacherAccounts.map((account) => ({
        teacherId: account.teacherId,
        teacherName: account.teacher?.user.name ?? "Tutor",
        balance: account.balance,
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        type: t.type,
        amount: t.amount,
        reference: t.reference,
        description: t.description,
        createdAt: t.createdAt,
      })),
    });
  } catch (error) {
    console.error("Credits GET error:", error);
    return NextResponse.json({ message: "Failed to load credits" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/credits", handleGET);
