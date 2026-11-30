/** Where an "open the wall" button goes: the TV link when the event has one, else the signed-in admin preview. */
export function wallOpenHref(baseUrl: string, eventId: string, wallKey: string | null | undefined): string {
  return wallKey ? `${baseUrl}/wall/${wallKey}` : `/admin/events/${eventId}/wall`;
}

/** The site address (no path) taken from an event's guest URL, which looks like `<base>/e/<slug>`. */
export function baseFromEventUrl(url: string): string {
  const i = url.indexOf("/e/");
  return i === -1 ? "" : url.slice(0, i);
}
