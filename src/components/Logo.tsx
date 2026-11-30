import { useId } from "react";
import { cn } from "@/components/ui";

/** The app icon: the camera mark in white on the pink tile, the same as the favicon and the album's "Made with PartyPicz" badge. */
export function Logo({ className }: { className?: string }) {
  const bg = `pp-bg-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-6 shrink-0", className)}>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f27bb2" />
          <stop offset="1" stopColor="#b8336f" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill={`url(#${bg})`} />
      <g transform="translate(51 56) scale(.8)">
        <rect x="72" y="150" width="368" height="270" rx="66" fill="none" stroke="#fff" strokeWidth="40" />
        <path d="M184 150 l20-40 h104 l20 40" fill="none" stroke="#fff" strokeWidth="40" strokeLinejoin="round" />
        <circle cx="256" cy="286" r="80" fill="#ffc72c" />
        <path d="M256 332 C 236 316 198 292 198 262 C 198 240 214 228 230 228 C 243 228 252 236 256 246 C 260 236 269 228 282 228 C 298 228 314 240 314 262 C 314 292 276 316 256 332 Z" fill="#e0558f" />
        <circle cx="424" cy="80" r="20" fill="#ffc72c" />
        <rect x="452" y="124" width="36" height="16" rx="7" transform="rotate(35 470 132)" fill="#fff" />
        <circle cx="370" cy="44" r="11" fill="#fff" />
      </g>
    </svg>
  );
}
