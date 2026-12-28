import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const courseUpdateSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().max(2000).optional(),
  subject: z.string().min(1).max(100).optional(),
  level: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  pricePerLesson: z.number().int().nonnegative().optional(),
  durationMinutes: z.number().int().min(15).max(480).optional(),
  isPublished: z.boolean().optional(),
});

/**
 * GET /api/courses/:id
 * Get a single course with its modules and curriculum lessons.
 */
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const courseId = Number.parseInt(id, 10);
    if (!courseId) {
      return NextResponse.json({ message: "Invalid course id" }, { status: 400 });
    }

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        teacher: { select: { id: true, user: { select: { name: true, image: true } } } },
        modules: {
          orderBy: { sortOrder: "asc" },
          include: {
            lessons: { orderBy: { sortOrder: "asc" } },
          },
        },
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) {
      return NextResponse.json({ message: "Course not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: course.id,
      teacherId: course.teacherId,
      teacherName: course.teacher.user.name ?? "Teacher",
      teacherImage: course.teacher.user.image ?? null,
      title: course.title,
      description: course.description,
      subject: course.subject,
      level: course.level,
      pricePerLesson: Number(course.pricePerLesson),
      durationMinutes: course.durationMinutes,
      isPublished: course.isPublished,
      enrollmentCount: course._count.enrollments,
      modules: course.modules.map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        sortOrder: m.sortOrder,
        lessons: m.lessons.map((l) => ({
          id: l.id,
          title: l.title,
          description: l.description,
          objectives: l.objectives,
          videoUrl: l.videoUrl,
          sortOrder: l.sortOrder,
        })),
      })),
      createdAt: course.createdAt,
    });
  } catch (error) {
    console.error("Course GET error:", error);
    return NextResponse.json({ message: "Failed to load course" }, { status: 500 });
  }
}

/**
 * PUT /api/courses/:id
 * Update a course (teacher owner only).
 */
async function handlePUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const courseId = Number.parseInt(id, 10);
    if (!courseId) {
      return NextResponse.json({ message: "Invalid course id" }, { status: 400 });
    }

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      return NextResponse.json({ message: "Course not found" }, { status: 404 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher || course.teacherId !== teacher.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = courseUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid update data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const data: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) data.title = parsed.data.title;
    if (parsed.data.description !== undefined) data.description = parsed.data.description;
    if (parsed.data.subject !== undefined) data.subject = parsed.data.subject;
    if (parsed.data.level !== undefined) data.level = parsed.data.level;
    if (parsed.data.pricePerLesson !== undefined)
      data.pricePerLesson = BigInt(parsed.data.pricePerLesson);
    if (parsed.data.durationMinutes !== undefined)
      data.durationMinutes = parsed.data.durationMinutes;
    if (parsed.data.isPublished !== undefined) data.isPublished = parsed.data.isPublished;

    const updated = await prisma.course.update({
      where: { id: courseId },
      data,
    });

    return NextResponse.json({
      id: updated.id,
      title: updated.title,
      message: "Course updated successfully",
    });
  } catch (error) {
    console.error("Course PUT error:", error);
    return NextResponse.json({ message: "Failed to update course" }, { status: 500 });
  }
}

/**
 * DELETE /api/courses/:id
 * Delete a course (teacher owner only).
 */
async function handleDELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const courseId = Number.parseInt(id, 10);
    if (!courseId) {
      return NextResponse.json({ message: "Invalid course id" }, { status: 400 });
    }

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course) {
      return NextResponse.json({ message: "Course not found" }, { status: 404 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher || course.teacherId !== teacher.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    await prisma.course.delete({ where: { id: courseId } });

    return NextResponse.json({ message: "Course deleted" });
  } catch (error) {
    console.error("Course DELETE error:", error);
    return NextResponse.json({ message: "Failed to delete course" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/courses/:id", handleGET);
export const PUT = withApiObservability("PUT /api/courses/:id", handlePUT);
export const DELETE = withApiObservability("DELETE /api/courses/:id", handleDELETE);
