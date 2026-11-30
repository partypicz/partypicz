import "server-only";
import type { EventRow } from "@/lib/db/schema";
import { getEventById, updateEvent } from "@/lib/events";
import { endEvent, type EndResult } from "@/lib/mail/automation";
import { processOutbox } from "@/lib/mail/outbox";
import { mailEnabled } from "@/lib/mail/settings";

/**
 * "End the event now": closes uploads and runs the end-of-event automation
 * immediately instead of waiting for the scheduled closing time. Null when the
 * event had already ended.
 */
export function endEventNow(event: EventRow): { event: EventRow; result: EndResult } | null {
  if (event.endedAt) return null;
  const closed = updateEvent(event.id, { uploadsOpen: false, uploadsCloseAt: event.uploadsCloseAt ?? Date.now() })!;
  const result = endEvent(closed);
  if (mailEnabled()) void processOutbox().catch((error) => console.error("[mail]", error));
  return result ? { event: getEventById(event.id)!, result } : null;
}
