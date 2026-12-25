import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const subscriptionUpdateSchema = z.object({
  status: z.enum(["active", "paused", "cancelled", "expired"]).optional(),
});

/**
 * GET /api/subscriptions/:id
 * Get a single subscription (student or teacher involved).
 */
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const subscriptionId = Number.parseInt(id, 10);
    if (!subscriptionId) {
      return NextResponse.json({ message: "Invalid subscription id" }, { status: 400 });
    }

    const subscription = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
      include: {
        student: { include: { user: { select: { name: true, email: true, image: true } } } },
        teacher: { include: { user: { select: { name: true, image: true } } } },
        cycles: {
          orderBy: { periodStart: "desc" },
          take: 12,
        },
      },
    });

    if (!subscription) {
      return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });

    const isStudent = student?.id === subscription.studentId;
    const isTeacher = teacher?.id === subscription.teacherId;

    if (!isStudent && !isTeacher && user.role !== "ADMIN") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({
      id: subscription.id,
      studentId: subscription.studentId,
      studentName: subscription.student.user.name ?? "Student",
      studentImage: subscription.student.user.image ?? null,
      teacherId: subscription.teacherId,
      teacherName: subscription.teacher.user.name ?? "Teacher",
      teacherImage: subscription.teacher.user.image ?? null,
      weeklyLessons: subscription.weeklyLessons,
      pricePerPeriod: Number(subscription.pricePerPeriod),
      currency: subscription.currency,
      status: subscription.status,
      nextBillingAt: subscription.nextBillingAt,
      credits: subscription.credits,
      cycles: subscription.cycles.map((c) => ({
        id: c.id,
        status: c.status,
        periodStart: c.periodStart,
        periodEnd: c.periodEnd,
        creditsIssued: c.creditsIssued,
        amountPaid: Number(c.amountPaid),
        currency: c.currency,
        pawaPayId: c.pawaPayId ?? null,
        createdAt: c.createdAt,
      })),
      createdAt: subscription.createdAt,
    });
  } catch (error) {
    console.error("Subscription GET error:", error);
    return NextResponse.json({ message: "Failed to load subscription" }, { status: 500 });
  }
}

/**
 * PATCH /api/subscriptions/:id
 * Pause, cancel, or reactivate a subscription (student or teacher involved).
 */
async function handlePATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const subscriptionId = Number.parseInt(id, 10);
    if (!subscriptionId) {
      return NextResponse.json({ message: "Invalid subscription id" }, { status: 400 });
    }

    const subscription = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription) {
      return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });

    const isStudent = student?.id === subscription.studentId;
    const isTeacher = teacher?.id === subscription.teacherId;

    if (!isStudent && !isTeacher && user.role !== "ADMIN") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = subscriptionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid update data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // Only student or admin can pause/cancel their own subscription
    if (parsed.data.status === "paused" || parsed.data.status === "cancelled") {
      if (user.role === "STUDENT" && !isStudent) {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
      if (user.role === "TEACHER" && !isTeacher && user.role !== "ADMIN") {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
    }

    // Only student or admin can reactivate
    if (parsed.data.status === "active") {
      if (user.role === "STUDENT" && !isStudent) {
        return NextResponse.json({ message: "Forbidden" }, { status: 403 });
      }
    }

    const updated = await prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: parsed.data.status },
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      message: `Subscription ${parsed.data.status} successfully`,
    });
  } catch (error) {
    console.error("Subscription PATCH error:", error);
    return NextResponse.json({ message: "Failed to update subscription" }, { status: 500 });
  }
}

/**
 * DELETE /api/subscriptions/:id
 * Cancel a subscription (student or admin only).
 */
async function handleDELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const subscriptionId = Number.parseInt(id, 10);
    if (!subscriptionId) {
      return NextResponse.json({ message: "Invalid subscription id" }, { status: 400 });
    }

    const subscription = await prisma.subscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription) {
      return NextResponse.json({ message: "Subscription not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const isStudent = student?.id === subscription.studentId;

    if (!isStudent && user.role !== "ADMIN") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    await prisma.subscription.update({
      where: { id: subscriptionId },
      data: { status: "cancelled" },
    });

    return NextResponse.json({ message: "Subscription cancelled" });
  } catch (error) {
    console.error("Subscription DELETE error:", error);
    return NextResponse.json({ message: "Failed to cancel subscription" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/subscriptions/:id", handleGET);
export const PATCH = withApiObservability(
  "PATCH /api/subscriptions/:id",
  handlePATCH,
);
export const DELETE = withApiObservability(
  "DELETE /api/subscriptions/:id",
  handleDELETE,
);
