/**
 * A random UUID v4 that also works over plain HTTP.
 *
 * `crypto.randomUUID` exists only in secure contexts (HTTPS or localhost). A
 * phone opening the app at http://<LAN address> does not have it, so calling it
 * throws. `crypto.getRandomValues` is available everywhere, so build the UUID
 * from that when needed.
 */
export function clientId(): string {
  const c = globalThis.crypto;
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0"));
  return `${h.slice(0, 4).join("")}-${h.slice(4, 6).join("")}-${h.slice(6, 8).join("")}-${h.slice(8, 10).join("")}-${h.slice(10).join("")}`;
}
