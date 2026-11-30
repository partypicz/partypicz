"use client";

import { ExternalLink, RefreshCw, Tv } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/components/I18nProvider";
import { Button, buttonClass, Card, CardTitle } from "@/components/ui";
import { api } from "@/lib/client/api";

/**
 * The TV wall link: opens the wall without an admin sign-in. Shown as text that
 * selects with one click, not behind a Copy button: the clipboard API needs HTTPS and the party runs on plain HTTP.
 */
export function WallLinkCard({ eventId, baseUrl, initialKey, initialTvCode, onKeyChange }: { eventId: string; baseUrl: string; initialKey: string | null; initialTvCode: string | null; onKeyChange?: (key: string | null) => void }) {
  const t = useT();
  const router = useRouter();
  const [key, setKeyState] = useState(initialKey);
  // The other "open the wall" buttons (page header, wall settings) follow the current key.
  function setKey(next: string | null) {
    setKeyState(next);
    onKeyChange?.(next);
    router.refresh();
  }
  const [tvCode, setTvCode] = useState(initialTvCode);

  async function makeCode() {
    setBusy(true);
    const res = await api<{ tvCode: string }>(`/api/admin/events/${eventId}/wall-link`, { method: "POST", body: { tvCode: true } }).catch(() => null);
    if (res) setTvCode(res.tvCode);
    setBusy(false);
  }

  async function removeCode() {
    setBusy(true);
    await api(`/api/admin/events/${eventId}/wall-link?tvCode=1`, { method: "DELETE" }).catch(() => {});
    setTvCode(null);
    setBusy(false);
  }
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function renew() {
    if (key && !confirming) return setConfirming(true);
    setConfirming(false);
    setBusy(true);
    const res = await api<{ wallKey: string }>(`/api/admin/events/${eventId}/wall-link`, { method: "POST" }).catch(() => null);
    if (res) setKey(res.wallKey);
    setBusy(false);
  }

  async function disable() {
    setBusy(true);
    await api(`/api/admin/events/${eventId}/wall-link`, { method: "DELETE" }).catch(() => {});
    setKey(null);
    // Turning the link off removes its short code too.
    setTvCode(null);
    setBusy(false);
  }

  const wallUrl = key ? `${baseUrl}/wall/${key}` : null;

  return (
    <Card className="space-y-4">
      <div className="space-y-1">
        <CardTitle>{t("admin.wallLink.title")}</CardTitle>
        <p className="text-sm text-ink-muted">{t("admin.wallLink.hint")}</p>
      </div>
      {wallUrl ? (
        <>
          <p
            data-testid="wall-link-url"
            className="rounded-lg bg-canvas p-3 font-mono text-sm break-all text-ink-soft ring-1 ring-line select-all"
          >
            {wallUrl}
          </p>
          <div className="flex flex-wrap gap-2">
            <a href={wallUrl} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
              <ExternalLink className="size-4" aria-hidden />
              {t("admin.wallLink.open")}
            </a>
            <Button size="sm" variant={confirming ? "danger" : "ghost"} onClick={renew} onBlur={() => setConfirming(false)} loading={busy}>
              <RefreshCw className="size-4" aria-hidden />
              {confirming ? t("admin.wallLink.confirmNewLink") : t("admin.wallLink.newLink")}
            </Button>
            <Button size="sm" variant="ghost" onClick={disable} disabled={busy}>
              {t("admin.wallLink.disable")}
            </Button>
          </div>
          <div className="space-y-2 border-t border-line pt-4">
            <p className="text-sm font-medium">{t("admin.wallLink.tvCode")}</p>
            <p className="text-xs text-ink-muted">{t("admin.wallLink.tvCodeHint")}</p>
            {tvCode ? (
              <>
                <p data-testid="tv-code-url" className="rounded-lg bg-canvas p-3 font-mono text-sm break-all text-ink-soft ring-1 ring-line select-all">
                  {`${baseUrl}/tv/${tvCode}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={makeCode} loading={busy}>
                    <RefreshCw className="size-4" aria-hidden />
                    {t("admin.wallLink.tvCodeNew")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={removeCode} disabled={busy}>
                    {t("admin.wallLink.tvCodeOff")}
                  </Button>
                </div>
              </>
            ) : (
              <Button size="sm" variant="secondary" onClick={makeCode} loading={busy}>
                {t("admin.wallLink.tvCodeCreate")}
              </Button>
            )}
          </div>
        </>
      ) : (
        <div>
          <Button variant="secondary" onClick={renew} loading={busy}>
            <Tv className="size-4" aria-hidden />
            {t("admin.wallLink.enable")}
          </Button>
        </div>
      )}
    </Card>
  );
}
