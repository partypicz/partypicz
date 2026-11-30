import sharp, { type Sharp } from "sharp";
import { BACKDROP_BLUR, BACKDROP_BRIGHTNESS, BACKDROP_HEIGHT, BACKDROP_JPEG_QUALITY, BACKDROP_SATURATION, BACKDROP_WIDTH } from "./backdropParams";

export { BACKDROP_HEIGHT, BACKDROP_VERSION, BACKDROP_WIDTH } from "./backdropParams";

/**
 * The softened background behind photos that don't fill a 16:9 screen: the photo
 * cropped to 16:9, shrunk, strongly blurred and darkened, as a small JPEG. Made
 * once on the server so the TV only has to scale a plain image, which is far
 * cheaper than a live CSS blur over a full-screen layer.
 */
export function makeBackdrop(input: Sharp | Buffer): Promise<Buffer> {
  const image = Buffer.isBuffer(input) ? sharp(input, { animated: false }) : input.clone();
  return image
    .resize(BACKDROP_WIDTH, BACKDROP_HEIGHT, { fit: "cover", position: "centre" })
    .blur(BACKDROP_BLUR)
    .modulate({ brightness: BACKDROP_BRIGHTNESS, saturation: BACKDROP_SATURATION })
    .jpeg({ quality: BACKDROP_JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}
