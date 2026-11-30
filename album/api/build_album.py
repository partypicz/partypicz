#!/usr/bin/env python3
"""Build the web album from a folder of photos.

  build_album.py [SRC] [OUT]      (defaults: /photos and /album)

SRC is any folder of photos: the event folder PartyPicz exported to Nextcloud,
or the unpacked ZIP downloaded from the admin. Sub-folders are included, after
the photos beside them. Photos are numbered in path order (PartyPicz exports are
named in upload order); a file that can't be read is skipped and reported.

Output, in OUT:
  thumb/<prefix>-NNNN.jpg   grid thumbnails (long edge 600)
  large/<prefix>-NNNN.jpg   screen copies (long edge 1600)
  orig/<prefix>-NNNN.jpg    full-size copies under neutral names (no guest names)
  photos.json               {"prefix", "zip", "zipBytes", "photos": [{n, w, h}]}
  <prefix>.zip              every full-size photo, for "Download all"

Env:
  ALBUM_NAME   names the files and the ZIP ("Jane & Harry" -> Jane-Harry-0001.jpg,
               Jane-Harry.zip). Default "photos".
  ALBUM_ZIP    false: no ZIP (saves disk space). Default true.

Every run rebuilds the album from scratch. Reactions are kept by photo number,
so rebuilding with photos added or removed in the middle moves them to other
photos: reset them (reset-reactions) when that happens.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
import zipfile
from concurrent.futures import ThreadPoolExecutor

PHOTO = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")


def slug(name):
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    s = re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-")
    return s[:60] or "photos"


def dims(path):
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True)
    w, h = r.stdout.strip().split(",")[:2]
    return int(w), int(h)


def resize(src, dst, edge, q):
    # Long edge = edge, never upscale. Metadata (GPS, camera, names) stripped.
    vf = (f"scale='if(gte(iw,ih),min({edge},iw),-2)':"
          f"'if(gte(iw,ih),-2,min({edge},ih))'")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-vf", vf,
                    "-map_metadata", "-1", "-q:v", str(q), dst], check=True, capture_output=True)


def full_size(src, dst):
    # JPEGs are copied as they are; anything else becomes a JPEG.
    if src.lower().endswith((".jpg", ".jpeg")):
        shutil.copyfile(src, dst)
    else:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src,
                        "-map_metadata", "-1", "-q:v", "2", dst], check=True, capture_output=True)


def find_photos(src):
    found = []
    for root, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for f in files:
            if f.lower().endswith(PHOTO) and not f.startswith("."):
                found.append(os.path.relpath(os.path.join(root, f), src))
    return sorted(found)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "/photos"
    out = sys.argv[2] if len(sys.argv) > 2 else "/album"
    prefix = slug(os.environ.get("ALBUM_NAME", "photos"))
    make_zip = os.environ.get("ALBUM_ZIP", "true").lower() not in ("0", "false", "no")

    names = find_photos(src)
    if not names:
        sys.exit(f"no photos found in {src}")

    # start clean: no stale photos or old ZIPs from an earlier build
    for d in ("thumb", "large", "orig"):
        shutil.rmtree(os.path.join(out, d), ignore_errors=True)
        os.makedirs(os.path.join(out, d))
    for f in os.listdir(out):
        if f.endswith(".zip") or f.endswith(".zip.part"):
            os.remove(os.path.join(out, f))

    skipped = []

    def one(item):
        n, name = item
        path = os.path.join(src, name)
        base = f"{prefix}-{n:04d}.jpg"
        try:
            full_size(path, os.path.join(out, "orig", base))
            resize(path, os.path.join(out, "thumb", base), 600, 5)
            resize(path, os.path.join(out, "large", base), 1600, 3)
            w, h = dims(os.path.join(out, "large", base))
        except subprocess.CalledProcessError:
            skipped.append(name)
            for d in ("thumb", "large", "orig"):
                try:
                    os.remove(os.path.join(out, d, base))
                except FileNotFoundError:
                    pass
            return None
        return {"n": n, "w": w, "h": h}

    with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        photos = [p for p in ex.map(one, enumerate(names, start=1)) if p]
    photos.sort(key=lambda p: p["n"])

    meta = {"prefix": prefix, "photos": photos}
    if make_zip:
        zname = f"{prefix}.zip"
        zpath = os.path.join(out, zname)
        tmp = zpath + ".part"
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
            for p in photos:
                base = f"{prefix}-{p['n']:04d}.jpg"
                z.write(os.path.join(out, "orig", base), f"{prefix}/{base}")
        os.replace(tmp, zpath)
        meta.update(zip=zname, zipBytes=os.path.getsize(zpath))

    tmp = os.path.join(out, "photos.json.part")
    with open(tmp, "w") as f:
        json.dump(meta, f, separators=(",", ":"))
    os.replace(tmp, os.path.join(out, "photos.json"))

    for name in skipped:
        print(f"skipped (could not read): {name}")
    size = f"; zip {meta['zipBytes'] // (1024 * 1024)} MB" if make_zip else ""
    print(f"built {len(photos)} photos{size}")


if __name__ == "__main__":
    main()
