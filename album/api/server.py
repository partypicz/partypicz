#!/usr/bin/env python3
"""PartyPicz album server (Python standard library only).

Public, through the web server (which tells it the album in X-Album):
  GET  /api/health              -> {"ok": true}
  GET  /api/reactions?cid=<id>  -> {"counts": {"<n>": [love, like]}, "mine": ["<n>:love", ...]}
  POST /api/react  {"cid", "n", "kind": "love"|"like", "on": true|false}
                               -> {"n", "love", "like"}

A device has at most one reaction per photo: choosing love removes its like, and
the other way round. Reactions are kept per album and per photo id, so a rebuilt
album (photos added or removed) keeps every love on its photo.

Private, for the PartyPicz app only (never through the web server; every call
carries "Authorization: Bearer <ALBUM_ADMIN_TOKEN>"; without a token they are off):
  GET    /admin/albums                    every album
  POST   /admin/albums {"title", "ref"}   a new album with a fresh address -> {"slug", "url"}
  GET    /admin/albums/<slug>             {"slug", "url", "sources": [ids], "job", "closed"}
  PUT    /admin/albums/<slug>/source/<id> one full-size JPEG (the request body)
  POST   /admin/albums/<slug>/publish {"order": [ids], "site": {...}, "cover", "gallery"}
                                          builds in the background; follow it with GET
  DELETE /admin/albums/<slug>             the album and its reactions
  GET    /admin/albums/<slug>/music       {"mode": "default"|"own"|"none", "tracks"}
  POST   /admin/albums/<slug>/music {"mode": "default"|"none"}
  PUT    /admin/albums/<slug>/music?name=<file name>   one song (the body), levelled and added
  DELETE /admin/albums/<slug>/music/<file>             one song removed (01-3fa9c2.mp3)

Env: ALBUMS_DIR (/albums), DB (/data/reactions.db), PORT (8000), RATE_PER_MIN (120),
ALBUM_ADMIN_TOKEN, ALBUM_DOMAIN, MAX_PHOTO_MB (100).
"""
import hmac
import json
import os
import re
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import albums

DB = os.environ.get("DB", "/data/reactions.db")
PORT = int(os.environ.get("PORT", "8000"))
KINDS = ("love", "like")
CID_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")
RATE_PER_MIN = int(os.environ.get("RATE_PER_MIN", "120"))
TOKEN = os.environ.get("ALBUM_ADMIN_TOKEN", "")
MAX_PHOTO = int(os.environ.get("MAX_PHOTO_MB", "100")) * 1024 * 1024
MAX_SONG = int(os.environ.get("MAX_SONG_MB", "60")) * 1024 * 1024

lock = threading.Lock()
hits = {}  # ip -> [window_start, count]
listing_cache = {}  # slug -> (mtime, {n: id}, {id: n})


def db():
    conn = sqlite3.connect(DB, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""CREATE TABLE IF NOT EXISTS album_reactions (
        album TEXT NOT NULL, pid TEXT NOT NULL, cid TEXT NOT NULL, kind TEXT NOT NULL,
        at INTEGER NOT NULL, PRIMARY KEY (album, pid, cid, kind))""")
    return conn


def numbering(slug):
    """The album's photo numbers and ids, both ways (re-read when the album is rebuilt)."""
    p = albums.path(slug, "public", "album", "photos", "photos.json")
    try:
        mtime = os.path.getmtime(p)
    except OSError:
        return {}, {}
    got = listing_cache.get(slug)
    if got and got[0] == mtime:
        return got[1], got[2]
    photos = (albums.read_json(p, {}) or {}).get("photos", [])
    by_n = {ph["n"]: str(ph.get("id") or ph["n"]) for ph in photos}
    by_id = {v: k for k, v in by_n.items()}
    listing_cache[slug] = (mtime, by_n, by_id)
    return by_n, by_id


def counts_for(conn, slug, pid=None):
    by_n, by_id = numbering(slug)
    q = "SELECT pid, kind, COUNT(*) FROM album_reactions WHERE album = ?"
    args = [slug]
    if pid is not None:
        q += " AND pid = ?"
        args.append(pid)
    out = {}
    for p, kind, c in conn.execute(q + " GROUP BY pid, kind", args):
        if p in by_id:
            out.setdefault(str(by_id[p]), [0, 0])[KINDS.index(kind)] = c
    return out


def limited(ip):
    now = time.time()
    with lock:
        w = hits.get(ip)
        if not w or now - w[0] > 60:
            hits[ip] = [now, 1]
            if len(hits) > 10000:
                for k in [k for k, v in hits.items() if now - v[0] > 60]:
                    del hits[k]
            return False
        w[1] += 1
        return w[1] > RATE_PER_MIN


def forget_album(slug):
    conn = db()
    try:
        with conn:
            conn.execute("DELETE FROM album_reactions WHERE album = ?", (slug,))
    finally:
        conn.close()
    listing_cache.pop(slug, None)


class Handler(BaseHTTPRequestHandler):
    server_version = "partypicz-album"

    def log_message(self, fmt, *args):
        pass  # keep logs quiet; no IPs stored

    def send_json(self, code, obj):
        body = json.dumps(obj, separators=(",", ":")).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def client_ip(self):
        return (self.headers.get("CF-Connecting-IP")
                or self.headers.get("X-Real-IP")
                or self.client_address[0])

    def body_json(self, limit):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > limit:
            raise ValueError("bad length")
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ValueError("json only")
        return json.loads(self.rfile.read(length))

    # ------------------------------------------------------------ routing

    def route(self, method):
        u = urlparse(self.path)
        parts = [p for p in u.path.split("/") if p]
        try:
            if parts[:1] == ["api"]:
                return self.public(method, parts[1:], u)
            if parts[:2] == ["admin", "albums"]:
                return self.admin(method, parts[2:])
            return self.send_json(404, {"error": "not found"})
        except ValueError as e:
            return self.send_json(400, {"error": str(e) or "bad request"})

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")

    # ------------------------------------------------------------ public

    def public(self, method, parts, u):
        if parts == ["health"] and method == "GET":
            return self.send_json(200, {"ok": True})
        slug = self.headers.get("X-Album") or ""
        if not albums.exists(slug):
            return self.send_json(404, {"error": "no album here"})
        if albums.is_closed(slug):
            return self.send_json(410, {"error": "closed"})
        if parts == ["reactions"] and method == "GET":
            cid = (parse_qs(u.query).get("cid") or [""])[0]
            by_n, by_id = numbering(slug)
            conn = db()
            try:
                res = {"counts": counts_for(conn, slug), "mine": []}
                if CID_RE.match(cid):
                    res["mine"] = [f"{by_id[p]}:{k}" for p, k in conn.execute(
                        "SELECT pid, kind FROM album_reactions WHERE album = ? AND cid = ?", (slug, cid)) if p in by_id]
            finally:
                conn.close()
            return self.send_json(200, res)
        if parts == ["react"] and method == "POST":
            if limited(self.client_ip()):
                return self.send_json(429, {"error": "slow down"})
            try:
                d = self.body_json(512)
                cid, n, kind, on = d["cid"], int(d["n"]), d["kind"], bool(d["on"])
            except (KeyError, TypeError, ValueError):
                raise ValueError("bad request")
            by_n, _ = numbering(slug)
            if not isinstance(cid, str) or not CID_RE.match(cid) or kind not in KINDS or n not in by_n:
                raise ValueError("bad request")
            pid = by_n[n]
            conn = db()
            try:
                with conn:
                    if on:
                        conn.execute("DELETE FROM album_reactions WHERE album=? AND pid=? AND cid=? AND kind<>?",
                                     (slug, pid, cid, kind))
                        conn.execute("INSERT OR IGNORE INTO album_reactions VALUES (?,?,?,?,?)",
                                     (slug, pid, cid, kind, int(time.time())))
                    else:
                        conn.execute("DELETE FROM album_reactions WHERE album=? AND pid=? AND cid=? AND kind=?",
                                     (slug, pid, cid, kind))
                c = counts_for(conn, slug, pid).get(str(n), [0, 0])
            finally:
                conn.close()
            return self.send_json(200, {"n": n, "love": c[0], "like": c[1]})
        return self.send_json(404, {"error": "not found"})

    # ------------------------------------------------------------ admin

    def authorised(self):
        given = self.headers.get("Authorization") or ""
        return bool(TOKEN) and hmac.compare_digest(given.encode(), f"Bearer {TOKEN}".encode())

    def admin(self, method, parts):
        if not self.authorised():
            # Without a token the admin API does not exist; with one, a wrong one is refused.
            return self.send_json(404 if not TOKEN else 401, {"error": "not allowed"})
        if not parts:
            if method == "GET":
                return self.send_json(200, {"albums": albums.list_albums()})
            if method == "POST":
                d = self.body_json(4096)
                title = str(d.get("title") or "").strip()[:200] or "Our photos"
                ref = d.get("ref") if isinstance(d.get("ref"), str) else None
                slug = albums.create(title, ref)
                albums.give(albums.path(slug))
                return self.send_json(201, {"slug": slug, "url": albums.album_url(slug)})
            return self.send_json(405, {"error": "method"})
        slug = parts[0]
        if not albums.exists(slug):
            return self.send_json(404, {"error": "no such album"})
        if len(parts) == 1:
            if method == "GET":
                return self.send_json(200, {"slug": slug, "url": albums.album_url(slug),
                                            "sources": albums.source_ids(slug), "job": albums.job(slug),
                                            "closed": albums.is_closed(slug), "meta": albums.meta(slug)})
            if method == "DELETE":
                albums.delete(slug)
                forget_album(slug)
                return self.send_json(200, {"deleted": slug})
            return self.send_json(405, {"error": "method"})
        if len(parts) == 3 and parts[1] == "source" and method == "PUT":
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_PHOTO:
                raise ValueError("photo too large or empty")
            albums.save_source(slug, parts[2], self.rfile, length)
            return self.send_json(200, {"stored": parts[2]})
        if parts[1:2] == ["music"]:
            return self.music(method, slug, parts[2:])
        if parts[1:] == ["publish"] and method == "POST":
            if albums.job(slug).get("state") == "building":
                return self.send_json(409, {"error": "already publishing"})
            d = self.body_json(2 * 1024 * 1024)
            order = d.get("order")
            if not isinstance(order, list) or not all(isinstance(p, str) for p in order):
                raise ValueError("order: a list of photo ids")
            site = d.get("site")
            if site is not None and not isinstance(site, dict):
                raise ValueError("site: an object")
            gallery = [p for p in (d.get("gallery") or []) if isinstance(p, str)][:4]
            cover = d.get("cover") if isinstance(d.get("cover"), str) else None
            have = set(albums.source_ids(slug))
            missing = [p for p in order if p not in have]
            if missing:
                return self.send_json(409, {"error": "photos missing", "missing": missing[:50]})
            albums.publish_in_background(slug, order, site, cover, gallery)
            return self.send_json(202, {"job": albums.job(slug)})
        return self.send_json(404, {"error": "not found"})


    def music(self, method, slug, rest):
        """GET: mode and playlist. POST {"mode": "default"|"none"}. PUT ?name=<file name>: add a song (the body).
        DELETE /<NN.mp3>: remove a song."""
        if not rest and method == "GET":
            return self.send_json(200, albums.music_state(slug))
        if not rest and method == "POST":
            mode = self.body_json(256).get("mode")
            if mode not in ("default", "none"):
                raise ValueError("mode: default or none")
            return self.send_json(200, albums.set_music_mode(slug, mode))
        if not rest and method == "PUT":
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > MAX_SONG:
                raise ValueError(f"a song is at most {MAX_SONG // (1024 * 1024)} MB")
            name = (parse_qs(urlparse(self.path).query).get("name") or ["song.mp3"])[0]
            return self.send_json(200, albums.add_song(slug, name, self.rfile, length))
        if len(rest) == 1 and method == "DELETE":
            return self.send_json(200, albums.remove_song(slug, rest[0]))
        return self.send_json(404, {"error": "not found"})


def closer():
    while True:
        albums.check_all_closed()
        time.sleep(60)


def main():
    os.makedirs(albums.ROOT, exist_ok=True)
    db().close()
    albums.ensure_default_music()
    albums.give(albums.MUSIC)
    # Pages from this version for every album (a new version may have changed them).
    for a in albums.list_albums():
        try:
            albums.render_pages(a["slug"])
        except OSError as e:
            print(f"{a['slug']}: pages not refreshed: {e}", flush=True)
    try:
        albums.ensure_sample()
    except Exception as e:  # the sample is a nicety: never stop the server for it
        print(f"sample album not made: {e}", flush=True)
    if not TOKEN:
        print("ALBUM_ADMIN_TOKEN is not set: the PartyPicz app cannot publish albums", flush=True)
    if not albums.DOMAIN:
        print("ALBUM_DOMAIN is not set: albums have no address for link previews", flush=True)
    threading.Thread(target=closer, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
