"use server";

import { db } from "@/app/lib/db";
import { isTeacherApplicationsOpen } from "@/app/lib/admin-settings";
import { uploadBufferToCloudinary } from "@/app/lib/cloudinary";
import { isUnavailableError, safeErrorMessage } from "@/app/lib/publicError";

const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8MB per file

type DocKind = "photo" | "resume" | "coverLetter" | "academicCertificates" | "otherCertificates" | "license" | "idPassport" | "criminalRecord";

async function fileToDocumentInput(file: File | null | undefined, kind: DocKind) {
  if (!file || file.size === 0) return null;
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`"${file.name}" is too large. Max file size is 8MB.`);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const { url, publicId } = await uploadBufferToCloudinary(buffer, {
    folder: "teacher-applications",
    filename: file.name,
  });
  return {
    kind,
    fileName: file.name || kind,
    mimeType: file.type || "application/octet-stream",
    url,
    publicId,
  };
}

export async function saveTeacherApplication(formData: FormData) {
  // Check if applications are open
  const isOpen = await isTeacherApplicationsOpen();
  if (!isOpen) {
    return { success: false, error: "Applications are currently closed." };
  }

  // 1. Personal Information
  const fullName = String(formData.get("fullName") || "").trim();
  const email = String(formData.get("email") || "").trim();
  const phone = String(formData.get("phone") || "").trim();
  const country = String(formData.get("country") || "").trim();
  const province = String(formData.get("province") || "").trim();
  const district = String(formData.get("district") || "").trim();
  const sector = String(formData.get("sector") || "").trim();
  const cell = String(formData.get("cell") || "").trim();
  const village = String(formData.get("village") || "").trim();
  const linkedin = String(formData.get("linkedin") || "").trim();
  const instagram = String(formData.get("instagram") || "").trim();
  const youtube = String(formData.get("youtube") || "").trim();
  const otherSocial = String(formData.get("otherSocial") || "").trim();

  // 2. Education
  const educationLevel = String(formData.get("educationLevel") || "").trim();
  const fieldOfStudy = String(formData.get("fieldOfStudy") || "").trim();
  const institution = String(formData.get("institution") || "").trim();
  const graduationYear = String(formData.get("graduationYear") || "").trim();

  // 3. Teaching Experience
  const experienceYears = String(formData.get("experienceYears") || "").trim();
  const subjects = formData.getAll("subjects").map(s => String(s)).join(", ");
  const previousOrg = String(formData.get("previousOrg") || "").trim();
  const previousPos = String(formData.get("previousPos") || "").trim();
  const expDescription = String(formData.get("expDescription") || "").trim();

  // 4. Teaching Skills
  const methods = String(formData.get("methods") || "").trim();
  const difficultStudents = String(formData.get("difficultStudents") || "").trim();
  const engagement = String(formData.get("engagement") || "").trim();
  const teachOnline = String(formData.get("teachOnline") || "").trim();
  const onlinePlatforms = String(formData.get("onlinePlatforms") || "").trim();

  // 5. Availability
  const employmentType = String(formData.get("employmentType") || "").trim();
  const availableDays = formData.getAll("availableDays").map(d => String(d)).join(", ");
  const availableHours = formData.getAll("dayTimeSlots").map(s => String(s)).join(", ");
  const startDate = String(formData.get("startDate") || "").trim();

  // 7. Final Questions
  const whyTeach = String(formData.get("whyTeach") || "").trim();
  const whySelect = String(formData.get("whySelect") || "").trim();
  const contribution = String(formData.get("contribution") || "").trim();

  // 8. Declaration
  const agreedToTerms = formData.get("agreedToTerms") === "on";

  // 6. Application Documents + photo
  const portfolioUrl = String(formData.get("portfolio") || "").trim();

  const photoFile = formData.get("photo") as File | null;
  const resumeFile = formData.get("resume") as File | null;
  const coverLetterFile = formData.get("coverLetter") as File | null;
  const idPassportFile = formData.get("idPassport") as File | null;
  const academicCertFiles = formData.getAll("academicCert") as File[];
  const criminalRecordFiles = formData.getAll("criminalRecord") as File[];
  const otherCertFiles = formData.getAll("otherCerts") as File[];

  let documentInputs;
  try {
    documentInputs = (
      await Promise.all([
        fileToDocumentInput(photoFile, "photo"),
        fileToDocumentInput(resumeFile, "resume"),
        fileToDocumentInput(coverLetterFile, "coverLetter"),
        fileToDocumentInput(idPassportFile, "idPassport"),
        ...academicCertFiles.map((f) => fileToDocumentInput(f, "academicCertificates")),
        ...criminalRecordFiles.map((f) => fileToDocumentInput(f, "criminalRecord")),
        ...otherCertFiles.map((f) => fileToDocumentInput(f, "otherCertificates")),
      ])
    ).filter((doc): doc is NonNullable<typeof doc> => doc !== null);
  } catch (error: unknown) {
    console.error("Failed to process teacher application files:", error);
    return {
      success: false,
      error: safeErrorMessage(
        error,
        "We couldn't process one of your uploaded files. Please try again.",
      ),
    };
  }

  try {
    await db.teacherApplication.create({
      data: {
        fullName,
        email,
        phone,
        country,
        province,
        district,
        sector,
        cell,
        village,
        linkedin,
        instagram,
        youtube,
        otherSocial,
        educationLevel,
        fieldOfStudy,
        institution,
        graduationYear,
        experienceYears,
        subjects,
        previousOrg,
        previousPos,
        expDescription,
        methods,
        difficultStudents,
        engagement,
        teachOnline,
        onlinePlatforms,
        employmentType,
        availableDays,
        availableHours,
        startDate,
        portfolioUrl,
        whyTeach,
        whySelect,
        contribution,
        agreedToTerms,
        status: "pending",
        documents: {
          create: documentInputs,
        },
      },
    });

    // Notify every admin so they see the new application without refreshing.
    const admins = await db.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
    if (admins.length > 0) {
      await db.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          title: "New Teacher Application",
          message: `${fullName} applied to become a teacher.`,
          type: "info",
        })),
      });
    }

    return { success: true };
  } catch (error) {
    console.error("Failed to save teacher application:", error);
    return {
      success: false,
      error: isUnavailableError(error)
        ? "Our application system is temporarily unavailable, so your details were not saved. Please try again in a minute."
        : "We couldn't save your application because of a server error. Please try again in a moment.",
    };
  }
}
