import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { backoffDelay, isChunkLoadError, MAX_BACKOFF_MS, mayReload, RELOAD_MIN_GAP_MS } from "@/lib/wall";

vi.mock("@/components/I18nProvider", () => ({ useT: () => (key: string) => key }));

const { SingleSlide, SlideLayer, TileWall, WallModeProvider } = await import("@/components/admin/LiveWall");

const base = { width: 1080, height: 1920, guestName: "Ann", status: "visible" as const, mine: false, challengeId: null, createdAt: 1 };
const photo = { ...base, id: "p-photo" };
const video = { ...base, id: "p-video", video: { durationMs: 5000 } };
const caption = () => "";

const tvWall = (child: ReturnType<typeof createElement>) => createElement(WallModeProvider, { value: { wallKey: "secretkey" } }, child);

describe("TV wall makes no sound", () => {
  it("renders no audio or video element in any layout, even for a video item", () => {
    const pages = [
      tvWall(createElement(SingleSlide, { slide: { kind: "photo", photo: video }, caption })),
      tvWall(createElement(SingleSlide, { slide: { kind: "photo", photo }, caption })),
      tvWall(createElement(SingleSlide, { slide: { kind: "message", message: { id: "m", guestName: "A", text: "hi", audio: "/api/messages/m/audio", audioSeconds: 3, status: "visible", mine: false, createdAt: 1 } }, caption })),
      tvWall(createElement(SlideLayer, { slide: { kind: "photo", photo: video }, caption, fade: false })),
      tvWall(createElement(SlideLayer, { slide: { kind: "photo", photo }, caption, fade: true })),
      tvWall(createElement(TileWall, { layout: "grid", photos: [photo, video], caption })),
      tvWall(createElement(TileWall, { layout: "mosaic", photos: [video, photo], caption })),
    ];
    for (const page of pages) {
      const html = renderToStaticMarkup(page);
      expect(html).not.toMatch(/<(audio|video|source|track|embed|object|iframe)\b/i);
    }
  });

  it("shows a video as its poster, loaded with the wall key and never as the video file", () => {
    const html = renderToStaticMarkup(tvWall(createElement(SingleSlide, { slide: { kind: "photo", photo: video }, caption })));
    expect(html).toContain("/api/media/p-video?v=display&amp;wall=secretkey");
    expect(html).not.toContain("v=play");
  });

  it("keeps the admin wall as it was: a muted video there, no key in its URLs", () => {
    const html = renderToStaticMarkup(createElement(SingleSlide, { slide: { kind: "photo", photo: video }, caption }));
    expect(html).toMatch(/<video\b[^>]*\bmuted\b/);
    expect(html).not.toContain("wall=");
  });

  it("has no audio element or video-based wake trick anywhere in the wall's source", () => {
    const root = path.resolve(__dirname, "../../src");
    const wall = fs.readFileSync(path.join(root, "components/admin/LiveWall.tsx"), "utf8");
    const page = fs.readFileSync(path.join(root, "app/wall/[key]/page.tsx"), "utf8");
    expect(wall).not.toMatch(/<audio|new Audio|createElement\(["'](audio|video)|nosleep/i);
    expect(page).not.toMatch(/<audio|<video|new Audio/i);
    // The one <video> in the wall is the admin wall's, and is skipped when a wall key is set.
    expect(wall.match(/<video\b/g)).toHaveLength(1);
    expect(wall).toContain("photo.video && wallKey === undefined");
  });
});

describe("recovery helpers", () => {
  it("backs off with each failure, never beyond the cap, and returns to normal after a success", () => {
    expect(backoffDelay(5000, 0)).toBe(5000);
    expect(backoffDelay(5000, 1)).toBe(10_000);
    expect(backoffDelay(5000, 2)).toBe(20_000);
    expect(backoffDelay(5000, 3)).toBe(MAX_BACKOFF_MS);
    expect(backoffDelay(5000, 50)).toBe(MAX_BACKOFF_MS);
    expect(backoffDelay(20_000, 1)).toBe(MAX_BACKOFF_MS);
    // A base above the cap is not shortened.
    expect(backoffDelay(60_000, 1)).toBe(60_000);
  });

  it("reloads after a chunk error at most once a minute", () => {
    expect(mayReload(null, 1000)).toBe(true);
    expect(mayReload(1000, 1000 + RELOAD_MIN_GAP_MS - 1)).toBe(false);
    expect(mayReload(1000, 1000 + RELOAD_MIN_GAP_MS)).toBe(true);
    // A clock that went backwards must not block recovery for ever.
    expect(mayReload(5000, 1000)).toBe(true);
  });

  it("recognises the chunk-loading failures of the main browsers, and not other errors", () => {
    expect(isChunkLoadError("ChunkLoadError: Loading chunk 123 failed.")).toBe(true);
    expect(isChunkLoadError("Loading chunk app/page-abc failed.")).toBe(true);
    expect(isChunkLoadError("Failed to fetch dynamically imported module: http://x/_next/static/chunks/a.js")).toBe(true);
    expect(isChunkLoadError("error loading dynamically imported module")).toBe(true);
    expect(isChunkLoadError("Importing a module script failed.")).toBe(true);
    expect(isChunkLoadError("TypeError: x is undefined")).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
  });
});
