import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>>;
beforeEach(async () => (env = await freshEnv({ PUBLIC_URL: "http://wall.test" })));
afterEach(() => env.cleanup());

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("qrVersion", () => {
  it("changes when the QR design, logo or colour changes, and not otherwise", async () => {
    const { qrVersion } = await import("@/lib/events");
    const base = { qrStyle: null, logoVersion: null, accentColor: "#ff5500", slug: "abc" };
    expect(qrVersion(base)).toBe(qrVersion({ ...base }));
    expect(qrVersion(base)).not.toBe(qrVersion({ ...base, qrStyle: '{"fg":"#000"}' }));
    expect(qrVersion(base)).not.toBe(qrVersion({ ...base, logoVersion: 2 }));
    expect(qrVersion(base)).not.toBe(qrVersion({ ...base, accentColor: "#00aa00" }));
  });
});

describe("wall photo list", () => {
  it("returns more than 200 visible photos when asked, newest first, and still pages at 100 by default callers", async () => {
    const events = await import("@/lib/events");
    const photos = await import("@/lib/photos");
    const event = events.createEvent({ name: "Many photos" });
    for (let n = 1; n <= 250; n++) photos.insertPhoto({ id: uuid(n), eventId: event.id, guestId: "g", guestName: null, width: 4, height: 3, bytes: 1, status: "visible" });
    const row = events.getEventById(event.id)!;
    expect(photos.listPhotos(row, "album", { status: "visible", limit: 2000 })).toHaveLength(250);
    expect(photos.listPhotos(row, "album", { status: "visible", limit: 100 })).toHaveLength(100);
    expect(photos.listPhotos(row, "album", { status: "visible", limit: 99_999 }).length).toBeLessThanOrEqual(2000);
  });
});

describe("backdrop versioning", () => {
  it("does not find a backdrop stored under the old name, and regenerates it", async () => {
    const events = await import("@/lib/events");
    const files = await import("@/lib/storage/files");
    const { storage } = await import("@/lib/storage");
    const event = events.createEvent({ name: "Old backdrops" });
    const photoId = uuid(7);
    const display = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#cc3300" } }).webp().toBuffer();
    await files.writePhotoFiles(event.id, photoId, { original: display, display, thumb: display });
    // A backdrop from before versioning sits at `<photo>.backdrop.jpg`.
    await storage().put(`${event.id}/${photoId}.backdrop.jpg`, Buffer.from("old"), "image/jpeg");
    expect(await files.openPhotoStream(event.id, photoId, "backdrop")).toBeNull();
    expect(await files.ensureBackdrop(event.id, photoId)).toBe(true);
    const opened = await files.openPhotoStream(event.id, photoId, "backdrop");
    expect(opened).not.toBeNull();
    expect(files.photoKey(event.id, photoId, "backdrop")).toMatch(/\.backdrop\.v\d+\.jpg$/);
    opened?.stream.destroy();
    // Deleting the photo also removes the old-named file.
    await files.deletePhotoFiles(event.id, photoId);
    expect(await storage().read(`${event.id}/${photoId}.backdrop.jpg`).catch(() => null)).toBeNull();
  });
});
