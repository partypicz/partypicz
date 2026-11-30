#!/usr/bin/env node
// Rotation check: does the slideshow wall show every visible photo, not only the newest ones?
//
// Uploads COUNT numbered test photos through the real guest API to a NEW event on a running server,
// sets the slideshow layout at the minimum interval, opens the TV wall link in a browser and records
// which photo ids appear, in order, until all have been seen or the time runs out.
//
// Usage (against a throwaway server, never your real data):
//   BASE_URL=http://127.0.0.1:3100 ADMIN_PASSWORD=... node scripts/rotation-check.mjs
// Optional: COUNT (default 50), SLIDE_SECONDS (default 3), BROWSER_CHANNEL (default "chrome"; empty for bundled Chromium).
// The server needs RATE_LIMIT_UPLOADS_PER_MINUTE high enough for COUNT uploads, and REQUIRE_GUEST_NAME unset.
import { chromium, request } from "@playwright/test";
import sharp from "sharp";

const BASE_URL = (process.env.BASE_URL ?? "http://127.0.0.1:3100").replace(/\/$/, "");
const PASSWORD = process.env.ADMIN_PASSWORD;
const COUNT = Number(process.env.COUNT ?? 50);
const SLIDE_SECONDS = Number(process.env.SLIDE_SECONDS ?? 3);
const CHANNEL = process.env.BROWSER_CHANNEL ?? "chrome";
if (!PASSWORD) throw new Error("Set ADMIN_PASSWORD");

const api = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Origin: BASE_URL } });
const must = async (res, what) => {
  if (!res.ok()) throw new Error(`${what} failed: ${res.status()} ${await res.text()}`);
  return res.json().catch(() => ({}));
};

await must(await api.post("/api/admin/login", { data: { username: "admin", password: PASSWORD } }), "login");
const { event } = await must(await api.post("/api/admin/events", { data: { name: `Rotation ${Date.now()}` } }), "create event");
await must(await api.patch(`/api/admin/events/${event.id}`, { data: { wallStyle: { layout: "slideshow", slideSeconds: SLIDE_SECONDS, showQr: false, qrCard: false } } }), "wall style");
const { wallKey } = await must(await api.post(`/api/admin/events/${event.id}/wall-link`), "wall link");

const guest = await request.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { Origin: BASE_URL } });
await guest.post(`/api/e/${event.slug}/join`);
const uploaded = []; // oldest first
for (let i = 1; i <= COUNT; i++) {
  const hue = Math.round((i * 360) / COUNT);
  const svg = Buffer.from(`<svg width="800" height="450" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="hsl(${hue},70%,45%)"/><text x="400" y="290" font-size="240" font-family="sans-serif" fill="white" text-anchor="middle">${i}</text></svg>`);
  const buffer = await sharp(svg).jpeg().toBuffer();
  const res = await guest.post(`/api/e/${event.slug}/photos`, { multipart: { photo: { name: `p${i}.jpg`, mimeType: "image/jpeg", buffer } } });
  const body = await must(res, `upload ${i}`);
  uploaded.push(body.photo.id);
}
console.log(`uploaded ${uploaded.length} photos (event ${event.id})`);

const browser = await chromium.launch({ channel: CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${BASE_URL}/wall/${wallKey}`);

const wanted = new Set(uploaded);
const seen = new Map(); // id -> seconds since start
const order = [];
const start = Date.now();
const deadline = start + (COUNT * SLIDE_SECONDS + 90) * 1000;
while (seen.size < wanted.size && Date.now() < deadline) {
  const ids = await page.$$eval('[data-layer="photo"]', (els) => els.map((e) => e.getAttribute("data-photo-id")));
  for (const id of ids) {
    if (id && !seen.has(id)) {
      seen.set(id, (Date.now() - start) / 1000);
      order.push(id);
    }
  }
  await page.waitForTimeout(250);
}
const elapsed = (Date.now() - start) / 1000;
await browser.close();

const label = (id) => uploaded.indexOf(id) + 1; // 1 = oldest upload, COUNT = newest
const missing = uploaded.filter((id) => !seen.has(id)).map(label);
console.log(`SEEN ${[...seen.keys()].filter((id) => wanted.has(id)).length}/${COUNT} photos in ${elapsed.toFixed(1)} s (interval ${SLIDE_SECONDS} s)`);
console.log(`order shown (upload number, ${COUNT} = newest): ${order.map(label).join(" ")}`);
if (missing.length) console.log(`MISSING upload numbers: ${missing.join(" ")}`);
process.exit(missing.length ? 1 : 0);
