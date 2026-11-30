import type { PhotoDto } from "@/lib/photos";

/** The newest `createdAt` among the photos, or undefined for an empty list. */
export function newestCreatedAt(...lists: PhotoDto[][]): number | undefined {
  let newest: number | undefined;
  for (const list of lists) for (const p of list) if (newest === undefined || p.createdAt > newest) newest = p.createdAt;
  return newest;
}

/**
 * Photos in `incoming` that `known` does not have, newest first, de-duplicated by id.
 * The poll asks for "this second and later", so it returns the newest photo already shown again.
 */
export function freshPhotos(incoming: PhotoDto[], ...known: PhotoDto[][]): PhotoDto[] {
  const seen = new Set<string>();
  for (const list of known) for (const p of list) seen.add(p.id);
  const fresh: PhotoDto[] = [];
  for (const p of incoming) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    fresh.push(p);
  }
  return fresh.sort((a, b) => b.createdAt - a.createdAt);
}

/** The oldest `createdAt` among the photos, or undefined for an empty list. */
export function oldestCreatedAt(...lists: PhotoDto[][]): number | undefined {
  let oldest: number | undefined;
  for (const list of lists) for (const p of list) if (oldest === undefined || p.createdAt < oldest) oldest = p.createdAt;
  return oldest;
}

/**
 * What the poll asks for. With photos loaded: everything from the oldest one up (new photos and
 * the state of the loaded ones). With none loaded, no `after`: the first page for the filter,
 * so the first uploads of an empty event, or of a filter that started empty, show up too.
 */
export function pollParams(oldest: number | undefined, reconcileLimit: number, pageSize: number): { after?: number; limit: number } {
  return oldest === undefined ? { limit: pageSize } : { after: oldest, limit: reconcileLimit };
}

/**
 * Ids in the loaded lists that the server no longer lists. `current` is the server's answer for
 * "this second and later" down to `from`: photos older than `from` were not asked about, and when
 * the answer is cut short (`truncated`) it only reaches back to its own oldest photo.
 */
export function removedIds(loaded: PhotoDto[][], current: PhotoDto[], from: number, truncated = false): string[] {
  // A cut-short answer may have dropped photos of its oldest second, so judge only those newer than it.
  const bound = truncated ? Math.max(from, oldestCreatedAt(current) ?? from) : from;
  const present = new Set(current.map((p) => p.id));
  const removed: string[] = [];
  for (const list of loaded) for (const p of list) if ((truncated ? p.createdAt > bound : p.createdAt >= bound) && !present.has(p.id)) removed.push(p.id);
  return removed;
}

/**
 * `list` without the photos in `removed`, and with the server's newer data for the ones still
 * there (status, favorite, flags). Order is kept; photos that are not in `current` stay as they are.
 */
export function reconcilePhotos(list: PhotoDto[], current: PhotoDto[], removed: string[]): PhotoDto[] {
  const gone = new Set(removed);
  const byId = new Map(current.map((p) => [p.id, p]));
  let changed = false;
  const next: PhotoDto[] = [];
  for (const p of list) {
    if (gone.has(p.id)) {
      changed = true;
      continue;
    }
    const now = byId.get(p.id);
    if (now && JSON.stringify(now) !== JSON.stringify(p)) {
      changed = true;
      next.push(now);
    } else next.push(p);
  }
  return changed ? next : list;
}

/** `fresh` on top of `list`, without repeating an id. */
export function prependPhotos(list: PhotoDto[], fresh: PhotoDto[]): PhotoDto[] {
  return fresh.length === 0 ? list : [...freshPhotos(fresh, list), ...list];
}
