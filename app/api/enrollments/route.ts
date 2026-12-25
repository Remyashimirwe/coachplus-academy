import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { z } from "zod";

const enrollmentSchema = z.object({
  courseId: z.number().int().positive(),
});

/**
 * GET /api/enrollments
 * List enrollments. Students see their own; teachers see enrollments in their courses.
 * Query: ?studentId=, ?courseId=
 */
async function handleGET(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const studentIdRaw = searchParams.get("studentId");
    const courseIdRaw = searchParams.get("courseId");

    const where: Record<string, unknown> = {};

    if (user.role === "STUDENT") {
      const student = await prisma.student.findUnique({ where: { userId: user.id } });
      if (!student) {
        return NextResponse.json({ enrollments: [] });
      }
      where.studentId = student.id;
    } else if (user.role === "TEACHER") {
      const teacher = await prisma.teacher.findUnique({ where: { userId: user.id } });
      if (!teacher) {
        return NextResponse.json({ enrollments: [] });
      }
      if (courseIdRaw) {
        where.courseId = Number.parseInt(courseIdRaw, 10);
      }
      // Filter to teacher's courses
      const teacherCourses = await prisma.course.findMany({
        where: { teacherId: teacher.id },
        select: { id: true },
      });
      where.courseId = { in: teacherCourses.map((c) => c.id) };
    }

    if (studentIdRaw && user.role !== "STUDENT") {
      where.studentId = Number.parseInt(studentIdRaw, 10);
    }
    if (courseIdRaw && user.role === "STUDENT") {
      where.courseId = Number.parseInt(courseIdRaw, 10);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const enrollments = await prisma.courseEnrollment.findMany({ where: where as any, include: {
        student: { include: { user: { select: { name: true, email: true } } } },
        course: { select: { id: true, title: true, subject: true } },
      },
      orderBy: { enrolledAt: "desc" },
    });

    return NextResponse.json({
      enrollments: enrollments.map((e) => ({
        id: e.id,
        studentId: e.studentId,
        studentName: e.student.user.name ?? "Student",
        studentEmail: e.student.user.email,
        courseId: e.courseId,
        courseTitle: e.course.title,
        courseSubject: e.course.subject,
        enrolledAt: e.enrolledAt,
      })),
    });
  } catch (error) {
    console.error("Enrollments GET error:", error);
    return NextResponse.json({ message: "Failed to load enrollments" }, { status: 500 });
  }
}

/**
 * POST /api/enrollments
 * Enroll a student in a course (student only).
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "STUDENT") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = enrollmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { message: "Invalid enrollment data", errors: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const student = await prisma.student.findUnique({ where: { userId: user.id } });
    if (!student) {
      return NextResponse.json({ message: "Student profile not found" }, { status: 404 });
    }

    const course = await prisma.course.findUnique({ where: { id: parsed.data.courseId } });
    if (!course) {
      return NextResponse.json({ message: "Course not found" }, { status: 404 });
    }

    if (!course.isPublished) {
      return NextResponse.json({ message: "Course is not published" }, { status: 400 });
    }

    const enrollment = await prisma.courseEnrollment.create({
      data: {
        studentId: student.id,
        courseId: course.id,
      },
    });

    return NextResponse.json({
      id: enrollment.id,
      studentId: enrollment.studentId,
      courseId: enrollment.courseId,
      enrolledAt: enrollment.enrolledAt,
    });
  } catch (error) {
    console.error("Enrollment POST error:", error);
    return NextResponse.json({ message: "Failed to enroll" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/enrollments", handleGET);
export const POST = withApiObservability("POST /api/enrollments", handlePOST);
