/** Join-the-Wi-Fi QR codes: the `WIFI:` payload phones understand. Pure functions, usable in the browser and on the server. */

export const WIFI_SECURITIES = ["WPA", "WEP", "nopass"] as const;
export type WifiSecurity = (typeof WIFI_SECURITIES)[number];

/** An SSID is at most 32 bytes, a WPA passphrase at most 63 characters. */
export const MAX_WIFI_SSID_BYTES = 32;
export const MAX_WIFI_PASSWORD_BYTES = 63;

export interface WifiSettings {
  wifiSsid: string;
  wifiPassword: string;
  wifiSecurity: WifiSecurity;
  wifiHidden: boolean;
}

const utf8 = new TextEncoder();

export function byteLength(value: string): number {
  return utf8.encode(value).length;
}

/** Cuts `value` to at most `max` bytes of UTF-8, never in the middle of a character. */
export function clampBytes(value: string, max: number): string {
  let out = "";
  let used = 0;
  for (const char of value) {
    const size = byteLength(char);
    if (used + size > max) break;
    out += char;
    used += size;
  }
  return out;
}

/** The characters that have a meaning in the payload are written after a backslash: `\ ; , : "`. */
export function escapeWifiField(value: string): string {
  return value.replace(/[\\;,:"]/g, "\\$&");
}

/**
 * `WIFI:T:<security>;S:<ssid>;P:<password>;H:true;;`. An open network has no `P`;
 * `H` only appears for a hidden network.
 */
export function wifiPayload({ wifiSsid, wifiPassword, wifiSecurity, wifiHidden }: WifiSettings): string {
  const parts = [`T:${wifiSecurity}`, `S:${escapeWifiField(wifiSsid)}`];
  if (wifiSecurity !== "nopass") parts.push(`P:${escapeWifiField(wifiPassword)}`);
  if (wifiHidden) parts.push("H:true");
  return `WIFI:${parts.join(";")};;`;
}
