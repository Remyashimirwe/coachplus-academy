"use client";

import { useState } from "react";
import { FiPlay } from "react-icons/fi";

export function youtubeId(url?: string | null) {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/,
  );
  return match?.[1] ?? null;
}

/**
 * YouTube-style video tile: shows the real video thumbnail with a circular
 * play button, and only loads the player after the visitor clicks play.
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
  const [localPlaying, setLocalPlaying] = useState(false);
  const fallbackThumb = id ? `https://i.ytimg.com/vi/${id}/maxresdefault.jpg` : "";
  const customThumb = (thumbnailUrl || "").trim();
  const [thumb, setThumb] = useState(customThumb || fallbackThumb);
  const playing = controlledPlaying ?? localPlaying;

  if (!id) return null;

  if (playing || autoPlay) {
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
    <button
      type="button"
      onClick={() => {
        if (onPlay) onPlay();
        else setLocalPlaying(true);
      }}
      aria-label={`Play ${title}`}
      className={`${className} group relative block overflow-hidden bg-black text-left`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={thumb}
        alt={title}
        onError={() => {
          if (customThumb && thumb === customThumb) setThumb(fallbackThumb);
          else if (thumb !== `https://i.ytimg.com/vi/${id}/hqdefault.jpg`) {
            setThumb(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
          }
        }}
        className="h-full w-full object-cover"
      />
      <span className="absolute inset-0 bg-black/10 transition group-hover:bg-black/25" />
      <span className="hero-gradient absolute bottom-4 right-4 grid size-14 place-items-center rounded-full text-white shadow-[0_8px_24px_rgba(0,0,0,0.35)] ring-2 ring-white/70 transition group-hover:scale-105">
        <FiPlay className="size-6 translate-x-0.5 fill-current" />
      </span>
    </button>
  );
}
