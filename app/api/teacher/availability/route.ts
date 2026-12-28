import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const availabilitySchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  isActive: z.boolean().optional(),
});

/**
 * GET /api/teacher/availability
 * List the signed-in teacher's recurring weekly availability slots.
 */
async function handleGET(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const teacher = await prisma.teacher.findUnique({
      where: { userId: user.id },
      include: {
        availabilities: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
      },
    });

    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    return NextResponse.json({
      availabilities: teacher.availabilities.map((a) => ({
        id: a.id,
        dayOfWeek: a.dayOfWeek,
        startTime: a.startTime,
        endTime: a.endTime,
        isActive: a.isActive,
      })),
    });
  } catch (error) {
    console.error("Availability GET error:", error);
    return NextResponse.json({ message: "Failed to load availability" }, { status: 500 });
  }
}

/**
 * POST /api/teacher/availability
 * Create or update a recurring weekly availability slot.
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
    const parsed = availabilitySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid availability data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const { dayOfWeek, startTime, endTime, isActive = true } = parsed.data;

    const slot = await prisma.teacherAvailability.upsert({
      where: {
        teacherId_dayOfWeek_startTime: {
          teacherId: teacher.id,
          dayOfWeek,
          startTime,
        },
      },
      update: { endTime, isActive },
      create: {
        teacherId: teacher.id,
        dayOfWeek,
        startTime,
        endTime,
        isActive,
      },
    });

    return NextResponse.json({
      id: slot.id,
      dayOfWeek: slot.dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      isActive: slot.isActive,
    });
  } catch (error) {
    console.error("Availability POST error:", error);
    return NextResponse.json({ message: "Failed to save availability" }, { status: 500 });
  }
}

/**
 * DELETE /api/teacher/availability
 * Delete a recurring availability slot by id.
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
      return NextResponse.json({ message: "Availability id is required" }, { status: 400 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher not found" }, { status: 404 });
    }

    const removed = await prisma.teacherAvailability.deleteMany({
      where: { id, teacherId: teacher.id },
    });
    if (removed.count === 0) {
      return NextResponse.json({ message: "Availability slot not found" }, { status: 404 });
    }

    return NextResponse.json({ message: "Availability removed" });
  } catch (error) {
    console.error("Availability DELETE error:", error);
    return NextResponse.json({ message: "Failed to remove availability" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/teacher/availability", handleGET);
export const POST = withApiObservability("POST /api/teacher/availability", handlePOST);
export const DELETE = withApiObservability(
  "DELETE /api/teacher/availability",
  handleDELETE,
);
