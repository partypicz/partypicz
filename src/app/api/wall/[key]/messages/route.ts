import { listMessages, toMessageDto } from "@/lib/messages";
import { readWallStyle } from "@/lib/wall";
import { requireWall, wallJson } from "@/lib/wallLink";

/**
 * Visible guestbook messages, text only, and only when the wall style shows
 * them. A voice note is never offered: its URL is removed, the wall plays no audio.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/wall/[key]/messages">) {
  const { event, denied } = await requireWall(params);
  if (denied) return denied;
  if (!event.guestbookEnabled || !readWallStyle(event.wallStyle).showMessages) return wallJson({ messages: [] });
  const rows = listMessages(event, "book", { status: "visible", limit: 50 });
  return wallJson({ messages: rows.map((m) => ({ ...toMessageDto(m, {}), audio: null, audioSeconds: null })) });
}
