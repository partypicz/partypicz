"use client";

import { BookImage, Download, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { CopyField } from "@/components/admin/CopyField";
import { WebAlbumMusic } from "@/components/admin/WebAlbumMusic";
import { useT } from "@/components/I18nProvider";
import { Badge, Button, Card, CardTitle, Field, Input, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import type { AlbumSettings, WebAlbumDto } from "@/lib/webAlbum";

interface State {
  enabled: boolean;
  domain: string;
  ended: boolean;
  photos: number;
  album: WebAlbumDto | null;
  defaults: AlbumSettings;
}

/**
 * The event's album for after the event, at its own address: its words, the
 * "End event and publish album" button (or Publish, once the event has ended),
 * Rebuild after photos change, and Delete.
 */
export function WebAlbumPanel({ eventId, eventName, locale }: { eventId: string; eventName: string; locale: string }) {
  const t = useT();
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [form, setForm] = useState<AlbumSettings | null>(null);
  const [busy, setBusy] = useState<"publish" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qrMade, setQrMade] = useState<{ url: string; data: string } | null>(null);

  const load = useCallback(
    () =>
      api<State>(`/api/admin/events/${eventId}/web-album`)
        .then((s) => {
          setState(s);
          setForm((f) => f ?? s.album?.settings ?? s.defaults);
        })
        .catch(() => {}),
    [eventId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const album = state?.album;
  const active = album && (album.status === "sending" || album.status === "building");
  // Follow the progress while the album is on its way; nothing to poll otherwise.
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void load(), 2_000);
    return () => clearInterval(timer);
  }, [active, load]);

  const url = album?.url;
  useEffect(() => {
    if (!url) return;
    void QRCode.toDataURL(url, { margin: 1, width: 480 })
      .then((data) => setQrMade({ url, data }))
      .catch(() => {});
  }, [url]);
  const qr = qrMade && qrMade.url === url ? qrMade.data : null;

  function failed(e: unknown) {
    if (e instanceof ApiError && e.code === "album_server") return setError(e.details?.message ?? t("admin.webAlbum.serverError"));
    if (e instanceof ApiError && e.details?.album === "no_photos") return setError(t("admin.webAlbum.noPhotos"));
    setError(t("admin.webAlbum.serverError"));
  }

  async function publish() {
    if (!state || !form) return;
    // Only the first publish ends the event; a rebuild never does.
    const ending = !state.album && !state.ended;
    if (ending && !window.confirm(t("admin.webAlbum.publishEndConfirm", { name: eventName }))) return;
    setBusy("publish");
    setError(null);
    try {
      await api(`/api/admin/events/${eventId}/web-album`, { body: { settings: form, end: ending } });
      if (ending) router.refresh();
    } catch (e) {
      failed(e);
    }
    await load();
    setBusy(null);
  }

  async function remove() {
    if (!window.confirm(t("admin.webAlbum.deleteConfirm"))) return;
    setBusy("delete");
    setError(null);
    try {
      await api(`/api/admin/events/${eventId}/web-album`, { method: "DELETE" });
      setForm(null);
    } catch (e) {
      failed(e);
    }
    await load();
    setBusy(null);
  }

  if (!state || !form) return null;
  if (!state.enabled) {
    return (
      <Card className="space-y-2">
        <CardTitle>{t("admin.webAlbum.title")}</CardTitle>
        <p className="max-w-prose text-sm text-ink-muted">{t("admin.webAlbum.notConfigured")}</p>
      </Card>
    );
  }

  const set = (key: keyof AlbumSettings) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const date = (ms: number) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
  const tone = album?.status === "done" ? "ok" : album?.status === "failed" ? "danger" : "neutral";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-6">
        <Card className="space-y-4">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <BookImage className="size-4" aria-hidden />
              {t("admin.webAlbum.title")}
            </CardTitle>
            <p className="max-w-prose text-sm text-ink-muted">{t("admin.webAlbum.intro")}</p>
          </div>

          {album && (
            <div className="space-y-2">
              <CopyField value={album.url} openHref={album.url} openLabel={t("admin.webAlbum.open")} />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone={tone}>{t(`admin.webAlbum.status.${album.status}`)}</Badge>
                {active && album.total > 0 && <span className="tabular-nums text-ink-muted">{t("admin.webAlbum.progress", { done: album.done, total: album.total })}</span>}
                {album.status === "done" && album.publishedAt && (
                  <span className="text-ink-muted">{t("admin.webAlbum.published", { date: date(album.publishedAt), count: album.photoCount })}</span>
                )}
              </div>
              {active && album.total > 0 && (
                <div className="h-1.5 rounded-sm bg-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={album.total} aria-valuenow={album.done}>
                  <div className="h-full rounded-sm bg-ink transition-[width]" style={{ width: `${(album.done / album.total) * 100}%` }} />
                </div>
              )}
              {album.status === "failed" && album.error && <p className="text-sm text-danger">{album.error}</p>}
              {album.closed && <p className="text-sm font-medium text-ink-soft">{t("admin.webAlbum.closed")}</p>}
            </div>
          )}

          <p className="text-sm text-ink-muted">{state.photos > 0 ? t("admin.webAlbum.photos", { count: state.photos }) : t("admin.webAlbum.noPhotos")}</p>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={publish} loading={busy === "publish"} disabled={Boolean(active) || busy !== null || state.photos === 0}>
              <RefreshCw className="size-4" aria-hidden />
              {album ? t("admin.webAlbum.rebuild") : state.ended ? t("admin.webAlbum.publish") : t("admin.webAlbum.publishEnd")}
            </Button>
          </div>
          <p className="max-w-prose text-xs text-ink-muted">{album ? t("admin.webAlbum.rebuildHint") : state.ended ? t("admin.webAlbum.publishHint") : t("admin.webAlbum.publishEndHint")}</p>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="space-y-1">
            <CardTitle>{t("admin.webAlbum.words")}</CardTitle>
            <p className="max-w-prose text-sm text-ink-muted">{t("admin.webAlbum.wordsHint")}</p>
          </div>
          <Field label={t("admin.webAlbum.titleLabel")}>{(id) => <Input id={id} value={form.title} maxLength={300} onChange={set("title")} />}</Field>
          <Field label={t("admin.webAlbum.eyebrow")} hint={t("admin.webAlbum.eyebrowHint")}>
            {(id, d) => <Input id={id} aria-describedby={d} value={form.eyebrow} maxLength={300} onChange={set("eyebrow")} />}
          </Field>
          <Field label={t("admin.webAlbum.date")}>{(id) => <Input id={id} value={form.date} maxLength={300} onChange={set("date")} />}</Field>
          <Field label={t("admin.webAlbum.message")}>{(id) => <Textarea id={id} value={form.message} maxLength={1000} onChange={set("message")} />}</Field>
          <Field label={t("admin.webAlbum.closesOn")} hint={t("admin.webAlbum.closesOnHint")}>
            {(id, d) => <Input id={id} aria-describedby={d} type="date" value={form.closesOn} onChange={set("closesOn")} className="max-w-48" />}
          </Field>
          {album && <p className="text-xs text-ink-muted">{t("admin.webAlbum.wordsApply")}</p>}
        </Card>

        {album && <WebAlbumMusic eventId={eventId} />}
      </div>

      <div className="space-y-6">
        {album && qr && (
          <Card className="space-y-3">
            <CardTitle>{t("admin.webAlbum.qr")}</CardTitle>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL made in the browser */}
            <img src={qr} alt={t("admin.webAlbum.qrAlt")} className="w-full rounded-md bg-white" />
            <a href={qr} download={`${album.slug}-qr.png`} className="inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4">
              <Download className="size-4" aria-hidden />
              {t("admin.webAlbum.qrDownload")}
            </a>
          </Card>
        )}
        {album && (
          <Card className="space-y-3">
            <CardTitle>{t("admin.webAlbum.delete")}</CardTitle>
            <p className="text-sm text-ink-muted">{t("admin.webAlbum.deleteHint")}</p>
            <Button variant="danger" onClick={remove} loading={busy === "delete"} disabled={Boolean(active) || busy !== null}>
              <Trash2 className="size-4" aria-hidden />
              {t("admin.webAlbum.delete")}
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
