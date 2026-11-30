#!/usr/bin/env python3
"""PartyPicz albums: one server, many albums, each at its own address.

Every album lives in its own folder, ALBUMS_DIR/<slug>/, and is served at
https://<slug>.<ALBUM_DOMAIN>. Nothing is shared between albums but the default
music (ALBUMS_DIR/_music), so a guest of one album never reaches another's photos.

  <slug>/album.json          the album's own record (event reference, photo order)
  <slug>/source/<id>.jpg     the full-size photos, as received (kept for rebuilds)
  <slug>/cache/<id>.*        thumbnails and screen copies, made once per photo
  <slug>/closed              present once closesAt has passed (the album shows only its thank-you)
  <slug>/public/             what the web server serves for this album:
      index.html, album/index.html     the pages, with this album's link previews
      site/site.json, site/img/        words and pictures
      site/music -> ../../../_music    the default songs (or the album's own folder)
      album/photos/                    thumb/ large/ orig/ photos.json <name>.zip

A slug is the album's name and a random tag: "Jane & Harry" -> jane-harry-7k3q.
The tag makes the address impossible to guess from the names, and a new album
never gets an old one's address.
"""
import datetime
import hashlib
import html
import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
import unicodedata
import zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = os.environ.get("ALBUMS_DIR", "/albums")
ENGINE = os.environ.get("ENGINE_DIR", "/app/engine")
DOMAIN = os.environ.get("ALBUM_DOMAIN", "").strip().strip(".").lower()
SCHEME = os.environ.get("ALBUM_SCHEME", "https")
MUSIC = os.path.join(ROOT, "_music")
SAMPLE_SLUG = "jane-harry-sample"

SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
PID_RE = re.compile(r"^[A-Za-z0-9-]{1,64}$")
TAG_CHARS = "abcdefghjkmnpqrstuvwxyz23456789"  # no 0/o, 1/l/i: easy to read out
PHOTO_EXT = (".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif")

# slug -> {"state": "building"|"done"|"failed", "done", "total", "error", "skipped"}
jobs = {}
jobs_lock = threading.Lock()
album_locks = {}


def lock_for(slug):
    with jobs_lock:
        return album_locks.setdefault(slug, threading.Lock())


# ---------------------------------------------------------------- names

def valid_slug(slug):
    return isinstance(slug, str) and bool(SLUG_RE.match(slug))


def valid_pid(pid):
    return isinstance(pid, str) and bool(PID_RE.match(pid))


def ascii_words(name):
    s = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9]+", "-", s).strip("-")


def slugify(name):
    return ascii_words(name).lower()[:40].strip("-") or "album"


def file_prefix(name):
    """'Jane & Harry' -> 'Jane-Harry': the photo files' and the ZIP's names."""
    return ascii_words(name)[:60].strip("-") or "photos"


def new_slug(name):
    base = slugify(name)
    while True:
        slug = f"{base}-{''.join(secrets.choice(TAG_CHARS) for _ in range(4))}"
        if not os.path.exists(os.path.join(ROOT, slug)):
            return slug


def album_url(slug):
    return f"{SCHEME}://{slug}.{DOMAIN}" if DOMAIN else ""


def path(slug, *parts):
    if not valid_slug(slug):
        raise ValueError("bad album name")
    return os.path.join(ROOT, slug, *parts)


def exists(slug):
    return valid_slug(slug) and os.path.isfile(path(slug, "album.json"))


def is_closed(slug):
    return os.path.exists(path(slug, "closed"))


# ---------------------------------------------------------------- records

def read_json(p, default=None):
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_json(p, obj, pretty=False):
    tmp = p + ".part"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2 if pretty else None,
                  separators=None if pretty else (",", ":"))
        if pretty:
            f.write("\n")
    os.replace(tmp, p)


def meta(slug):
    return read_json(path(slug, "album.json"), {})


def list_albums():
    out = []
    try:
        names = sorted(os.listdir(ROOT))
    except FileNotFoundError:
        return out
    for slug in names:
        if exists(slug):
            m = meta(slug)
            site = read_json(path(slug, "public", "site", "site.json"), {})
            out.append({"slug": slug, "url": album_url(slug), "title": site.get("title", ""),
                        "ref": m.get("ref"), "photos": len(m.get("order", [])),
                        "closesAt": site.get("closesAt", ""), "closed": is_closed(slug),
                        "publishedAt": m.get("publishedAt")})
    return out


def create(title, ref=None):
    """A new, empty album with a fresh address. `ref`: the app's event id."""
    os.makedirs(ROOT, exist_ok=True)
    slug = new_slug(title)
    os.makedirs(path(slug, "source"))
    write_json(path(slug, "album.json"), {"slug": slug, "ref": ref, "title": title,
                                          "createdAt": int(time.time() * 1000), "order": []})
    return slug


def delete(slug):
    """The album, its photos and its folder: its address shows nothing from now on."""
    if not exists(slug):
        return False
    with lock_for(slug):
        shutil.rmtree(path(slug))
    with jobs_lock:
        jobs.pop(slug, None)
    return True


def save_source(slug, pid, stream, length):
    """Stores one full-size photo the app sends (`length` bytes from `stream`)."""
    if not valid_pid(pid):
        raise ValueError("bad photo id")
    dst = path(slug, "source", f"{pid}.jpg")
    tmp = dst + ".part"
    left = length
    with open(tmp, "wb") as f:
        while left > 0:
            chunk = stream.read(min(left, 1 << 20))
            if not chunk:
                raise ValueError("upload cut short")
            f.write(chunk)
            left -= len(chunk)
    os.replace(tmp, dst)


def source_ids(slug):
    try:
        return sorted(f[:-4] for f in os.listdir(path(slug, "source")) if f.endswith(".jpg"))
    except FileNotFoundError:
        return []


# ---------------------------------------------------------------- closing

def parse_time(value):
    """ISO time with its offset (2027-07-31T23:59:59+01:00 or ...Z) -> epoch seconds, or None."""
    if not value:
        return None
    try:
        t = datetime.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if t.tzinfo is None:
        return None
    return t.timestamp()


def check_closed(slug, now=None):
    """Creates or removes the `closed` marker from site.json's closesAt. True when closed."""
    site = read_json(path(slug, "public", "site", "site.json"), {})
    at = parse_time(site.get("closesAt"))
    marker = path(slug, "closed")
    closed = at is not None and (now or time.time()) >= at
    if closed and not os.path.exists(marker):
        open(marker, "w").close()
        print(f"{slug}: closed (closesAt {site.get('closesAt')})", flush=True)
    elif not closed and os.path.exists(marker):
        os.remove(marker)
        print(f"{slug}: open again", flush=True)
    return closed


def check_all_closed():
    for a in list_albums():
        try:
            check_closed(a["slug"])
        except OSError:
            pass


# ---------------------------------------------------------------- images

def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *args], check=True, capture_output=True)


def dims(p):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=width,height", "-of", "csv=p=0", p],
                       capture_output=True, text=True, check=True)
    w, h = r.stdout.strip().split(",")[:2]
    return int(w), int(h)


def resize(src, dst, edge, q):
    # Long edge = edge, never upscale; turned the right way up; metadata stripped.
    vf = (f"scale='if(gte(iw,ih),min({edge},iw),-2)':"
          f"'if(gte(iw,ih),-2,min({edge},ih))'")
    ffmpeg("-i", src, "-vf", vf, "-map_metadata", "-1", "-q:v", str(q), dst)


def cached(slug, pid):
    """Thumbnail, screen copy and size of one photo: made once, reused by every rebuild."""
    src = path(slug, "source", f"{pid}.jpg")
    thumb, large, info = (path(slug, "cache", f"{pid}.{x}") for x in ("t.jpg", "l.jpg", "json"))
    got = read_json(info)
    if got and os.path.exists(thumb) and os.path.exists(large) and got.get("mtime") == os.path.getmtime(src):
        return got
    resize(src, thumb + ".part.jpg", 600, 5)
    resize(src, large + ".part.jpg", 1600, 3)
    w, h = dims(large + ".part.jpg")
    os.replace(thumb + ".part.jpg", thumb)
    os.replace(large + ".part.jpg", large)
    got = {"w": w, "h": h, "mtime": os.path.getmtime(src)}
    write_json(info, got)
    return got


def link(src, dst):
    try:
        os.link(src, dst)
    except OSError:
        shutil.copyfile(src, dst)


# ---------------------------------------------------------------- pages

def render_pages(slug):
    """The two pages, with this album's title, words and picture in the link previews."""
    pub = path(slug, "public")
    site = read_json(os.path.join(pub, "site", "site.json"), {})
    title = site.get("title") or "Our photos"
    desc = site.get("message") or title
    url = album_url(slug)
    img = site.get("shareImage") or (site.get("cover") or {}).get("image") or ""
    for tpl, out, page, rel in (("index.html", "index.html", "/", "site/"),
                                ("album/index.html", "album/index.html", "/album/", "../site/")):
        with open(os.path.join(ENGINE, tpl), encoding="utf-8") as f:
            text = f.read()
        picture = ((f"{url}/site/{img}" if url else rel + img) + (f"?v={site['v']}" if site.get("v") else "")) if img else ""
        for key, value in (("__TITLE__", title), ("__DESCRIPTION__", desc),
                           ("__IMAGE__", picture), ("__URL__", url + page if url else "")):
            text = text.replace(key, html.escape(value, quote=True))
        os.makedirs(os.path.dirname(os.path.join(pub, out)), exist_ok=True)
        with open(os.path.join(pub, out) + ".part", "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(os.path.join(pub, out) + ".part", os.path.join(pub, out))
    shutil.copyfile(os.path.join(ENGINE, "favicon.svg"), os.path.join(pub, "favicon.svg"))


def ensure_music(slug):
    """An album without songs of its own plays the default ones."""
    music = path(slug, "public", "site", "music")
    if not os.path.lexists(music):
        os.symlink("../../../_music", music)


# ---------------------------------------------------------------- an album's own music

AUDIO_EXT = (".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac", ".webm")


def music_state(slug):
    """{"mode": "default"|"own"|"none", "tracks": [{"file", "title"}]}"""
    music = path(slug, "public", "site", "music")
    if os.path.islink(music) or not os.path.isdir(music):
        return {"mode": "default", "tracks": read_json(os.path.join(MUSIC, "tracks.json"), []) or []}
    tracks = read_json(os.path.join(music, "tracks.json"), []) or []
    return {"mode": "own" if tracks else "none", "tracks": tracks}


def own_music_dir(slug):
    """The album's own music folder (made empty, in place of the default songs, when needed)."""
    music = path(slug, "public", "site", "music")
    if os.path.islink(music):
        os.remove(music)
    if not os.path.isdir(music):
        os.makedirs(music)
        write_json(os.path.join(music, "tracks.json"), [], pretty=True)
    return music


def set_music_mode(slug, mode):
    """`default`: the default songs; `none`: no music (the buttons hide). Own songs are removed."""
    with lock_for(slug):
        music = path(slug, "public", "site", "music")
        if os.path.islink(music):
            os.remove(music)
        elif os.path.isdir(music):
            shutil.rmtree(music)
        if mode == "default":
            ensure_music(slug)
        else:
            own_music_dir(slug)
        give(path(slug, "public", "site"))
    return music_state(slug)


def add_song(slug, name, stream, length):
    """Levels one song (same loudness as every other) and adds it to the album's own playlist."""
    import level_music
    ext = os.path.splitext(name or "")[1].lower()
    if ext not in AUDIO_EXT:
        raise ValueError("not a song: mp3, m4a, aac, ogg, opus, wav or flac")
    with lock_for(slug):
        music = own_music_dir(slug)
        tmp = os.path.join(music, f".upload{ext}")
        left = length
        with open(tmp, "wb") as f:
            while left > 0:
                chunk = stream.read(min(left, 1 << 20))
                if not chunk:
                    raise ValueError("upload cut short")
                f.write(chunk)
                left -= len(chunk)
        tracks = read_json(os.path.join(music, "tracks.json"), []) or []
        # A new name for every song, never reused: a cached copy of an old song can't play in its place.
        file = f"{len(tracks) + 1:02d}-{secrets.token_hex(3)}.mp3"
        try:
            level_music.level(tmp, os.path.join(music, file))
        except (subprocess.CalledProcessError, ValueError, KeyError):
            raise ValueError("this file could not be read as a song")
        finally:
            os.remove(tmp)
        tracks.append({"file": file, "title": level_music.title_of(os.path.basename(name))[:120]})
        write_json(os.path.join(music, "tracks.json"), tracks, pretty=True)
        give(music)
    return music_state(slug)


def remove_song(slug, file):
    with lock_for(slug):
        music = path(slug, "public", "site", "music")
        if os.path.islink(music) or not os.path.isdir(music):
            return music_state(slug)
        tracks = read_json(os.path.join(music, "tracks.json"), []) or []
        keep = [t for t in tracks if t.get("file") != file]
        if len(keep) != len(tracks) and re.fullmatch(r"\d{2,3}(-[0-9a-f]{6})?\.mp3", file or ""):
            try:
                os.remove(os.path.join(music, file))
            except FileNotFoundError:
                pass
        write_json(os.path.join(music, "tracks.json"), keep, pretty=True)
    return music_state(slug)


def ensure_default_music():
    if not os.path.isdir(MUSIC):
        shutil.copytree(os.path.join(ENGINE, "site", "music"), MUSIC)


# ---------------------------------------------------------------- publishing

SITE_FIELDS = ("title", "subtitle", "eyebrow", "date", "message", "message2", "thanks",
               "closesAt", "closedMessage", "accent", "locale", "labels")


def clean_site(site):
    out = {}
    for k in SITE_FIELDS:
        v = site.get(k)
        if k == "labels":
            if isinstance(v, dict):
                out[k] = {str(a)[:40]: str(b)[:200] for a, b in list(v.items())[:60] if isinstance(b, str)}
        elif isinstance(v, str):
            out[k] = v.strip()[:2000]
    return out


def publish(slug, order, site=None, cover=None, gallery=()):
    """Builds the album from its stored photos, in `order` (photo ids).

    `site`: the words (title, message, closesAt...); None keeps the album's
    current site.json and pictures. `cover`, `gallery`: photo ids whose screen
    copies become the landing page's pictures. Photos no longer in `order` are
    removed. Loves and likes follow each photo by its id, whatever its new place.
    """
    with lock_for(slug):
        return _publish(slug, order, site, cover, list(gallery))


def _set_job(slug, **kw):
    with jobs_lock:
        jobs.setdefault(slug, {}).update(kw)


def job(slug):
    with jobs_lock:
        return dict(jobs.get(slug) or {})


def _publish(slug, order, site, cover, gallery):
    m = meta(slug)
    have = set(source_ids(slug))
    order = [p for p in dict.fromkeys(order) if valid_pid(p) and p in have]
    _set_job(slug, state="building", done=0, total=len(order), error=None, skipped=[])
    os.makedirs(path(slug, "cache"), exist_ok=True)
    pub = path(slug, "public")
    os.makedirs(os.path.join(pub, "site", "img"), exist_ok=True)
    os.makedirs(os.path.join(pub, "album"), exist_ok=True)

    # 1. thumbnails and screen copies (only for photos new since the last build)
    done = [0]
    skipped = []

    def one(pid):
        try:
            return pid, cached(slug, pid)
        except (subprocess.CalledProcessError, ValueError, OSError):
            skipped.append(pid)
            return pid, None
        finally:
            done[0] += 1
            _set_job(slug, done=done[0])

    with ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        made = dict(ex.map(one, order))
    order = [p for p in order if made.get(p)]

    # 2. the words and pictures
    site_path = os.path.join(pub, "site", "site.json")
    if site is not None:
        # The app sends the words it knows; anything added by hand (subtitle,
        # labels, closedMessage...) stays from the album's current site.json.
        old = read_json(site_path, {}) or {}
        s = {k: old[k] for k in ("subtitle", "message2", "thanks", "closedMessage", "labels") if k in old}
        s.update(clean_site(site))
        img = os.path.join(pub, "site", "img")
        for f in os.listdir(img):
            os.remove(os.path.join(img, f))
        picks = [p for p in [cover, *gallery] if p in made and made[p]]
        if picks:
            shutil.copyfile(path(slug, "cache", f"{picks[0]}.l.jpg"), os.path.join(img, "cover.jpg"))
            s["cover"] = {"image": "img/cover.jpg", "caption": ""}
            s["gallery"] = []
            for i, p in enumerate(picks[1:5], start=1):
                shutil.copyfile(path(slug, "cache", f"{p}.l.jpg"), os.path.join(img, f"photo-{i}.jpg"))
                s["gallery"].append({"image": f"img/photo-{i}.jpg", "caption": ""})
        write_json(site_path, s, pretty=True)
        m["title"] = s.get("title") or m.get("title")
    elif not os.path.exists(site_path):
        write_json(site_path, {"title": m.get("title") or "Our photos"}, pretty=True)
    ensure_music(slug)

    # 3. the album: numbered files, photo list and ZIP, swapped in whole
    prefix = file_prefix(read_json(site_path, {}).get("title") or m.get("title") or "photos")
    nxt = os.path.join(pub, "album", "photos.next")
    shutil.rmtree(nxt, ignore_errors=True)
    for d in ("thumb", "large", "orig"):
        os.makedirs(os.path.join(nxt, d))
    photos = []
    for n, pid in enumerate(order, start=1):
        base = f"{prefix}-{n:04d}.jpg"
        link(path(slug, "cache", f"{pid}.t.jpg"), os.path.join(nxt, "thumb", base))
        link(path(slug, "cache", f"{pid}.l.jpg"), os.path.join(nxt, "large", base))
        link(path(slug, "source", f"{pid}.jpg"), os.path.join(nxt, "orig", base))
        photos.append({"n": n, "w": made[pid]["w"], "h": made[pid]["h"], "id": pid})
    # The version: pages add it to every file's address, so a changed album is never served
    # from a copy cached under the same name (a proxy or CDN may keep files for hours).
    version = format(int(time.time() * 1000), "x")
    listing = {"prefix": prefix, "v": version, "photos": photos}
    if photos and os.environ.get("ALBUM_ZIP", "true").lower() not in ("0", "false", "no"):
        zname = f"{prefix}.zip"
        with zipfile.ZipFile(os.path.join(nxt, zname), "w", zipfile.ZIP_STORED) as z:
            for p in photos:
                base = f"{prefix}-{p['n']:04d}.jpg"
                z.write(os.path.join(nxt, "orig", base), f"{prefix}/{base}")
        listing.update(zip=zname, zipBytes=os.path.getsize(os.path.join(nxt, zname)))
    write_json(os.path.join(nxt, "photos.json"), listing)
    cur = os.path.join(pub, "album", "photos")
    old = os.path.join(pub, "album", "photos.old")
    shutil.rmtree(old, ignore_errors=True)
    if os.path.exists(cur):
        os.replace(cur, old)
    os.replace(nxt, cur)
    shutil.rmtree(old, ignore_errors=True)

    # 4. pages, closing, and the photos that left the album
    site_now = read_json(site_path, {}) or {}
    site_now["v"] = version
    write_json(site_path, site_now, pretty=True)
    render_pages(slug)
    check_closed(slug)
    keep = set(order)
    for pid in have - keep:
        for f in (path(slug, "source", f"{pid}.jpg"), *(path(slug, "cache", f"{pid}.{x}") for x in ("t.jpg", "l.jpg", "json"))):
            try:
                os.remove(f)
            except FileNotFoundError:
                pass
    m.update(order=order, publishedAt=int(time.time() * 1000))
    write_json(path(slug, "album.json"), m)
    give(path(slug))
    _set_job(slug, state="done", done=len(order), total=len(order), skipped=skipped)
    return {"photos": len(order), "skipped": skipped}


def publish_in_background(slug, order, site=None, cover=None, gallery=()):
    _set_job(slug, state="building", done=0, total=len(order), error=None, skipped=[])

    def run():
        try:
            publish(slug, order, site, cover, gallery)
        except Exception as e:  # reported to the app, which shows it
            _set_job(slug, state="failed", error=str(e)[:300])
            print(f"{slug}: publishing failed: {e}", flush=True)
    threading.Thread(target=run, daemon=True).start()


def give(folder):
    """Files the tools write belong to PUID:PGID when given, so they can be managed on the host."""
    uid = os.environ.get("PUID")
    if not uid:
        return
    gid = int(os.environ.get("PGID") or uid)
    for root, dirs, files in os.walk(folder):
        for name in [*dirs, *files]:
            try:
                os.lchown(os.path.join(root, name), int(uid), gid)
            except OSError:
                pass
    try:
        os.lchown(folder, int(uid), gid)
    except OSError:
        pass


# ---------------------------------------------------------------- from a folder

def import_folder(slug, folder):
    """Copies every photo under `folder` into the album (sub-folders after the photos beside them).

    Each photo's id comes from its path, so building again from the same folder
    keeps every love and like on its photo. Returns the ids in path order.
    """
    found = []
    for root, dirs, files in os.walk(folder):
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for f in files:
            if f.lower().endswith(PHOTO_EXT) and not f.startswith("."):
                found.append(os.path.relpath(os.path.join(root, f), folder))
    order = []
    for rel in sorted(found):
        pid = hashlib.sha1(rel.encode()).hexdigest()[:20]
        src, dst = os.path.join(folder, rel), path(slug, "source", f"{pid}.jpg")
        try:
            if rel.lower().endswith((".jpg", ".jpeg")):
                if not (os.path.exists(dst) and os.path.getsize(dst) == os.path.getsize(src)):
                    shutil.copyfile(src, dst)
            elif not os.path.exists(dst):
                ffmpeg("-i", src, "-map_metadata", "-1", "-q:v", "2", dst)
        except (OSError, subprocess.CalledProcessError):
            print(f"skipped (could not read): {rel}")
            continue
        order.append(pid)
    return order


def ensure_sample():
    """First start, no album yet: the Jane & Harry sample, to see how an album looks."""
    if os.environ.get("ALBUM_SAMPLE", "true").lower() in ("0", "false", "no"):
        return
    if list_albums() or os.path.exists(os.path.join(ROOT, ".sample-made")):
        return
    os.makedirs(path(SAMPLE_SLUG, "source"), exist_ok=True)
    write_json(path(SAMPLE_SLUG, "album.json"), {"slug": SAMPLE_SLUG, "ref": None, "title": "Jane & Harry",
                                                 "createdAt": int(time.time() * 1000), "order": []})
    pub_site = path(SAMPLE_SLUG, "public", "site")
    os.makedirs(pub_site, exist_ok=True)
    shutil.copytree(os.path.join(ENGINE, "site", "img"), os.path.join(pub_site, "img"), dirs_exist_ok=True)
    shutil.copyfile(os.path.join(ENGINE, "site", "site.json"), os.path.join(pub_site, "site.json"))
    order = import_folder(SAMPLE_SLUG, os.path.join(ENGINE, "album", "photos", "orig"))
    publish(SAMPLE_SLUG, order)
    open(os.path.join(ROOT, ".sample-made"), "w").close()
    print(f"sample album: {album_url(SAMPLE_SLUG) or SAMPLE_SLUG}", flush=True)
