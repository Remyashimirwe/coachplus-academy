import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const bookingUpdateSchema = z.object({
  status: z.enum(["pending", "confirmed", "cancelled", "completed"]).optional(),
  joinUrl: z.string().url().optional(),
  attended: z.boolean().optional(),
});

/**
 * GET /api/bookings/:id
 * Get a single booking (student or teacher involved).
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
    const bookingId = Number.parseInt(id, 10);
    if (!bookingId) {
      return NextResponse.json({ message: "Invalid booking id" }, { status: 400 });
    }

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        student: { include: { user: { select: { name: true, email: true, image: true } } } },
        teacher: { include: { user: { select: { name: true, image: true } } } },
      },
    });

    if (!booking) {
      return NextResponse.json({ message: "Booking not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });

    const isStudent = student?.id === booking.studentId;
    const isTeacher = teacher?.id === booking.teacherId;

    if (!isStudent && !isTeacher && user.role !== "ADMIN") {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({
      id: booking.id,
      studentId: booking.studentId,
      studentName: booking.student.user.name ?? "Student",
      studentImage: booking.student.user.image ?? null,
      teacherId: booking.teacherId,
      teacherName: booking.teacher.user.name ?? "Teacher",
      teacherImage: booking.teacher.user.image ?? null,
      subject: booking.subject,
      lessonType: booking.lessonType,
      status: booking.status,
      price: Number(booking.price),
      currency: booking.currency,
      scheduledAt: booking.scheduledAt,
      durationMinutes: booking.durationMinutes,
      timezone: booking.timezone,
      deliveryMode: booking.deliveryMode,
      joinUrl: booking.joinUrl,
      attended: booking.attended,
      createdAt: booking.createdAt,
    });
  } catch (error) {
    console.error("Booking GET error:", error);
    return NextResponse.json({ message: "Failed to load booking" }, { status: 500 });
  }
}

/**
 * PATCH /api/bookings/:id
 * Update booking state. Bookings can only become `confirmed` after a verified
 * payment settles them, so manual confirmation is rejected. Teachers can mark
 * confirmed lessons complete; both sides can cancel their own bookings.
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
    const bookingId = Number.parseInt(id, 10);
    if (!bookingId) {
      return NextResponse.json({ message: "Invalid booking id" }, { status: 400 });
    }

    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) {
      return NextResponse.json({ message: "Booking not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });

    const isAdmin = user.role === "ADMIN";
    const isStudentOwner = Boolean(student && booking.studentId === student.id);
    const isTeacherOwner = Boolean(teacher && booking.teacherId === teacher.id);

    if (!isStudentOwner && !isTeacherOwner && !isAdmin) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = bookingUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid update data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (
      parsed.data.status === undefined &&
      parsed.data.joinUrl === undefined &&
      parsed.data.attended === undefined
    ) {
      return NextResponse.json({ message: "No changes provided" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};

    if (parsed.data.status !== undefined) {
      const newStatus = parsed.data.status;
      if (newStatus === "confirmed") {
        return NextResponse.json(
          {
            message:
              "Bookings are confirmed automatically once payment is verified.",
            code: "PAYMENT_REQUIRED",
          },
          { status: 409 },
        );
      }
      if (newStatus === "pending") {
        return NextResponse.json(
          { message: "A booking cannot be moved back to pending." },
          { status: 409 },
        );
      }
      if (newStatus === "cancelled") {
        if (booking.status !== "pending" && booking.status !== "confirmed") {
          return NextResponse.json(
            { message: "This lesson can no longer be cancelled." },
            { status: 409 },
          );
        }
      }
      if (newStatus === "completed") {
        if (!isTeacherOwner && !isAdmin) {
          return NextResponse.json(
            { message: "Only teachers can mark lessons complete" },
            { status: 403 },
          );
        }
        if (booking.status !== "confirmed") {
          return NextResponse.json(
            { message: "Only paid, confirmed lessons can be marked complete." },
            { status: 409 },
          );
        }
      }
      data.status = newStatus;
    }

    if (parsed.data.joinUrl !== undefined) {
      if (!isTeacherOwner && !isAdmin) {
        return NextResponse.json(
          { message: "Only the teacher can add the lesson link." },
          { status: 403 },
        );
      }
      data.joinUrl = parsed.data.joinUrl;
    }
    if (parsed.data.attended !== undefined) {
      if (!isTeacherOwner && !isAdmin) {
        return NextResponse.json(
          { message: "Only the teacher can update attendance." },
          { status: 403 },
        );
      }
      data.attended = parsed.data.attended;
    }

    const updated = await prisma.booking.update({
      where: { id: bookingId },
      data,
    });

    return NextResponse.json({
      id: updated.id,
      status: updated.status,
      joinUrl: updated.joinUrl,
      attended: updated.attended,
      message: "Booking updated successfully",
    });
  } catch (error) {
    console.error("Booking PATCH error:", error);
    return NextResponse.json({ message: "Failed to update booking" }, { status: 500 });
  }
}

/**
 * DELETE /api/bookings/:id
 * Cancel a booking (student or teacher involved).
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
    const bookingId = Number.parseInt(id, 10);
    if (!bookingId) {
      return NextResponse.json({ message: "Invalid booking id" }, { status: 400 });
    }

    const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking) {
      return NextResponse.json({ message: "Booking not found" }, { status: 404 });
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });

    const isOwnBooking =
      (student && booking.studentId === student.id) ||
      (teacher && booking.teacherId === teacher.id) ||
      user.role === "ADMIN";

    if (!isOwnBooking) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    if (booking.status !== "pending" && booking.status !== "confirmed") {
      return NextResponse.json(
        { message: "This lesson can no longer be cancelled." },
        { status: 409 },
      );
    }

    await prisma.booking.update({
      where: { id: bookingId },
      data: { status: "cancelled" },
    });

    return NextResponse.json({ message: "Booking cancelled" });
  } catch (error) {
    console.error("Booking DELETE error:", error);
    return NextResponse.json({ message: "Failed to cancel booking" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/bookings/:id", handleGET);
export const PATCH = withApiObservability("PATCH /api/bookings/:id", handlePATCH);
export const DELETE = withApiObservability("DELETE /api/bookings/:id", handleDELETE);
