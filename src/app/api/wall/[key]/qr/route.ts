import { apiError } from "@/lib/http";
import { eventQrSvg, wifiQrSvg } from "@/lib/qr/server";
import { requireWall } from "@/lib/wallLink";

/** The guest QR code (SVG) for the wall's corner card; `?kind=wifi` the Wi-Fi join code, only while the wall shows one. */
export async function GET(request: Request, { params }: RouteContext<"/api/wall/[key]/qr">) {
  const { event, denied } = await requireWall(params);
  if (denied) return denied;
  const wifi = new URL(request.url).searchParams.get("kind") === "wifi";
  const svg = wifi ? await wifiQrSvg(event) : await eventQrSvg(event);
  if (svg === null) return apiError("not_found", undefined, { "Cache-Control": "no-store" });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'",
    },
  });
}
