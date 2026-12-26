import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { addSubscriptionPeriod } from "@/app/lib/subscription-service";
import { z } from "zod";

const subscriptionUpdateSchema = z.object({
  status: z.enum(["active", "paused", "cancelled", "expired"]),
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

    const targetStatus = parsed.data.status;
    const now = new Date();

    if (targetStatus === "active") {
      if (
        subscription.status === "pending_payment" ||
        subscription.status === "past_due"
      ) {
        return NextResponse.json(
          {
            message:
              "Complete the subscription payment to activate it.",
            code: "PAYMENT_REQUIRED",
          },
          { status: 409 },
        );
      }
      if (subscription.status === "cancelled" || subscription.status === "expired") {
        return NextResponse.json(
          {
            message:
              "This subscription can no longer be reactivated. Start a new subscription instead.",
          },
          { status: 409 },
        );
      }
    }

    if (targetStatus === "paused") {
      if (subscription.status === "pending_payment") {
        return NextResponse.json(
          { message: "Cancel the unpaid subscription instead of pausing it." },
          { status: 409 },
        );
      }
      if (subscription.status === "cancelled" || subscription.status === "expired") {
        return NextResponse.json(
          { message: "Only active subscriptions can be paused." },
          { status: 409 },
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const data: { status: string; nextBillingAt?: Date } = {
        status: targetStatus,
      };
      if (
        targetStatus === "active" &&
        (!subscription.nextBillingAt || subscription.nextBillingAt <= now)
      ) {
        data.nextBillingAt = addSubscriptionPeriod(now);
      }

      const result = await tx.subscription.update({
        where: { id: subscriptionId },
        data,
      });

      if (targetStatus === "cancelled" || targetStatus === "expired") {
        await tx.subscriptionCycle.updateMany({
          where: { subscriptionId, status: "pending" },
          data: { status: "cancelled" },
        });
      }
      return result;
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      nextBillingAt: updated.nextBillingAt,
      message: `Subscription ${targetStatus} successfully`,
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

    await prisma.$transaction(async (tx) => {
      await tx.subscription.update({
        where: { id: subscriptionId },
        data: { status: "cancelled" },
      });
      await tx.subscriptionCycle.updateMany({
        where: { subscriptionId, status: "pending" },
        data: { status: "cancelled" },
      });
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
