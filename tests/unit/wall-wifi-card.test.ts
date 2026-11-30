import { describe, expect, it } from "vitest";
import { cardContent, DEFAULT_WALL, parseWallStyle, periodicCardEnabled, tvWallStyle, wifiInCard, wifiInCorner, type WallStyle } from "@/lib/wall";

const wifi = (over: Partial<WallStyle> = {}): WallStyle => ({ ...DEFAULT_WALL, layout: "slideshow", wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: "example-pass", wifiQrMode: "card", ...over });

describe("wifiQrMode", () => {
  it("defaults to the corner and validates the value", () => {
    expect(DEFAULT_WALL.wifiQrMode).toBe("corner");
    expect(parseWallStyle({}).wifiQrMode).toBe("corner");
    expect(parseWallStyle({ wifiQrMode: "card" }).wifiQrMode).toBe("card");
    expect(parseWallStyle({ wifiQrMode: "corner" }).wifiQrMode).toBe("corner");
    expect(parseWallStyle({ wifiQrMode: "middle" }).wifiQrMode).toBe("corner");
    expect(parseWallStyle({ wifiQrMode: 3 }).wifiQrMode).toBe("corner");
  });

  it("still blanks the password for the TV", () => {
    const tv = tvWallStyle(wifi());
    expect(tv.wifiPassword).toBe("");
    expect(tv.wifiQrMode).toBe("card");
  });
});

describe("Wi-Fi QR placement and card content", () => {
  it("corner mode keeps the corner QR and the guest card as before", () => {
    const s = wifi({ wifiQrMode: "corner", qrCard: true });
    expect(wifiInCorner(s)).toBe(true);
    expect(wifiInCard(s)).toBe(false);
    expect(cardContent(s, 1)).toBe("guest");
    expect(cardContent(s, 2)).toBe("guest");
  });

  it("card mode alternates guest first, then Wi-Fi", () => {
    const s = wifi({ qrCard: true });
    expect(wifiInCorner(s)).toBe(false);
    expect(periodicCardEnabled(s)).toBe(true);
    expect([1, 2, 3, 4].map((n) => cardContent(s, n))).toEqual(["guest", "wifi", "guest", "wifi"]);
  });

  it("card mode with the guest card off runs the card with the Wi-Fi QR only", () => {
    const s = wifi({ qrCard: false });
    expect(periodicCardEnabled(s)).toBe(true);
    expect([1, 2, 3].map((n) => cardContent(s, n))).toEqual(["wifi", "wifi", "wifi"]);
  });

  it("falls back to the corner when the always-on guest QR is on", () => {
    const s = wifi({ qrCard: true, showQr: true });
    expect(wifiInCard(s)).toBe(false);
    expect(wifiInCorner(s)).toBe(true);
    expect(periodicCardEnabled(s)).toBe(false);
  });

  it("falls back to the corner on layouts that show several photos", () => {
    for (const layout of ["mosaic", "grid"] as const) {
      const s = wifi({ layout, qrCard: true });
      expect(wifiInCorner(s)).toBe(true);
      expect(periodicCardEnabled(s)).toBe(false);
    }
  });

  it("shows nothing when the Wi-Fi QR is off or has no network name", () => {
    expect(wifiInCorner(wifi({ wifiQr: false }))).toBe(false);
    expect(wifiInCard(wifi({ wifiSsid: "" }))).toBe(false);
    expect(periodicCardEnabled(wifi({ wifiQr: false, qrCard: false }))).toBe(false);
  });
});
