import "server-only";
import { eq } from "drizzle-orm";
import { config } from "@/lib/config";
import { getDb } from "@/lib/db/client";
import { webAlbums, type EventRow, type PhotoRow, type WebAlbumRow } from "@/lib/db/schema";
import { getEventById } from "@/lib/events";
import { listForArchive } from "@/lib/photos";
import { storage } from "@/lib/storage";
import { photoKey } from "@/lib/storage/files";

/**
 * The event's album on the album server (album/ in the repository), at
 * `https://<slug>.<ALBUM_DOMAIN>`. Publishing sends the event's visible photos
 * the server doesn't have yet, then asks it to build the album: a rebuild sends
 * only what is new, and the server drops the photos that are no longer visible.
 * Loves and likes follow each photo, whatever its place in the rebuilt album.
 */

export const MAX_ALBUM_TEXT = 300;
export const MAX_ALBUM_MESSAGE = 1000;

export interface AlbumSettings {
  title: string;
  /** The small line above the title ("Just married"). */
  eyebrow: string;
  /** As shown under the title ("14 June 2027"). */
  date: string;
  message: string;
  /** `YYYY-MM-DD`: the album closes at the end of that day (the server's time zone); empty = never. */
  closesOn: string;
}

export interface WebAlbumDto {
  slug: string;
  url: string;
  status: WebAlbumRow["status"];
  done: number;
  total: number;
  error: string | null;
  photoCount: number;
  publishedAt: number | null;
  settings: AlbumSettings;
  /** The closing day has passed: the album shows only its thank-you. */
  closed: boolean;
}

export function albumServerEnabled(): boolean {
  return Boolean(config.album.token && config.album.domain);
}

export const albumUrl = (slug: string) => `https://${slug}.${config.album.domain}`;

const DAY = 86_400_000;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "14 June 2027" in the event's language, from its `YYYY-MM-DD` date. */
export function formatEventDate(eventDate: string | null, locale: string): string {
  if (!eventDate || !DATE_RE.test(eventDate)) return "";
  const d = new Date(`${eventDate}T12:00:00`);
  // "14 June 2027" rather than "June 14, 2027": the order the other languages use too.
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(locale === "en" ? "en-GB" : locale, { day: "numeric", month: "long", year: "numeric" });
}

export function defaultAlbumSettings(event: Pick<EventRow, "name" | "description" | "eventDate" | "defaultLocale">, now = Date.now()): AlbumSettings {
  return {
    title: event.name.slice(0, MAX_ALBUM_TEXT),
    eyebrow: "",
    date: formatEventDate(event.eventDate, event.defaultLocale ?? config.locale),
    message: event.description.slice(0, MAX_ALBUM_MESSAGE),
    closesOn: ymd(new Date(now + 30 * DAY)),
  };
}

const text = (v: unknown, max: number, fallback: string) => (typeof v === "string" ? v.trim().slice(0, max) : fallback);

/** The hosts' words over the defaults; anything missing or of the wrong kind falls back. Never throws. */
export function parseAlbumSettings(value: unknown, defaults: AlbumSettings): AlbumSettings {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const closesOn = typeof v.closesOn === "string" && (v.closesOn === "" || DATE_RE.test(v.closesOn)) ? v.closesOn : defaults.closesOn;
  return {
    title: text(v.title, MAX_ALBUM_TEXT, defaults.title) || defaults.title,
    eyebrow: text(v.eyebrow, MAX_ALBUM_TEXT, defaults.eyebrow),
    date: text(v.date, MAX_ALBUM_TEXT, defaults.date),
    message: text(v.message, MAX_ALBUM_MESSAGE, defaults.message),
    closesOn,
  };
}

function readSettings(row: WebAlbumRow, event: EventRow): AlbumSettings {
  try {
    return parseAlbumSettings(JSON.parse(row.settings), defaultAlbumSettings(event));
  } catch {
    return defaultAlbumSettings(event);
  }
}

/** The end of `closesOn`, in the server's time zone, as an ISO time; "" without one. */
export function closesAt(closesOn: string): string {
  if (!DATE_RE.test(closesOn)) return "";
  const end = new Date(`${closesOn}T23:59:59`);
  return Number.isNaN(end.getTime()) ? "" : end.toISOString();
}

export function getWebAlbum(eventId: string): WebAlbumRow | undefined {
  return getDb().select().from(webAlbums).where(eq(webAlbums.eventId, eventId)).get();
}

export function toWebAlbumDto(row: WebAlbumRow, event: EventRow, now = Date.now()): WebAlbumDto {
  const settings = readSettings(row, event);
  const end = closesAt(settings.closesOn);
  return {
    slug: row.slug,
    url: albumUrl(row.slug),
    status: row.status,
    done: row.done,
    total: row.total,
    error: row.error,
    photoCount: row.photoCount,
    publishedAt: row.publishedAt,
    settings,
    closed: Boolean(end) && now >= Date.parse(end),
  };
}

// ---------------------------------------------------------------- the album server

export class AlbumServerError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
  }
}

async function albumApi<T>(path: string, init: { method?: string; json?: unknown; body?: Buffer; type?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Authorization: `Bearer ${config.album.token}` };
  let body: BodyInit | undefined;
  if (init.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  } else if (init.body) {
    headers["Content-Type"] = init.type ?? "image/jpeg";
    body = new Uint8Array(init.body);
  }
  let res: Response;
  try {
    res = await fetch(`${config.album.apiUrl}${path}`, { method: init.method ?? (body ? "POST" : "GET"), headers, body, signal: AbortSignal.timeout(120_000) });
  } catch {
    throw new AlbumServerError(`The album server doesn't answer at ${config.album.apiUrl}: is it running (docker compose --profile album up -d)?`);
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    const reason = res.status === 401 ? "the album server refused the token: ALBUM_ADMIN_TOKEN must be the same for both" : data.error || res.statusText;
    throw new AlbumServerError(`Album server: ${reason}`, res.status);
  }
  return data;
}

interface ServerAlbum {
  sources: string[];
  job: { state?: "building" | "done" | "failed"; done?: number; total?: number; error?: string | null };
}

// ---------------------------------------------------------------- publishing

/** The photos an album shows: visible ones, oldest first. Videos stay in the app. */
export function albumPhotos(eventId: string): PhotoRow[] {
  return listForArchive(eventId, "visible").filter((p) => !p.mediaType);
}

/**
 * The landing page's pictures: the hosts' favourites first, then photos spread
 * evenly through the event. The first is the cover.
 */
export function pickCover(photos: Pick<PhotoRow, "id" | "favorite">[], count = 5): string[] {
  const picks = photos.filter((p) => p.favorite).map((p) => p.id).slice(0, count);
  const rest = photos.filter((p) => !p.favorite);
  const need = Math.min(count - picks.length, rest.length);
  for (let k = 0; k < need; k++) picks.push(rest[Math.floor((k * rest.length) / need)].id);
  return picks;
}

const globalForAlbums = globalThis as unknown as { partypiczAlbumJobs?: Map<string, Promise<void>>; partypiczAlbumsRecovered?: boolean };
const running = (globalForAlbums.partypiczAlbumJobs ??= new Map());

function update(eventId: string, values: Partial<WebAlbumRow>) {
  getDb().update(webAlbums).set(values).where(eq(webAlbums.eventId, eventId)).run();
}

/** A publish cut short by a restart was left `sending` or `building`: shown as failed, to try again. */
export function recoverAlbums(): void {
  if (globalForAlbums.partypiczAlbumsRecovered) return;
  globalForAlbums.partypiczAlbumsRecovered = true;
  for (const row of getDb().select().from(webAlbums).all()) {
    if ((row.status === "sending" || row.status === "building") && !running.has(row.eventId)) {
      update(row.eventId, { status: "failed", error: "Interrupted by a restart: publish again." });
    }
  }
}

/**
 * Saves the album's words and publishes it in the background (a first publish
 * creates the album and its address). A publish already running is left alone.
 */
export async function startPublish(event: EventRow, settings: AlbumSettings): Promise<WebAlbumRow> {
  recoverAlbums();
  let row = getWebAlbum(event.id);
  if (!row) {
    const created = await albumApi<{ slug: string }>("/admin/albums", { json: { title: settings.title, ref: event.id } });
    row = getDb().insert(webAlbums).values({ eventId: event.id, slug: created.slug, settings: JSON.stringify(settings) }).returning().get();
  } else {
    update(event.id, { settings: JSON.stringify(settings) });
  }
  if (!running.has(event.id)) {
    update(event.id, { status: "sending", done: 0, total: 0, error: null });
    const job = runPublish(event.id).finally(() => running.delete(event.id));
    running.set(event.id, job);
  }
  return getWebAlbum(event.id)!;
}

export function publishRunning(eventId: string): boolean {
  return running.has(eventId);
}

/** Settles when the event's publish (if any) has finished. */
export function publishSettled(eventId: string): Promise<void> {
  return running.get(eventId) ?? Promise.resolve();
}

const POLL_MS = Number(process.env.ALBUM_POLL_MS) || 1_500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runPublish(eventId: string): Promise<void> {
  const event = getEventById(eventId);
  const row = getWebAlbum(eventId);
  if (!event || !row) return;
  const settings = readSettings(row, event);
  const path = `/admin/albums/${row.slug}`;
  try {
    const photos = albumPhotos(eventId);
    const server = await albumApi<ServerAlbum>(path).catch((error: AlbumServerError) => {
      throw error.status === 404 ? new AlbumServerError("This album is no longer on the album server: delete it here, then publish again for a new address.") : error;
    });
    const have = new Set(server.sources);
    const toSend = photos.filter((p) => !have.has(p.id));
    update(eventId, { status: "sending", done: 0, total: toSend.length });
    for (const [i, photo] of toSend.entries()) {
      const file = await storage().read(photoKey(eventId, photo.id, "original"));
      if (file) await albumApi(`${path}/source/${photo.id}`, { method: "PUT", body: file });
      update(eventId, { done: i + 1 });
    }

    const order = photos.map((p) => p.id);
    const [cover, ...gallery] = pickCover(photos);
    const site = {
      title: settings.title,
      eyebrow: settings.eyebrow,
      date: settings.date,
      message: settings.message,
      closesAt: closesAt(settings.closesOn),
      accent: event.accentColor,
      locale: event.defaultLocale ?? config.locale,
    };
    update(eventId, { status: "building", done: 0, total: order.length });
    await albumApi(`${path}/publish`, { json: { order, site, cover: cover ?? null, gallery } });

    // Thumbnails and screen copies are made once per photo: a rebuild takes seconds, a first build about a minute per 250 photos.
    const deadline = Date.now() + 60 * 60_000;
    for (;;) {
      await sleep(POLL_MS);
      const { job } = await albumApi<ServerAlbum>(path);
      if (job.state === "failed") throw new AlbumServerError(`Album server: ${job.error ?? "the build failed"}`);
      update(eventId, { done: job.done ?? 0 });
      if (job.state === "done") break;
      if (Date.now() > deadline) throw new AlbumServerError("The album server is taking too long: look at its logs (docker compose logs album-api).");
    }
    update(eventId, { status: "done", done: order.length, total: order.length, photoCount: order.length, publishedAt: Date.now(), error: null });
  } catch (error) {
    update(eventId, { status: "failed", error: (error as Error).message.slice(0, 300) });
  }
}

/** Removes the album from the album server and forgets it: its address shows "No album here" from now on. */
export async function deleteWebAlbum(eventId: string): Promise<void> {
  const row = getWebAlbum(eventId);
  if (!row) return;
  await albumApi(`/admin/albums/${row.slug}`, { method: "DELETE" }).catch((error: AlbumServerError) => {
    if (error.status !== 404) throw error;
  });
  getDb().delete(webAlbums).where(eq(webAlbums.eventId, eventId)).run();
}

// ---------------------------------------------------------------- music

export const MAX_SONG_BYTES = 60 * 1024 * 1024;
export const SONG_EXTENSIONS = [".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac"];

export interface AlbumMusic {
  /** `default`: the album server's songs; `own`: songs added for this album; `none`: no music. */
  mode: "default" | "own" | "none";
  tracks: { file: string; title: string }[];
}

function albumPath(eventId: string): string {
  const row = getWebAlbum(eventId);
  if (!row) throw new AlbumServerError("Publish the album first.", 404);
  return `/admin/albums/${row.slug}/music`;
}

export const getAlbumMusic = async (eventId: string) => albumApi<AlbumMusic>(albumPath(eventId));

/** Back to the default songs, or no music; either way the album's own songs are removed. */
export const setAlbumMusicMode = async (eventId: string, mode: "default" | "none") => albumApi<AlbumMusic>(albumPath(eventId), { json: { mode } });

/** One song for this album: the album server levels it to the same loudness as the others. Plays at once. */
export async function addAlbumSong(eventId: string, name: string, file: Buffer, type: string): Promise<AlbumMusic> {
  return albumApi<AlbumMusic>(`${albumPath(eventId)}?name=${encodeURIComponent(name.slice(0, 200))}`, { method: "PUT", body: file, type: type || "application/octet-stream" });
}

export const removeAlbumSong = async (eventId: string, file: string) => albumApi<AlbumMusic>(`${albumPath(eventId)}/${encodeURIComponent(file)}`, { method: "DELETE" });
