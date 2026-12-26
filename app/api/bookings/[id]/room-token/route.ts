import { withApiObservability } from "@/app/lib/api-observability";
import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/app/lib/auth";
import { issueLessonRoomToken, LessonRoomError } from "@/app/lib/lesson-room";

type RouteContext = { params: Promise<{ id: string }> };

/** POST /api/bookings/:id/room-token: a short-lived LiveKit token for a lesson the caller is part of. */
async function handlePOST(request: Request, { params }: RouteContext) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const bookingId = Number.parseInt(id, 10);
    if (!Number.isInteger(bookingId) || bookingId <= 0) {
      return NextResponse.json({ message: "Invalid lesson id." }, { status: 400 });
    }

    const session = await issueLessonRoomToken(user.id, bookingId);
    return NextResponse.json(session);
  } catch (error) {
    if (error instanceof LessonRoomError) return NextResponse.json({ message: error.message }, { status: error.status });
    console.error("Lesson room token error:", error);
    return NextResponse.json({ message: "Failed to open the classroom" }, { status: 500 });
  }
}

export const POST = withApiObservability("POST /api/bookings/[id]/room-token", handlePOST);
