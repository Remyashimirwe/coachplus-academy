import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { curriculumLessonSchema } from "@/app/lib/course-content";

/**
 * GET /api/courses/:courseId/modules/:moduleId/lessons
 * List curriculum lessons for a module.
 */
async function handleGET(
  request: Request,
  { params }: { params: Promise<{ id: string; moduleId: string }> },
) {
  try {
    const { id: courseIdRaw, moduleId: moduleIdRaw } = await params;
    const courseId = Number.parseInt(courseIdRaw, 10);
    const moduleId = Number.parseInt(moduleIdRaw, 10);
    if (!courseId || !moduleId) {
      return NextResponse.json({ message: "Invalid ids" }, { status: 400 });
    }

    const lessons = await prisma.curriculumLesson.findMany({
      where: { moduleId },
      orderBy: { sortOrder: "asc" },
    });

    return NextResponse.json({
      lessons: lessons.map((l) => ({
        id: l.id,
        moduleId: l.moduleId,
        title: l.title,
        description: l.description,
        objectives: l.objectives,
        videoUrl: l.videoUrl ?? null,
        sortOrder: l.sortOrder,
      })),
    });
  } catch (error) {
    console.error("Lessons GET error:", error);
    return NextResponse.json({ message: "Failed to load lessons" }, { status: 500 });
  }
}

/**
 * POST /api/courses/:courseId/modules/:moduleId/lessons
 * Create a new curriculum lesson (teacher owner only).
 */
async function handlePOST(
  request: Request,
  { params }: { params: Promise<{ id: string; moduleId: string }> },
) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { id: courseIdRaw, moduleId: moduleIdRaw } = await params;
    const courseId = Number.parseInt(courseIdRaw, 10);
    const moduleId = Number.parseInt(moduleIdRaw, 10);
    if (!courseId || !moduleId) {
      return NextResponse.json({ message: "Invalid ids" }, { status: 400 });
    }

    // Verify ownership through course -> module.
    const courseModule = await prisma.courseModule.findUnique({
      where: { id: moduleId },
      include: { course: true },
    });

    if (!courseModule || courseModule.courseId !== courseId) {
      return NextResponse.json({ message: "Module not found" }, { status: 404 });
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher || courseModule.course.teacherId !== teacher.id) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = curriculumLessonSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid lesson data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const lesson = await prisma.curriculumLesson.create({
      data: {
        moduleId,
        title: parsed.data.title,
        description: parsed.data.description,
        objectives: parsed.data.objectives,
        videoUrl: parsed.data.videoUrl || null,
        sortOrder: parsed.data.sortOrder,
      },
    });

    return NextResponse.json({
      id: lesson.id,
      moduleId: lesson.moduleId,
      title: lesson.title,
      description: lesson.description,
      objectives: lesson.objectives,
      videoUrl: lesson.videoUrl ?? null,
      sortOrder: lesson.sortOrder,
    });
  } catch (error) {
    console.error("Lesson POST error:", error);
    return NextResponse.json({ message: "Failed to create lesson" }, { status: 500 });
  }
}

export const GET = withApiObservability(
  "GET /api/courses/:id/modules/:moduleId/lessons",
  handleGET,
);
export const POST = withApiObservability(
  "POST /api/courses/:id/modules/:moduleId/lessons",
  handlePOST,
);
