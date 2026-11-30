import { describe, expect, it } from "vitest";
import { oldestCreatedAt, pollParams, reconcilePhotos, removedIds } from "@/components/admin/moderation/mergePhotos";
import type { PhotoDto } from "@/lib/photos";

const photo = (id: string, createdAt: number, extra: Partial<PhotoDto> = {}): PhotoDto => ({
  id,
  width: 10,
  height: 10,
  guestName: null,
  status: "visible",
  mine: false,
  challengeId: null,
  createdAt,
  ...extra,
});

describe("reconcile admin photos", () => {
  const loaded = [photo("e", 50), photo("d", 40), photo("c", 30), photo("b", 20), photo("a", 10)];

  it("finds the oldest createdAt", () => {
    expect(oldestCreatedAt([], loaded)).toBe(10);
    expect(oldestCreatedAt([])).toBeUndefined();
  });

  it("reports and removes loaded photos the server no longer lists", () => {
    const current = loaded.filter((p) => p.id !== "c" && p.id !== "e");
    const removed = removedIds([loaded], current, 10);
    expect(removed.sort()).toEqual(["c", "e"]);
    expect(reconcilePhotos(loaded, current, removed).map((p) => p.id)).toEqual(["d", "b", "a"]);
  });

  it("updates changed fields and keeps order", () => {
    const current = [photo("e", 50), photo("d", 40, { favorite: true }), photo("c", 30), photo("b", 20, { status: "hidden" }), photo("a", 10)];
    const next = reconcilePhotos(loaded, current, []);
    expect(next.map((p) => p.id)).toEqual(["e", "d", "c", "b", "a"]);
    expect(next[1].favorite).toBe(true);
    expect(next[3].status).toBe("hidden");
    expect(next[0]).toBe(loaded[0]);
  });

  it("polls from the oldest loaded photo, or for the first page when nothing is loaded", () => {
    expect(pollParams(10, 2000, 100)).toEqual({ after: 10, limit: 2000 });
    expect(pollParams(undefined, 2000, 100)).toEqual({ limit: 100 });
  });

  it("returns the same list when nothing changed", () => {
    expect(reconcilePhotos(loaded, [...loaded], [])).toBe(loaded);
  });

  it("leaves photos older than the asked range untouched", () => {
    const current = [photo("e", 50), photo("d", 40)];
    // The caller asked from 40 up, so older ones are not judged.
    expect(removedIds([loaded], current, 40)).toEqual([]);
  });

  it("when the answer is cut short, only judges photos within what it covers", () => {
    const current = [photo("e", 50), photo("d", 40)]; // truncated: reaches back to 40 only
    expect(removedIds([loaded], current, 10, true)).toEqual([]);
    expect(removedIds([[photo("e", 50), photo("x", 45), photo("d", 40)]], current, 10, true)).toEqual(["x"]);
  });

  it("when cut short, spares photos in the oldest second it reaches", () => {
    const current = [photo("e", 50), photo("d", 40)];
    expect(removedIds([[photo("e", 50), photo("d", 40), photo("d2", 40)]], current, 10, true)).toEqual([]);
  });

  it("does not touch photos in the same second as the lower bound when they are listed", () => {
    expect(removedIds([loaded], loaded, 10)).toEqual([]);
  });
});
