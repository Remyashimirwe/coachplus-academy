import { NextResponse } from "next/server";
import { prisma } from "./db";
import { getUserFromRequest } from "./auth";
import { isTeacherProfileComplete } from "./teacher-profile";

export const TEACHER_PROFILE_INCOMPLETE_MESSAGE =
  "Complete your profile with a bio and YouTube introduction video to access your dashboard.";

/**
 * Blocks teacher dashboard APIs until the teacher has saved a bio and a valid
 * YouTube introduction video. Profile read/update routes are intentionally not
 * gated so onboarding can still load and save the profile.
 */
export async function teacherDashboardGate(
  request: Request,
): Promise<NextResponse | null> {
  const user = await getUserFromRequest(request);
  if (!user || String(user.role).toUpperCase() !== "TEACHER") return null;
  const teacher = await prisma.teacher.findUnique({
    where: { userId: user.id },
    include: {
      tutorProfile: { select: { bio: true, introVideoUrl: true } },
    },
  });
  if (!teacher) return null;
  if (isTeacherProfileComplete(teacher.tutorProfile)) return null;
  return NextResponse.json(
    {
      message: TEACHER_PROFILE_INCOMPLETE_MESSAGE,
      code: "TEACHER_PROFILE_INCOMPLETE",
    },
    { status: 403 },
  );
}
