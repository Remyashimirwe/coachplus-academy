import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";

/**
 * GET /api/credits
 * Get the signed-in student's lesson credit balance and recent transactions.
 * Query: ?limit= (default 20)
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

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!student) {
      return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
    }

    // Ensure a credit account exists
    const account = await prisma.lessonCreditAccount.upsert({
      where: { studentId: student.id },
      update: {},
      create: { studentId: student.id, balance: 0 },
    });

    const transactions = await prisma.lessonCreditTransaction.findMany({
      where: { studentId: student.id },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({
      studentId: student.id,
      balance: account.balance,
      currency: "RWF",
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
