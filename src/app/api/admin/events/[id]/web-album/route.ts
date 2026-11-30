import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { endEventNow } from "@/lib/endNow";
import { getEventById } from "@/lib/events";
import { apiError, readJson, requireEventAdmin } from "@/lib/http";
import {
  albumPhotos,
  albumServerEnabled,
  AlbumServerError,
  defaultAlbumSettings,
  deleteWebAlbum,
  getWebAlbum,
  parseAlbumSettings,
  recoverAlbums,
  startPublish,
  toWebAlbumDto,
} from "@/lib/webAlbum";

type Context = RouteContext<"/api/admin/events/[id]/web-album">;

/** The event's album: its address and last publish, or the words a first publish would use. */
export async function GET(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  recoverAlbums();
  const row = getWebAlbum(event.id);
  return NextResponse.json({
    enabled: albumServerEnabled(),
    domain: config.album.domain,
    ended: Boolean(event.endedAt),
    photos: albumPhotos(event.id).length,
    album: row ? toWebAlbumDto(row, event) : null,
    defaults: defaultAlbumSettings(event),
  });
}

/**
 * `{ settings, end }`: saves the album's words and publishes it in the
 * background (the first time, the album gets its address). `end: true` ends the
 * event first, as "End the event now" does. A second call rebuilds the album
 * with the photos visible now.
 */
export async function POST(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  if (config.demo.enabled) return apiError("forbidden", { demo: "disabled" });
  if (!albumServerEnabled()) return apiError("bad_request", { album: "not_configured" });
  const body = ((await readJson(request)) ?? {}) as { settings?: unknown; end?: unknown };
  const settings = parseAlbumSettings(body.settings, defaultAlbumSettings(event));
  if (body.end === true) endEventNow(event);
  const current = getEventById(event.id)!;
  if (albumPhotos(current.id).length === 0) return apiError("bad_request", { album: "no_photos" });
  try {
    const row = await startPublish(current, settings);
    return NextResponse.json({ album: toWebAlbumDto(row, current) }, { status: 202 });
  } catch (error) {
    if (error instanceof AlbumServerError) return NextResponse.json({ error: "album_server", details: { message: error.message } }, { status: 502 });
    throw error;
  }
}

/** Deletes the album from the album server: its address shows "No album here" from now on. */
export async function DELETE(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  if (config.demo.enabled) return apiError("forbidden", { demo: "disabled" });
  try {
    await deleteWebAlbum(event.id);
  } catch (error) {
    if (error instanceof AlbumServerError) return NextResponse.json({ error: "album_server", details: { message: error.message } }, { status: 502 });
    throw error;
  }
  return NextResponse.json({ ok: true });
}
