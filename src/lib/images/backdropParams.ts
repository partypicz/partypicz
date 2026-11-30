/**
 * How the softened wall backdrop is made. Kept apart from `backdrop.ts` so that
 * code that only needs the version (storage keys, URLs) does not load sharp.
 *
 * Bump `BACKDROP_VERSION` whenever the look changes: the version is part of the
 * stored file name and of the URL, so older backdrops are simply not found and
 * are regenerated on first request (see `ensureBackdrop`).
 */
export const BACKDROP_VERSION = 2;

/** A 16:9 thumbnail, stretched by the browser to fill a TV. */
export const BACKDROP_WIDTH = 320;
export const BACKDROP_HEIGHT = 180;

/** A strong blur for the size: after stretching to a 4K screen no blocks or detail show. */
export const BACKDROP_BLUR = 14;
/** Darker and calmer than the photo in front, so the two do not compete. */
export const BACKDROP_BRIGHTNESS = 0.4;
export const BACKDROP_SATURATION = 0.8;
/** High quality: the blurred image is smooth, but low quality adds 8x8 blocks that the stretch makes visible. */
export const BACKDROP_JPEG_QUALITY = 85;
