import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";
import { curriculumLessonSchema } from "@/app/lib/course-content";

type RouteContext = {
  params: Promise<{ id: string; moduleId: string; lessonId: string }>;
};

async function loadOwnedLesson(context: RouteContext, userId: number) {
  const { id, moduleId: moduleIdRaw, lessonId: lessonIdRaw } =
    await context.params;
  const courseId = Number.parseInt(id, 10);
  const moduleId = Number.parseInt(moduleIdRaw, 10);
  const lessonId = Number.parseInt(lessonIdRaw, 10);
  if (!courseId || !moduleId || !lessonId) {
    return { error: "Invalid course, module or lesson id", status: 400 };
  }
  const lesson = await prisma.curriculumLesson.findUnique({
    where: { id: lessonId },
    include: {
      module: {
        include: { course: { select: { id: true, teacherId: true } } },
      },
    },
  });
  if (
    !lesson ||
    lesson.moduleId !== moduleId ||
    lesson.module.courseId !== courseId
  ) {
    return { error: "Lesson not found", status: 404 };
  }
  const teacher = await prisma.teacher.findUnique({ where: { userId } });
  if (!teacher || lesson.module.course.teacherId !== teacher.id) {
    return { error: "Forbidden", status: 403 };
  }
  return { lesson };
}

/**
 * PUT /api/courses/:id/modules/:moduleId/lessons/:lessonId
 * Edit a curriculum lesson (teacher owner only).
 */
async function handlePUT(request: Request, context: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const owned = await loadOwnedLesson(context, user.id);
    if (!owned.lesson) {
      return NextResponse.json(
        { message: owned.error },
        { status: owned.status },
      );
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }
    const parsed = curriculumLessonSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid lesson data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const updated = await prisma.curriculumLesson.update({
      where: { id: owned.lesson.id },
      data: {
        title: parsed.data.title,
        description: parsed.data.description,
        objectives: parsed.data.objectives,
        videoUrl: parsed.data.videoUrl || null,
        sortOrder: parsed.data.sortOrder,
      },
    });
    return NextResponse.json({
      id: updated.id,
      moduleId: updated.moduleId,
      title: updated.title,
      description: updated.description,
      objectives: updated.objectives,
      videoUrl: updated.videoUrl ?? null,
      sortOrder: updated.sortOrder,
      message: "Lesson updated successfully",
    });
  } catch (error) {
    console.error("Lesson PUT error:", error);
    return NextResponse.json(
      { message: "Failed to update lesson" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/courses/:id/modules/:moduleId/lessons/:lessonId
 * Delete a curriculum lesson (teacher owner only).
 */
async function handleDELETE(request: Request, context: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const owned = await loadOwnedLesson(context, user.id);
    if (!owned.lesson) {
      return NextResponse.json(
        { message: owned.error },
        { status: owned.status },
      );
    }
    await prisma.curriculumLesson.delete({ where: { id: owned.lesson.id } });
    return NextResponse.json({ message: "Lesson deleted" });
  } catch (error) {
    console.error("Lesson DELETE error:", error);
    return NextResponse.json(
      { message: "Failed to delete lesson" },
      { status: 500 },
    );
  }
}

export const PUT = withApiObservability(
  "PUT /api/courses/:id/modules/:moduleId/lessons/:lessonId",
  handlePUT,
);
export const DELETE = withApiObservability(
  "DELETE /api/courses/:id/modules/:moduleId/lessons/:lessonId",
  handleDELETE,
);
