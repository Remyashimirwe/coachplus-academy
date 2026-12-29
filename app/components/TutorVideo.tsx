"use client";

import { useState } from "react";
import { FiPlay } from "react-icons/fi";
import { deriveVideoThumbnailUrl } from "../lib/video-thumbnail";

export function youtubeId(url?: string | null) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

/**
 * Video tile: shows a real thumbnail with a circular play button and only
 * loads the player after the visitor clicks play. Works for YouTube links and
 * direct video files (e.g. Cloudinary uploads).
 */
export default function TutorVideo({
  url,
  title,
  className = "h-full w-full",
  playing: controlledPlaying,
  onPlay,
  thumbnailUrl,
  autoPlay = false,
}: {
  url?: string | null;
  title: string;
  className?: string;
  playing?: boolean;
  onPlay?: () => void;
  thumbnailUrl?: string | null;
  autoPlay?: boolean;
}) {
  const id = youtubeId(url);
  const directUrl = (url || "").trim();
  const isDirectVideo = !id && /^https?:\/\//i.test(directUrl);
  const [localPlaying, setLocalPlaying] = useState(false);
  const autoThumb = deriveVideoThumbnailUrl(directUrl) || "";
  const fallbackThumb = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : autoThumb;
  const customThumb = (thumbnailUrl || "").trim();
  const [thumb, setThumb] = useState(customThumb || autoThumb || fallbackThumb);
  const playing = controlledPlaying ?? localPlaying;

  if (!id && !isDirectVideo) return null;

  if (playing || autoPlay) {
    if (id) {
      return (
        <iframe
          title={title}
          src={`https://www.youtube.com/embed/${id}?autoplay=1${autoPlay ? "&mute=1" : ""}&playsinline=1&rel=0&modestbranding=1`}
          className={`${className} border-0`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      );
    }
    return (
      <video
        title={title}
        src={directUrl}
        poster={thumb || undefined}
        controls
        autoPlay
        muted={autoPlay}
        playsInline
        className={`${className} bg-black object-cover`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        if (onPlay) onPlay();
        else setLocalPlaying(true);
      }}
      aria-label={`Play ${title}`}
      className={`${className} group relative block overflow-hidden bg-black text-left`}
    >
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumb}
          alt={title}
          onError={() => {
            if (fallbackThumb && thumb !== fallbackThumb) setThumb(fallbackThumb);
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="block h-full w-full bg-gradient-to-br from-[#21121f] to-[#5B1E55]" />
      )}
      <span className="absolute inset-0 bg-black/10 transition group-hover:bg-black/25" />
      <span className="hero-gradient absolute bottom-4 right-4 grid size-14 place-items-center rounded-full text-white shadow-[0_8px_24px_rgba(0,0,0,0.35)] ring-2 ring-white/70 transition group-hover:scale-105">
        <FiPlay className="size-6 translate-x-0.5 fill-current" />
      </span>
    </button>
  );
}
