import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { withApiObservability } from "@/app/lib/api-observability";
import { courseModuleSchema } from "@/app/lib/course-content";

type RouteContext = {
  params: Promise<{ id: string; moduleId: string }>;
};

async function loadOwnedModule(context: RouteContext, userId: number) {
  const { id, moduleId: moduleIdRaw } = await context.params;
  const courseId = Number.parseInt(id, 10);
  const moduleId = Number.parseInt(moduleIdRaw, 10);
  if (!courseId || !moduleId) return { error: "Invalid course or module id", status: 400 };
  const courseModule = await prisma.courseModule.findUnique({
    where: { id: moduleId },
    include: { course: { select: { id: true, teacherId: true } } },
  });
  if (!courseModule || courseModule.courseId !== courseId) {
    return { error: "Module not found", status: 404 };
  }
  const teacher = await prisma.teacher.findUnique({ where: { userId } });
  if (!teacher || courseModule.course.teacherId !== teacher.id) {
    return { error: "Forbidden", status: 403 };
  }
  return { courseModule };
}

/**
 * PUT /api/courses/:id/modules/:moduleId
 * Edit a module (teacher owner only).
 */
async function handlePUT(request: Request, context: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const owned = await loadOwnedModule(context, user.id);
    if (!owned.courseModule) {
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
    const parsed = courseModuleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid module data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }
    const updated = await prisma.courseModule.update({
      where: { id: owned.courseModule.id },
      data: {
        title: parsed.data.title,
        description: parsed.data.description,
        sortOrder: parsed.data.sortOrder,
      },
    });
    return NextResponse.json({
      id: updated.id,
      courseId: updated.courseId,
      title: updated.title,
      description: updated.description,
      sortOrder: updated.sortOrder,
      message: "Module updated successfully",
    });
  } catch (error) {
    console.error("Module PUT error:", error);
    return NextResponse.json(
      { message: "Failed to update module" },
      { status: 500 },
    );
  }
}

/**
 * DELETE /api/courses/:id/modules/:moduleId
 * Delete a module and its curriculum lessons (teacher owner only).
 */
async function handleDELETE(request: Request, context: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }
    const owned = await loadOwnedModule(context, user.id);
    if (!owned.courseModule) {
      return NextResponse.json(
        { message: owned.error },
        { status: owned.status },
      );
    }
    await prisma.$transaction([
      prisma.curriculumLesson.deleteMany({
        where: { moduleId: owned.courseModule.id },
      }),
      prisma.courseModule.delete({ where: { id: owned.courseModule.id } }),
    ]);
    return NextResponse.json({ message: "Module deleted" });
  } catch (error) {
    console.error("Module DELETE error:", error);
    return NextResponse.json(
      { message: "Failed to delete module" },
      { status: 500 },
    );
  }
}

export const PUT = withApiObservability(
  "PUT /api/courses/:id/modules/:moduleId",
  handlePUT,
);
export const DELETE = withApiObservability(
  "DELETE /api/courses/:id/modules/:moduleId",
  handleDELETE,
);
