import { extractYouTubeVideoId } from "./youtube";

/**
 * Builds a thumbnail URL from the intro video itself when the teacher has not
 * uploaded a custom thumbnail. For Cloudinary videos this grabs a frame at
 * `momentSeconds`; for YouTube it uses the frame YouTube generated for the
 * video (always available, unlike maxresdefault).
 */
export function deriveVideoThumbnailUrl(
  videoUrl?: string | null,
  momentSeconds = 2,
): string | null {
  const raw = (videoUrl || "").trim();
  if (!raw) return null;

  const youtubeId = extractYouTubeVideoId(raw);
  if (youtubeId) {
    return `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`;
  }

  if (raw.includes("/video/upload/")) {
    const [prefix, ...rest] = raw.split("/video/upload/");
    const path = rest.join("/video/upload/").split("?")[0];
    const withoutExt = path.replace(/\.(mp4|mov|webm|m4v|ogv|avi|mkv)$/i, "");
    if (withoutExt) {
      return `${prefix}/video/upload/so_${momentSeconds},w_960,h_540,c_fill/${withoutExt}.jpg`;
    }
  }

  return null;
}
