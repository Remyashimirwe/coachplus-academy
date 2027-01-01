import { SITE_URL } from "./site-url";

export type ApplicationEmailStage =
  | "shortlisted"
  | "assessment_scheduled"
  | "documents_needed"
  | "approved"
  | "rejected";

export const APPLICATION_EMAIL_STAGES: ApplicationEmailStage[] = [
  "shortlisted",
  "assessment_scheduled",
  "documents_needed",
  "approved",
  "rejected",
];

export const APPLICATION_EMAIL_STAGE_LABELS: Record<ApplicationEmailStage, string> = {
  shortlisted: "Stage 3: Shortlisted",
  assessment_scheduled: "Stage 4: Assessment set",
  documents_needed: "Documents needed",
  approved: "Stage 5: Approved",
  rejected: "Stage 6: Rejected",
};

export const APPLICATION_EMAIL_PLACEHOLDERS = [
  "fullName",
  "subjects",
  "assessmentDate",
  "assessmentTime",
  "assessmentMode",
  "assessmentLocation",
  "assessmentContactPhone",
  "missingDocument",
  "missingDocumentReason",
  "reuploadLink",
  "appUrl",
] as const;

export type ApplicationEmailTemplate = { subject: string; body: string };

export const APPLICATION_EMAIL_DEFAULTS: Record<ApplicationEmailStage, ApplicationEmailTemplate> = {
  shortlisted: {
    subject: "Next steps for your CoachPlus teacher application",
    body: "Dear {{fullName}},\n\nYour application to teach {{subjects}} has been shortlisted.\n\nNext, you will complete a short subject assessment and a 10-minute demo lesson. We will send the date, time and location in a separate email.\n\nPlease prepare a short lesson in your subject.\n\nRegards,\nCoachPlus Academy",
  },
  assessment_scheduled: {
    subject: "Your CoachPlus assessment is scheduled",
    body: "Dear {{fullName}},\n\nYour subject assessment and demo lesson are scheduled.\n\nDate: {{assessmentDate}}\nTime: {{assessmentTime}}\nMode: {{assessmentMode}}\nLocation or link: {{assessmentLocation}}\nContact: {{assessmentContactPhone}}\n\nPlease bring identification, prepare a 10-minute lesson, and arrive or join 10 minutes early.\n\nRegards,\nCoachPlus Academy",
  },
  documents_needed: {
    subject: "Please update a document on your teacher application",
    body: "Dear {{fullName}},\n\nPlease update this document so we can continue reviewing your application.\n\nDocument: {{missingDocument}}\nReason: {{missingDocumentReason}}\nUpload link: {{reuploadLink}}\n\nThis secure link expires in 7 days. Please upload the requested file within 48 hours. Reply to this email if you need help.\n\nRegards,\nCoachPlus Academy",
  },
  approved: {
    subject: "Your CoachPlus teacher application is approved",
    body: "Dear {{fullName}},\n\nYour teacher application has been approved. Welcome to CoachPlus Academy.\n\nUse this link to set up your teacher account:\n{{INVITE_LINK}}\n\nTeacher portal: {{appUrl}}/teacher\nTeaching guidelines: {{appUrl}}/terms-of-service\n\nRegards,\nCoachPlus Academy",
  },
  rejected: {
    subject: "An update on your CoachPlus teacher application",
    body: "Dear {{fullName}},\n\nThank you for applying to teach {{subjects}}. We are unable to move your application forward at this time.\n\nWe appreciate the time you took to apply and wish you well.\n\nRegards,\nCoachPlus Academy",
  },
};

export type ApplicationEmailData = {
  fullName: string;
  subjects?: string | null;
  assessmentDate?: string | null;
  assessmentTime?: string | null;
  assessmentMode?: string | null;
  assessmentLocation?: string | null;
  assessmentContactPhone?: string | null;
  missingDocument?: string | null;
  missingDocumentReason?: string | null;
  reuploadLink?: string | null;
};

function placeholderValues(application: ApplicationEmailData): Record<string, string> {
  const notSet = (value?: string | null) => value || "Not set";
  return {
    fullName: application.fullName,
    subjects: application.subjects || "your selected subjects",
    assessmentDate: notSet(application.assessmentDate),
    assessmentTime: notSet(application.assessmentTime),
    assessmentMode: notSet(application.assessmentMode),
    assessmentLocation: notSet(application.assessmentLocation),
    assessmentContactPhone: notSet(application.assessmentContactPhone),
    missingDocument: notSet(application.missingDocument),
    missingDocumentReason: notSet(application.missingDocumentReason),
    reuploadLink: notSet(application.reuploadLink),
    appUrl: SITE_URL,
  };
}

/** Fills {{name}} placeholders. Unknown tokens such as {{INVITE_LINK}} are left for the sender. */
export function renderApplicationEmailTemplate(
  template: ApplicationEmailTemplate,
  application: ApplicationEmailData,
): ApplicationEmailTemplate {
  const values = placeholderValues(application);
  const fill = (text: string) =>
    text.replace(/\{\{(\w+)\}\}/g, (token, name: string) =>
      (APPLICATION_EMAIL_PLACEHOLDERS as readonly string[]).includes(name) ? values[name] : token,
    );
  return { subject: fill(template.subject), body: fill(template.body) };
}

export function buildTeacherApplicationEmailDraft(
  stage: ApplicationEmailStage,
  application: ApplicationEmailData,
  savedTemplate?: ApplicationEmailTemplate | null,
) {
  return renderApplicationEmailTemplate(savedTemplate ?? APPLICATION_EMAIL_DEFAULTS[stage], application);
}
