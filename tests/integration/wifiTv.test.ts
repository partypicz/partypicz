import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>>;
beforeEach(async () => (env = await freshEnv({ PUBLIC_URL: "http://wall.test" })));
afterEach(() => {
  vi.doUnmock("@/lib/auth/viewer");
  vi.doUnmock("@/lib/auth/admin");
  env.cleanup();
});

const wallCtx = (key: string) => ({ params: Promise.resolve({ key }) }) as never;
const tvCtx = (code: string) => ({ params: Promise.resolve({ code }) }) as never;
const get = (url: string) => new Request(`http://localhost${url}`);

const PASSWORD = "example-pass";
const wifiStyle = { wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: PASSWORD, wifiSecurity: "WPA", wifiHidden: false };

async function setup(wallStyle: object = wifiStyle) {
  const events = await import("@/lib/events");
  const wallLink = await import("@/lib/wallLink");
  const a = events.createEvent({ name: "Party A", wallStyle: JSON.stringify(wallStyle) });
  const b = events.createEvent({ name: "Party B" });
  return { events, wallLink, a, b };
}

describe("migration", () => {
  it("adds a unique tv_code column", async () => {
    const { events, wallLink, a, b } = await setup();
    wallLink.newWallKey(a.id);
    wallLink.newWallKey(b.id);
    const code = wallLink.newTvCode(a.id)!;
    expect(events.getEventById(a.id)?.tvCode).toBe(code);
    expect(events.getEventById(b.id)?.tvCode).toBeNull();
    // The column is unique: a second event cannot take the same code.
    const { getDb } = await import("@/lib/db/client");
    const { events: table } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    expect(() => getDb().update(table).set({ tvCode: code }).where(eq(table.id, b.id)).run()).toThrow();
  });
});

describe("Wi-Fi QR on the TV wall", () => {
  it("never puts the password in the wall JSON, but the network name stays", async () => {
    const { wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const route = await import("@/app/api/wall/[key]/route");
    const res = await route.GET(get(`/api/wall/${key}`), wallCtx(key));
    const text = await res.text();
    expect(text).not.toContain(PASSWORD);
    const body = JSON.parse(text) as { event: { wallStyle: Record<string, unknown>; qrVersion: string } };
    expect(body.event.wallStyle).toMatchObject({ wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: "" });
    expect(body.event.qrVersion).not.toContain(PASSWORD);
    expect(Object.keys(body.event).sort()).toEqual(["name", "qrVersion", "wallStyle"]);
  });

  it("the TV wall page gets the style without the password too", async () => {
    const { wallLink, a } = await setup();
    wallLink.newWallKey(a.id);
    const { readWallStyle, tvWallStyle } = await import("@/lib/wall");
    const { events } = await setup();
    expect(JSON.stringify(tvWallStyle(readWallStyle(events.getEventById(a.id)!.wallStyle)))).not.toContain(PASSWORD);
  });

  it("serves the Wi-Fi code as SVG only with a valid key and the code switched on", async () => {
    const { events, wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const route = await import("@/app/api/wall/[key]/qr/route");
    const wifi = await route.GET(get(`/api/wall/${key}/qr?format=svg&kind=wifi`), wallCtx(key));
    expect(wifi.status).toBe(200);
    expect(wifi.headers.get("Content-Type")).toBe("image/svg+xml");
    const svg = await wifi.text();
    expect(svg).toContain("<svg");
    expect(svg).not.toContain(PASSWORD);
    // The guest code is still the default and differs from the Wi-Fi one.
    const guest = await (await route.GET(get(`/api/wall/${key}/qr?format=svg`), wallCtx(key))).text();
    expect(guest).not.toBe(svg);
    // A wrong key is 404 for the Wi-Fi code too.
    expect((await route.GET(get("/x?kind=wifi"), wallCtx("nope"))).status).toBe(404);
    // Off, or on without a network name: 404.
    events.updateEvent(a.id, { wallStyle: JSON.stringify({ ...wifiStyle, wifiQr: false }) });
    expect((await route.GET(get("/x?kind=wifi"), wallCtx(key))).status).toBe(404);
    events.updateEvent(a.id, { wallStyle: JSON.stringify({ ...wifiStyle, wifiSsid: "" }) });
    expect((await route.GET(get("/x?kind=wifi"), wallCtx(key))).status).toBe(404);
  });

  it("changes the version when the Wi-Fi settings change, and not when they are off", async () => {
    const { events, a } = await setup();
    const version = () => events.qrVersion(events.getEventById(a.id)!);
    const v1 = version();
    events.updateEvent(a.id, { wallStyle: JSON.stringify({ ...wifiStyle, wifiPassword: "another-pass" }) });
    const v2 = version();
    expect(v2).not.toBe(v1);
    events.updateEvent(a.id, { wallStyle: JSON.stringify({ ...wifiStyle, wifiQr: false, wifiPassword: "x" }) });
    const off1 = version();
    events.updateEvent(a.id, { wallStyle: JSON.stringify({ ...wifiStyle, wifiQr: false, wifiPassword: "y" }) });
    expect(version()).toBe(off1);
  });
});

describe("short TV code", () => {
  it("is six characters from an alphabet without look-alikes", async () => {
    const { wallLink } = await setup();
    for (let i = 0; i < 200; i++) expect(wallLink.generateTvCode()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
    expect(wallLink.TV_CODE_ALPHABET).not.toMatch(/[01OIL]/);
    expect(wallLink.normalizeTvCode(" k7m2qd ")).toBe("K7M2QD");
    expect(wallLink.normalizeTvCode("K7M2Q")).toBeNull();
    expect(wallLink.normalizeTvCode("K7M2Q0")).toBeNull();
    expect(wallLink.normalizeTvCode(undefined)).toBeNull();
  });

  it("is not created without a wall link", async () => {
    const { wallLink, a } = await setup();
    expect(wallLink.newTvCode(a.id)).toBeNull();
  });

  it("redirects to the current wall key, case-insensitively", async () => {
    const { wallLink, a } = await setup();
    const key = wallLink.newWallKey(a.id);
    const code = wallLink.newTvCode(a.id)!;
    const route = await import("@/app/tv/[code]/route");
    for (const c of [code, code.toLowerCase()]) {
      const res = await route.GET(get(`/tv/${c}`), tvCtx(c));
      expect(res.status).toBe(307);
      expect(res.headers.get("Location")).toBe(`/wall/${key}`);
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });

  it("follows a rotated wall key", async () => {
    const { wallLink, a } = await setup();
    wallLink.newWallKey(a.id);
    const code = wallLink.newTvCode(a.id)!;
    const fresh = wallLink.newWallKey(a.id);
    const route = await import("@/app/tv/[code]/route");
    expect((await route.GET(get("/x"), tvCtx(code))).headers.get("Location")).toBe(`/wall/${fresh}`);
  });

  it("is a plain 404 for an unknown code, a malformed one, a removed code and a switched-off link", async () => {
    const { wallLink, a } = await setup();
    wallLink.newWallKey(a.id);
    const code = wallLink.newTvCode(a.id)!;
    const route = await import("@/app/tv/[code]/route");
    for (const c of ["AAAAAA", "short", "K7M2Q0", ""]) expect((await route.GET(get("/x"), tvCtx(c))).status, c).toBe(404);
    wallLink.clearTvCode(a.id);
    expect((await route.GET(get("/x"), tvCtx(code))).status).toBe(404);
    // Turning the link off takes the code with it, and a later link does not revive it.
    const again = wallLink.newTvCode(a.id)!;
    wallLink.disableWallKey(a.id);
    expect((await route.GET(get("/x"), tvCtx(again))).status).toBe(404);
    wallLink.newWallKey(a.id);
    expect((await route.GET(get("/x"), tvCtx(again))).status).toBe(404);
  });

  it("a duplicated event gets no code", async () => {
    const { events, wallLink, a } = await setup();
    wallLink.newWallKey(a.id);
    wallLink.newTvCode(a.id);
    const copy = await events.duplicateEvent(events.getEventById(a.id)!, "Copy");
    expect(copy.tvCode).toBeNull();
  });

  it("slows down guessing: lookups are rate limited per address", async () => {
    await setup();
    // The limiter lives on globalThis, so earlier tests of this file have used some of the budget.
    (await import("@/lib/security/limiters")).limiters.tvCode.reset("direct");
    const route = await import("@/app/tv/[code]/route");
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await route.GET(get("/x"), tvCtx("AAAAAA"))).status);
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true);
    expect(statuses.slice(20).every((s) => s === 429)).toBe(true);
  });
});
