"use client";

import { Music, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/components/I18nProvider";
import { Button, Card, CardTitle, SegmentedControl } from "@/components/ui";
import { ApiError } from "@/lib/client/api";
import type { AlbumMusic } from "@/lib/webAlbum";

const ACCEPT = ".mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,audio/*";
type Mode = AlbumMusic["mode"];

/**
 * The album's slideshow music: the default songs, songs added for this album
 * (each levelled to the same loudness on the album server), or none. Changes
 * play at once: no rebuild needed.
 */
export function WebAlbumMusic({ eventId }: { eventId: string }) {
  const t = useT();
  const url = `/api/admin/events/${eventId}/web-album/music`;
  const [music, setMusic] = useState<AlbumMusic | null>(null);
  // "own" chosen but no song added yet: show the upload, keep the server as it is.
  const [pickingOwn, setPickingOwn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const call = useCallback(
    async (init?: RequestInit, path = url) => {
      const res = await fetch(path, init);
      const data = (await res.json().catch(() => ({}))) as { music?: AlbumMusic; error?: string; details?: Record<string, string> };
      if (!res.ok || !data.music) throw new ApiError(data.error ?? "generic", data.details);
      setMusic(data.music);
      return data.music;
    },
    [url],
  );

  useEffect(() => {
    void fetch(url)
      .then((res) => res.json() as Promise<{ music?: AlbumMusic }>)
      .then((data) => (data.music ? setMusic(data.music) : setError(t("admin.webAlbum.music.loadError"))))
      .catch(() => setError(t("admin.webAlbum.music.loadError")));
  }, [url, t]);

  function failed(e: unknown, name?: string) {
    if (e instanceof ApiError && e.code === "too_large") return setError(t("admin.webAlbum.music.tooLarge", { name: name ?? "" }));
    if (e instanceof ApiError && e.details?.song === "type") return setError(t("admin.webAlbum.music.wrongType", { name: name ?? "" }));
    if (e instanceof ApiError && e.details?.message) return setError(name ? `${name}: ${e.details.message}` : e.details.message);
    setError(t("admin.webAlbum.serverError"));
  }

  async function choose(mode: Mode) {
    setError(null);
    if (mode === "own") return setPickingOwn(true);
    setPickingOwn(false);
    setBusy("mode");
    await call({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) }).catch((e) => failed(e));
    setBusy(null);
  }

  async function add(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    const list = [...files];
    for (const [i, file] of list.entries()) {
      setBusy(t("admin.webAlbum.music.adding", { n: i + 1, total: list.length, name: file.name }));
      const form = new FormData();
      form.append("song", file);
      try {
        await call({ method: "POST", body: form });
      } catch (e) {
        failed(e, file.name);
      }
    }
    setBusy(null);
    setPickingOwn(false);
    if (input.current) input.current.value = "";
  }

  async function remove(file: string) {
    setError(null);
    setBusy(file);
    await call({ method: "DELETE" }, `${url}?file=${encodeURIComponent(file)}`).catch((e) => failed(e));
    setBusy(null);
  }

  if (!music) return error ? <p className="text-sm text-danger">{error}</p> : null;
  const mode: Mode = pickingOwn ? "own" : music.mode;
  const working = busy !== null;

  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <CardTitle className="flex items-center gap-2">
          <Music className="size-4" aria-hidden />
          {t("admin.webAlbum.music.title")}
        </CardTitle>
        <p className="max-w-prose text-sm text-ink-muted">{t("admin.webAlbum.music.hint")}</p>
      </div>
      <SegmentedControl name={t("admin.webAlbum.music.title")} value={mode} options={["default", "own", "none"] as const} onChange={(m) => void choose(m)} label={(m) => t(`admin.webAlbum.music.modes.${m}`)} />

      {mode !== "none" && music.tracks.length > 0 && !(pickingOwn && music.mode === "default") && (
        <ol className="divide-y divide-line rounded-md ring-1 ring-line">
          {music.tracks.map((track, i) => (
            <li key={track.file} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="w-5 tabular-nums text-ink-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate">{track.title}</span>
              {music.mode === "own" && (
                <Button size="sm" variant="ghost" onClick={() => void remove(track.file)} loading={busy === track.file} disabled={working} aria-label={t("admin.webAlbum.music.remove", { name: track.title })}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      {mode === "default" && <p className="text-xs text-ink-muted">{t("admin.webAlbum.music.defaultHint")}</p>}
      {mode === "none" && <p className="text-xs text-ink-muted">{t("admin.webAlbum.music.noneHint")}</p>}

      {mode === "own" && (
        <div className="space-y-2">
          <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => void add(e.target.files)} />
          <Button variant="secondary" onClick={() => input.current?.click()} disabled={working}>
            <Upload className="size-4" aria-hidden />
            {t("admin.webAlbum.music.add")}
          </Button>
          <p className="text-xs text-ink-muted">{t("admin.webAlbum.music.addHint")}</p>
        </div>
      )}
      {busy && busy !== "mode" && !music.tracks.some((track) => track.file === busy) && (
        <p role="status" className="text-sm text-ink-muted">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </Card>
  );
}
