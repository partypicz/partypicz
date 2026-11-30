import { clampBytes, MAX_WIFI_PASSWORD_BYTES, MAX_WIFI_SSID_BYTES, WIFI_SECURITIES, type WifiSecurity } from "@/lib/wifi";

/** How the live wall looks. Stored as JSON on the event, read through `parseWallStyle`. */
export interface WallStyle {
  /** `single`: one print at a time. `mosaic`: the newest big, the previous ones around it. `grid`: a contact sheet of the latest. */
  layout: "single" | "mosaic" | "grid" | "slideshow";
  /** Seconds per slide (or per step), from `MIN_SLIDE_SECONDS` to `MAX_SLIDE_SECONDS`. */
  slideSeconds: number;
  showNames: boolean;
  showChallenges: boolean;
  /** The guest QR code in a corner, so the room keeps joining. */
  showQr: boolean;
  favoritesOnly: boolean;
  /** Approved guestbook text messages, between photos or along the bottom. */
  showMessages: boolean;
  /** A QR card that appears now and then (one slide in `qrCardEvery`), instead of the always-on corner. Ignored when `showQr` is on. */
  qrCard: boolean;
  /** The card appears after every this many photos, from 1 to `MAX_QR_CARD_EVERY`. */
  qrCardEvery: number;
  /** The helper text on the card; empty means the translated default. Plain text. */
  qrCardText: string;
  /** The guest address as text in the wall header (layouts other than slideshow). Upstream shows it; hosts may hide it. */
  showAddress: boolean;
  /** A second QR code, top right: scanning it joins the party Wi-Fi. Off by default; needs a network name. */
  wifiQr: boolean;
  wifiSsid: string;
  /** Kept in the local database and sent to admins only: the TV wall never receives it (see `tvWallStyle`). */
  wifiPassword: string;
  wifiSecurity: WifiSecurity;
  wifiHidden: boolean;
  /** `corner`: always on, top right. `card`: takes turns with the guest QR in the periodic card (falls back to the corner when the card cannot show). */
  wifiQrMode: "corner" | "card";
}

export const WIFI_QR_MODES = ["corner", "card"] as const;

/** Whether the wall shows the Wi-Fi QR: switched on and a network name to put in it. */
export function wifiQrActive(style: Pick<WallStyle, "wifiQr" | "wifiSsid">): boolean {
  return style.wifiQr && style.wifiSsid.length > 0;
}

type CardStyle = Pick<WallStyle, "wifiQr" | "wifiSsid" | "wifiQrMode" | "qrCard" | "showQr" | "layout">;

/** Whether the periodic card can run: the Wi-Fi QR in card mode needs it, and the card only shows on one-at-a-time layouts without the always-on guest QR. */
export function wifiInCard(style: CardStyle): boolean {
  return wifiQrActive(style) && style.wifiQrMode === "card" && !style.showQr && (style.layout === "single" || style.layout === "slideshow");
}

/** Whether the Wi-Fi QR sits in the top-right corner: corner mode, or card mode where the card cannot show. */
export function wifiInCorner(style: CardStyle): boolean {
  return wifiQrActive(style) && !wifiInCard(style);
}

/** Whether the periodic card runs at all: the guest card, or the Wi-Fi QR taking its place. */
export function periodicCardEnabled(style: CardStyle): boolean {
  const oneAtATime = style.layout === "single" || style.layout === "slideshow";
  return oneAtATime && !style.showQr && (style.qrCard || wifiInCard(style));
}

/** What the `showing`-th card (1-based) shows: guest first, then Wi-Fi, alternating; only Wi-Fi when the guest card is off, only guest when Wi-Fi is not in the card. */
export function cardContent(style: CardStyle, showing: number): "guest" | "wifi" {
  const wifi = wifiInCard(style);
  if (!wifi) return "guest";
  if (!style.qrCard) return "wifi";
  return showing % 2 === 1 ? "guest" : "wifi";
}

/** The style as the TV wall may see it: everything but the Wi-Fi password, which only goes into the QR image. */
export function tvWallStyle(style: WallStyle): WallStyle {
  return { ...style, wifiPassword: "" };
}

/** The wall's rotation covers up to this many visible photos (newest first). The list is small data: the images load one at a time. */
export const WALL_PHOTO_LIMIT = 2000;

export const MAX_QR_CARD_EVERY = 50;
export const MAX_QR_CARD_TEXT = 120;

/**
 * Whether the QR card is up during the photo slide with this 0-based position
 * among the photos shown: after every `every` photos, so on the slide following
 * each full group (positions `every`, `2 * every`, ...). Message slides are not counted.
 */
export function qrCardVisible(photoSlideIndex: number, every: number): boolean {
  return every >= 1 && photoSlideIndex > 0 && photoSlideIndex % every === 0;
}

/** The wall retries a failed poll later and later, never beyond this. */
export const MAX_BACKOFF_MS = 30_000;

/** Wait before the next poll: `baseMs` while all is well, doubling with each failure in a row, capped at `MAX_BACKOFF_MS`. */
export function backoffDelay(baseMs: number, failures: number): number {
  if (failures <= 0) return baseMs;
  return Math.min(baseMs * 2 ** Math.min(failures, 10), Math.max(MAX_BACKOFF_MS, baseMs));
}

/** A page that fails to load a script after a new build is out reloads itself, but at most this often. */
export const RELOAD_MIN_GAP_MS = 60_000;

export function mayReload(lastReloadAt: number | null, now: number): boolean {
  return lastReloadAt === null || !Number.isFinite(lastReloadAt) || now - lastReloadAt >= RELOAD_MIN_GAP_MS || now < lastReloadAt;
}

/** The messages browsers give when a script chunk of an older build no longer exists on the server. */
export function isChunkLoadError(message: unknown): boolean {
  return typeof message === "string" && /ChunkLoadError|Loading chunk \S+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed/i.test(message);
}

/** `slideshow`: full screen, no frame, crossfade, a softened backdrop behind non-widescreen photos. */
export const WALL_LAYOUTS = ["single", "mosaic", "grid", "slideshow"] as const;

export const MIN_SLIDE_SECONDS = 3;
export const MAX_SLIDE_SECONDS = 120;

/** A new event's wall: the settings tried at a real party (full-screen slideshow, no address bar, a QR card every 4 photos). */
export const DEFAULT_WALL: WallStyle = {
  layout: "slideshow",
  slideSeconds: 5,
  showNames: true,
  showChallenges: true,
  showQr: false,
  favoritesOnly: false,
  showMessages: true,
  qrCard: true,
  qrCardEvery: 4,
  qrCardText: "Please scan to send\nParty Pictures!",
  showAddress: false,
  wifiQr: false,
  wifiSsid: "",
  wifiPassword: "",
  wifiSecurity: "WPA",
  wifiHidden: false,
  wifiQrMode: "card",
};

/** Never throws: unknown or missing values fall back to the defaults. */
export function parseWallStyle(value: unknown): WallStyle {
  const v = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
  const bool = (key: keyof WallStyle) => (typeof v[key] === "boolean" ? (v[key] as boolean) : (DEFAULT_WALL[key] as boolean));
  const seconds = typeof v.slideSeconds === "number" && Number.isFinite(v.slideSeconds) ? Math.round(v.slideSeconds) : DEFAULT_WALL.slideSeconds;
  const every = typeof v.qrCardEvery === "number" && Number.isFinite(v.qrCardEvery) ? Math.round(v.qrCardEvery) : DEFAULT_WALL.qrCardEvery;
  const text = typeof v.qrCardText === "string" ? v.qrCardText.trim().slice(0, MAX_QR_CARD_TEXT).trim() : DEFAULT_WALL.qrCardText;
  return {
    layout: (WALL_LAYOUTS as readonly unknown[]).includes(v.layout) ? (v.layout as WallStyle["layout"]) : DEFAULT_WALL.layout,
    slideSeconds: Math.min(Math.max(seconds, MIN_SLIDE_SECONDS), MAX_SLIDE_SECONDS),
    showNames: bool("showNames"),
    showChallenges: bool("showChallenges"),
    showQr: bool("showQr"),
    favoritesOnly: bool("favoritesOnly"),
    showMessages: bool("showMessages"),
    qrCard: bool("qrCard"),
    qrCardEvery: Math.min(Math.max(every, 1), MAX_QR_CARD_EVERY),
    qrCardText: text,
    showAddress: bool("showAddress"),
    wifiQr: bool("wifiQr"),
    wifiSsid: typeof v.wifiSsid === "string" ? clampBytes(v.wifiSsid, MAX_WIFI_SSID_BYTES) : DEFAULT_WALL.wifiSsid,
    wifiPassword: typeof v.wifiPassword === "string" ? clampBytes(v.wifiPassword, MAX_WIFI_PASSWORD_BYTES) : DEFAULT_WALL.wifiPassword,
    wifiSecurity: (WIFI_SECURITIES as readonly unknown[]).includes(v.wifiSecurity) ? (v.wifiSecurity as WifiSecurity) : DEFAULT_WALL.wifiSecurity,
    wifiHidden: bool("wifiHidden"),
    wifiQrMode: (WIFI_QR_MODES as readonly unknown[]).includes(v.wifiQrMode) ? (v.wifiQrMode as WallStyle["wifiQrMode"]) : DEFAULT_WALL.wifiQrMode,
  };
}

export function readWallStyle(json: string | null | undefined): WallStyle {
  try {
    return parseWallStyle(json ? JSON.parse(json) : null);
  } catch {
    return DEFAULT_WALL;
  }
}
