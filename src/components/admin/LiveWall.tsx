"use client";

/* eslint-disable @next/next/no-img-element -- photos come from an auth-checked route */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { mediaUrl } from "@/components/guest/PhotoGrid";
import { useT } from "@/components/I18nProvider";
import { cn } from "@/components/ui";
import type { AdminEvent } from "@/lib/events";
import { BACKDROP_VERSION } from "@/lib/images/backdropParams";
import type { MessageDto } from "@/lib/messages";
import type { PhotoDto } from "@/lib/photos";
import { backoffDelay, cardContent, isChunkLoadError, mayReload, periodicCardEnabled, qrCardVisible, WALL_PHOTO_LIMIT, wifiInCard, wifiInCorner, type WallStyle } from "@/lib/wall";

const POLL_MS = 5_000;
// The periodic QR card stays up for the slide, but never longer than this.
const QR_CARD_MAX_MS = 15_000;
const STYLE_POLL_MS = 20_000;
// In the single layout, one slide in this many is a guestbook message when there are some.
const MESSAGE_EVERY = 4;
// The slideshow layout's crossfade, and the longest it waits for the next image before showing it anyway.
const FADE_MS = 1000;
const PRELOAD_TIMEOUT_MS = 4000;
// A photo within this much of 16:9 fills the screen: no backdrop is needed.
const WIDESCREEN_TOLERANCE = 0.02;

/** `single` and `slideshow` show one slide at a time; the tile layouts show several. */
const oneAtATime = (layout: WallStyle["layout"]) => layout === "single" || layout === "slideshow";

/**
 * What kind of wall this is. With a `wallKey` it is the TV wall opened by its
 * secret link: it reads the `/api/wall/<key>` routes, asks for media with the
 * key, and never creates an audio or video element (a video shows its poster).
 */
interface WallMode {
  wallKey?: string;
}
const WallModeContext = createContext<WallMode>({});
export const WallModeProvider = WallModeContext.Provider;

type Variant = "thumb" | "display" | "original" | "backdrop" | "play";
type MediaFn = (id: string, variant: Variant) => string;
/** The media URL builder for this wall (the TV wall adds its key to every request). */
function useMedia(): MediaFn {
  const { wallKey } = useContext(WallModeContext);
  return useMemo(() => makeMedia(wallKey), [wallKey]);
}
const makeMedia =(wallKey?: string): MediaFn => (id, variant) => mediaUrl(id, variant) + (variant === "backdrop" ? `&bv=${BACKDROP_VERSION}` : "") + (wallKey ? `&wall=${encodeURIComponent(wallKey)}` : "");

/** Resolves true once the first URL (the photo) is in the browser cache, false if it failed to load; a slow load gives up after a while and counts as loaded. The fade then never shows a half-loaded image. */
function preload(urls: string[]): Promise<boolean> {
  return Promise.all(
    urls.map(
      (src) =>
        new Promise<boolean>((resolve) => {
          const img = new Image();
          const timer = setTimeout(() => resolve(true), PRELOAD_TIMEOUT_MS);
          img.onload = () => {
            clearTimeout(timer);
            resolve(true);
          };
          img.onerror = () => {
            clearTimeout(timer);
            resolve(false);
          };
          img.src = src;
        }),
    ),
  ).then((results) => results[0] ?? true);
}

const photoUrls = (photo: PhotoDto, media: MediaFn) => [media(photo.id, "display"), ...(isWidescreen(photo) ? [] : [media(photo.id, "backdrop")])];
const isWidescreen = (photo: PhotoDto) => Math.abs(photo.width / photo.height / (16 / 9) - 1) < WIDESCREEN_TOLERANCE;
const slideKey = (slide: Slide) => (slide.kind === "photo" ? slide.photo.id : `m-${slide.message.id}`);

/** `card`: a number that is unique to each showing of the QR card (see `qrCardVisible`); absent when the card is not up on this slide. */
type Slide = { kind: "photo"; photo: PhotoDto; card?: number } | { kind: "message"; message: MessageDto };

/** The periodic QR card: the layouts that show one slide at a time. The always-on `showQr` wins over it. */
const cardEnabled = periodicCardEnabled;

/** True while the card is up: it goes down by itself after `QR_CARD_MAX_MS`, even if the slide lasts longer. */
function useCardUp(slide: Slide | null) {
  const id = slide?.kind === "photo" ? (slide.card ?? 0) : 0;
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(() => setExpired(id), QR_CARD_MAX_MS);
    return () => clearTimeout(timer);
  }, [id]);
  return id !== 0 && expired !== id;
}

/**
 * Bottom-right, like the always-on QR; fades in and out. Both faces (guest and Wi-Fi, when used) stay mounted
 * so their QR images are already loaded; `kind` says which one this showing shows.
 */
function QrCard({ qrUrl, text, wifi, up, kind }: { qrUrl: string | null; text: string; wifi: { url: string; ssid: string; caption: string } | null; up: boolean; kind: "guest" | "wifi" }) {
  const base = "pointer-events-none absolute right-8 bottom-8 z-20 flex rounded-2xl bg-white p-5 text-[#1a1b1d] shadow-2xl transition-opacity duration-700";
  return (
    <>
      {qrUrl && (
        <aside aria-hidden={!(up && kind === "guest")} data-testid="qr-card" data-kind="guest" data-visible={up && kind === "guest"} className={cn(base, "items-center gap-5", up && kind === "guest" ? "opacity-100" : "opacity-0")}>
          <img src={qrUrl} alt="" className="size-[18vh] min-h-28" />
          <p data-role="qr-card-text" className="max-w-[22vw] text-[clamp(1.1rem,2.6vh,2rem)] leading-tight font-bold whitespace-pre-line">
            {text}
          </p>
        </aside>
      )}
      {wifi && (
        <aside aria-hidden={!(up && kind === "wifi")} data-testid="qr-card" data-kind="wifi" data-visible={up && kind === "wifi"} className={cn(base, "items-center gap-5", up && kind === "wifi" ? "opacity-100" : "opacity-0")}>
          <img src={wifi.url} alt="" className="size-[18vh] min-h-28" />
          <div className="max-w-[22vw]">
            <p className="text-[clamp(1.1rem,2.6vh,2rem)] leading-tight font-bold">{wifi.caption}</p>
            <p data-role="wifi-ssid" className="mt-2 truncate text-[clamp(0.9rem,2vh,1.5rem)] leading-tight">{wifi.ssid}</p>
          </div>
        </aside>
      )}
    </>
  );
}

/**
 * Top right: the code that joins the party Wi-Fi, the same size as the corner QR, with the network name under it (never the password, which only
 * the image carries). The header's address text keeps clear of it (extra right padding), and the other QRs sit at the bottom.
 */
function WifiQr({ qrUrl, ssid, caption }: { qrUrl: string; ssid: string; caption: string }) {
  return (
    <aside data-testid="wifi-qr" className="pointer-events-none absolute top-8 right-8 z-20 flex flex-col items-center gap-2 rounded-2xl bg-white p-4 text-center text-[#1a1b1d] shadow-2xl">
      <img src={qrUrl} alt="" className="size-[16vh] min-h-24" />
      <p className="max-w-[max(16vh,6rem)] text-[clamp(0.9rem,1.8vh,1.4rem)] leading-tight font-bold text-balance">{caption}</p>
      <p data-role="wifi-ssid" className="max-w-[max(16vh,6rem)] truncate text-[clamp(0.8rem,1.6vh,1.25rem)] leading-tight">{ssid}</p>
    </aside>
  );
}

interface LiveWallProps {
  eventId: string;
  eventName: string;
  joinUrl: string;
  initialStyle: WallStyle;
  challenges: AdminEvent["challenges"];
  /** Set on the TV wall (`/wall/<key>`): the secret of the wall link, which replaces the admin session. */
  wallKey?: string;
}

/**
 * Runs `task` now (unless `immediate` is false) and then every `intervalMs`.
 * After a failure it waits longer each time (see `backoffDelay`) until the task
 * succeeds again, so a server that is down is not hammered and a restarted one
 * is picked up on its own. Returns the function that stops it.
 */
function startPolling(task: () => Promise<boolean>, intervalMs: number, report: (ok: boolean) => void, immediate = true): () => void {
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    const ok = await task().catch(() => false);
    if (stopped) return;
    failures = ok ? 0 : failures + 1;
    report(ok);
    timer = setTimeout(tick, backoffDelay(intervalMs, failures));
  };
  if (immediate) void tick();
  else timer = setTimeout(tick, intervalMs);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

/** Which polls are failing right now: the wall keeps what it shows, and a small dot says it is reconnecting. */
function useConnection() {
  const failing = useRef(new Set<string>());
  const [offline, setOffline] = useState(false);
  const report = useCallback((source: string, ok: boolean) => {
    if (ok) failing.current.delete(source);
    else failing.current.add(source);
    setOffline(failing.current.size > 0);
  }, []);
  return { offline, report };
}

/** Polls the wall's data: the admin APIs in a signed-in browser, or `/api/wall/<key>` on the TV. Either way it sees what the hosts approved. */
function useWallData(base: string, tv: boolean, style: WallStyle, report: (source: string, ok: boolean) => void) {
  const [photos, setPhotos] = useState<PhotoDto[]>([]);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const seen = useRef(new Set<string>());
  const fresh = useRef<PhotoDto[]>([]);

  useEffect(() => {
    let alive = true;
    seen.current = new Set();
    fresh.current = [];
    async function poll(): Promise<boolean> {
      const query = `${style.favoritesOnly ? "status=visible&favorites=1" : "status=visible"}&limit=${WALL_PHOTO_LIMIT}`;
      const res = await fetch(`${base}/photos?${query}`, { cache: "no-store" }).catch(() => null);
      if (!alive) return true;
      // The wall link was replaced or switched off: show nothing more. Any other failure keeps what is on screen.
      if (tv && res?.status === 404) {
        setPhotos([]);
        setMessages([]);
        return false;
      }
      if (!res?.ok) return false;
      const data = (await res.json()) as { photos: PhotoDto[] };
      if (!alive) return true;
      const unseen = data.photos.filter((p) => !seen.current.has(p.id));
      // The first poll fills the rotation; only later arrivals count as "new".
      if (seen.current.size > 0) fresh.current.push(...unseen.reverse());
      unseen.forEach((p) => seen.current.add(p.id));
      // The whole rotation, newest first; the tile layouts only ever draw the first few.
      setPhotos(data.photos.slice(0, WALL_PHOTO_LIMIT));
      if (!style.showMessages) {
        setMessages([]);
        return true;
      }
      const m = await fetch(`${base}/messages?status=visible`, { cache: "no-store" }).catch(() => null);
      if (!alive) return true;
      if (!m?.ok) return false;
      setMessages(((await m.json()) as { messages: MessageDto[] }).messages.filter((x) => x.text).slice(0, 30));
      return true;
    }
    const stop = startPolling(poll, POLL_MS, (ok) => report("photos", ok));
    return () => {
      alive = false;
      stop();
    };
  }, [base, tv, report, style.favoritesOnly, style.showMessages]);

  return { photos, messages, fresh };
}

/** The hosts may change the wall from another tab: it picks the new settings up without a reload. */
function useLiveStyle(base: string, initial: WallStyle, report: (source: string, ok: boolean) => void) {
  const [style, setStyle] = useState(initial);
  // Changes whenever the QR design, logo or colour changes: the wall adds it to the QR image URL.
  const [qrVersion, setQrVersion] = useState("");
  useEffect(() => {
    const poll = async () => {
      const res = await fetch(base, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return false;
      const { event } = (await res.json()) as { event: { wallStyle: WallStyle; qrVersion?: string } };
      const next = event.wallStyle;
      setStyle((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      setQrVersion(event.qrVersion ?? "");
      return true;
    };
    // Also once right away (not only after the first interval), so a design saved before the wall opened is picked up.
    return startPolling(poll, STYLE_POLL_MS, (ok) => report("style", ok), true);
  }, [base, report]);
  return { style, qrVersion };
}

/**
 * Keeps the screen on where the browser allows it (Screen Wake Lock API: it
 * needs a secure context, so over plain HTTP it is usually unavailable). It is
 * asked for again whenever the page becomes visible, and never throws. There is
 * no silent-video trick: a media element could take audio focus from the music player.
 */
function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const acquire = async () => {
      try {
        if (stopped || !("wakeLock" in navigator) || document.visibilityState !== "visible" || (lock && !lock.released)) return;
        lock = await navigator.wakeLock.request("screen");
      } catch {
        lock = null;
      }
    };
    void acquire();
    const again = () => void acquire();
    document.addEventListener("visibilitychange", again);
    // A lock the system took away (low battery, power saving) is asked for again now and then.
    const timer = setInterval(again, 60_000);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", again);
      clearInterval(timer);
      void lock?.release().catch(() => {});
    };
  }, []);
}

const RELOAD_KEY = "wall-reloaded-at";

/**
 * After a new build is deployed, a script chunk this page still needs may be
 * gone: the page then reloads itself, at most once a minute. Only the TV wall
 * does this (nobody is there to press reload).
 */
function useChunkRecovery(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const recover = (message: unknown) => {
      if (!isChunkLoadError(message)) return;
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY)) || null;
        if (!mayReload(last, Date.now())) return;
        sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      } catch {
        // Storage unavailable: reload anyway rather than stay broken (a failing load cannot loop faster than the browser allows).
      }
      window.location.reload();
    };
    const onError = (e: ErrorEvent) => recover(e.message || (e.error as Error | undefined)?.message);
    const onRejection = (e: PromiseRejectionEvent) => recover((e.reason as Error | undefined)?.message ?? String(e.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, [enabled]);
}

/** Projector mode: new photos jump the queue so the room sees them within seconds. */
export function LiveWall({ eventId, eventName, joinUrl, initialStyle, challenges, wallKey }: LiveWallProps) {
  const t = useT();
  const tv = wallKey !== undefined;
  const base = tv ? `/api/wall/${encodeURIComponent(wallKey)}` : `/api/admin/events/${eventId}`;
  const media = useMemo(() => makeMedia(wallKey), [wallKey]);
  const { offline, report } = useConnection();
  const { style, qrVersion } = useLiveStyle(base, initialStyle, report);
  const qrUrl = `${base}/qr?format=svg${qrVersion ? `&v=${qrVersion}` : ""}`;
  const wifiOn = wifiInCorner(style);
  const wifiUrl = `${base}/qr?format=svg&kind=wifi${qrVersion ? `&v=${qrVersion}` : ""}`;
  const wifi = wifiOn ?<WifiQr qrUrl={wifiUrl} ssid={style.wifiSsid} caption={t("admin.wall.wifiScan")} /> : null;
  const { photos, messages, fresh } = useWallData(base, tv, style, report);
  useWakeLock();
  useChunkRecovery(tv);
  const [tick, setTick] = useState(0);
  const [current, setCurrent] = useState<Slide | null>(null);
  const index = useRef(0);
  const labels = useMemo(() => new Map(challenges.map((c) => [c.id, c.label])), [challenges]);

  const caption = (photo: PhotoDto) => {
    const challenge = style.showChallenges && photo.challengeId ? labels.get(photo.challengeId) : undefined;
    const name = style.showNames && photo.guestName ? photo.guestName : undefined;
    if (challenge && name) return t("admin.wall.challengeBy", { challenge, name });
    if (challenge) return challenge;
    return name ? t("admin.wall.by", { name }) : "";
  };

  const [lead, setLead] = useState<PhotoDto | null>(null);
  const cardEvery = cardEnabled(style) ? style.qrCardEvery : 0;
  const latest = useRef({ photos, messages, layout: style.layout, cardEvery });
  useEffect(() => {
    latest.current = { photos, messages, layout: style.layout, cardEvery };
  }, [photos, messages, style.layout, cardEvery]);
  // Photo slides shown so far (messages are not counted: they have their own counter, `shown`), and QR card showings.
  const photoSlides = useRef(0);
  const cardShowings = useRef(0);

  // On every tick: a new arrival leads (the single slide, or the big mosaic
  // tile); otherwise the single layout moves to the next slide. Runs in the
  // timer, reading the latest data through a ref, so it never restarts the clock.
  const started = useRef(false);
  const shown = useRef(0);
  useEffect(() => {
    // `n` lives in a ref: a new interval (the hosts changed the pace) keeps counting.
    const advance = () => {
      shown.current += 1;
      const n = shown.current;
      setTick(n);
      const { photos, messages, layout, cardEvery } = latest.current;
      const upcoming = fresh.current.shift() ?? null;
      if (!oneAtATime(layout)) return setLead(upcoming);
      let next: Slide | null;
      if (upcoming) next = { kind: "photo", photo: upcoming };
      else if (messages.length && n % MESSAGE_EVERY === MESSAGE_EVERY - 1) {
        next = { kind: "message", message: messages[Math.floor(n / MESSAGE_EVERY) % messages.length] };
      } else if (!photos.length) next = null;
      else {
        index.current = (index.current + 1) % photos.length;
        next = { kind: "photo", photo: photos[index.current] };
      }
      if (next?.kind === "photo") {
        const position = photoSlides.current++;
        if (cardEvery && qrCardVisible(position, cardEvery)) next = { ...next, card: ++cardShowings.current };
      }
      // The slideshow loads the next photo and its backdrop before the fade starts. If the photo
      // cannot be loaded (the server is down), the wall stays on the slide it has.
      // The TV wall does the same in every one-at-a-time layout.
      if ((layout === "slideshow" || tv) && oneAtATime(layout) && next?.kind === "photo") {
        const slide = next;
        void preload(photoUrls(slide.photo, media)).then((loaded) => {
          if (loaded) setCurrent(slide);
        });
        return;
      }
      setCurrent(next);
    };
    // The first slide shows as soon as data arrives (once, not again when the pace changes), then one per `slideSeconds`.
    const first = started.current
      ? null
      : setTimeout(() => {
          started.current = true;
          advance();
        }, 600);
    const timer = setInterval(advance, style.slideSeconds * 1000);
    return () => {
      if (first) clearTimeout(first);
      clearInterval(timer);
    };
  }, [style.slideSeconds, fresh, tv, media]);

  // Mosaic and grid: the rotation moves one step per tick, behind the new arrival if there is one.
  const offset = photos.length ? tick % photos.length : 0;
  const ordered = useMemo(() => {
    const rotated = [...photos.slice(offset), ...photos.slice(0, offset)];
    return lead ? [lead, ...rotated.filter((p) => p.id !== lead.id)] : rotated;
  }, [photos, offset, lead]);

  const message = messages.length ? messages[Math.floor(tick / 2) % messages.length] : null;
  const empty = photos.length === 0 && !(current?.kind === "message");
  const cardUp = useCardUp(current) && cardEnabled(style);
  // The face of the card stays on the last showing while it fades out, so it never flips to the other QR on the way down.
  const showingNow = current?.kind === "photo" ? (current.card ?? 0) : 0;
  const [showing, setShowing] = useState(1);
  if (showingNow !== 0 && showingNow !== showing) setShowing(showingNow);
  const card = cardEnabled(style) ? (
    <QrCard
      qrUrl={style.qrCard ? qrUrl : null}
      text={style.qrCardText || t("admin.wall.scan")}
      wifi={wifiInCard(style) ? { url: wifiUrl, ssid: style.wifiSsid, caption: t("admin.wall.wifiScan") } : null}
      up={cardUp}
      kind={cardContent(style, showing)}
    />
  ) : null;
  // A small dot in the corner while the server cannot be reached; the photos on screen stay.
  const dot = offline ? <span data-testid="wall-offline" aria-hidden className="pointer-events-none absolute top-3 left-3 z-30 size-2.5 rounded-full bg-amber-400/80" /> : null;

  if (style.layout === "slideshow") {
    const slide = current ?? (photos[0] ? ({ kind: "photo", photo: photos[0] } as Slide) : null);
    return (
      <WallModeProvider value={{ wallKey }}>
        <div className="relative h-dvh w-full overflow-hidden bg-black text-white">
          {empty || !slide ? (
            <p className="grid h-full place-items-center text-4xl font-semibold text-white/60">{t("admin.wall.waiting")}</p>
          ) : (
            <SlideshowStage slide={slide} caption={caption} />
          )}
          {style.showQr && (
            <aside className="absolute right-8 bottom-8 z-10 flex items-center gap-4 rounded-2xl bg-white p-4 text-[#1a1b1d] shadow-2xl">
              <img src={qrUrl} alt="" className="size-[16vh] min-h-24" />
              <p className="max-w-48 text-[clamp(1rem,2.2vh,1.6rem)] leading-tight font-bold text-balance">{t("admin.wall.scan")}</p>
            </aside>
          )}
          {card}
          {wifi}
          {dot}
        </div>
      </WallModeProvider>
    );
  }

  return (
    <WallModeProvider value={{ wallKey }}>
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-black text-white">
      {/* With the Wi-Fi QR top right, the header stops short of it (QR width 16vh + padding + its right margin). */}
      <header className={cn("flex shrink-0 items-baseline justify-between gap-6 px-10 pt-7 pb-4", wifiOn && "pr-[calc(16vh+6rem)]")}>
        <p className="truncate text-4xl font-extrabold tracking-tight [font-stretch:80%]">{eventName}</p>
        {!style.showQr && style.showAddress && <p className="shrink-0 text-xl text-white/60">{joinUrl.replace(/^https?:\/\//, "")}</p>}
      </header>

      <main className="relative min-h-0 flex-1 px-10 pb-10">
        {empty ? (
          <p className="grid h-full place-items-center text-4xl font-semibold text-white/60">{t("admin.wall.waiting")}</p>
        ) : style.layout === "single" ? (
          <SingleSlide slide={current ?? (photos[0] ? { kind: "photo", photo: photos[0] } : null)} caption={caption} />
        ) : (
          <TileWall layout={style.layout} photos={ordered} caption={caption} />
        )}
      </main>

      {style.layout !== "single" && style.showMessages && message && (
        <footer key={message.id} className={cn("mx-10 mb-8 flex shrink-0 animate-[wall-in_700ms_ease-out] items-baseline gap-4 rounded-xl bg-white/10 px-6 py-4 text-2xl", style.showQr && "mr-[calc(16vh+18rem)]")}>
          <span className="line-clamp-2 flex-1 text-pretty">“{message.text}”</span>
          {message.guestName && <span className="shrink-0 text-white/60">{message.guestName}</span>}
        </footer>
      )}

      {style.showQr && (
        <aside className="absolute right-8 bottom-8 flex items-center gap-4 rounded-2xl bg-white p-4 text-[#1a1b1d] shadow-2xl">
          <img src={qrUrl} alt="" className="size-[16vh] min-h-24" />
          <p className="max-w-48 text-[clamp(1rem,2.2vh,1.6rem)] leading-tight font-bold text-balance">{t("admin.wall.scan")}</p>
        </aside>
      )}
      {card}
      {wifi}
      {dot}
    </div>
    </WallModeProvider>
  );
}

/**
 * Full screen, no frame. The incoming slide is stacked over the outgoing one and
 * fades in; the outgoing layer is dropped once the fade is over. The slide is
 * only handed over after its images are preloaded (see `advance`).
 */
function SlideshowStage({ slide, caption }: { slide: Slide; caption: (p: PhotoDto) => string }) {
  const [stack, setStack] = useState<{ cur: Slide; prev: Slide | null }>({ cur: slide, prev: null });
  // Adjusting state during render, when the slide changes: the old one moves underneath.
  if (slideKey(slide) !== slideKey(stack.cur)) setStack({ cur: slide, prev: stack.cur });
  const swapped = stack.cur;
  useEffect(() => {
    const timer = setTimeout(() => setStack((s) => (s.cur === swapped ? { ...s, prev: null } : s)), FADE_MS + 100);
    return () => clearTimeout(timer);
  }, [swapped]);

  return (
    <div className="absolute inset-0" data-testid="slideshow-stage">
      {stack.prev && <SlideLayer key={slideKey(stack.prev)} slide={stack.prev} caption={caption} fade={false} />}
      <SlideLayer key={slideKey(stack.cur)} slide={stack.cur} caption={caption} fade={stack.prev !== null} />
    </div>
  );
}

export function SlideLayer({ slide, caption, fade }: { slide: Slide; caption: (p: PhotoDto) => string; fade: boolean }) {
  const media = useMedia();
  const [noBackdrop, setNoBackdrop] = useState(false);
  const style = fade ? { animation: `slide-fade ${FADE_MS}ms ease-in-out both` } : undefined;
  if (slide.kind === "message") {
    return (
      <figure className="absolute inset-0 grid place-items-center bg-black" style={style} data-layer="message">
        <blockquote className="max-w-[70vw] space-y-6 text-center">
          <p className="text-[clamp(2rem,5vh,4.5rem)] leading-tight font-bold text-balance">“{slide.message.text}”</p>
          {slide.message.guestName && <footer className="text-[clamp(1.25rem,3vh,2.25rem)] text-white/60">{slide.message.guestName}</footer>}
        </blockquote>
      </figure>
    );
  }
  const { photo } = slide;
  const text = caption(photo);
  return (
    <div className="absolute inset-0 bg-neutral-950" style={style} data-layer="photo" data-photo-id={photo.id}>
      {/* A video shows its poster only: the slideshow never plays sound. */}
      {!isWidescreen(photo) && !noBackdrop && (
        // Made on the server at upload: a small pre-blurred JPEG, scaled up by the browser, so the TV does no live blur.
        <img data-role="backdrop" src={media(photo.id, "backdrop")} alt="" onError={() => setNoBackdrop(true)} className="absolute inset-0 size-full object-cover" />
      )}
      <img data-role="photo" src={media(photo.id, "display")} alt="" className="absolute inset-0 size-full object-contain" />
      {text && (
        <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-10 pt-16 pb-6 text-[clamp(1.25rem,3vh,2.25rem)] font-semibold">{text}</p>
      )}
    </div>
  );
}

export function SingleSlide({ slide, caption }: { slide: Slide | null; caption: (p: PhotoDto) => string }) {
  const media = useMedia();
  // The TV wall never plays sound: a video is shown as its poster, whatever the event allows.
  const { wallKey } = useContext(WallModeContext);
  if (!slide) return null;
  if (slide.kind === "message") {
    return (
      <figure key={slide.message.id} className="grid h-full animate-[wall-in_700ms_ease-out] place-items-center">
        <blockquote className="max-w-[70vw] space-y-6 text-center">
          <p className="text-[clamp(2rem,5vh,4.5rem)] leading-tight font-bold text-balance">“{slide.message.text}”</p>
          {slide.message.guestName && <footer className="text-[clamp(1.25rem,3vh,2.25rem)] text-white/60">{slide.message.guestName}</footer>}
        </blockquote>
      </figure>
    );
  }
  const photo = slide.photo;
  return (
    <div className="relative grid h-full place-items-center">
      <img key={`bg-${photo.id}`} src={media(photo.id, "display")} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-25 blur-3xl" />
      {/* A print: white border, wider at the bottom where the photographer is credited. */}
      <figure key={photo.id} className="relative flex max-h-full animate-[wall-in_700ms_ease-out] flex-col bg-white p-[1.2vh] pb-0 shadow-2xl">
        {photo.video && wallKey === undefined ? (
          // Muted: a projector's speakers would talk over the party.
          <video src={media(photo.id, "play")} poster={media(photo.id, "display")} autoPlay muted loop playsInline className="max-h-[calc(100dvh-14rem)] max-w-[80vw] object-contain" />
        ) : (
          <img src={media(photo.id, "display")} alt="" className="max-h-[calc(100dvh-14rem)] max-w-[80vw] object-contain" />
        )}
        <figcaption className="flex h-[7vh] min-h-12 items-center justify-center px-4 text-[clamp(1rem,2.4vh,1.75rem)] font-semibold text-[#1a1b1d]">{caption(photo)}</figcaption>
      </figure>
    </div>
  );
}

const TILE_COUNT = { mosaic: 5, grid: 15 } as const;

export function TileWall({ layout, photos, caption }: { layout: "mosaic" | "grid"; photos: PhotoDto[]; caption: (p: PhotoDto) => string }) {
  const media = useMedia();
  const tiles = photos.slice(0, TILE_COUNT[layout]);
  return (
    <ul role="list" className={cn("grid h-full gap-3", layout === "mosaic" ? "grid-cols-4 grid-rows-2" : "grid-cols-5 grid-rows-3")}>
      {tiles.map((photo, i) => {
        const text = caption(photo);
        return (
          <li key={photo.id} className={cn("relative min-h-0 animate-[wall-in_700ms_ease-out] overflow-hidden rounded-lg bg-white/5", layout === "mosaic" && i === 0 && "col-span-2 row-span-2")}>
            {/* The whole photo, never cropped: the thumbnail is a square crop, so the display
                copy is shown fitted, over a blurred copy of itself that fills the tile. */}
            <img src={media(photo.id, "thumb")} alt="" className="absolute inset-0 size-full scale-110 object-cover opacity-40 blur-xl" />
            <img src={media(photo.id, "display")} alt="" className="relative size-full object-contain" />
            {text && (
              <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 pb-2 text-[clamp(0.9rem,1.8vh,1.4rem)] font-semibold">
                {text}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
