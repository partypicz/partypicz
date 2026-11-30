import { qrVersion } from "@/lib/events";
import { readWallStyle, tvWallStyle } from "@/lib/wall";
import { requireWall, wallJson } from "@/lib/wallLink";

/** The wall's look, for a TV opened with the wall link. Read-only: there is no other method. */
export async function GET(_request: Request, { params }: RouteContext<"/api/wall/[key]">) {
  const { event, denied } = await requireWall(params);
  if (denied) return denied;
  return wallJson({ event: { name: event.name, wallStyle: tvWallStyle(readWallStyle(event.wallStyle)), qrVersion: qrVersion(event) } });
}
