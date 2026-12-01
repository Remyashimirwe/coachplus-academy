import { NextResponse } from "next/server";
import { uploadBufferToCloudinary, isCloudinaryConfigured } from "@/app/lib/cloudinary";
import { getUserFromRequest } from "@/app/lib/auth";
import { enforceRateLimit, rateLimitPolicies } from "@/app/lib/rate-limit";
import { withApiObservability } from "@/app/lib/api-observability";

// Buffer + formData require the Node runtime (not the Edge runtime).
export const runtime = "nodejs";

// Large documents on a slow mobile connection can take longer than the
// platform default; a timeout here looks like an unexplained network failure
// to the applicant.
export const maxDuration = 60;

// Reject oversized uploads before reading them into memory.
const MAX_BYTES = 4 * 1024 * 1024; // Keep within the client limit and function request-body ceiling.

function isValidFile(file: File, bytes: Uint8Array) {
  const name = file.name.toLowerCase();
  const extension = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  const startsWith = (...signature: number[]) =>
    signature.every((value, index) => bytes[index] === value);
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  const isZip = startsWith(0x50, 0x4b, 0x03, 0x04) ||
    startsWith(0x50, 0x4b, 0x05, 0x06) ||
    startsWith(0x50, 0x4b, 0x07, 0x08);

  // Trust the file contents and a known extension rather than the browser's
  // MIME label, which is often missing or inconsistent for mobile uploads.
  if (extension === ".pdf") {
    return startsWith(0x25, 0x50, 0x44, 0x46);
  }
  if ([".jpg", ".jpeg", ".jpe"].includes(extension)) {
    return startsWith(0xff, 0xd8, 0xff);
  }
  if (extension === ".png") {
    return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  }
  if (extension === ".webp") {
    return ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP";
  }
  if ([".gif"].includes(extension)) {
    return ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a";
  }
  if ([".bmp", ".dib"].includes(extension)) {
    return ascii(0, 2) === "BM";
  }
  if ([".tif", ".tiff"].includes(extension)) {
    return startsWith(0x49, 0x49, 0x2a, 0x00) ||
      startsWith(0x4d, 0x4d, 0x00, 0x2a) ||
      startsWith(0x49, 0x49, 0x2b, 0x00) ||
      startsWith(0x4d, 0x4d, 0x00, 0x2b);
  }
  if ([".heic", ".heif", ".heics", ".heifs", ".avif", ".avis"].includes(extension)) {
    const brand = ascii(8, 4);
    return ascii(4, 4) === "ftyp" &&
      ["heic", "heix", "hevc", "hevx", "mif1", "msf1", "avif", "avis"].includes(brand);
  }
  if ([".jp2", ".j2k", ".jpf", ".jpx"].includes(extension)) {
    return startsWith(0x00, 0x00, 0x00, 0x0c, 0x6a, 0x50, 0x20, 0x20);
  }
  if (extension === ".psd") {
    return startsWith(0x38, 0x42, 0x50, 0x53);
  }
  if ([".exr"].includes(extension)) {
    return startsWith(0x76, 0x2f, 0x31, 0x01);
  }
  if (extension === ".doc") {
    return startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  }
  if ([".docx", ".pptx", ".xlsx", ".odt", ".ods", ".odp", ".pages", ".numbers", ".key", ".epub"].includes(extension)) {
    return isZip;
  }
  if ([".ppt", ".xls"].includes(extension)) {
    return startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
  }
  if (extension === ".rtf") {
    return ascii(0, 5) === "{\\rtf";
  }
  if ([".txt", ".csv"].includes(extension)) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Sanitizes a client-supplied Cloudinary folder so it can't be used for path
 * traversal or to write outside the intended tree. Returns "misc" when empty.
 */
function sanitizeFolder(raw: unknown): string {
  const value = String(raw ?? "").trim();
  if (!value) return "misc";
  const cleaned = value
    .replace(/\\/g, "/")
    .split("/")
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0 && seg !== "." && seg !== "..")
    .join("/");
  return cleaned.slice(0, 120) || "misc";
}

/**
 * Server-side file upload.
 *
 * The app used to sign Cloudinary uploads on-device, which shipped the
 * CLOUDINARY_API_SECRET inside the APK. This endpoint keeps that secret on the
 * server: the app sends the raw file here, the server uploads it to Cloudinary
 * with the credentials from its own environment, and returns the secure URL.
 *
 * Auth is intentionally optional so the public "Become a Teacher" application
 * flow remains available; shared durable rate limiting and strict file checks
 * protect this open endpoint.
 */
async function handlePOST(request: Request) {
  const limited = await enforceRateLimit(request, rateLimitPolicies(request, "file-upload", {
    ipLimit: 30, windowMs: 60 * 60 * 1000,
  }));
  if (limited) return limited;

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BYTES + 128 * 1024) {
    return NextResponse.json({ error: "The file must be 4 MB or smaller.", code: "FILE_TOO_LARGE" }, { status: 413 });
  }

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      {
        error: "File uploads are temporarily unavailable. Please try again later.",
      },
      { status: 503 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "We couldn't read the uploaded file. Please choose it again." },
      { status: 400 },
    );
  }

  const file = form.get("file");
  const folder = sanitizeFolder(form.get("folder"));

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Please choose a file to upload." },
      { status: 400 },
    );
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      {
        error: `"${file.name}" is too large. The maximum upload size is 4 MB.`,
      },
      { status: 413 },
    );
  }

  const fileBytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidFile(file, fileBytes)) {
    return NextResponse.json(
      { error: "This file format is not supported. Choose a common image, PDF, Office, or text document.", code: "UNSUPPORTED_FILE_TYPE" },
      { status: 415 },
    );
  }

  let result: Awaited<ReturnType<typeof uploadBufferToCloudinary>>;
  try {
    const buffer = Buffer.from(fileBytes.buffer, fileBytes.byteOffset, fileBytes.byteLength);
    result = await uploadBufferToCloudinary(buffer, {
      folder,
      filename: file.name,
    });
  } catch (error) {
    console.error(JSON.stringify({ event: "cloudinary_upload_failed", requestId: request.headers.get("x-request-id"), category: "provider_error", code: typeof error === "object" && error && "code" in error ? String(error.code) : "unknown" }));

    return NextResponse.json(
      {
        error: "Cloudinary could not store this file. Please try again.",
      },
      { status: 502 },
    );
  }

  // Silently record whether a signed-in user uploaded (helps correlate abuse)
  // without making it a requirement.
  await getUserFromRequest(request).catch(() => null);

  return NextResponse.json({ url: result.url, publicId: result.publicId });
}

export const POST = withApiObservability("POST /api/uploads", handlePOST);
