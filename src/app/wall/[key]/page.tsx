import { notFound } from "next/navigation";
import { LiveWall } from "@/components/admin/LiveWall";
import { EventTheme } from "@/components/EventTheme";
import { readChallenges } from "@/lib/challenges";
import { readWallStyle, tvWallStyle } from "@/lib/wall";
import { getEventByWallKey } from "@/lib/wallLink";
import { eventUrl } from "@/lib/urls";

export const dynamic = "force-dynamic";
// The key is in the URL: keep it out of any Referer sent from this page.
export const metadata = { referrer: "no-referrer", robots: { index: false, follow: false } };

/**
 * The TV wall: opens with the wall link alone (no admin session) and reads only
 * this event's wall through `/api/wall/<key>`. No sound, ever (see LiveWall).
 * An unknown, replaced or switched-off key is a plain 404.
 */
export default async function TvWallPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const event = getEventByWallKey(key);
  if (!event) notFound();
  return (
    <EventTheme color={event.accentColor}>
      <LiveWall
        eventId={event.id}
        eventName={event.name}
        joinUrl={await eventUrl(event.slug)}
        initialStyle={tvWallStyle(readWallStyle(event.wallStyle))}
        challenges={readChallenges(event.challenges)}
        wallKey={key}
      />
    </EventTheme>
  );
}
