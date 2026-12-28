import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import type { Prisma } from "@prisma/client";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import {
  BOOKING_BUFFER_MINUTES,
  BookingServiceError,
  findConflictingBooking,
  isWithinTutorAvailability,
  resolveBookingPrice,
  unpaidBookingHoldCutoff,
  validateBookingWindow,
} from "@/app/lib/booking-service";
import {
  consumeLessonCredit,
  SubscriptionServiceError,
} from "@/app/lib/subscription-service";
import { getWalletCurrency } from "@/app/lib/wallet-money";
import { z } from "zod";

const bookingSchema = z.object({
  teacherId: z.number().int().positive(),
  subject: z.string().trim().min(1).max(200).optional(),
  lessonType: z.enum(["trial", "regular"]).default("trial"),
  price: z.number().int().nonnegative().optional(),
  currency: z.string().length(3).optional(),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(480).optional(),
  timezone: z.string().min(1).max(64).default("Africa/Kigali"),
  deliveryMode: z
    .enum(["Online", "Home coaching", "Physical class"])
    .default("Online"),
  payWithCredit: z.boolean().default(false),
});

/**
 * GET /api/bookings
 * List bookings. Students see their own; teachers see bookings for their
 * lessons. Query: ?studentId=, ?teacherId=, ?status=, ?upcoming=
 */
async function handleGET(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const studentIdRaw = searchParams.get("studentId");
    const teacherIdRaw = searchParams.get("teacherId");
    const status = searchParams.get("status");
    const upcoming = searchParams.get("upcoming") === "true";

    // Release abandoned/timed-out checkout holds so they never appear as real
    // lessons or block a tutor's slot. Only verified payments confirm bookings.
    await prisma.booking.updateMany({
      where: {
        status: "pending",
        createdAt: { lt: unpaidBookingHoldCutoff() },
      },
      data: { status: "cancelled" },
    });

    const where: Record<string, unknown> = {};

    if (user.role === "STUDENT") {
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      if (!student) return NextResponse.json({ bookings: [] });
      where.studentId = student.id;
    } else if (user.role === "TEACHER") {
      const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
      if (!teacher) return NextResponse.json({ bookings: [] });
      where.teacherId = teacher.id;
    }

    if (studentIdRaw && user.role !== "STUDENT") {
      const studentId = Number.parseInt(studentIdRaw, 10);
      if (Number.isFinite(studentId) && studentId > 0) where.studentId = studentId;
    }
    if (teacherIdRaw && user.role !== "TEACHER") {
      const teacherId = Number.parseInt(teacherIdRaw, 10);
      if (Number.isFinite(teacherId) && teacherId > 0) where.teacherId = teacherId;
    }
    if (status) where.status = status;
    if (upcoming) {
      where.scheduledAt = { gte: new Date() };
      if (!status) where.status = "confirmed";
    }

    const bookings = await prisma.booking.findMany({
      where: where as Prisma.BookingWhereInput,
      include: {
        student: { include: { user: { select: { name: true, email: true, image: true } } } },
        teacher: { include: { user: { select: { name: true, image: true } } } },
        walletTransactions: {
          select: { status: true, pawaPayStatus: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
      orderBy: { scheduledAt: "asc" },
      take: 100,
    });

    return NextResponse.json({
      bookings: bookings.map((b) => ({
        id: b.id,
        studentId: b.studentId,
        studentName: b.student.user.name ?? "Student",
        studentImage: b.student.user.image ?? null,
        teacherId: b.teacherId,
        teacherName: b.teacher.user.name ?? "Teacher",
        teacherImage: b.teacher.user.image ?? null,
        subject: b.subject,
        lessonType: b.lessonType,
        status: b.status,
        paymentStatus: b.walletTransactions[0]?.status ?? null,
        price: Number(b.price),
        currency: b.currency,
        scheduledAt: b.scheduledAt,
        durationMinutes: b.durationMinutes,
        timezone: b.timezone,
        deliveryMode: b.deliveryMode,
        joinUrl: b.joinUrl,
        attended: b.attended,
        createdAt: b.createdAt,
      })),
    });
  } catch (error) {
    console.error("Bookings GET error:", error);
    return NextResponse.json({ message: "Failed to load bookings" }, { status: 500 });
  }
}

/**
 * POST /api/bookings
 * Create a new lesson booking (student only).
 *
 * The server derives the price, currency and duration from the tutor's
 * profile, validates the requested slot against the tutor's availability and
 * blocked dates, and rejects overlapping pending/confirmed bookings. Bookings
 * are always created `pending`; only a verified payment (settled by the
 * payments webhook/verify route) can confirm them.
 */
async function handlePOST(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = bookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid booking data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!student) {
      return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
    }

    const teacher = await prisma.teacher.findUnique({
      where: { id: parsed.data.teacherId },
      include: {
        user: { select: { email: true } },
        tutorProfile: {
          select: { pricePerLesson: true, lessonDurationMinutes: true },
        },
        availabilities: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
        availabilityExceptions: true,
      },
    });
    if (!teacher || teacher.isFired || !teacher.tutorProfile) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const approvedApplication = await prisma.teacherApplication.findFirst({
      where: { status: "approved", email: teacher.user.email },
      select: { id: true },
    });
    if (!approvedApplication) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const walletCurrency = getWalletCurrency();
    if (
      parsed.data.currency &&
      parsed.data.currency.toUpperCase() !== walletCurrency
    ) {
      return NextResponse.json(
        {
          message: `Lessons are billed in ${walletCurrency}.`,
          expectedCurrency: walletCurrency,
        },
        { status: 400 },
      );
    }

    let pricing: ReturnType<typeof resolveBookingPrice>;
    try {
      pricing = resolveBookingPrice(
        teacher.tutorProfile,
        walletCurrency,
        parsed.data.durationMinutes,
      );
    } catch (error) {
      if (error instanceof BookingServiceError) {
        return NextResponse.json(
          { message: error.message },
          { status: error.status },
        );
      }
      throw error;
    }

    if (
      parsed.data.price !== undefined &&
      parsed.data.price > 0 &&
      BigInt(parsed.data.price) !== pricing.price
    ) {
      return NextResponse.json(
        {
          message: "Lesson price does not match the tutor's current rate.",
          expectedPrice: Number(pricing.price),
          expectedCurrency: pricing.currency,
        },
        { status: 400 },
      );
    }

    const durationMinutes = pricing.durationMinutes;
    const timezone = parsed.data.timezone;
    const scheduledAt = new Date(parsed.data.scheduledAt);

    const windowError = validateBookingWindow(scheduledAt, new Date(), timezone);
    if (windowError) {
      return NextResponse.json({ message: windowError }, { status: 400 });
    }

    const availability = isWithinTutorAvailability({
      scheduledAt,
      durationMinutes,
      timezone,
      slots: teacher.availabilities,
      exceptions: teacher.availabilityExceptions,
    });
    if (!availability.allowed) {
      return NextResponse.json(
        { message: availability.reason, code: availability.code },
        { status: 409 },
      );
    }

    const subject =
      parsed.data.subject?.trim() ||
      teacher.subjects
        .split(",")
        .map((item) => item.trim())
        .find(Boolean) ||
      "Lesson";

    const lookbackMs = 480 * 60_000;
    const holdCutoff = unpaidBookingHoldCutoff();
    const result = await prisma.$transaction(async (tx) => {
      // Serialise bookings per teacher so two students cannot both pass the
      // overlap check for the same slot.
      await tx.$queryRaw`SELECT id FROM "Teacher" WHERE id = ${parsed.data.teacherId} FOR UPDATE`;

      // Expire stale unpaid requests for this tutor before checking conflicts.
      await tx.booking.updateMany({
        where: {
          teacherId: parsed.data.teacherId,
          status: "pending",
          createdAt: { lt: holdCutoff },
        },
        data: { status: "cancelled" },
      });

      const existing = await tx.booking.findMany({
        where: {
          teacherId: parsed.data.teacherId,
          OR: [
            { status: "confirmed" },
            { status: "pending", createdAt: { gte: holdCutoff } },
          ],
          scheduledAt: {
            gte: new Date(scheduledAt.getTime() - lookbackMs),
            lt: new Date(
              scheduledAt.getTime() +
                (durationMinutes + BOOKING_BUFFER_MINUTES) * 60_000,
            ),
          },
        },
        select: { id: true, scheduledAt: true, durationMinutes: true },
      });

      const conflict = findConflictingBooking(
        scheduledAt,
        durationMinutes,
        existing,
        BOOKING_BUFFER_MINUTES,
      );
      if (conflict) return { success: false as const };

      const paidWithCredit = parsed.data.payWithCredit;
      const booking = await tx.booking.create({
        data: {
          studentId: student.id,
          teacherId: parsed.data.teacherId,
          subject,
          lessonType: parsed.data.lessonType,
          // Card bookings stay pending until payment is verified. Credit
          // bookings are already paid for by the subscription credit balance.
          status: paidWithCredit ? "confirmed" : "pending",
          price: pricing.price,
          currency: pricing.currency,
          scheduledAt,
          durationMinutes,
          timezone,
          deliveryMode: parsed.data.deliveryMode,
        },
      });
      if (paidWithCredit) {
        await consumeLessonCredit(tx, {
          studentId: student.id,
          teacherId: parsed.data.teacherId,
          bookingId: booking.id,
        });
      }
      return { success: true as const, booking, paidWithCredit };
    });

    if (!result.success) {
      return NextResponse.json(
        { message: "This time slot is already booked. Please choose another time." },
        { status: 409 },
      );
    }

    const b = result.booking;
    return NextResponse.json(
      {
        id: b.id,
        studentId: b.studentId,
        teacherId: b.teacherId,
        subject: b.subject,
        lessonType: b.lessonType,
        status: b.status,
        price: Number(b.price),
        currency: b.currency,
        scheduledAt: b.scheduledAt,
        durationMinutes: b.durationMinutes,
        timezone: b.timezone,
        deliveryMode: b.deliveryMode,
        paidWithCredit: result.paidWithCredit,
        message: result.paidWithCredit
          ? "Lesson booked with a lesson credit."
          : "Booking created. Complete payment to confirm your lesson.",
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Booking POST error:", error);
    if (error instanceof BookingServiceError || error instanceof SubscriptionServiceError) {
      return NextResponse.json(
        { message: error.message, ...(error.extra ?? {}) },
        { status: error.status },
      );
    }
    return NextResponse.json({ message: "Failed to create booking" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/bookings", handleGET);
export const POST = withApiObservability("POST /api/bookings", handlePOST);
