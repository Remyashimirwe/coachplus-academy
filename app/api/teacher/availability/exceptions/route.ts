import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const exceptionSchema = z.object({
  date: z.string().datetime(),
  reason: z.string().optional().default(""),
  isBlocked: z.boolean().default(true),
});

/**
 * GET /api/teacher/availability/exceptions
 * List the signed-in teacher's upcoming date-specific exceptions.
 */
async function handleGET(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    const exceptions = await prisma.availabilityException.findMany({
      where: { teacherId: teacher.id, date: { gte: startOfToday } },
      orderBy: { date: "asc" },
      take: 200,
    });

    return NextResponse.json({
      exceptions: exceptions.map((e) => ({
        id: e.id,
        date: e.date,
        reason: e.reason,
        isBlocked: e.isBlocked,
      })),
    });
  } catch (error) {
    console.error("Availability exception GET error:", error);
    return NextResponse.json({ message: "Failed to load exceptions" }, { status: 500 });
  }
}

/**
 * POST /api/teacher/availability/exceptions
 * Add a date-specific availability exception (blocked date or break).
 */
async function handlePOST(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = exceptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid exception data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const exception = await prisma.availabilityException.create({
      data: {
        teacherId: teacher.id,
        date: new Date(parsed.data.date),
        reason: parsed.data.reason,
        isBlocked: parsed.data.isBlocked,
      },
    });

    return NextResponse.json({
      id: exception.id,
      date: exception.date,
      reason: exception.reason,
      isBlocked: exception.isBlocked,
    });
  } catch (error) {
    console.error("Availability exception POST error:", error);
    return NextResponse.json({ message: "Failed to add exception" }, { status: 500 });
  }
}

/**
 * DELETE /api/teacher/availability/exceptions
 * Delete a date-specific exception by id.
 */
async function handleDELETE(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number.parseInt(searchParams.get("id") ?? "", 10);
    if (!id) {
      return NextResponse.json({ message: "Exception id is required" }, { status: 400 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const removed = await prisma.availabilityException.deleteMany({
      where: { id, teacherId: teacher.id },
    });
    if (removed.count === 0) {
      return NextResponse.json({ message: "Exception not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Exception removed" });
  } catch (error) {
    console.error("Availability exception DELETE error:", error);
    return NextResponse.json({ message: "Failed to remove exception" }, { status: 500 });
  }
}

export const GET = withApiObservability(
  "GET /api/teacher/availability/exceptions",
  handleGET,
);
export const POST = withApiObservability(
  "POST /api/teacher/availability/exceptions",
  handlePOST,
);
export const DELETE = withApiObservability(
  "DELETE /api/teacher/availability/exceptions",
  handleDELETE,
);
