#!/usr/bin/env python3
"""The album tools, for albums made without the PartyPicz app (or to look after any album).

  list                               every album, its address and photo count
  new-album "Jane & Harry" [FOLDER]  a new album from a folder of photos (default /photos)
  build-album SLUG [FOLDER]          rebuild an album from its folder (photos added or removed)
  level-music [SLUG]                 songs in /music-in, levelled, as the default music
                                     (or as SLUG's own music)
  reset-reactions SLUG               delete every love and like of one album
  delete-album SLUG                  delete one album: its address shows nothing from now on
"""
import os
import shutil
import subprocess
import sys

import albums
import server


def need_album(slug):
    if not albums.exists(slug):
        sys.exit(f"no album {slug!r} (see: list)")


def cmd_list(_args):
    rows = albums.list_albums()
    if not rows:
        print("no albums yet")
    for a in rows:
        state = "closed" if a["closed"] else "open"
        print(f"{a['slug']:<40} {a['photos']:>5} photos  {state:<6}  {a['url'] or '(set ALBUM_DOMAIN)'}  {a['title']}")


def cmd_new(args):
    if not args:
        sys.exit('usage: new-album "Jane & Harry" [FOLDER]')
    title, folder = args[0], (args[1] if len(args) > 1 else "/photos")
    slug = albums.create(title)
    order = albums.import_folder(slug, folder)
    if not order:
        albums.delete(slug)
        sys.exit(f"no photos found in {folder}")
    albums.publish(slug, order, {"title": title}, cover=order[0], gallery=order[1:5])
    print(f"built {len(order)} photos")
    print(f"album {slug}: {albums.album_url(slug) or '(set ALBUM_DOMAIN for its address)'}")
    print(f"words, pictures and closing date: {albums.path(slug, 'public', 'site', 'site.json')}")
    print(f"after changing them: build-album {slug}")


def cmd_build(args):
    if not args:
        sys.exit("usage: build-album SLUG [FOLDER]")
    slug, folder = args[0], (args[1] if len(args) > 1 else None)
    need_album(slug)
    if folder or albums.meta(slug).get("ref") is None:
        order = albums.import_folder(slug, folder or "/photos")  # a folder album: read the folder again
    else:
        order = albums.meta(slug).get("order", [])  # an album the app sent: its photos as they are
    if not order:
        sys.exit("no photos found")
    r = albums.publish(slug, order)
    print(f"built {r['photos']} photos" + (f"; skipped {len(r['skipped'])}" if r["skipped"] else ""))


def cmd_music(args):
    if args:
        need_album(args[0])
        out = albums.path(args[0], "public", "site", "music")
        if os.path.islink(out):
            os.remove(out)
    else:
        out = albums.MUSIC
    subprocess.run([sys.executable, "/app/level_music.py", "/music-in", out], check=True)
    albums.give(out)


def cmd_reset(args):
    if not args:
        sys.exit("usage: reset-reactions SLUG")
    need_album(args[0])
    server.forget_album(args[0])
    print(f"reactions of {args[0]} deleted")


def cmd_delete(args):
    if not args:
        sys.exit("usage: delete-album SLUG")
    need_album(args[0])
    albums.delete(args[0])
    server.forget_album(args[0])
    print(f"album {args[0]} deleted")


COMMANDS = {"list": cmd_list, "list-albums": cmd_list, "new-album": cmd_new, "build-album": cmd_build,
            "level-music": cmd_music, "reset-reactions": cmd_reset, "delete-album": cmd_delete}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip())
        sys.exit(0 if len(sys.argv) < 2 or sys.argv[1] in ("help", "-h", "--help") else 2)
    COMMANDS[sys.argv[1]](sys.argv[2:])
