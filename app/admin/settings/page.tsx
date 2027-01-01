import { requireAdmin } from "@/app/lib/dal";
import { db } from "@/app/lib/db";
import { getAdminSettings } from "@/app/lib/admin-settings";
import SettingsView from "../components/SettingsView";
import { listApplicationEmailTemplates } from "@/app/lib/teacherApplicationEmailTemplates";
import { APPLICATION_EMAIL_PLACEHOLDERS } from "@/app/lib/teacherApplicationEmailDraft";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdmin();

  const { teacherApplicationsOpen } = await getAdminSettings();
  const emailTemplates = await listApplicationEmailTemplates();

  const teacherApplications = await db.teacherApplication.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      subjects: true,
      status: true,
      createdAt: true,
    },
  });

  return (
    <SettingsView
      initialSettings={{ teacherApplicationsOpen }}
      emailTemplates={emailTemplates}
      emailPlaceholders={[...APPLICATION_EMAIL_PLACEHOLDERS]}
      teacherApplications={teacherApplications.map((t) => ({
        ...t,
        created_at: t.createdAt.toISOString(),
      }))}
    />
  );
}