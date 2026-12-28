import { teacherDashboardGate } from "@/app/lib/teacher-gate";
import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const courseSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().max(2000).optional().default(""),
  subject: z.string().min(1).max(100),
  level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  pricePerLesson: z.number().int().nonnegative().default(0),
  durationMinutes: z.number().int().min(15).max(480).default(50),
  isPublished: z.boolean().default(false),
});

/**
 * GET /api/courses
 * List courses. Teachers see their own; students see published courses.
 * Query: ?teacherId=, ?published=true, ?subject=, ?level=
 */
async function handleGET(request: Request) {
  try {
    const teacherGate = await teacherDashboardGate(request);
    if (teacherGate) return teacherGate;
    const user = await getUserFromRequest(request);
    const { searchParams } = new URL(request.url);
    const teacherIdRaw = searchParams.get("teacherId");
    const publishedOnly = searchParams.get("published") === "true";
    const subject = searchParams.get("subject")?.trim();
    const level = searchParams.get("level")?.trim();

    const where: Record<string, unknown> = {};

    if (teacherIdRaw) {
      where.teacherId = Number.parseInt(teacherIdRaw, 10);
    } else if (publishedOnly) {
      where.isPublished = true;
    }

    if (subject) {
      where.subject = { contains: subject, mode: "insensitive" };
    }
    if (level) {
      where.level = level;
    }

    // Non-teachers without teacherId only see published courses.
    if (!teacherIdRaw && !publishedOnly && (!user || user.role !== "TEACHER")) {
      where.isPublished = true;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const courses = await prisma.course.findMany({ where: where as any, include: {
        teacher: { select: { id: true, user: { select: { name: true, image: true } } } },
        _count: { select: { modules: true, enrollments: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({
      courses: courses.map((c) => ({
        id: c.id,
        teacherId: c.teacherId,
        teacherName: c.teacher.user.name ?? "Teacher",
        teacherImage: c.teacher.user.image ?? null,
        title: c.title,
        description: c.description,
        subject: c.subject,
        level: c.level,
        pricePerLesson: Number(c.pricePerLesson),
        durationMinutes: c.durationMinutes,
        isPublished: c.isPublished,
        moduleCount: c._count.modules,
        enrollmentCount: c._count.enrollments,
        createdAt: c.createdAt,
      })),
    });
  } catch (error) {
    console.error("Courses GET error:", error);
    return NextResponse.json({ message: "Failed to load courses" }, { status: 500 });
  }
}

/**
 * POST /api/courses
 * Create a new course (teacher only).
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
    const parsed = courseSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid course data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
    if (!teacher) {
      return NextResponse.json({ message: "Teacher profile not found" }, { status: 404 });
    }

    const course = await prisma.course.create({
      data: {
        teacherId: teacher.id,
        title: parsed.data.title,
        description: parsed.data.description,
        subject: parsed.data.subject,
        level: parsed.data.level,
        pricePerLesson: BigInt(parsed.data.pricePerLesson),
        durationMinutes: parsed.data.durationMinutes,
        isPublished: parsed.data.isPublished,
      },
      include: {
        teacher: { select: { user: { select: { name: true } } } },
      },
    });

    return NextResponse.json({
      id: course.id,
      teacherId: course.teacherId,
      teacherName: course.teacher.user.name ?? "Teacher",
      title: course.title,
      description: course.description,
      subject: course.subject,
      level: course.level,
      pricePerLesson: Number(course.pricePerLesson),
      durationMinutes: course.durationMinutes,
      isPublished: course.isPublished,
      createdAt: course.createdAt,
    });
  } catch (error) {
    console.error("Course POST error:", error);
    return NextResponse.json({ message: "Failed to create course" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/courses", handleGET);
export const POST = withApiObservability("POST /api/courses", handlePOST);
