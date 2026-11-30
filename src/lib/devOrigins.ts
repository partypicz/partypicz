/**
 * Hostnames `next dev` should accept `/_next/*` requests from (Next's
 * `allowedDevOrigins`). Without this, a browser opening the dev server by its
 * LAN address gets its client scripts blocked (403) and pages never hydrate.
 *
 * Built from the host of `PUBLIC_URL` plus the comma-separated `ALLOWED_DEV_ORIGINS`
 * (hostnames, or full origins whose host is used; `*.example.com` patterns are kept).
 * Only used by `next dev`: production builds ignore the setting.
 */
export function allowedDevOrigins(env: Record<string, string | undefined> = process.env): string[] {
  const hosts = new Set<string>();
  const add = (raw: string | undefined) => {
    const value = (raw ?? "").trim();
    if (!value) return;
    try {
      hosts.add(new URL(value.includes("://") ? value : `http://${value}`).hostname.toLowerCase());
    } catch {
      // Not a usable host: ignore it rather than break `next dev`.
    }
  };
  add(env.PUBLIC_URL);
  for (const item of (env.ALLOWED_DEV_ORIGINS ?? "").split(",")) add(item);
  return [...hosts];
}
