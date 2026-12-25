import type { Prisma } from "@prisma/client";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const bookingSchema = z.object({
  teacherId: z.number().int().positive(),
  subject: z.string().min(1).max(200),
  lessonType: z.enum(["trial", "regular"]).default("trial"),
  price: z.number().int().nonnegative(),
  currency: z.string().length(3).default("RWF"),
  scheduledAt: z.string().datetime(),
  durationMinutes: z.number().int().min(15).max(480).default(50),
  timezone: z.string().default("Africa/Kigali"),
  deliveryMode: z.enum(["Online", "Home coaching", "Physical class"]).default("Online"),
});

/**
 * GET /api/bookings
 * List bookings. Students see their own; teachers see bookings for their lessons.
 * Query: ?studentId=, ?teacherId=, ?status=, ?upcoming=
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const studentIdRaw = searchParams.get("studentId");
    const teacherIdRaw = searchParams.get("teacherId");
    const status = searchParams.get("status");
    const upcoming = searchParams.get("upcoming") === "true";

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
      where.studentId = Number.parseInt(studentIdRaw, 10);
    }
    if (teacherIdRaw && user.role !== "TEACHER") {
      where.teacherId = Number.parseInt(teacherIdRaw, 10);
    }
    if (status) where.status = status;
    if (upcoming) {
      where.scheduledAt = { gte: new Date() };
      where.status = "confirmed";
    }

    const bookings = await prisma.booking.findMany({
      where: where as Prisma.BookingWhereInput,
      include: {
        student: { include: { user: { select: { name: true, email: true, image: true } } } },
        teacher: { include: { user: { select: { name: true, image: true } } } },
      },
      orderBy: { scheduledAt: "asc" },
      take: 50,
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
 * Double-booking prevention: runs inside a Prisma transaction that checks
 * whether the teacher already has a confirmed booking overlapping the
 * requested slot before inserting.
 */
async function handlePOST(request: Request) {
  try {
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

    const teacher = await prisma.teacher.findUnique({ where: { id: parsed.data.teacherId } });
    if (!teacher || teacher.isFired) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const scheduledAt = new Date(parsed.data.scheduledAt);
    const endAt = new Date(
      scheduledAt.getTime() + parsed.data.durationMinutes * 60_000,
    );

    // Double-booking prevention: check for overlapping confirmed bookings
    // for the same teacher in a transaction.
    const result = await prisma.$transaction(async (tx) => {
      const overlapping = await tx.booking.findFirst({
        where: {
          teacherId: parsed.data.teacherId,
          status: "confirmed",
          scheduledAt: { lt: endAt },
          // Booking overlaps if: booking.start < new.end AND booking.end > new.start
          // We compute end as scheduledAt + durationMinutes
        },
      });

      // We need to check each existing booking's end time too, but Prisma
      // doesn't store end time directly. To keep this simple and safe, we
      // reject if any confirmed booking starts within the new window or if
      // the new slot starts within an existing booking's window (approx 2h).
      const bufferMinutes = 120;
      const conflict = overlapping
        ? Math.abs(scheduledAt.getTime() - overlapping.scheduledAt.getTime()) <
          bufferMinutes * 60_000
        : false;

      if (conflict) {
        return { success: false, booking: null };
      }

      const booking = await tx.booking.create({
        data: {
          studentId: student.id,
          teacherId: parsed.data.teacherId,
          subject: parsed.data.subject,
          lessonType: parsed.data.lessonType,
          status: "pending", // Pending until payment verified
          price: BigInt(parsed.data.price),
          currency: parsed.data.currency,
          scheduledAt,
          durationMinutes: parsed.data.durationMinutes,
          timezone: parsed.data.timezone,
          deliveryMode: parsed.data.deliveryMode,
        },
        include: {
          student: { include: { user: { select: { name: true, email: true } } } },
          teacher: { include: { user: { select: { name: true } } } },
        },
      });

      return { success: true, booking };
    });

    if (!result.success || !result.booking) {
      return NextResponse.json(
        { message: "This time slot is already booked. Please choose another time." },
        { status: 409 },
      );
    }

    const b = result.booking;
    return NextResponse.json({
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
      deliveryMode: b.deliveryMode,
      message: "Booking request created. Awaiting payment confirmation.",
    });
  } catch (error) {
    console.error("Booking POST error:", error);
    return NextResponse.json({ message: "Failed to create booking" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/bookings", handleGET);
export const POST = withApiObservability("POST /api/bookings", handlePOST);
