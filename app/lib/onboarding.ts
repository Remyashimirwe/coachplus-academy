import { db } from "./db";

export type OnboardingProfileShape = {
  role?: string | null;
  onboardingComplete?: boolean | null;
  studentProfile?: {
    program?: string | null;
    subjects?: string | null;
    learningMode?: string | null;
  } | null;
};

/**
 * Onboarding is only for brand-new students. Legacy / mobile accounts that
 * already saved a program, subject, or learning mode are treated as complete
 * even if an older row still has onboardingComplete = false.
 */
export function effectiveOnboardingComplete(user: OnboardingProfileShape): boolean {
  if (user.onboardingComplete !== false) return true;
  if (user.role && user.role.toUpperCase() !== "STUDENT") return true;
  const profile = user.studentProfile;
  if (!profile) return false;
  return Boolean(
    profile.program?.trim() ||
      profile.subjects?.trim() ||
      profile.learningMode?.trim(),
  );
}

/** Persists the derived onboarding state so future sign-ins agree with it. */
export async function persistEffectiveOnboarding<
  T extends { id: number; onboardingComplete: boolean } & OnboardingProfileShape,
>(user: T): Promise<T> {
  if (user.onboardingComplete === false && effectiveOnboardingComplete(user)) {
    try {
      await db.user.update({
        where: { id: user.id },
        data: { onboardingComplete: true },
      });
      return { ...user, onboardingComplete: true };
    } catch {
      // If the sync write fails, still treat the user as onboarded in this
      // response so they are not trapped in the onboarding screen.
      return { ...user, onboardingComplete: true };
    }
  }
  return user;
}
