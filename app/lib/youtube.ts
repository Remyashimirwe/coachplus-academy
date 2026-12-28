const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/**
 * Extracts the 11-character video id from common YouTube link formats.
 * Accepts watch links, youtu.be short links, Shorts, embeds and live links.
 */
export function extractYouTubeVideoId(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;

  // Raw video id pasted directly.
  if (YOUTUBE_ID_PATTERN.test(raw)) return raw;

  let candidate = raw;
  if (!/^https?:\/\//i.test(candidate)) {
    if (candidate.startsWith("//")) {
      candidate = `https:${candidate}`;
    } else if (/^(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0] ?? "";
    return YOUTUBE_ID_PATTERN.test(id) ? id : null;
  }
  if (host !== "youtube.com" && host !== "m.youtube.com" && host !== "music.youtube.com") {
    return null;
  }

  const v = url.searchParams.get("v")?.trim() ?? "";
  if (YOUTUBE_ID_PATTERN.test(v)) return v;

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length >= 2 && ["embed", "shorts", "live", "v"].includes(parts[0])) {
    const id = parts[1];
    return YOUTUBE_ID_PATTERN.test(id) ? id : null;
  }

  return null;
}

export function isYouTubeVideoUrl(value: string | null | undefined): boolean {
  return extractYouTubeVideoId(value) !== null;
}

/** Canonical watch URL used for storage and rendering. */
export function normalizeYouTubeVideoUrl(value: string | null | undefined): string | null {
  const id = extractYouTubeVideoId(value);
  return id ? `https://www.youtube.com/watch?v=${id}` : null;
}
