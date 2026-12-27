import { v2 as cloudinary } from "cloudinary";

let configured = false;

function getCloudinaryClient() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    return null;
  }

  if (!configured) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });
    configured = true;
  }

  return cloudinary;
}

export type CloudinaryUploadResult = {
  url: string;
  publicId: string;
};

/**
 * Uploads a file buffer to Cloudinary and returns its secure URL + public id.
 * Uses `resource_type: "auto"` so both images and raw files (pdf, doc, etc.)
 * are handled correctly.
 */
export async function uploadBufferToCloudinary(
  buffer: Buffer,
  options: { folder: string; filename?: string }
): Promise<CloudinaryUploadResult> {
  const client = getCloudinaryClient();

  if (!client) {
    throw new Error(
      "Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET."
    );
  }

  return new Promise((resolve, reject) => {
    const uploadStream = client.uploader.upload_stream(
      {
        folder: options.folder,
        resource_type: "auto",
        filename_override: options.filename,
        use_filename: Boolean(options.filename),
        unique_filename: true,
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error("Cloudinary upload failed"));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    uploadStream.end(buffer);
  });
}

export function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
  );
}

/**
 * Creates a short-lived signature so an authenticated client (e.g. the Flutter
 * teacher app) can upload a video directly to Cloudinary without exposing the
 * API secret or routing a large upload through the app server.
 */
export function createCloudinaryVideoUploadSignature(folder: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return null;

  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder, timestamp };
  const signature = cloudinary.utils.api_sign_request(params, apiSecret);
  return {
    cloudName,
    apiKey,
    timestamp,
    folder,
    signature,
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
    maxBytes: 60 * 1024 * 1024,
  };
}

export function getCloudinaryDocumentUrl(
  publicId: string,
  options: { download: boolean; filename: string; resourceType?: "image" | "raw" }
) {
  const client = getCloudinaryClient();
  if (!client || !publicId) return null;

  return client.url(publicId, {
    secure: true,
    resource_type: options.resourceType || "image",
    type: "upload",
    sign_url: true,
    flags:
      options.download && (options.resourceType || "image") === "image"
        ? `attachment:${options.filename}`
        : undefined,
  });
}

/** Creates a short-lived Cloudinary API download URL for blocked originals. */
export function getCloudinaryPrivateDownloadUrl(
  publicId: string,
  options: {
    format: string;
    resourceType?: "image" | "raw";
    attachment: boolean;
  },
) {
  const client = getCloudinaryClient();
  if (!client || !publicId || !options.format) return null;

  return client.utils.private_download_url(publicId, options.format, {
    resource_type: options.resourceType || "image",
    type: "upload",
    attachment: options.attachment,
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });
}
