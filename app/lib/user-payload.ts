import type { Prisma, Role } from "@prisma/client";

type AuthUserRecord = {
  id: number;
  email: string;
  name: string;
  role: Role | string;
  isFirstLogin: boolean;
  onboardingComplete?: boolean | null;
  image?: string | null;
  teacherProfile?: { id: number } | null;
  studentProfile?: {
    id: number;
    program?: string | null;
    subjects?: string | null;
  } | null;
};

/** Shape returned to the Flutter app and the website's API clients. */
export function serializeAuthUser(user: AuthUserRecord) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isFirstLogin: user.isFirstLogin,
    onboardingComplete: user.onboardingComplete !== false,
    profileId: user.teacherProfile?.id ?? user.studentProfile?.id ?? null,
    teacherId: user.teacherProfile?.id ?? null,
    studentId: user.studentProfile?.id ?? null,
    program: user.studentProfile?.program ?? "",
    subjects: user.studentProfile?.subjects ?? "",
  };
}

export type UserWithProfiles = Prisma.UserGetPayload<{
  include: { teacherProfile: true; studentProfile: true };
}>;

export function userWithProfilesInclude() {
  return { teacherProfile: true, studentProfile: true } satisfies Prisma.UserInclude;
}
