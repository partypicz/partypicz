import { NextResponse } from "next/server";
import { endEventNow } from "@/lib/endNow";
import { getEventById, toAdminEvent } from "@/lib/events";
import { apiError, requireEventAdmin } from "@/lib/http";

/**
 * "End the event now": closes uploads and runs the end-of-event automation
 * immediately instead of waiting for the scheduled closing time.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/admin/events/[id]/end">) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  if (event.endedAt) return apiError("bad_request", { event: "already_ended" });
  const ended = endEventNow(event);
  return NextResponse.json({ event: toAdminEvent(getEventById(event.id)!), result: ended?.result ?? null });
}
