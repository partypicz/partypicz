"use client";

import { MonitorPlay } from "lucide-react";
import { useState } from "react";
import { useT } from "@/components/I18nProvider";
import { buttonClass, Card, CardTitle, Field, Input, SegmentedControl, StatusMessage, Switch, Textarea } from "@/components/ui";
import { api } from "@/lib/client/api";
import { clampBytes, MAX_WIFI_PASSWORD_BYTES, MAX_WIFI_SSID_BYTES, WIFI_SECURITIES } from "@/lib/wifi";
import { DEFAULT_WALL, MAX_QR_CARD_EVERY, MAX_QR_CARD_TEXT, MAX_SLIDE_SECONDS, MIN_SLIDE_SECONDS, WALL_LAYOUTS, WIFI_QR_MODES, type WallStyle } from "@/lib/wall";

/** The live wall's look, saved on the event; an open wall picks changes up within 20 seconds. */
export function WallSettings({ eventId, initial, hasChallenges, guestbook, wallHref }: { eventId: string; initial: WallStyle; hasChallenges: boolean; guestbook: boolean; wallHref: string }) {
  const t = useT();
  const [style, setStyle] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [showPassword, setShowPassword] = useState(false);

  async function save(next: WallStyle) {
    setStyle(next);
    setMessage(undefined);
    try {
      await api(`/api/admin/events/${eventId}`, { method: "PATCH", body: { wallStyle: next } });
      setMessage({ ok: true, text: t("common.saved") });
    } catch {
      setMessage({ ok: false, text: t("errors.generic") });
    }
  }
  const set = <K extends keyof WallStyle>(key: K, value: WallStyle[K]) => void save({ ...style, [key]: value });

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{t("admin.share.wall")}</CardTitle>
          <p className="max-w-prose text-sm text-ink-muted">{t("admin.share.wallHint")}</p>
        </div>
        <a href={wallHref} target="_blank" rel="noreferrer" className={buttonClass("primary")}>
          <MonitorPlay className="size-4" aria-hidden />
          {t("admin.share.wall")}
        </a>
      </div>
      <div className="grid gap-5 md:grid-cols-[1fr_10rem]">
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("admin.wallSettings.layout")}</p>
          <SegmentedControl name={t("admin.wallSettings.layout")} value={style.layout} options={WALL_LAYOUTS} onChange={(v) => set("layout", v)} label={(v) => t(`admin.wallSettings.layouts.${v}`)} />
          <p className="text-xs text-ink-muted">{t(`admin.wallSettings.layoutHints.${style.layout}`)}</p>
        </div>
        <Field label={t("admin.wallSettings.seconds")}>
          {(id) => (
            <Input id={id} type="number" min={MIN_SLIDE_SECONDS} max={MAX_SLIDE_SECONDS} value={style.slideSeconds} onChange={(e) => setStyle({ ...style, slideSeconds: Number(e.target.value) || DEFAULT_WALL.slideSeconds })} onBlur={() => save(style)} />
          )}
        </Field>
      </div>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <Switch label={t("admin.wallSettings.showNames")} checked={style.showNames} onChange={(v) => set("showNames", v)} />
        <Switch label={t("admin.wallSettings.showQr")} checked={style.showQr} onChange={(v) => set("showQr", v)} />
        <Switch label={t("admin.wallSettings.showAddress")} hint={t("admin.wallSettings.showAddressHint")} checked={style.showAddress} onChange={(v) => set("showAddress", v)} />
        <Switch label={t("admin.wallSettings.favoritesOnly")} checked={style.favoritesOnly} onChange={(v) => set("favoritesOnly", v)} />
        {hasChallenges && <Switch label={t("admin.wallSettings.showChallenges")} checked={style.showChallenges} onChange={(v) => set("showChallenges", v)} />}
        {guestbook && <Switch label={t("admin.wallSettings.showMessages")} checked={style.showMessages} onChange={(v) => set("showMessages", v)} />}
      </div>
      <div className="space-y-4 border-t border-line pt-4">
        <Switch
          label={t("admin.wallSettings.qrCard")}
          hint={style.showQr ? t("admin.wallSettings.qrCardAlwaysOn") : t("admin.wallSettings.qrCardHint")}
          checked={style.qrCard && !style.showQr}
          disabled={style.showQr}
          onChange={(v) => set("qrCard", v)}
        />
        <div className="grid gap-4 md:grid-cols-[10rem_1fr]">
          <Field label={t("admin.wallSettings.qrCardEvery")}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={MAX_QR_CARD_EVERY}
                disabled={style.showQr || !style.qrCard}
                value={style.qrCardEvery}
                onChange={(e) => setStyle({ ...style, qrCardEvery: Number(e.target.value) || DEFAULT_WALL.qrCardEvery })}
                onBlur={() => save(style)}
              />
            )}
          </Field>
          <Field label={t("admin.wallSettings.qrCardText")} hint={t("admin.wallSettings.qrCardTextHint")}>
            {(id, describedBy) => (
              <Textarea
                id={id}
                rows={3}
                maxLength={MAX_QR_CARD_TEXT}
                aria-describedby={describedBy}
                disabled={style.showQr || !style.qrCard}
                value={style.qrCardText}
                onChange={(e) => setStyle({ ...style, qrCardText: e.target.value })}
                onBlur={() => save(style)}
              />
            )}
          </Field>
        </div>
      </div>
      <div className="space-y-4 border-t border-line pt-4">
        <Switch label={t("admin.wallSettings.wifiQr")} hint={t("admin.wallSettings.wifiQrHint")} checked={style.wifiQr} onChange={(v) => set("wifiQr", v)} />
        <div className="min-w-0 space-y-2">
          <p className="text-sm font-medium">{t("admin.wallSettings.wifiWhere")}</p>
          <SegmentedControl
            name={t("admin.wallSettings.wifiWhere")}
            value={style.wifiQrMode}
            options={WIFI_QR_MODES}
            disabled={!style.wifiQr}
            onChange={(v) => set("wifiQrMode", v)}
            label={(v) => t(v === "corner" ? "admin.wallSettings.wifiWhereCorner" : "admin.wallSettings.wifiWhereCard")}
          />
          <p className="text-xs text-ink-muted">{t("admin.wallSettings.wifiWhereHint")}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <Field label={t("admin.wallSettings.wifiSsid")}>
            {(id) => (
              <Input
                id={id}
                maxLength={MAX_WIFI_SSID_BYTES}
                autoComplete="off"
                disabled={!style.wifiQr}
                value={style.wifiSsid}
                onChange={(e) => setStyle({ ...style, wifiSsid: clampBytes(e.target.value, MAX_WIFI_SSID_BYTES) })}
                onBlur={() => save(style)}
              />
            )}
          </Field>
          <Field label={t("admin.wallSettings.wifiPassword")}>
            {(id) => (
              <div className="flex min-w-0 gap-2">
                <Input
                  id={id}
                  className="min-w-0"
                  type={showPassword ? "text" : "password"}
                  maxLength={MAX_WIFI_PASSWORD_BYTES}
                  autoComplete="off"
                  disabled={!style.wifiQr || style.wifiSecurity === "nopass"}
                  value={style.wifiPassword}
                  onChange={(e) => setStyle({ ...style, wifiPassword: clampBytes(e.target.value, MAX_WIFI_PASSWORD_BYTES) })}
                  onBlur={() => save(style)}
                />
                <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setShowPassword(!showPassword)} disabled={!style.wifiQr}>
                  {showPassword ? t("admin.wallSettings.wifiHidePassword") : t("admin.wallSettings.wifiShowPassword")}
                </button>
              </div>
            )}
          </Field>
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">{t("admin.wallSettings.wifiSecurity")}</p>
            <SegmentedControl
              name={t("admin.wallSettings.wifiSecurity")}
              value={style.wifiSecurity}
              options={WIFI_SECURITIES}
              onChange={(v) => set("wifiSecurity", v)}
              label={(v) => t(v === "WPA" ? "admin.wallSettings.wifiSecWPA" : v === "WEP" ? "admin.wallSettings.wifiSecWEP" : "admin.wallSettings.wifiSecNone")}
            />
          </div>
          <Switch label={t("admin.wallSettings.wifiHidden")} checked={style.wifiHidden} disabled={!style.wifiQr} onChange={(v) => set("wifiHidden", v)} />
        </div>
      </div>
      <StatusMessage message={message} />
    </Card>
  );
}
