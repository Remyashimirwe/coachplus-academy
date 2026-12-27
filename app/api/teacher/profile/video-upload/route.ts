import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/db";
import { getUserFromRequest } from "@/app/lib/auth";
import { createCloudinaryVideoUploadSignature } from "@/app/lib/cloudinary";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { withApiObservability } from "@/app/lib/api-observability";

export const runtime = "nodejs";

/**
 * POST /api/teacher/profile/video-upload
 *
 * Returns a short-lived Cloudinary signature so the signed-in teacher's app
 * can upload an intro video directly to Cloudinary. The API secret stays on
 * the server and large video bodies never pass through the app server.
 */
async function handlePOST(request: Request) {
  try {
    const user = await getUserFromRequest(request);
    if (!user || user.role !== "TEACHER") {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const limited = await enforceRateLimit(
      request,
      rateLimitPolicies(request, "teacher-video-upload", {
        ipLimit: 20,
        accountLimit: 10,
        windowMs: 60 * 60 * 1000,
        account: String(user.email ?? user.id),
      }),
    );
    if (limited) return limited;

    const teacher = await prisma.teacher.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!teacher) {
      return NextResponse.json(
        { message: "Teacher profile not found" },
        { status: 404 },
      );
    }

    const signature = createCloudinaryVideoUploadSignature(
      `coachplus/teacher-intro-videos/${teacher.id}`,
    );
    if (!signature) {
      return NextResponse.json(
        { message: "Video uploads are temporarily unavailable. Please try again later." },
        { status: 503 },
      );
    }

    return NextResponse.json(signature);
  } catch (error) {
    console.error("Teacher video upload signature error:", error);
    return NextResponse.json(
      { message: "Could not prepare the video upload. Please try again." },
      { status: 500 },
    );
  }
}

export const POST = withApiObservability(
  "POST /api/teacher/profile/video-upload",
  handlePOST,
);
