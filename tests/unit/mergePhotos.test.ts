import { describe, expect, it } from "vitest";
import { freshPhotos, newestCreatedAt, prependPhotos } from "@/components/admin/moderation/mergePhotos";
import type { PhotoDto } from "@/lib/photos";

const photo = (id: string, createdAt: number): PhotoDto => ({ id, width: 4, height: 3, guestName: null, status: "visible", mine: false, challengeId: null, createdAt });

describe("admin photo list merge", () => {
  it("finds the newest createdAt across lists, or nothing", () => {
    expect(newestCreatedAt([], [])).toBeUndefined();
    expect(newestCreatedAt([photo("a", 5), photo("b", 9)], [photo("c", 7)])).toBe(9);
  });

  it("keeps only photos not already known, de-duplicated, newest first", () => {
    const shown = [photo("b", 9), photo("a", 5)];
    const waiting = [photo("w", 10)];
    const incoming = [photo("b", 9), photo("n1", 11), photo("w", 10), photo("n2", 12), photo("n1", 11)];
    expect(freshPhotos(incoming, shown, waiting).map((p) => p.id)).toEqual(["n2", "n1"]);
  });

  it("prepends without repeating an id and returns the same list when nothing is new", () => {
    const list = [photo("b", 9), photo("a", 5)];
    expect(prependPhotos(list, [])).toBe(list);
    expect(prependPhotos(list, [photo("c", 11), photo("b", 9)]).map((p) => p.id)).toEqual(["c", "b", "a"]);
  });
});
