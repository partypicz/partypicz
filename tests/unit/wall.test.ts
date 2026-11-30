import { describe, expect, it } from "vitest";
import { DEFAULT_WALL, parseWallStyle, qrCardVisible, readWallStyle } from "@/lib/wall";

describe("wall style", () => {
  it("falls back to the defaults for anything unknown", () => {
    expect(parseWallStyle(null)).toEqual(DEFAULT_WALL);
    expect(parseWallStyle({ layout: "carousel", showQr: "yes" })).toEqual(DEFAULT_WALL);
    expect(readWallStyle("{broken")).toEqual(DEFAULT_WALL);
  });

  it("keeps valid choices and clamps the pace", () => {
    expect(parseWallStyle({ layout: "mosaic", showQr: true, slideSeconds: 1 })).toMatchObject({ layout: "mosaic", showQr: true, slideSeconds: 3 });
    expect(parseWallStyle({ slideSeconds: 999 }).slideSeconds).toBe(120);
    expect(parseWallStyle({ slideSeconds: 120 }).slideSeconds).toBe(120);
    expect(parseWallStyle({ slideSeconds: 45 }).slideSeconds).toBe(45);
    expect(parseWallStyle({ slideSeconds: 7.6 }).slideSeconds).toBe(8);
  });

  it("defaults to 5 seconds and accepts the slideshow layout", () => {
    expect(DEFAULT_WALL.slideSeconds).toBe(5);
    expect(parseWallStyle({}).slideSeconds).toBe(5);
    expect(parseWallStyle({ layout: "slideshow" }).layout).toBe("slideshow");
    expect(readWallStyle('{"layout":"slideshow","slideSeconds":15}')).toMatchObject({ layout: "slideshow", slideSeconds: 15 });
    expect(parseWallStyle({ layout: "slideshows" }).layout).toBe("slideshow");
    expect(DEFAULT_WALL.layout).toBe("slideshow");
  });

  it("has the periodic QR card on by default, every 4 photos, with the party text", () => {
    const text = "Please scan to send\nParty Pictures!";
    expect(DEFAULT_WALL).toMatchObject({ qrCard: true, qrCardEvery: 4, qrCardText: text, showQr: false, showMessages: true });
    expect(parseWallStyle({})).toMatchObject({ qrCard: true, qrCardEvery: 4, qrCardText: text });
    expect(parseWallStyle({ qrCard: false, qrCardText: "" })).toMatchObject({ qrCard: false, qrCardText: "" });
  });

  it("hides the guest address by default and lets the hosts show it", () => {
    expect(DEFAULT_WALL.showAddress).toBe(false);
    expect(parseWallStyle({}).showAddress).toBe(false);
    expect(parseWallStyle({ showAddress: true }).showAddress).toBe(true);
    expect(parseWallStyle({ showAddress: false }).showAddress).toBe(false);
    expect(parseWallStyle({ showAddress: "no" }).showAddress).toBe(false);
    expect(readWallStyle('{"showAddress":false}').showAddress).toBe(false);
  });

  it("keeps line breaks in the QR card text, within the length limit", () => {
    expect(parseWallStyle({ qrCardText: "Hello\nWi-Fi: party" }).qrCardText).toBe("Hello\nWi-Fi: party");
    expect(parseWallStyle({ qrCardText: "x\n".repeat(200) }).qrCardText.length).toBeLessThanOrEqual(120);
  });

  it("clamps and cleans the QR card fields", () => {
    expect(parseWallStyle({ qrCard: true, qrCardEvery: 2 })).toMatchObject({ qrCard: true, qrCardEvery: 2 });
    expect(parseWallStyle({ qrCardEvery: 0 }).qrCardEvery).toBe(1);
    expect(parseWallStyle({ qrCardEvery: -5 }).qrCardEvery).toBe(1);
    expect(parseWallStyle({ qrCardEvery: 500 }).qrCardEvery).toBe(50);
    expect(parseWallStyle({ qrCardEvery: 2.6 }).qrCardEvery).toBe(3);
    expect(parseWallStyle({ qrCardEvery: "3" }).qrCardEvery).toBe(4);
    expect(parseWallStyle({ qrCardEvery: Number.NaN }).qrCardEvery).toBe(4);
    expect(parseWallStyle({ qrCard: "yes" }).qrCard).toBe(true);
    expect(parseWallStyle({ qrCard: "no" }).qrCard).toBe(true);
    expect(parseWallStyle({ qrCardText: "  Scan me!  " }).qrCardText).toBe("Scan me!");
    expect(parseWallStyle({ qrCardText: "x".repeat(300) }).qrCardText).toHaveLength(120);
    expect(parseWallStyle({ qrCardText: 42 }).qrCardText).toBe(DEFAULT_WALL.qrCardText);
    expect(parseWallStyle({ qrCardText: "<b>hi</b>" }).qrCardText).toBe("<b>hi</b>");
  });

  it("leaves showQr alone", () => {
    expect(parseWallStyle({ showQr: true, qrCard: true })).toMatchObject({ showQr: true, qrCard: true });
    expect(parseWallStyle({ showQr: true, qrCard: false }).qrCard).toBe(false);
  });

  it("shows the card on the photo after every group of N photos", () => {
    const shown = Array.from({ length: 9 }, (_, i) => qrCardVisible(i, 4));
    expect(shown).toEqual([false, false, false, false, true, false, false, false, true]);
    expect(Array.from({ length: 6 }, (_, i) => qrCardVisible(i, 2))).toEqual([false, false, true, false, true, false]);
    expect(Array.from({ length: 3 }, (_, i) => qrCardVisible(i, 1))).toEqual([false, true, true]);
    expect(qrCardVisible(4, 0)).toBe(false);
  });
});
