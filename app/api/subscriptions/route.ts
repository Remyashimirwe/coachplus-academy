import type { Prisma } from "@prisma/client";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import {
  addSubscriptionPeriod,
  creditsForWeeklyLessons,
  subscriptionPeriodPrice,
} from "@/app/lib/subscription-service";
import { z } from "zod";

const subscriptionSchema = z.object({
  teacherId: z.number().int().positive(),
  weeklyLessons: z.number().int().min(1).max(14),
  pricePerPeriod: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).optional(),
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
      include: { user: true, tutorProfile: { select: { pricePerLesson: true } } },
    });
    if (!teacher || teacher.isFired) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const walletCurrency = getWalletCurrency();
    const currency = (parsed.data.currency ?? walletCurrency).toUpperCase();
    if (currency !== walletCurrency) {
      return NextResponse.json(
        { message: `Subscriptions are billed in ${walletCurrency}.` },
        { status: 400 },
      );
    }

    const unitPrice = teacher.tutorProfile?.pricePerLesson ?? BigInt(0);
    if (unitPrice <= BigInt(0)) {
      return NextResponse.json(
        { message: "This tutor does not have a lesson price configured yet." },
        { status: 400 },
      );
    }
    const pricePerPeriod = subscriptionPeriodPrice(
      unitPrice,
      parsed.data.weeklyLessons,
    );
    if (
      parsed.data.pricePerPeriod !== undefined &&
      parsed.data.pricePerPeriod > 0 &&
      BigInt(parsed.data.pricePerPeriod) !== pricePerPeriod
    ) {
      return NextResponse.json(
        {
          message: "Subscription price is out of date. Refresh the tutor profile and try again.",
          pricePerPeriod: Number(pricePerPeriod),
          currency,
        },
        { status: 400 },
      );
    }

    // Subscriptions start awaiting payment: no credits are granted until a
    // verified PawaPay deposit settles the first cycle.
    const now = new Date();
    const periodEnd = addSubscriptionPeriod(now);
    const creditsPerCycle = creditsForWeeklyLessons(parsed.data.weeklyLessons);

    const outcome = await prisma.$transaction(async (tx) => {
      // Serialise per student so two simultaneous requests cannot both create
      // a subscription with the same tutor.
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id = ${student.id} FOR UPDATE`;

      const existing = await tx.subscription.findFirst({
        where: {
          studentId: student.id,
          teacherId: parsed.data.teacherId,
          status: { in: ["active", "pending_payment", "paused", "past_due"] },
        },
        orderBy: { createdAt: "desc" },
      });
      if (existing) return { kind: "existing" as const, existing };

      const created = await tx.subscription.create({
        data: {
          studentId: student.id,
          teacherId: parsed.data.teacherId,
          weeklyLessons: parsed.data.weeklyLessons,
          pricePerPeriod,
          currency,
          status: "pending_payment",
          nextBillingAt: null,
          credits: 0,
        },
      });
      await tx.subscriptionCycle.create({
        data: {
          subscriptionId: created.id,
          periodStart: now,
          periodEnd,
          status: "pending",
          creditsIssued: 0,
          amountPaid: BigInt(0),
          currency,
        },
      });
      return { kind: "created" as const, created };
    });

    if (outcome.kind === "existing") {
      const { existing } = outcome;
      const needsPayment =
        existing.status === "pending_payment" || existing.status === "past_due";
      return NextResponse.json(
        {
          message: needsPayment
            ? "You already have a subscription with this tutor awaiting payment."
            : "You already have an active subscription to this teacher.",
          existingSubscriptionId: existing.id,
          existingStatus: existing.status,
        },
        { status: 409 },
      );
    }
    const subscription = outcome.created;


    return NextResponse.json(
      {
        id: subscription.id,
        studentId: subscription.studentId,
        teacherId: subscription.teacherId,
        teacherName: teacher.user.name ?? "Teacher",
        weeklyLessons: subscription.weeklyLessons,
        pricePerPeriod: Number(subscription.pricePerPeriod),
        currency: subscription.currency,
        status: subscription.status,
        nextBillingAt: subscription.nextBillingAt,
        credits: subscription.credits,
        creditsPerCycle,
        message:
          "Subscription created. Complete payment to activate it and receive lesson credits.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Subscription POST error:", error);
    return NextResponse.json({ message: "Failed to create subscription" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/subscriptions", handleGET);
export const POST = withApiObservability("POST /api/subscriptions", handlePOST);
