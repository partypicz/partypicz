import { cn } from "@/components/ui";

/** The camera mark. `currentColor` draws the camera and heart, so it follows the surrounding text color. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-6", className)}>
      <rect x="72" y="150" width="368" height="270" rx="66" fill="none" stroke="currentColor" strokeWidth="40" />
      <path d="M184 150 l20-40 h104 l20 40" fill="none" stroke="currentColor" strokeWidth="40" strokeLinejoin="round" />
      <circle cx="256" cy="286" r="80" fill="#ffc72c" />
      <path d="M256 332 C 236 316 198 292 198 262 C 198 240 214 228 230 228 C 243 228 252 236 256 246 C 260 236 269 228 282 228 C 298 228 314 240 314 262 C 314 292 276 316 256 332 Z" fill="currentColor" />
      <circle cx="424" cy="80" r="20" fill="#ffc72c" />
      <rect x="452" y="124" width="36" height="16" rx="7" transform="rotate(35 470 132)" fill="currentColor" />
      <circle cx="370" cy="44" r="11" fill="currentColor" />
    </svg>
  );
}
