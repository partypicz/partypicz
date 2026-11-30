import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_COLORS = { paper: "#f2f3f0", ink: "#1a1b1d", muted: "#63676b", stamp: "#ff6a13" };

const fontsDir = path.join(/*turbopackIgnore: true*/ process.cwd(), "assets", "fonts");

type OgFont = { name: string; data: Buffer; weight: 400 | 600 | 800; style: "normal" };
let fonts: Promise<OgFont[]> | undefined;

/** Loaded once per process: next/og needs the raw font files on every render. */
export function ogFonts() {
  fonts ??= Promise.all(
    ([400, 600, 800] as const).map(async (weight) => ({
      name: "Bricolage Grotesque",
      data: await fs.readFile(path.join(fontsDir, `BricolageGrotesque-${weight}.woff`)),
      weight,
      style: "normal" as const,
    })),
  );
  return fonts;
}

/** The camera logo, drawn inline so the image needs no other asset. */
export function OgLogo({ size, ring = OG_COLORS.ink, lens = "#ffc72c" }: { size: number; ring?: string; lens?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512">
      <rect x="72" y="150" width="368" height="270" rx="66" fill="none" stroke={ring} strokeWidth="40" />
      <path d="M184 150 l20-40 h104 l20 40" fill="none" stroke={ring} strokeWidth="40" strokeLinejoin="round" />
      <circle cx="256" cy="286" r="80" fill={lens} />
      <path d="M256 332 C 236 316 198 292 198 262 C 198 240 214 228 230 228 C 243 228 252 236 256 246 C 260 236 269 228 282 228 C 298 228 314 240 314 262 C 314 292 276 316 256 332 Z" fill={ring} />
      <circle cx="424" cy="80" r="20" fill={lens} />
      <rect x="452" y="124" width="36" height="16" rx="7" transform="rotate(35 470 132)" fill={ring} />
      <circle cx="370" cy="44" r="11" fill={ring} />
    </svg>
  );
}
