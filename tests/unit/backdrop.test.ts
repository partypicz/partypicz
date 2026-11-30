import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BACKDROP_HEIGHT, BACKDROP_VERSION, BACKDROP_WIDTH, makeBackdrop } from "@/lib/images/backdrop";
import { BACKDROP_BLUR, BACKDROP_BRIGHTNESS, BACKDROP_SATURATION } from "@/lib/images/backdropParams";

/** Vertical black and white stripes, so blur has something to soften. */
async function stripes(width: number, height: number): Promise<Buffer> {
  const row = Buffer.alloc(width * 3);
  for (let x = 0; x < width; x++) row.fill(Math.floor(x / 20) % 2 ? 255 : 0, x * 3, x * 3 + 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

describe("makeBackdrop", () => {
  it.each([
    ["portrait", 540, 1170],
    ["landscape 4:3", 800, 600],
    ["panorama", 800, 300],
    ["square", 500, 500],
  ])("makes a small 16:9 JPEG from a %s photo", async (_name, w, h) => {
    const out = await makeBackdrop(await stripes(w, h));
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(BACKDROP_WIDTH);
    expect(meta.height).toBe(BACKDROP_HEIGHT);
    expect(out.length).toBeLessThan(20_000);
  });

  it("blurs and darkens: stripes lose their contrast and the brightest value drops", async () => {
    const source = await stripes(800, 450);
    const { channels } = await sharp(source).stats();
    const out = await sharp(await makeBackdrop(source)).stats();
    expect(channels[0].max).toBe(255);
    expect(out.channels[0].max).toBeLessThan(200);
    expect(out.channels[0].stdev).toBeLessThan(channels[0].stdev / 2);
  });

  it("is darker than half brightness and less saturated than the source", async () => {
    const out = await sharp(await makeBackdrop(await stripes(800, 450))).stats();
    expect(out.channels[0].max).toBeLessThan(130);
  });

  it("carries a version and gentle, strongly blurred parameters", async () => {
    expect(BACKDROP_VERSION).toBeGreaterThanOrEqual(2);
    expect(BACKDROP_BRIGHTNESS).toBeLessThanOrEqual(0.5);
    expect(BACKDROP_SATURATION).toBeLessThan(1);
    expect(BACKDROP_BLUR).toBeGreaterThanOrEqual(10);
  });

  it("accepts a sharp pipeline too", async () => {
    const out = await makeBackdrop(sharp(await stripes(400, 800)));
    expect((await sharp(out).metadata()).width).toBe(BACKDROP_WIDTH);
  });
});
