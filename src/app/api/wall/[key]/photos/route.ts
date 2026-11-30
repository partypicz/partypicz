import { listPhotos, toPhotoDto } from "@/lib/photos";
import { readWallStyle, WALL_PHOTO_LIMIT } from "@/lib/wall";
import { requireWall, wallJson } from "@/lib/wallLink";

/**
 * The event's visible photos, newest first, as the wall shows them: no hosts'
 * fields (favorites, downloads, blur flags). Pending and hidden photos are never
 * listed. With "favorites only" on in the wall style, only the favorites.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/wall/[key]/photos">) {
  const { event, denied } = await requireWall(params);
  if (denied) return denied;
  const rows = listPhotos(event, "album", { status: "visible", favorite: readWallStyle(event.wallStyle).favoritesOnly, limit: WALL_PHOTO_LIMIT });
  return wallJson({ photos: rows.map((p) => toPhotoDto(p, {})) });
}
