import { prisma } from "@/app/lib/db";
import { recordAdminActivity, type AdminActor } from "@/app/lib/admin-activity";
import {
  APPLICATION_EMAIL_DEFAULTS,
  APPLICATION_EMAIL_STAGES,
  APPLICATION_EMAIL_STAGE_LABELS,
  buildTeacherApplicationEmailDraft,
  type ApplicationEmailData,
  type ApplicationEmailStage,
  type ApplicationEmailTemplate,
} from "./teacherApplicationEmailDraft";

const KEY_PREFIX = "teacher_application_email_template:";

export const SUBJECT_MAX = 180;
export const BODY_MAX = 12000;

export function isApplicationEmailStage(value: unknown): value is ApplicationEmailStage {
  return typeof value === "string" && (APPLICATION_EMAIL_STAGES as string[]).includes(value);
}

/** Saved template for a stage, or null when the built-in default is in use. */
export async function loadSavedApplicationEmailTemplate(
  stage: ApplicationEmailStage,
): Promise<ApplicationEmailTemplate | null> {
  const row = await prisma.setting.findUnique({
    where: { key: `${KEY_PREFIX}${stage}` },
    select: { value: true },
  });
  if (!row?.value) return null;
  try {
    const parsed = JSON.parse(row.value) as Partial<ApplicationEmailTemplate>;
    if (typeof parsed.subject === "string" && typeof parsed.body === "string" && parsed.subject && parsed.body) {
      return { subject: parsed.subject, body: parsed.body };
    }
  } catch {
    return null;
  }
  return null;
}

/** Builds the email an applicant receives for a stage, using the saved template when one exists. */
export async function getTeacherApplicationEmailDraft(
  stage: ApplicationEmailStage,
  application: ApplicationEmailData,
) {
  const saved = await loadSavedApplicationEmailTemplate(stage);
  return buildTeacherApplicationEmailDraft(stage, application, saved);
}

export async function listApplicationEmailTemplates() {
  const saved = await prisma.setting.findMany({
    where: { key: { startsWith: KEY_PREFIX } },
    select: { key: true, value: true },
  });
  const savedByStage = new Map<string, ApplicationEmailTemplate>();
  for (const row of saved) {
    const stage = row.key.slice(KEY_PREFIX.length);
    try {
      const parsed = JSON.parse(row.value) as Partial<ApplicationEmailTemplate>;
      if (typeof parsed.subject === "string" && typeof parsed.body === "string") {
        savedByStage.set(stage, { subject: parsed.subject, body: parsed.body });
      }
    } catch {
      // Ignore unreadable rows; the default template is shown instead.
    }
  }
  return APPLICATION_EMAIL_STAGES.map((stage) => {
    const custom = savedByStage.get(stage);
    const template = custom ?? APPLICATION_EMAIL_DEFAULTS[stage];
    return {
      stage,
      label: APPLICATION_EMAIL_STAGE_LABELS[stage],
      subject: template.subject,
      body: template.body,
      isCustom: Boolean(custom),
    };
  });
}

export async function saveApplicationEmailTemplate(
  stage: ApplicationEmailStage,
  input: { subject: string; body: string },
  actor?: AdminActor | null,
) {
  const subject = input.subject.trim().replace(/[\r\n]+/g, " ");
  const body = input.body.trim();
  if (!subject || subject.length > SUBJECT_MAX || !body || body.length > BODY_MAX) {
    throw new Error(`Add a subject (up to ${SUBJECT_MAX} characters) and a message (up to ${BODY_MAX.toLocaleString("en-US")} characters).`);
  }
  const key = `${KEY_PREFIX}${stage}`;
  const value = JSON.stringify({ subject, body });
  await prisma.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
  await recordAdminActivity({
    actor,
    action: "teacher_application_email.updated",
    resourceType: "setting",
    resourceId: key,
    summary: `Updated the "${APPLICATION_EMAIL_STAGE_LABELS[stage]}" applicant email`,
  });
}

export async function resetApplicationEmailTemplate(
  stage: ApplicationEmailStage,
  actor?: AdminActor | null,
) {
  const key = `${KEY_PREFIX}${stage}`;
  await prisma.setting.deleteMany({ where: { key } });
  await recordAdminActivity({
    actor,
    action: "teacher_application_email.reset",
    resourceType: "setting",
    resourceId: key,
    summary: `Restored the default "${APPLICATION_EMAIL_STAGE_LABELS[stage]}" applicant email`,
  });
}
