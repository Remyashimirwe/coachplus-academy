import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { LessonAttendanceError, listLessonAttendance } from "@/app/lib/lesson-attendance";

type RouteContext = { params: Promise<{ id: string }> };

/** GET /api/bookings/:id/attendance: how long the student and tutor were in the lesson room. */
async function handleGET(request: Request, { params }: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const bookingId = Number.parseInt(id, 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return NextResponse.json({ message: "Invalid lesson id." }, { status: 400 });
    }

    const rows = await listLessonAttendance(bookingId, { userId: user.id, role: user.role });
    return NextResponse.json({ bookingId, attendance: rows });
  } catch (error) {
    if (error instanceof LessonAttendanceError) return NextResponse.json({ message: error.message }, { status: error.status });
    console.error("Lesson attendance GET error:", error);
    return NextResponse.json({ message: "Failed to load lesson attendance" }, { status: 500 });
  }
}

export const GET = withApiObservability("GET /api/bookings/[id]/attendance", handleGET);
