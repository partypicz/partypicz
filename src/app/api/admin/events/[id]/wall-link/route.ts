import { NextResponse } from "next/server";
import { apiError, requireEventAdmin } from "@/lib/http";
import { clearTvCode, disableWallKey, newTvCode, newWallKey } from "@/lib/wallLink";

type Context = RouteContext<"/api/admin/events/[id]/wall-link">;

/**
 * Turns the TV wall link on, or replaces its key: a TV opened with the old link stops.
 * With `{ "tvCode": true }` it creates (or replaces) the short code instead; the wall key stays.
 */
export async function POST(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { tvCode?: unknown } | null;
  if (body?.tvCode === true) {
    const tvCode = newTvCode(event.id);
    return tvCode ? NextResponse.json({ tvCode }) : apiError("bad_request", { tvCode: "Turn the TV link on first" });
  }
  return NextResponse.json({ wallKey: newWallKey(event.id), tvCode: event.tvCode });
}

/** Turns the TV link off (its short code goes too); with `?tvCode=1` only the short code is removed. */
export async function DELETE(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  if (new URL(request.url).searchParams.get("tvCode") === "1") clearTvCode(event.id);
  else disableWallKey(event.id);
  return NextResponse.json({ ok: true });
}
