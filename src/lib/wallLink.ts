import "server-only";
import { randomInt, timingSafeEqual } from "node:crypto";
import { eq, isNotNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { events, type EventRow } from "@/lib/db/schema";
import { apiError } from "@/lib/http";
import { randomToken } from "@/lib/security/ids";

/**
 * The TV wall link: `/wall/<key>` opens one event's wall without an admin
 * session. 28 characters over a 31-symbol alphabet is about 138 bits, so the
 * key cannot be guessed. Like the booth key it is kept as is (not hashed): the
 * admin must be able to show the link again. It grants reading that event's
 * wall and nothing else (see `wallShows` in policy.ts and `/api/wall/<key>`).
 */
export const WALL_KEY_LENGTH = 28;

/** Turns the wall link on, or gives it a new key: the previous link stops working at once. */
export function newWallKey(eventId: string): string {
  const key = randomToken(WALL_KEY_LENGTH);
  getDb().update(events).set({ wallKey: key }).where(eq(events.id, eventId)).run();
  return key;
}

/** Turns the link off; its short code goes with it, so it cannot come back to life with a later link. */
export function disableWallKey(eventId: string): void {
  getDb().update(events).set({ wallKey: null, tvCode: null }).where(eq(events.id, eventId)).run();
}

/**
 * The short TV code (`/tv/<code>`): six characters from an alphabet without the
 * look-alikes 0 O 1 I L, so it can be read off a screen and typed with a remote.
 * Only about 30 bits, so it is no secret: `/tv/` lookups are rate limited and the
 * code is optional (off by default). It always resolves to the event's current wall key.
 */
export const TV_CODE_LENGTH = 6;
export const TV_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateTvCode(): string {
  let code = "";
  for (let i = 0; i < TV_CODE_LENGTH; i++) code += TV_CODE_ALPHABET[randomInt(TV_CODE_ALPHABET.length)];
  return code;
}

/** Upper-case, or null when it cannot be a code (wrong length or characters). */
export function normalizeTvCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim().toUpperCase();
  return code.length === TV_CODE_LENGTH && [...code].every((c) => TV_CODE_ALPHABET.includes(c)) ? code : null;
}

/** Creates the event's short code, or replaces it. Returns null when the wall link is off (there is nothing to point at). */
export function newTvCode(eventId: string): string | null {
  const event = getDb().select().from(events).where(eq(events.id, eventId)).get();
  if (!event?.wallKey) return null;
  // A collision with another event's code is astronomically unlikely, but the column is unique: try again.
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateTvCode();
    try {
      getDb().update(events).set({ tvCode: code }).where(eq(events.id, eventId)).run();
      return code;
    } catch {
      // Unique constraint: next code.
    }
  }
  throw new Error("Could not create a TV code");
}

export function clearTvCode(eventId: string): void {
  getDb().update(events).set({ tvCode: null }).where(eq(events.id, eventId)).run();
}

/** The event whose short code this is and whose wall link is on; undefined otherwise. Case-insensitive. */
export function getEventByTvCode(input: unknown): EventRow | undefined {
  const code = normalizeTvCode(input);
  if (!code) return undefined;
  const event = getDb().select().from(events).where(eq(events.tvCode, code)).get();
  return event?.wallKey ? event : undefined;
}

/** Constant-time comparison of a stored key with a candidate. */
export function wallKeyMatches(stored: string | null, key: unknown): boolean {
  if (!stored || typeof key !== "string") return false;
  const a = Buffer.from(stored);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** For the read-only wall routes: an unknown, replaced or switched-off key answers 404, like a missing event. */
export async function requireWall(params: Promise<{ key: string }>): Promise<{ event: EventRow; denied: null } | { event: null; denied: NextResponse }> {
  const event = getEventByWallKey((await params).key);
  if (!event) return { event: null, denied: apiError("not_found", undefined, { "Cache-Control": "no-store" }) };
  return { event, denied: null };
}

/** The wall's JSON answers are never cached: a deleted photo must leave within seconds. */
export const wallJson = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

/**
 * The event this key opens, or undefined. Every event with a key is compared in
 * constant time (there are a handful), so the lookup leaks nothing by timing.
 */
export function getEventByWallKey(key: unknown): EventRow | undefined {
  if (typeof key !== "string" || key.length !== WALL_KEY_LENGTH) return undefined;
  const candidates = getDb().select().from(events).where(isNotNull(events.wallKey)).all();
  let found: EventRow | undefined;
  for (const event of candidates) if (wallKeyMatches(event.wallKey, key)) found = event;
  return found;
}
