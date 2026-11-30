import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>>;
beforeEach(async () => (env = await freshEnv()));
afterEach(() => env.cleanup());

describe("voice note formats", () => {
  const pad = (head: Buffer) => Buffer.concat([head, Buffer.alloc(64)]);
  const ftyp = (brand: string) => pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from(`ftyp${brand}`), Buffer.alloc(4), Buffer.from(brand)]));

  it("accepts what phones record or save, by content", async () => {
    const m = await import("@/lib/messages");
    const cases: [string, Buffer, string, string][] = [
      ["m4a", ftyp("M4A "), "m4a", "audio/mp4"],
      ["mp4 audio", ftyp("isom"), "m4a", "audio/mp4"],
      ["adts aac", pad(Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x02, 0x1f, 0xfc])), "aac", "audio/aac"],
      ["amr", pad(Buffer.from("#!AMR\n")), "amr", "audio/amr"],
      ["3gp", ftyp("3gp4"), "3gp", "audio/3gpp"],
      ["wav", pad(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVEfmt ")])), "wav", "audio/wav"],
      ["ogg", pad(Buffer.concat([Buffer.from("OggS"), Buffer.from([0, 2]), Buffer.alloc(22), Buffer.from("OpusHead")])), "ogg", "audio/ogg"],
    ];
    const got: Record<string, string> = {};
    for (const [name, bytes] of cases) got[name] = await m.checkAudio(bytes).catch(() => "REFUSED");
    expect(got).toEqual(Object.fromEntries(cases.map(([name, , ext]) => [name, ext])));
    for (const [, , ext, mime] of cases) expect(m.audioMime(ext)).toBe(mime);
  });

  it("refuses anything that is not audio", async () => {
    const m = await import("@/lib/messages");
    await expect(m.checkAudio(Buffer.from("<html><script>alert(1)</script></html>"))).rejects.toBeInstanceOf(m.InvalidAudioError);
    await expect(m.checkAudio(pad(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))).rejects.toBeInstanceOf(m.InvalidAudioError);
  });
});

describe("guestbook access", () => {
  async function setup(guestbookInGallery = false) {
    const events = await import("@/lib/events");
    const m = await import("@/lib/messages");
    const event = events.createEvent({ name: "Book", guestbookEnabled: true, guestbookInGallery });
    const add = (guestId: string, status: "visible" | "pending" | "hidden") =>
      m.insertMessage({ id: crypto.randomUUID(), eventId: event.id, guestId, guestName: null, text: "hi", audioExt: null, audioBytes: null, audioSeconds: null, status });
    return { event: events.getEventById(event.id)!, m, add };
  }

  it("lets a guest hear their own notes only, never hidden ones", async () => {
    const { event, m, add } = await setup();
    const mine = add("alice", "pending");
    const theirs = add("bob", "visible");
    const alice = { guestId: "alice", unlocked: [event.id] };
    expect(m.canViewMessage(event, mine, alice)).toBe(true);
    expect(m.canViewMessage(event, theirs, alice)).toBe(false);
    expect(m.canViewMessage(event, add("alice", "hidden"), alice)).toBe(false);
    // Joining is required, as for photos.
    expect(m.canViewMessage(event, mine, { guestId: "alice", unlocked: [] })).toBe(false);
    expect(m.canViewMessage(event, theirs, { admin: { all: true }, unlocked: [] })).toBe(true);
    expect(m.canViewMessage(event, theirs, { admin: { all: false, eventIds: ["other"] }, unlocked: [] })).toBe(false);
  });

  it("opens visible messages to gallery links only when the hosts share the guestbook", async () => {
    const link = (eventId: string) => ({ unlocked: [], shares: [{ shareId: "s", eventId, allowDownload: false, favoritesOnly: false }] });
    const closed = await setup(false);
    expect(closed.m.canViewMessage(closed.event, closed.add("x", "visible"), link(closed.event.id))).toBe(false);
    const shared = await setup(true);
    expect(shared.m.canViewMessage(shared.event, shared.add("x", "visible"), link(shared.event.id))).toBe(true);
    expect(shared.m.canViewMessage(shared.event, shared.add("x", "pending"), link(shared.event.id))).toBe(false);
  });

  it("stores voice notes under the event, and deleting removes the file", async () => {
    const { event, m } = await setup();
    const { storage } = await import("@/lib/storage");
    const msg = m.insertMessage({ id: crypto.randomUUID(), eventId: event.id, guestId: "a", guestName: null, text: "", audioExt: "ogg", audioBytes: 3, audioSeconds: 1, status: "visible" });
    await storage().put(m.audioKey(msg), Buffer.from("ogg"), "audio/ogg");
    expect(m.audioKey(msg)).toBe(`${event.id}/messages/${msg.id}.ogg`);
    expect(() => m.audioKey({ ...msg, audioExt: "../x" })).toThrow();
    expect(await m.deleteMessages([msg.id], event.id, "someone-else")).toBe(0);
    expect(await m.deleteMessages([msg.id], event.id, "a")).toBe(1);
    expect(await storage().read(m.audioKey(msg))).toBeNull();
  });
});
