import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { freshEnv } from "../helpers/env";

let env: Awaited<ReturnType<typeof freshEnv>>;
beforeEach(async () => (env = await freshEnv()));
afterEach(() => {
  vi.doUnmock("@/lib/auth/admin");
  env.cleanup();
});

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as never;
const get = (url: string) => new Request(`http://localhost${url}`);

/** One event with photos at known seconds: p1 (100, visible), p2 (200, hidden), p3 (200, visible), p4 (300, visible). */
async function setup(signedIn: boolean) {
  vi.doMock("@/lib/auth/admin", () => ({
    getAdmin: async () => (signedIn ? { id: "a", username: "admin", role: "owner", scope: { all: true } } : null),
  }));
  const events = await import("@/lib/events");
  const photos = await import("@/lib/photos");
  const { getDb } = await import("@/lib/db/client");
  const { photos: table } = await import("@/lib/db/schema");
  const event = events.createEvent({ name: "Party" });
  const add = (n: number, createdAt: number, status: "visible" | "pending" | "hidden") => {
    photos.insertPhoto({ id: uuid(n), eventId: event.id, guestId: "g", guestName: "Guest", width: 4, height: 3, bytes: 3, status });
    getDb().update(table).set({ createdAt }).where(eq(table.id, uuid(n))).run();
  };
  add(1, 100, "visible");
  add(2, 200, "hidden");
  add(3, 200, "visible");
  add(4, 300, "visible");
  const route = await import("@/app/api/admin/events/[id]/photos/route");
  const list = async (query: string) => {
    const res = await route.GET(get(`/api/admin/events/${event.id}/photos?${query}`), ctx(event.id));
    return { status: res.status, body: (await res.json()) as { photos?: { id: string }[] } };
  };
  return { list };
}

describe("admin photo list: after", () => {
  it("lists only photos from that second on, newest first", async () => {
    const { list } = await setup(true);
    const { body } = await list("after=200");
    // Inclusive: a photo of the newest second already shown may have a sibling. The client drops the ones it has.
    expect(body.photos?.map((p) => p.id)).toEqual([uuid(4), uuid(3), uuid(2)]);
    expect((await list("after=300")).body.photos?.map((p) => p.id)).toEqual([uuid(4)]);
    expect((await list("after=301")).body.photos).toEqual([]);
  });

  it("is ignored when absent, and respects the status filter", async () => {
    const { list } = await setup(true);
    expect((await list("")).body.photos).toHaveLength(4);
    expect((await list("status=hidden&after=100")).body.photos?.map((p) => p.id)).toEqual([uuid(2)]);
    expect((await list("status=visible&after=200")).body.photos?.map((p) => p.id)).toEqual([uuid(4), uuid(3)]);
    expect((await list("status=pending&after=0")).body.photos).toEqual([]);
  });

  it("is for admins only", async () => {
    const { list } = await setup(false);
    const res = await list("after=0");
    expect(res.status).toBe(401);
    expect(res.body.photos).toBeUndefined();
  });
});
