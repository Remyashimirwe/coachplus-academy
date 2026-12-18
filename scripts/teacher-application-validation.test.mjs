import assert from "node:assert/strict";
import test from "node:test";
import { validateTeacherApplicationPayload } from "../app/lib/teacher-application-validation.ts";

function validPayload(overrides = {}) {
  return {
    fullName: "Jane Smith",
    email: "jane@example.com",
    phone: "+250780000000",
    country: "Rwanda",
    province: "Kigali",
    district: "Nyarugenge",
    sector: "Kanyinya",
    cell: "Nyamweru",
    village: "Kibenga",
    educationLevel: "B.Ed.",
    fieldOfStudy: "Mathematics",
    institution: "University of Rwanda",
    graduationYear: "2020",
    experienceYears: "1-3",
    expDescription: "Teaching experience",
    methods: "Interactive teaching",
    difficultStudents: "I adapt my teaching approach",
    engagement: "I use activities",
    teachOnline: "No",
    onlinePlatforms: "",
    employmentType: "Part-time",
    startDate: "2026-12-18",
    whyTeach: "I enjoy teaching",
    whySelect: "I am qualified",
    contribution: "I support student growth",
    linkedin: null,
    instagram: null,
    youtube: null,
    otherSocial: null,
    portfolioUrl: null,
    subjects: ["Mathematics"],
    availableDays: "Monday",
    availableHours: "Monday: 09:00 - 12:00",
    agreedToTerms: true,
    documents: [
      { kind: "photo", url: "https://example.com/photo.jpg" },
      { kind: "idPassport", url: "https://example.com/id.pdf" },
      { kind: "resume", url: "https://example.com/resume.pdf" },
      { kind: "coverLetter", url: "https://example.com/letter.pdf" },
      { kind: "academicCertificates", url: "https://example.com/certificate.pdf" },
      { kind: "criminalRecord", url: "https://example.com/record.pdf" },
    ],
    ...overrides,
  };
}

test("allows an applicant who cannot teach online to leave online platforms blank", () => {
  assert.equal(validateTeacherApplicationPayload(validPayload()), null);
});

test("returns the specific missing field instead of a generic required-fields error", () => {
  assert.deepEqual(
    validateTeacherApplicationPayload(validPayload({ fieldOfStudy: "" })),
    { field: "fieldOfStudy", error: "Please complete the field of study field." },
  );
});

test("requires an online platform only when the applicant can teach online", () => {
  assert.deepEqual(
    validateTeacherApplicationPayload(validPayload({ teachOnline: "Yes", onlinePlatforms: "" })),
    { field: "onlinePlatforms", error: "Please list the online platforms you use." },
  );
});

test("keeps social links optional", () => {
  assert.equal(
    validateTeacherApplicationPayload(validPayload({
      linkedin: null,
      instagram: "",
      youtube: null,
      otherSocial: "",
    })),
    null,
  );
});

test("rejects malformed optional links with the matching field key", () => {
  assert.deepEqual(
    validateTeacherApplicationPayload(validPayload({ instagram: "not a URL" })),
    { field: "instagram", error: "Enter a valid URL for your Instagram profile, or leave it blank." },
  );
});