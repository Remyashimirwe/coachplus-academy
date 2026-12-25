import type { Prisma } from "@prisma/client";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const subscriptionSchema = z.object({
  teacherId: z.number().int().positive(),
  weeklyLessons: z.number().int().min(1).max(14),
  pricePerPeriod: z.number().int().nonnegative(),
  currency: z.string().length(3).default("RWF"),
});

/**
 * GET /api/subscriptions
 * List subscriptions. Students see their own; teachers see subscriptions to them.
 * Query: ?teacherId=, ?status=
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const teacherIdRaw = searchParams.get("teacherId");
    const status = searchParams.get("status");

    const where: Record<string, unknown> = {};

    if (user.role === "STUDENT") {
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      if (!student) return NextResponse.json({ subscriptions: [] });
      where.studentId = student.id;
    } else if (user.role === "TEACHER") {
      const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
      if (!teacher) return NextResponse.json({ subscriptions: [] });
      where.teacherId = teacher.id;
    }

    if (teacherIdRaw && user.role !== "STUDENT") {
      where.teacherId = Number.parseInt(teacherIdRaw, 10);
    }
    if (status) where.status = status;

    const subscriptions = await prisma.subscription.findMany({
      where: where as Prisma.SubscriptionWhereInput,
      include: {
        student: { include: { user: { select: { name: true, email: true, image: true } } } },
        teacher: { include: { user: { select: { name: true, image: true } } } },
        cycles: {
          orderBy: { periodStart: "desc" },
          take: 6,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        studentId: s.studentId,
        studentName: s.student.user.name ?? "Student",
        studentImage: s.student.user.image ?? null,
        teacherId: s.teacherId,
        teacherName: s.teacher.user.name ?? "Teacher",
        teacherImage: s.teacher.user.image ?? null,
        weeklyLessons: s.weeklyLessons,
        pricePerPeriod: Number(s.pricePerPeriod),
        currency: s.currency,
        status: s.status,
        nextBillingAt: s.nextBillingAt,
        credits: s.credits,
        cycleCount: s.cycles.length,
        latestCycle: s.cycles[0]
          ? {
              id: s.cycles[0].id,
              status: s.cycles[0].status,
              periodStart: s.cycles[0].periodStart,
              periodEnd: s.cycles[0].periodEnd,
              creditsIssued: s.cycles[0].creditsIssued,
              amountPaid: Number(s.cycles[0].amountPaid),
            }
          : null,
        createdAt: s.createdAt,
      })),
    });
  } catch (error) {
    console.error("Subscriptions GET error:", error);
    return NextResponse.json({ message: "Failed to load subscriptions" }, { status: 500 });
  }
}

/**
 * POST /api/subscriptions
 * Create a new subscription (student only).
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = subscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid subscription data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!student) {
      return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
    }

    const teacher = await prisma.teacher.findUnique({
      where: { id: parsed.data.teacherId },
      include: { user: true },
    });
    if (!teacher || teacher.isFired) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    // Check for existing active subscription to this teacher
    const existing = await prisma.subscription.findFirst({
      where: {
        studentId: student.id,
        teacherId: parsed.data.teacherId,
        status: "active",
      },
    });
    if (existing) {
      return NextResponse.json(
        { message: "You already have an active subscription to this teacher." },
        { status: 409 },
      );
    }

    const now = new Date();
    const nextBilling = new Date(now);
    nextBilling.setDate(nextBilling.getDate() + 28);

    const creditsPerCycle = parsed.data.weeklyLessons * 4; // 4 weeks per 28-day cycle

    const subscription = await prisma.subscription.create({
      data: {
        studentId: student.id,
        teacherId: parsed.data.teacherId,
        weeklyLessons: parsed.data.weeklyLessons,
        pricePerPeriod: BigInt(parsed.data.pricePerPeriod),
        currency: parsed.data.currency,
        status: "active",
        nextBillingAt: nextBilling,
        credits: creditsPerCycle,
      },
      include: {
        student: { include: { user: { select: { name: true } } } },
        teacher: { include: { user: { select: { name: true } } } },
      },
    });

    // Issue initial credits
    await prisma.lessonCreditAccount.upsert({
      where: { studentId: student.id },
      update: { balance: { increment: creditsPerCycle } },
      create: {
        studentId: student.id,
        balance: creditsPerCycle,
      },
    });

    await prisma.lessonCreditTransaction.create({
      data: {
        creditAccountId: student.id,
        studentId: student.id,
        type: "issued",
        amount: creditsPerCycle,
        reference: `subscription-${subscription.id}`,
        description: `Initial credits for subscription to ${teacher.user.name}`,
      },
    });

    // Create the first subscription cycle (pending payment)
    await prisma.subscriptionCycle.create({
      data: {
        subscriptionId: subscription.id,
        periodStart: now,
        periodEnd: nextBilling,
        status: "pending",
        creditsIssued: creditsPerCycle,
        amountPaid: BigInt(parsed.data.pricePerPeriod),
        currency: parsed.data.currency,
      },
    });

    return NextResponse.json({
      id: subscription.id,
      studentId: subscription.studentId,
      teacherId: subscription.teacherId,
      weeklyLessons: subscription.weeklyLessons,
      pricePerPeriod: Number(subscription.pricePerPeriod),
      currency: subscription.currency,
      status: subscription.status,
      nextBillingAt: subscription.nextBillingAt,
      credits: subscription.credits,
      message: "Subscription created. Initial credits issued. Payment required to activate.",
    });
  } catch (error) {
    console.error("Subscription POST error:", error);
    return NextResponse.json({ message: "Failed to create subscription" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/subscriptions", handleGET);
export const POST = withApiObservability("POST /api/subscriptions", handlePOST);
