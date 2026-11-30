import { describe, expect, it } from "vitest";
import { clampBytes, escapeWifiField, MAX_WIFI_PASSWORD_BYTES, MAX_WIFI_SSID_BYTES, wifiPayload } from "@/lib/wifi";
import { DEFAULT_WALL, parseWallStyle, readWallStyle, tvWallStyle, wifiQrActive } from "@/lib/wall";

const base = { wifiSsid: "PartyWiFi", wifiPassword: "example-pass", wifiSecurity: "WPA", wifiHidden: false } as const;

describe("Wi-Fi payload", () => {
  it("builds the standard WIFI: string", () => {
    expect(wifiPayload(base)).toBe("WIFI:T:WPA;S:PartyWiFi;P:example-pass;;");
    expect(wifiPayload({ ...base, wifiSecurity: "WEP" })).toBe("WIFI:T:WEP;S:PartyWiFi;P:example-pass;;");
  });

  it("adds H:true for a hidden network", () => {
    expect(wifiPayload({ ...base, wifiHidden: true })).toBe("WIFI:T:WPA;S:PartyWiFi;P:example-pass;H:true;;");
  });

  it("leaves the password out of an open network, even if one is stored", () => {
    expect(wifiPayload({ ...base, wifiSecurity: "nopass" })).toBe("WIFI:T:nopass;S:PartyWiFi;;");
    expect(wifiPayload({ ...base, wifiSecurity: "nopass", wifiHidden: true })).toBe("WIFI:T:nopass;S:PartyWiFi;H:true;;");
  });

  it("escapes backslash, semicolon, comma, colon and double quote", () => {
    expect(escapeWifiField('a\\b;c,d:e"f')).toBe('a\\\\b\\;c\\,d\\:e\\"f');
    expect(wifiPayload({ ...base, wifiSsid: "My;Net:1", wifiPassword: 'p"w,\\' })).toBe('WIFI:T:WPA;S:My\\;Net\\:1;P:p\\"w\\,\\\\;;');
    expect(escapeWifiField("plain text")).toBe("plain text");
  });
});

describe("byte limits", () => {
  it("counts bytes, not characters, and never cuts a character in two", () => {
    expect(clampBytes("abc", 2)).toBe("ab");
    expect(clampBytes("ééé", 5)).toBe("éé");
    expect(clampBytes("😀😀", 5)).toBe("😀");
    expect(clampBytes("short", 32)).toBe("short");
  });
});

describe("Wi-Fi in the wall style", () => {
  it("is off by default with a WPA network and nothing stored", () => {
    expect(DEFAULT_WALL).toMatchObject({ wifiQr: false, wifiSsid: "", wifiPassword: "", wifiSecurity: "WPA", wifiHidden: false });
    expect(parseWallStyle({})).toMatchObject({ wifiQr: false, wifiSsid: "", wifiPassword: "", wifiSecurity: "WPA", wifiHidden: false });
    expect(readWallStyle(null).wifiQr).toBe(false);
  });

  it("keeps valid values and replaces invalid ones with the defaults", () => {
    const style = parseWallStyle({ wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: "example-pass", wifiSecurity: "WEP", wifiHidden: true });
    expect(style).toMatchObject({ wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: "example-pass", wifiSecurity: "WEP", wifiHidden: true });
    const bad = parseWallStyle({ wifiQr: "yes", wifiSsid: 5, wifiPassword: null, wifiSecurity: "WPA3", wifiHidden: 1 });
    expect(bad).toMatchObject({ wifiQr: false, wifiSsid: "", wifiPassword: "", wifiSecurity: "WPA", wifiHidden: false });
    expect(parseWallStyle({ wifiSecurity: "nopass" }).wifiSecurity).toBe("nopass");
  });

  it("limits the network name to 32 bytes and the password to 63", () => {
    const style = parseWallStyle({ wifiSsid: "s".repeat(50), wifiPassword: "p".repeat(100) });
    expect(style.wifiSsid).toHaveLength(MAX_WIFI_SSID_BYTES);
    expect(style.wifiPassword).toHaveLength(MAX_WIFI_PASSWORD_BYTES);
    expect(new TextEncoder().encode(parseWallStyle({ wifiSsid: "é".repeat(30) }).wifiSsid).length).toBeLessThanOrEqual(32);
  });

  it("shows the code only when it is on and has a network name", () => {
    expect(wifiQrActive({ wifiQr: true, wifiSsid: "PartyWiFi" })).toBe(true);
    expect(wifiQrActive({ wifiQr: true, wifiSsid: "" })).toBe(false);
    expect(wifiQrActive({ wifiQr: false, wifiSsid: "PartyWiFi" })).toBe(false);
  });

  it("the TV copy of the style has no password", () => {
    const style = parseWallStyle({ wifiQr: true, wifiSsid: "PartyWiFi", wifiPassword: "example-pass" });
    const tv = tvWallStyle(style);
    expect(tv.wifiPassword).toBe("");
    expect(JSON.stringify(tv)).not.toContain("example-pass");
    expect(tv.wifiSsid).toBe("PartyWiFi");
    // The original is untouched.
    expect(style.wifiPassword).toBe("example-pass");
  });
});
