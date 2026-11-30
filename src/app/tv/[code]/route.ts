import { limiters } from "@/lib/security/limiters";
import { clientIp } from "@/lib/security/request";
import { getEventByTvCode } from "@/lib/wallLink";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

/**
 * `/tv/<code>`: the short code of an event's TV wall sends the browser on to
 * `/wall/<current wall key>`. An unknown code, an event without a wall link or a
 * code that was removed is a plain 404 with no hint which of those it was.
 * Lookups are rate limited per address to slow down guessing.
 */
export async function GET(request: Request, { params }: RouteContext<"/tv/[code]">) {
  const limit = limiters.tvCode.consume(clientIp(request));
  if (!limit.allowed) {
    return new Response("Too many requests", { status: 429, headers: { ...noStore, "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } });
  }
  const event = getEventByTvCode((await params).code);
  if (!event?.wallKey) return new Response("Not found", { status: 404, headers: noStore });
  // A relative Location keeps the host the TV used; the key never appears in a Referer from the wall page (see its metadata).
  return new Response(null, { status: 307, headers: { ...noStore, Location: `/wall/${encodeURIComponent(event.wallKey)}` } });
}
