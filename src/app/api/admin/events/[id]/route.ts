import { NextResponse } from "next/server";
import { deleteWebAlbum } from "@/lib/webAlbum";
import { deleteEvent, qrVersion, toAdminEvent, updateEvent } from "@/lib/events";
import { apiError, readJson, requireEventAdmin } from "@/lib/http";
import { parseEventInput } from "@/lib/validation";

type Context = RouteContext<"/api/admin/events/[id]">;

export async function GET(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  return NextResponse.json({ event: { ...toAdminEvent(event), qrVersion: qrVersion(event) } });
}

export async function PATCH(request: Request, { params }: Context) {
  const { event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  const parsed = parseEventInput(await readJson(request), true);
  if (!parsed.ok) return apiError("bad_request", parsed.errors);
  return NextResponse.json({ event: toAdminEvent(updateEvent(event.id, parsed.value)!) });
}

/** Owners only: deleting an event removes every photo, an organizer can't do that alone. */
export async function DELETE(request: Request, { params }: Context) {
  const { admin, event, denied } = await requireEventAdmin(request, (await params).id);
  if (denied) return denied;
  if (admin.role !== "owner") return apiError("forbidden");
  // Its album goes too (best effort: an album server that is down keeps it, to delete with its tools).
  await deleteWebAlbum(event.id).catch((error) => console.error("[album]", (error as Error).message));
  await deleteEvent(event.id);
  return NextResponse.json({ ok: true });
}
