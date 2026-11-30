"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import type { PhotoDto } from "@/lib/photos";
import { freshPhotos, oldestCreatedAt, pollParams, prependPhotos, reconcilePhotos, removedIds } from "./mergePhotos";

export type PhotoFilter = "all" | "visible" | "pending" | "hidden" | "favorites" | "blurry" | "duplicates";

type Page = { photos: PhotoDto[]; nextCursor: number | null };

const POLL_MS = 5000;
const PAGE_SIZE = 100;
/** The poll covers the loaded range in one request, up to this many photos (the API's cap). */
const RECONCILE_LIMIT = 2000;
/** Scrolled further down than this, new photos wait behind a button instead of pushing the grid. */
const TOP_SLACK_PX = 200;

/**
 * Paginated admin photo list for one event and one status filter. It also checks
 * for newer photos every few seconds while the page is visible and `paused` is
 * false. At the top of the page they are added to the list; further down they
 * wait in `incoming` until `showIncoming` is called, so the grid never jumps.
 * The same poll drops loaded photos the server no longer lists (deleted, hidden,
 * or otherwise outside the filter), refreshes changed ones, and reports the
 * dropped ids to `onRemoved`.
 */
export function useAdminPhotos(eventId: string, filter: PhotoFilter, challengeId = "", spotId = "", paused = false, onRemoved?: (ids: string[]) => void) {
  const onRemovedRef = useRef(onRemoved);
  useEffect(() => {
    onRemovedRef.current = onRemoved;
  });
  const [photos, setPhotos] = useState<PhotoDto[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [incoming, setIncoming] = useState<PhotoDto[]>([]);
  const latest = useRef({ photos, incoming, paused });
  // The poll reads the newest state through this ref, so it does not restart on every change.
  useEffect(() => {
    latest.current = { photos, incoming, paused };
  });

  const query = useCallback(() => {
    const q = new URLSearchParams();
    if (filter === "favorites") q.set("favorites", "1");
    else if (filter === "blurry" || filter === "duplicates") q.set("flag", filter);
    else if (filter !== "all") q.set("status", filter);
    if (challengeId) q.set("challenge", challengeId);
    if (spotId) q.set("spot", spotId);
    return q;
  }, [filter, challengeId, spotId]);

  const fetchPage = useCallback(
    (before?: number) => {
      const q = query();
      if (before) q.set("before", String(before));
      return api<Page>(`/api/admin/events/${eventId}/photos?${q}`).catch((): Page => ({ photos: [], nextCursor: null }));
    },
    [eventId, query],
  );

  const reload = useCallback(
    () =>
      fetchPage().then((data) => {
        setPhotos(data.photos);
        setCursor(data.nextCursor);
        setIncoming([]);
        setLoading(false);
      }),
    [fetchPage],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  // Light poll for photos newer than the newest one known (shown or waiting).
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      const { photos: shown, incoming: waiting, paused: isPaused } = latest.current;
      // Ask for everything from the oldest loaded photo up: that finds new photos and
      // shows which loaded ones were deleted or no longer match the filter.
      // With nothing loaded (an empty event, or all photos gone) it fetches the first page instead.
      const from = oldestCreatedAt(shown, waiting);
      if (document.visibilityState === "visible" && !isPaused) {
        const q = query();
        const params = pollParams(from, RECONCILE_LIMIT, PAGE_SIZE);
        if (params.after !== undefined) q.set("after", String(params.after));
        q.set("limit", String(params.limit));
        try {
          const data = await api<Page>(`/api/admin/events/${eventId}/photos?${q}`);
          // Skip a result that went stale: the filter changed or an action started meanwhile.
          if (!stopped && !latest.current.paused) {
            const { photos: nowShown, incoming: nowWaiting } = latest.current;
            const fresh = freshPhotos(data.photos, nowShown, nowWaiting);
            if (fresh.length >= PAGE_SIZE) void reload(); // more than one page arrived: start over
            else {
              const removed = from === undefined ? [] : removedIds([nowShown, nowWaiting], data.photos, from, data.photos.length >= RECONCILE_LIMIT);
              if (removed.length > 0) onRemovedRef.current?.(removed);
              setPhotos((list) => reconcilePhotos(list, data.photos, removed));
              setIncoming((list) => reconcilePhotos(list, data.photos, removed));
              if (fresh.length > 0) {
                if (window.scrollY <= TOP_SLACK_PX) setPhotos((list) => prependPhotos(list, fresh));
                else setIncoming((list) => prependPhotos(list, fresh));
              }
            }
          }
        } catch {
          // Offline or signed out: try again at the next tick.
        }
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [eventId, query, reload]);

  function showIncoming() {
    setPhotos((list) => prependPhotos(list, latest.current.incoming));
    setIncoming([]);
  }

  async function loadMore() {
    if (cursor === null) return;
    setLoading(true);
    const data = await fetchPage(cursor);
    setPhotos((list) => [...list, ...freshPhotos(data.photos, list)]);
    setCursor(data.nextCursor);
    setLoading(false);
  }

  return { photos, cursor, loading, setLoading, reload, loadMore, incoming: incoming.length, showIncoming };
}
