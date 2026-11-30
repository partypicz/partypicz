import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>>;
// PUBLIC_URL: the QR route builds its address without a request.
beforeEach(async () => (env = await freshEnv({ PUBLIC_URL: "http://wall.test" })));
afterEach(() => {
  vi.doUnmock("@/lib/auth/viewer");
  vi.doUnmock("@/lib/auth/admin");
  env.cleanup();
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ctx = (key: string) => ({ params: Promise.resolve({ key }) }) as never;
const get = (url: string) => new Request(`http://localhost${url}`);

/** Two events; event A has a visible, a pending and a hidden photo, event B a visible one. Nobody is signed in. */
async function setup() {
  vi.doMock("@/lib/auth/viewer", () => ({ getViewer: async () => ({ unlocked: [] }) }));
  vi.doMock("@/lib/auth/admin", () => ({ getAdmin: async () => null }));
  const events = await import("@/lib/events");
  const photos = await import("@/lib/photos");
  const files = await import("@/lib/storage/files");
  const wallLink = await import("@/lib/wallLink");
  const a = events.createEvent({ name: "Party A", guestbookEnabled: true, wallStyle: JSON.stringify({ showMessages: true }) });
  const b = events.createEvent({ name: "Party B" });
  const add = async (n: number, eventId: string, status: "visible" | "pending" | "hidden") => {
    photos.insertPhoto({ id: uuid(n), eventId, guestId: "g", guestName: "Guest", width: 4, height: 3, bytes: 3, status });
    const bytes = Buffer.from("x");
    await files.writePhotoFiles(eventId, uuid(n), { original: bytes, display: bytes, thumb: bytes, backdrop: bytes });
    return uuid(n);
  };
  const visible = await add(1, a.id, "visible");
  const pending = await add(2, a.id, "pending");
  const hidden = await add(3, a.id, "hidden");
  const other = await add(4, b.id, "visible");
  return { events, wallLink, a, b, visible, pending, hidden, other };
}

describe("wall key", () => {
  it("is long and random: 28 characters, at least 128 bits, a new one each time", async () => {
    const { wallLink, a } = await setup();
    const k1 = wallLink.newWallKey(a.id);
    const k2 = wallLink.newWallKey(a.id);
    expect(k1).toHaveLength(28);
    expect(k1).toMatch(/^[a-z2-9]+$/);
    expect(k1).not.toBe(k2);
    expect(28 * Math.log2(31)).toBeGreaterThanOrEqual(128);
  });

  it("opens only its own event; replaced, wrong, short and missing keys open nothing", async () => {
    const { wallLink, a, b } = await setup();
    const key = wallLink.newWallKey(a.id);
    expect(wallLink.getEventByWallKey(key)?.id).toBe(a.id);
    expect(wallLink.getEventByWallKey(wallLink.newWallKey(b.id))?.id).toBe(b.id);
    expect(wallLink.getEventByWallKey(key)?.id).toBe(a.id);
    expect(wallLink.getEventByWallKey(key.slice(0, -1) + (key.endsWith("a") ? "b" : "a"))).toBeUndefined();
    expect(wallLink.getEventByWallKey(key.slice(0, 10))).toBeUndefined();
    expect(wallLink.getEventByWallKey("")).toBeUndefined();
    expect(wallLink.getEventByWallKey(undefined)).toBeUndefined();
    expect(wallLink.getEventByWallKey(null)).toBeUndefined();
    // Comparison is constant-time and exact.
    expect(wallLink.wallKeyMatches(key, key)).toBe(true);
    expect(wallLink.wallKeyMatches(null, key)).toBe(false);
    expect(wallLink.wallKeyMatches(key, key + "x")).toBe(false);
  });

  it("a new key revokes the old link; switching it off revokes every link", async () => {
    const { wallLink, a } = await setup();
    const old = wallLink.newWallKey(a.id);
    const fresh = wallLink.newWallKey(a.id);
    expect(wallLink.getEventByWallKey(old)).toBeUndefined();
    expect(wallLink.getEventByWallKey(fresh)?.id).toBe(a.id);
    wallLink.disableWallKey(a.id);
    expect(wallLink.getEventByWallKey(fresh)).toBeUndefined();
  });

  it("a duplicated event does not inherit the link", async () => {
    const { events, wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const copy = await events.duplicateEvent(events.getEventById(a.id)!, "Copy");
    expect(copy.wallKey).toBeNull();
    expect(wallLink.getEventByWallKey(key)?.id).toBe(a.id);
  });
});

describe("read-only wall API", () => {
  it("lists this event's visible photos and style, nothing else", async () => {
    const { wallLink, a, visible } = await setup();
    const key = wallLink.newWallKey(a.id);
    const photosRoute = await import("@/app/api/wall/[key]/photos/route");
    const res = await photosRoute.GET(get(`/api/wall/${key}/photos?status=pending`), ctx(key));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = (await res.json()) as { photos: Record<string, unknown>[] };
    // The status in the query is ignored: a pending photo is never listed.
    expect(body.photos.map((p) => p.id)).toEqual([visible]);
    // The hosts' fields stay the hosts'.
    for (const field of ["favorite", "downloads", "blurry", "duplicateOf"]) expect(body.photos[0]).not.toHaveProperty(field);

    const eventRoute = await import("@/app/api/wall/[key]/route");
    const info = (await (await eventRoute.GET(get(`/api/wall/${key}`), ctx(key))).json()) as { event: Record<string, unknown> };
    expect(info.event.name).toBe("Party A");
    expect(info.event.wallStyle).toMatchObject({ layout: "slideshow", showMessages: true });
    // No admin data in the answer: no keys, hashes or ids.
    expect(Object.keys(info.event).sort()).toEqual(["name", "qrVersion", "wallStyle"]);
  });

  it("answers 404 to an unknown, replaced or switched-off key, on every route", async () => {
    const { wallLink, a } = await setup();
    const old = wallLink.newWallKey(a.id);
    const key = wallLink.newWallKey(a.id);
    const routes = [
      await import("@/app/api/wall/[key]/route"),
      await import("@/app/api/wall/[key]/photos/route"),
      await import("@/app/api/wall/[key]/messages/route"),
      await import("@/app/api/wall/[key]/qr/route"),
    ];
    for (const route of routes) {
      expect((await route.GET(get("/x"), ctx(old))).status).toBe(404);
      expect((await route.GET(get("/x"), ctx("nope"))).status).toBe(404);
      expect((await route.GET(get("/x"), ctx(key))).status).toBe(200);
    }
    wallLink.disableWallKey(a.id);
    for (const route of routes) expect((await route.GET(get("/x"), ctx(key))).status).toBe(404);
  });

  it("shows visible guestbook text only, never a voice note", async () => {
    const { wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const messages = await import("@/lib/messages");
    const add = (n: number, status: "visible" | "pending", audioExt: string | null) =>
      messages.insertMessage({ id: uuid(100 + n), eventId: a.id, guestId: "g", guestName: "Ann", text: `hello ${n}`, audioExt, audioBytes: audioExt ? 10 : null, audioSeconds: audioExt ? 3 : null, status });
    add(1, "visible", "m4a");
    add(2, "pending", null);
    const route = await import("@/app/api/wall/[key]/messages/route");
    const { messages: list } = (await (await route.GET(get("/x"), ctx(key))).json()) as { messages: { id: string; text: string; audio: unknown; audioSeconds: unknown }[] };
    expect(list.map((m) => m.text)).toEqual(["hello 1"]);
    expect(list[0].audio).toBeNull();
    expect(list[0].audioSeconds).toBeNull();
  });

  it("offers no messages when the wall does not show them", async () => {
    const { wallLink, b } = await setup();
    const key = wallLink.newWallKey(b.id);
    const route = await import("@/app/api/wall/[key]/messages/route");
    expect(await (await route.GET(get("/x"), ctx(key))).json()).toEqual({ messages: [] });
  });

  it("has only GET handlers: nothing can be changed with the link", () => {
    const dir = path.resolve(__dirname, "../../src/app/api/wall");
    const routes = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? routes(path.join(d, e.name)) : e.name === "route.ts" ? [path.join(d, e.name)] : []));
    const found = routes(dir);
    expect(found.length).toBe(4);
    for (const file of found) {
      const source = fs.readFileSync(file, "utf8");
      expect(source.match(/export async function (\w+)/g), file).toEqual(["export async function GET"]);
    }
  });

  it("is not an admin session: the admin endpoints still refuse", async () => {
    const { wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const adminPhotos = await import("@/app/api/admin/events/[id]/photos/route");
    const adminCtx = { params: Promise.resolve({ id: a.id }) } as never;
    // The key in the URL, in a header or as a cookie grants nothing there.
    const req = new Request(`http://localhost/api/admin/events/${a.id}/photos?wall=${key}`, { headers: { Authorization: `Bearer ${key}`, Cookie: `wall=${key}` } });
    expect((await adminPhotos.GET(req, adminCtx)).status).toBe(401);
    expect((await adminPhotos.POST(new Request("http://localhost/x", { method: "POST", headers: { Origin: "http://localhost", Host: "localhost" }, body: JSON.stringify({ action: "delete", ids: [uuid(1)] }) }), adminCtx)).status).toBeGreaterThanOrEqual(401);
    const link = await import("@/app/api/admin/events/[id]/wall-link/route");
    expect([401, 403]).toContain((await link.POST(new Request("http://localhost/x", { method: "POST" }), adminCtx)).status);
    expect([401, 403]).toContain((await link.DELETE(new Request("http://localhost/x", { method: "DELETE" }), adminCtx)).status);
    // Still on: a refused call changed nothing.
    expect(wallLink.getEventByWallKey(key)?.id).toBe(a.id);
  });
});

describe("media with a wall key", () => {
  const media = async (id: string, query: string) => {
    const route = await import("@/app/api/media/[photoId]/route");
    return route.GET(get(`/api/media/${id}?${query}`), { params: Promise.resolve({ photoId: id }) } as never);
  };

  it("serves the screen copies of this event's visible photos", async () => {
    const { wallLink, a, visible } = await setup();
    const key = wallLink.newWallKey(a.id);
    for (const v of ["display", "thumb", "backdrop"]) expect((await media(visible, `v=${v}&wall=${key}`)).status, v).toBe(200);
  });

  it("never serves originals, video files, pending or hidden photos, or another event's", async () => {
    const { wallLink, a, visible, pending, hidden, other } = await setup();
    const key = wallLink.newWallKey(a.id);
    expect((await media(visible, `v=original&wall=${key}`)).status).toBe(404);
    expect((await media(visible, `v=original&download=1&wall=${key}`)).status).toBe(404);
    expect((await media(visible, `v=play&wall=${key}`)).status).toBe(404);
    for (const id of [pending, hidden, other]) {
      for (const v of ["display", "thumb", "backdrop", "original"]) expect((await media(id, `v=${v}&wall=${key}`)).status, `${id} ${v}`).toBe(404);
    }
  });

  it("needs a current key: none, wrong, replaced or switched off all see nothing", async () => {
    const { wallLink, a, visible } = await setup();
    const old = wallLink.newWallKey(a.id);
    const key = wallLink.newWallKey(a.id);
    expect((await media(visible, "v=display")).status).toBe(404);
    expect((await media(visible, "v=display&wall=wrong")).status).toBe(404);
    expect((await media(visible, `v=display&wall=${old}`)).status).toBe(404);
    expect((await media(visible, `v=display&wall=${key}`)).status).toBe(200);
    wallLink.disableWallKey(a.id);
    expect((await media(visible, `v=display&wall=${key}`)).status).toBe(404);
  });
});

describe("wallShows policy", () => {
  it("grants screen copies of visible photos of the same event only", async () => {
    const { wallShows } = await import("@/lib/policy");
    const photo = (status: "visible" | "pending" | "hidden", eventId = "e1") => ({ eventId, status });
    expect(wallShows("e1", photo("visible"), "display")).toBe(true);
    expect(wallShows("e1", photo("visible"), "thumb")).toBe(true);
    expect(wallShows("e1", photo("visible"), "backdrop")).toBe(true);
    expect(wallShows("e1", photo("visible"), "original")).toBe(false);
    expect(wallShows("e1", photo("visible"), "play")).toBe(false);
    expect(wallShows("e1", photo("pending"), "display")).toBe(false);
    expect(wallShows("e1", photo("hidden"), "display")).toBe(false);
    expect(wallShows("e1", photo("visible", "e2"), "display")).toBe(false);
  });
});
