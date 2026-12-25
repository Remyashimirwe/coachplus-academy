import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const moduleSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(1000).optional().default(""),
  sortOrder: z.number().int().nonnegative().default(0),
});

/**
 * GET /api/courses/:courseId/modules
 * List modules for a course.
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

    const modules = await prisma.courseModule.findMany({
      where: { courseId },
      orderBy: { sortOrder: "asc" },
      include: {
        _count: { select: { lessons: true } },
      },
    });

    return NextResponse.json({
      modules: modules.map((m) => ({
        id: m.id,
        courseId: m.courseId,
        title: m.title,
        description: m.description,
        sortOrder: m.sortOrder,
        lessonCount: m._count.lessons,
      })),
    });
  } catch (error) {
    console.error("Modules GET error:", error);
    return NextResponse.json({ message: "Failed to load modules" }, { status: 500 });
  }
}

/**
 * POST /api/courses/:courseId/modules
 * Create a new module (teacher owner only).
 */
async function handlePOST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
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
    const parsed = moduleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid module data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const createdModule = await prisma.courseModule.create({
      data: {
        courseId,
        title: parsed.data.title,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder,
      },
    });

    return NextResponse.json({
      id: createdModule.id,
      courseId: createdModule.courseId,
      title: createdModule.title,
      description: createdModule.description,
      sortOrder: createdModule.sortOrder,
    });
  } catch (error) {
    console.error("Module POST error:", error);
    return NextResponse.json({ message: "Failed to create module" }, { status: 500 });
  }
}

export const GET = withApiObservability(
  "GET /api/courses/:id/modules",
  handleGET,
);
export const POST = withApiObservability(
  "POST /api/courses/:id/modules",
  handlePOST,
);
