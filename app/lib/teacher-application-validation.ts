export type TeacherApplicationValidationError = {
  field?: string;
  error: string;
};

export function validateTeacherApplicationPayload(
  payload: Record<string, unknown>,
): TeacherApplicationValidationError | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { error: "Please submit valid application details." };
  }

  if (typeof payload.fullName !== "string" || payload.fullName.trim().length < 2) {
    return { field: "fullName", error: "Please enter your full name (at least 2 characters)." };
  }
  if (typeof payload.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email.trim())) {
    return { field: "email", error: "Please enter a valid email address." };
  }
  if (typeof payload.phone !== "string" || payload.phone.trim().length < 5) {
    return { field: "phone", error: "Please enter a valid phone number." };
  }

  const requiredTextFields: [string, string][] = [
    ["country", "country"],
    ["province", "province"],
    ["district", "district"],
    ["sector", "sector"],
    ["cell", "cell"],
    ["village", "village"],
    ["educationLevel", "education level"],
    ["fieldOfStudy", "field of study"],
    ["institution", "university or institution"],
    ["graduationYear", "graduation year"],
    ["experienceYears", "teaching experience"],
    ["expDescription", "teaching experience description"],
    ["methods", "teaching methods"],
    ["difficultStudents", "how you support struggling students"],
    ["engagement", "how you keep students engaged"],
    ["employmentType", "employment type"],
    ["startDate", "earliest start date"],
    ["whyTeach", "why you want to teach here"],
    ["whySelect", "why we should select you"],
    ["contribution", "your contribution to students"],
  ];
  for (const [field, label] of requiredTextFields) {
    const value = payload[field];
    if (typeof value !== "string" || !value.trim()) {
      return { field, error: `Please complete the ${label} field.` };
    }
  }

  if (payload.teachOnline !== "Yes" && payload.teachOnline !== "No") {
    return { field: "teachOnline", error: "Please select whether you can teach online." };
  }
  if (payload.teachOnline === "Yes" && (typeof payload.onlinePlatforms !== "string" || !payload.onlinePlatforms.trim())) {
    return { field: "onlinePlatforms", error: "Please list the online platforms you use." };
  }

  if (!Array.isArray(payload.subjects) || payload.subjects.length === 0 || payload.subjects.some((subject) => typeof subject !== "string" || !subject.trim())) {
    return { field: "subjects", error: "Please select at least one program or subject." };
  }
  if (typeof payload.availableDays !== "string" || !payload.availableDays.trim() || typeof payload.availableHours !== "string" || !payload.availableHours.trim()) {
    return { field: "availableDays", error: "Please select available days and set start and end times for each day." };
  }
  if (payload.agreedToTerms !== true) {
    return { field: "agreedToTerms", error: "Please accept the terms and conditions." };
  }

  const optionalUrls: [string, string, string][] = [
    ["linkedin", "linkedin", "LinkedIn profile"],
    ["instagram", "instagram", "Instagram profile"],
    ["youtube", "youtube", "YouTube channel"],
    ["otherSocial", "otherSocial", "other social media or website"],
    ["portfolioUrl", "portfolio", "portfolio or sample work"],
  ];
  for (const [payloadKey, field, label] of optionalUrls) {
    const value = payload[payloadKey];
    if (value === null || value === undefined || (typeof value === "string" && !value.trim())) continue;
    if (typeof value !== "string") {
      return { field, error: `Enter a valid URL for your ${label}, or leave it blank.` };
    }
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Unsupported URL protocol");
    } catch {
      return { field, error: `Enter a valid URL for your ${label}, or leave it blank.` };
    }
  }

  const requiredDocumentFields: [string, string][] = [
    ["photo", "photo"],
    ["idPassport", "idPassport"],
    ["resume", "resume"],
    ["coverLetter", "coverLetter"],
    ["academicCertificates", "academicCert"],
    ["criminalRecord", "criminalRecord"],
  ];
  const documents = Array.isArray(payload.documents) ? payload.documents : [];
  for (const [kind, field] of requiredDocumentFields) {
    const hasDocument = documents.some((document) =>
      !!document && typeof document === "object" &&
      (document as Record<string, unknown>).kind === kind &&
      typeof (document as Record<string, unknown>).url === "string" &&
      !!(document as Record<string, string>).url.trim(),
    );
    if (!hasDocument) {
      const label = kind === "academicCertificates" ? "diploma or academic certificate" : kind === "idPassport" ? "passport or national ID" : kind === "criminalRecord" ? "criminal record certificate" : kind === "coverLetter" ? "cover letter" : kind === "resume" ? "CV or resume" : "profile photo";
      return { field, error: `Please upload your ${label}.` };
    }
  }

  return null;
}