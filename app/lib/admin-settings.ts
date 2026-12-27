import { prisma } from "@/app/lib/db";
import { recordAdminActivity, type AdminActor } from "@/app/lib/admin-activity";

export const TEACHER_APPLICATIONS_OPEN_KEY = "teacher_applications_open";

export interface AdminSettings {
  teacherApplicationsOpen: boolean;
}

export interface AdminSettingsPatch {
  teacherApplicationsOpen?: boolean;
}

/** Reads the admin settings shared by the Flutter app and the web admin. */
export async function getAdminSettings(): Promise<AdminSettings> {
  const row = await prisma.setting.findUnique({
    where: { key: TEACHER_APPLICATIONS_OPEN_KEY },
    select: { value: true },
  });
  return {
    teacherApplicationsOpen: (row?.value ?? "true") === "true",
  };
}

/** Used by the public teacher-application submission endpoint. */
export async function isTeacherApplicationsOpen(): Promise<boolean> {
  return (await getAdminSettings()).teacherApplicationsOpen;
}

/**
 * Updates the shared admin settings and records the change in the admin
 * activity feed. Single write path for both the web admin server action and
 * the mobile API.
 */
export async function updateAdminSettings(
  patch: AdminSettingsPatch,
  actor?: AdminActor | null,
): Promise<AdminSettings> {
  if (patch.teacherApplicationsOpen !== undefined) {
    const value = patch.teacherApplicationsOpen ? "true" : "false";
    await prisma.setting.upsert({
      where: { key: TEACHER_APPLICATIONS_OPEN_KEY },
      update: { value },
      create: { key: TEACHER_APPLICATIONS_OPEN_KEY, value },
    });
    await recordAdminActivity({
      actor,
      action: "settings.updated",
      resourceType: "setting",
      resourceId: TEACHER_APPLICATIONS_OPEN_KEY,
      summary: patch.teacherApplicationsOpen
        ? "Teacher applications reopened"
        : "Teacher applications closed",
    });
  }
  return getAdminSettings();
}
