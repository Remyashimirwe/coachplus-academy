"use client";

import { PLAYSTORE_URL } from "@/app/lib/constants";

type PlayStoreButtonProps = {
  variant?: "solid" | "outline" | "dark";
  className?: string;
};

function GooglePlayLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden="true" className={className}>
      <polygon points="48,59 300,256 48,453" fill="#00A0FF" />
      <polygon points="48,59 340,200 300,256" fill="#00E676" />
      <polygon points="340,200 464,256 340,312 300,256" fill="#FFC107" />
      <polygon points="48,453 300,256 340,312" fill="#FF3A44" />
    </svg>
  );
}

/** Link that sends visitors to the CoachPlus app listing on the Google Play Store. */
export default function PlayStoreButton({
  variant = "solid",
  className = "",
}: PlayStoreButtonProps) {
  const styles =
    variant === "solid"
      ? "bg-white text-[#0f172a] shadow-2xl hover:bg-white/90"
      : variant === "dark"
        ? "bg-[#0f172a] text-white shadow-xl hover:bg-[#1e293b]"
        : "border border-white/30 bg-white/10 text-white backdrop-blur-md hover:bg-white/20";

  return (
    <a
      href={PLAYSTORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Get the app on Google Play"
      className={`group inline-flex min-h-[52px] items-center gap-3 rounded-2xl px-6 transition-all duration-300 hover:-translate-y-1 active:scale-95 ${styles} ${className}`}
    >
      <GooglePlayLogo className="size-6" />
      <span className="flex flex-col items-start leading-tight">
        <span className="text-[9px] font-medium uppercase tracking-wider opacity-70">
          Get it on
        </span>
        <span className="text-base font-bold">Google Play</span>
      </span>
    </a>
  );
}
