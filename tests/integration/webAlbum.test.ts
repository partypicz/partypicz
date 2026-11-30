import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>> | undefined;
let server: Server;
let base = "";

// Just enough of the album server (album/api/server.py): its admin API, with the token.
interface FakeAlbum {
  title: string;
  ref: string | null;
  sources: Map<string, number>;
  published: { order: string[]; site: Record<string, unknown>; cover: string | null; gallery: string[] }[];
  music: { mode: "default" | "own" | "none"; tracks: { file: string; title: string; bytes: number }[] };
}
const albums = new Map<string, FakeAlbum>();
const calls: string[] = [];

beforeEach(async () => {
  albums.clear();
  calls.length = 0;
  server = createServer((req, res) => {
    const send = (code: number, body: unknown) => res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(body));
    if (req.headers.authorization !== "Bearer album-secret") return send(401, { error: "not allowed" });
    const parts = new URL(req.url!, "http://x").pathname.split("/").filter(Boolean).slice(2);
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      calls.push(`${req.method} /${parts.join("/")}`);
      const body = Buffer.concat(chunks);
      if (parts.length === 0 && req.method === "POST") {
        const { title, ref } = JSON.parse(body.toString());
        const slug = `${String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-k7f3`;
        albums.set(slug, { title, ref, sources: new Map(), published: [], music: { mode: "default", tracks: [] } });
        return send(201, { slug });
      }
      const album = albums.get(parts[0]);
      if (!album) return send(404, { error: "no such album" });
      if (parts.length === 1 && req.method === "GET") return send(200, { sources: [...album.sources.keys()], job: { state: "done", done: 0, total: 0 } });
      if (parts.length === 1 && req.method === "DELETE") return albums.delete(parts[0]), send(200, {});
      if (parts[1] === "source" && req.method === "PUT") return album.sources.set(parts[2], body.length), send(200, {});
      if (parts[1] === "music") {
        const m = album.music;
        if (req.method === "PUT") {
          const name = new URL(req.url!, "http://x").searchParams.get("name") ?? "";
          m.mode = "own";
          m.tracks.push({ file: `${String(m.tracks.length + 1).padStart(2, "0")}.mp3`, title: name.replace(/\.[a-z0-9]+$/i, ""), bytes: body.length });
        }
        if (req.method === "POST") Object.assign(m, { mode: JSON.parse(body.toString()).mode, tracks: [] });
        if (req.method === "DELETE") m.tracks = m.tracks.filter((t) => t.file !== parts[2]);
        return send(200, { mode: m.mode, tracks: m.tracks.map(({ file, title }) => ({ file, title })) });
      }
      if (parts[1] === "publish" && req.method === "POST") {
        const d = JSON.parse(body.toString());
        // the server drops what is no longer in the order
        for (const id of [...album.sources.keys()]) if (!d.order.includes(id)) album.sources.delete(id);
        album.published.push(d);
        return send(202, {});
      }
      send(404, { error: "not found" });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  env?.cleanup();
  server.close();
});

const albumEnv = () => ({ ALBUM_API_URL: base, ALBUM_ADMIN_TOKEN: "album-secret", ALBUM_DOMAIN: "photos.example.com", ALBUM_POLL_MS: "10", TZ: "UTC" });

async function eventWithPhotos(name: string, count: number) {
  const events = await import("@/lib/events");
  const photos = await import("@/lib/photos");
  const { processPhoto } = await import("@/lib/images/process");
  const { writePhotoFiles } = await import("@/lib/storage/files");
  const event = events.updateEvent(events.createEvent({ name }).id, { eventDate: "2027-06-14", description: "Thank you for coming!" })!;
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const p = await processPhoto(await sharp({ create: { width: 400, height: 300, channels: 3, background: { r: 40 * i, g: 90, b: 120 } } }).jpeg().toBuffer());
    const id = crypto.randomUUID();
    await writePhotoFiles(event.id, id, p.files);
    photos.insertPhoto({ id, eventId: event.id, guestId: "g", guestName: "Camille", width: p.width, height: p.height, bytes: 1, status: "visible" });
    await new Promise((r) => setTimeout(r, 3)); // distinct upload times: the album keeps upload order
    ids.push(id);
  }
  return { event, ids };
}

async function publish(eventId: string, settings?: Partial<import("@/lib/webAlbum").AlbumSettings>) {
  const web = await import("@/lib/webAlbum");
  const { getEventById } = await import("@/lib/events");
  const event = getEventById(eventId)!;
  await web.startPublish(event, { ...web.defaultAlbumSettings(event), ...settings });
  await web.publishSettled(eventId);
  return web.getWebAlbum(eventId)!;
}

describe("the event's album on the album server", () => {
  it("is off until ALBUM_DOMAIN and ALBUM_ADMIN_TOKEN are set", async () => {
    env = await freshEnv();
    expect((await import("@/lib/webAlbum")).albumServerEnabled()).toBe(false);
  });

  it("publishes every visible photo at its own address, with the event's words", async () => {
    env = await freshEnv(albumEnv());
    const { event, ids } = await eventWithPhotos("Jane & Harry", 3);
    const row = await publish(event.id, { closesOn: "2027-07-31", eyebrow: "Just married" });

    expect(row).toMatchObject({ slug: "jane-harry-k7f3", status: "done", photoCount: 3, error: null });
    const { toWebAlbumDto } = await import("@/lib/webAlbum");
    expect(toWebAlbumDto(row, event).url).toBe("https://jane-harry-k7f3.photos.example.com");
    const album = albums.get("jane-harry-k7f3")!;
    expect(album.ref).toBe(event.id);
    expect([...album.sources.keys()]).toEqual(ids);
    // each photo arrived whole: the stored original, byte for byte
    const { storage } = await import("@/lib/storage");
    const { photoKey } = await import("@/lib/storage/files");
    expect(album.sources.get(ids[0])).toBe((await storage().read(photoKey(event.id, ids[0], "original")))!.length);
    const sent = album.published[0];
    expect(sent.order).toEqual(ids);
    expect(sent.site).toMatchObject({ title: "Jane & Harry", eyebrow: "Just married", message: "Thank you for coming!", closesAt: "2027-07-31T23:59:59.000Z" });
    expect(sent.site.date).toMatch(/14 June 2027/);
    expect([sent.cover, ...sent.gallery].sort()).toEqual([...ids].sort());
  });

  it("rebuilds: sends only new photos, leaves out hidden ones, keeps the address", async () => {
    env = await freshEnv(albumEnv());
    const { event, ids } = await eventWithPhotos("Party", 3);
    await publish(event.id);
    const { setPhotoStatus } = await import("@/lib/photos");
    setPhotoStatus([ids[0]], event.id, "hidden");
    calls.length = 0;
    const row = await publish(event.id);

    expect(row).toMatchObject({ slug: "party-k7f3", status: "done", photoCount: 2 });
    expect(calls.filter((c) => c.startsWith("PUT"))).toEqual([]);
    expect(albums.get("party-k7f3")!.published.at(-1)!.order).toEqual(ids.slice(1));
    expect(albums.size).toBe(1);
  });

  it("ends the event first when asked, and a deleted album's address is gone for good", async () => {
    env = await freshEnv(albumEnv());
    const { event } = await eventWithPhotos("Late night", 1);
    const { endEventNow } = await import("@/lib/endNow");
    const ended = endEventNow(event)!;
    expect(ended.event.endedAt).not.toBeNull();
    expect(ended.event.uploadsOpen).toBe(false);
    expect(endEventNow(ended.event)).toBeNull();

    await publish(event.id);
    const web = await import("@/lib/webAlbum");
    await web.deleteWebAlbum(event.id);
    expect(albums.size).toBe(0);
    expect(web.getWebAlbum(event.id)).toBeUndefined();
    // publishing again makes a new album (here the fake gives the same slug back; the real one draws a new tag)
    await publish(event.id);
    expect(albums.size).toBe(1);
  });

  it("explains what went wrong: a wrong token, an album removed on the server", async () => {
    env = await freshEnv({ ...albumEnv(), ALBUM_ADMIN_TOKEN: "wrong" });
    const { event } = await eventWithPhotos("Party", 1);
    const web = await import("@/lib/webAlbum");
    await expect(web.startPublish(event, web.defaultAlbumSettings(event))).rejects.toThrow("ALBUM_ADMIN_TOKEN must be the same");

    env.cleanup();
    env = await freshEnv(albumEnv());
    const again = await eventWithPhotos("Party", 1);
    await publish(again.event.id);
    albums.clear();
    const row = await publish(again.event.id);
    expect(row.status).toBe("failed");
    expect(row.error).toContain("no longer on the album server");
  });
});

describe("the album's music", () => {
  it("needs a published album, then adds, removes and switches songs on the album server", async () => {
    env = await freshEnv(albumEnv());
    const { event } = await eventWithPhotos("Jane & Harry", 1);
    const web = await import("@/lib/webAlbum");
    await expect(web.getAlbumMusic(event.id)).rejects.toThrow("Publish the album first");

    await publish(event.id);
    expect((await web.getAlbumMusic(event.id)).mode).toBe("default");
    const song = Buffer.alloc(2048, 7);
    let music = await web.addAlbumSong(event.id, "01 - First dance.mp3", song, "audio/mpeg");
    expect(music).toEqual({ mode: "own", tracks: [{ file: "01.mp3", title: "01 - First dance" }] });
    expect(albums.get("jane-harry-k7f3")!.music.tracks[0].bytes).toBe(2048);
    music = await web.addAlbumSong(event.id, "Last waltz.m4a", song, "audio/mp4");
    music = await web.removeAlbumSong(event.id, "01.mp3");
    expect(music.tracks.map((t) => t.title)).toEqual(["Last waltz"]);
    expect(await web.setAlbumMusicMode(event.id, "none")).toEqual({ mode: "none", tracks: [] });
    expect((await web.setAlbumMusicMode(event.id, "default")).mode).toBe("default");
  });
});

describe("album settings", () => {
  it("fills in from the event and falls back on anything wrong", async () => {
    env = await freshEnv(albumEnv());
    const web = await import("@/lib/webAlbum");
    const defaults = web.defaultAlbumSettings({ name: "Jane & Harry", description: "Thanks", eventDate: "2027-06-14", defaultLocale: "fr" }, Date.UTC(2027, 5, 15, 12));
    expect(defaults).toEqual({ title: "Jane & Harry", eyebrow: "", date: "14 juin 2027", message: "Thanks", closesOn: "2027-07-15" });
    expect(web.parseAlbumSettings({ title: "  ", closesOn: "soon", eyebrow: 3, message: "Hi" }, defaults)).toEqual({ ...defaults, message: "Hi" });
    expect(web.parseAlbumSettings({ closesOn: "" }, defaults).closesOn).toBe("");
    expect(web.closesAt("")).toBe("");
    expect(web.closesAt("2027-07-31")).toBe("2027-07-31T23:59:59.000Z");
  });

  it("picks the hosts' favourites for the cover, then photos spread through the event", async () => {
    env = await freshEnv(albumEnv());
    const { pickCover } = await import("@/lib/webAlbum");
    const photos = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, favorite: i === 7 }));
    expect(pickCover(photos)).toEqual(["p7", "p0", "p2", "p4", "p6"]);
    expect(pickCover(photos.slice(0, 2))).toEqual(["p0", "p1"]);
    expect(pickCover([])).toEqual([]);
  });
});
