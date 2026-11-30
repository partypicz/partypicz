import "server-only";
import sharp from "sharp";
import type { EventRow, SpotRow } from "@/lib/db/schema";
import { eventQrStyle } from "@/lib/events";
import { readLogo } from "@/lib/storage/files";
import { eventUrl } from "@/lib/urls";
import { readWallStyle, wifiQrActive } from "@/lib/wall";
import { wifiPayload } from "@/lib/wifi";
import { qrMatrix, renderQrSvg } from "./render";

/**
 * The event's QR code with its saved style, logo embedded so the file stands alone.
 * For a spot, the code carries its id and its name replaces the caption.
 */
export async function eventQrSvg(event: EventRow, spot?: Pick<SpotRow, "id" | "label">): Promise<string> {
  const saved = eventQrStyle(event);
  const style = spot ? { ...saved, label: spot.label } : saved;
  const logo = style.logo && event.logoVersion ? await readLogo(event.id) : null;
  const url = await eventUrl(event.slug);
  const matrix = qrMatrix(spot ? `${url}?at=${spot.id}` : url, style);
  return renderQrSvg(matrix, { ...style, logo: Boolean(logo) }, {
    logoHref: logo ? `data:image/png;base64,${logo.toString("base64")}` : undefined,
    // The bundled font (see docker/fonts.conf): exports look the same on every server.
    fontFamily: "'Bricolage Grotesque', sans-serif",
  });
}

/**
 * The Wi-Fi join code: the same design as the event's guest code (colours, shapes,
 * logo), carrying the `WIFI:` payload of the saved wall settings. The caption is
 * left out: the wall prints its own text. Null when the wall's Wi-Fi QR is off or has no network name.
 */
export async function wifiQrSvg(event: EventRow): Promise<string | null> {
  const wall = readWallStyle(event.wallStyle);
  if (!wifiQrActive(wall)) return null;
  const style = { ...eventQrStyle(event), label: "" };
  const logo = style.logo && event.logoVersion ? await readLogo(event.id) : null;
  const matrix = qrMatrix(wifiPayload(wall), style);
  return renderQrSvg(matrix, { ...style, logo: Boolean(logo) }, {
    logoHref: logo ? `data:image/png;base64,${logo.toString("base64")}` : undefined,
    fontFamily: "'Bricolage Grotesque', sans-serif",
  });
}

export async function eventQrPng(event: EventRow, width: number, spot?: Pick<SpotRow, "id" | "label">): Promise<Buffer> {
  const svg = await eventQrSvg(event, spot);
  return sharp(Buffer.from(svg), { density: 300 }).resize({ width }).png().toBuffer();
}
