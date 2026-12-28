import type { Prisma, Role } from "@prisma/client";
import { isTeacherProfileComplete } from "./teacher-profile";

type AuthUserRecord = {
  id: number;
  email: string;
  name: string;
  role: Role | string;
  isFirstLogin: boolean;
  onboardingComplete?: boolean | null;
  image?: string | null;
  teacherProfile?: {
    id: number;
    tutorProfile?: { bio?: string | null; introVideoUrl?: string | null } | null;
  } | null;
  studentProfile?: {
    id: number;
    program?: string | null;
    subjects?: string | null;
    learningMode?: string | null;
  } | null;
};

/** Shape returned to the Flutter app and the website's API clients. */
export function serializeAuthUser(user: AuthUserRecord) {
  const isTeacher = String(user.role).toUpperCase() === "TEACHER";
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    image: user.image ?? null,
    isFirstLogin: user.isFirstLogin,
    onboardingComplete: user.onboardingComplete !== false,
    profileId: user.teacherProfile?.id ?? user.studentProfile?.id ?? null,
    teacherId: user.teacherProfile?.id ?? null,
    studentId: user.studentProfile?.id ?? null,
    program: user.studentProfile?.program ?? "",
    subjects: user.studentProfile?.subjects ?? "",
    learningMode: user.studentProfile?.learningMode ?? "",
    teacherProfileComplete: isTeacher
      ? isTeacherProfileComplete(user.teacherProfile?.tutorProfile)
      : true,
  };
}

const userWithProfilesIncludeShape = {
  teacherProfile: {
    include: {
      tutorProfile: {
        select: { bio: true, introVideoUrl: true },
      },
    },
  },
  studentProfile: true,
} satisfies Prisma.UserInclude;

export type UserWithProfiles = Prisma.UserGetPayload<{
  include: typeof userWithProfilesIncludeShape;
}>;

export function userWithProfilesInclude() {
  return userWithProfilesIncludeShape;
}
