import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { apiError, readJson, requireEventAdmin } from "@/lib/http";
import {
  addAlbumSong,
  AlbumServerError,
  albumServerEnabled,
  getAlbumMusic,
  MAX_SONG_BYTES,
  removeAlbumSong,
  setAlbumMusicMode,
  SONG_EXTENSIONS,
  type AlbumMusic,
} from "@/lib/webAlbum";

type Context = RouteContext<"/api/admin/events/[id]/web-album/music">;

async function answer(work: () => Promise<AlbumMusic>) {
  try {
    return NextResponse.json({ music: await work() });
  } catch (error) {
    if (error instanceof AlbumServerError) return NextResponse.json({ error: "album_server", details: { message: error.message } }, { status: 502 });
    throw error;
  }
}

/** Albums off, or a change in the demo: refused. */
function refused(request: Request) {
  if (request.method !== "GET" && config.demo.enabled) return apiError("forbidden", { demo: "disabled" });
  if (!albumServerEnabled()) return apiError("bad_request", { album: "not_configured" });
  return null;
}

/** The album's music: the default songs, its own, or none. */
export async function GET(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  const refusal = refused(request);
  if (refusal) return refusal;
  return answer(() => getAlbumMusic(event.id));
}

/** A song (multipart, field `song`), levelled and added to this album's own playlist; or `{ mode: "default" | "none" }` as JSON. */
export async function POST(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  const refusal = refused(request);
  if (refusal) return refusal;
  if ((request.headers.get("content-type") ?? "").includes("application/json")) {
    const mode = ((await readJson(request)) as { mode?: unknown } | undefined)?.mode;
    if (mode !== "default" && mode !== "none") return apiError("bad_request", { mode: "invalid" });
    return answer(() => setAlbumMusicMode(event.id, mode));
  }
  const form = await request.formData().catch(() => null);
  const song = form?.get("song");
  if (!(song instanceof File) || song.size === 0) return apiError("bad_request", { song: "missing" });
  if (song.size > MAX_SONG_BYTES) return apiError("too_large");
  if (!SONG_EXTENSIONS.some((ext) => song.name.toLowerCase().endsWith(ext))) return apiError("bad_request", { song: "type" });
  return answer(async () => addAlbumSong(event.id, song.name, Buffer.from(await song.arrayBuffer()), song.type));
}

/** `?file=01-a1b2c3.mp3`: one of the album's own songs removed. */
export async function DELETE(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  const refusal = refused(request);
  if (refusal) return refusal;
  const file = new URL(request.url).searchParams.get("file") ?? "";
  if (!/^\d{2,3}(-[0-9a-f]{6})?\.mp3$/.test(file)) return apiError("bad_request", { file: "invalid" });
  return answer(() => removeAlbumSong(event.id, file));
}
