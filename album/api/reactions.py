#!/usr/bin/env python3
"""Reactions API for the PartyPicz album (Python standard library only).

  GET  /api/health              -> {"ok": true}
  GET  /api/reactions?cid=<id>  -> {"counts": {"<n>": [love, like]}, "mine": ["<n>:love", ...]}
  POST /api/react  {"cid", "n", "kind": "love"|"like", "on": true|false}
                               -> {"n", "love", "like"}

A device has at most one reaction per photo: choosing love removes its like, and the
other way round.
Env: DB (default /data/reactions.db), PHOTOS_JSON (default /album/photos.json), PORT (8000),
RATE_PER_MIN (120 reactions per minute per visitor).
"""
import json
import os
import re
import sqlite3
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

DB = os.environ.get("DB", "/data/reactions.db")
PHOTOS_JSON = os.environ.get("PHOTOS_JSON", "/album/photos.json")
PORT = int(os.environ.get("PORT", "8000"))
KINDS = ("love", "like")
CID_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")
RATE_PER_MIN = int(os.environ.get("RATE_PER_MIN", "120"))

lock = threading.Lock()
hits = {}  # ip -> [window_start, count]


def valid_numbers():
    try:
        with open(PHOTOS_JSON) as f:
            return {p["n"] for p in json.load(f)["photos"]}
    except Exception:
        return set()


def db():
    conn = sqlite3.connect(DB, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""CREATE TABLE IF NOT EXISTS reactions (
        cid TEXT NOT NULL, n INTEGER NOT NULL, kind TEXT NOT NULL,
        at INTEGER NOT NULL, PRIMARY KEY (cid, n, kind))""")
    return conn


def counts_for(conn, n=None):
    q = "SELECT n, kind, COUNT(*) FROM reactions"
    args = ()
    if n is not None:
        q += " WHERE n = ?"
        args = (n,)
    out = {}
    for pn, kind, c in conn.execute(q + " GROUP BY n, kind", args):
        out.setdefault(str(pn), [0, 0])[KINDS.index(kind)] = c
    return out


def limited(ip):
    now = time.time()
    with lock:
        w = hits.get(ip)
        if not w or now - w[0] > 60:
            hits[ip] = [now, 1]
            return False
        w[1] += 1
        return w[1] > RATE_PER_MIN


class Handler(BaseHTTPRequestHandler):
    server_version = "reactions"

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

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/api/health":
            return self.send_json(200, {"ok": True})
        if u.path != "/api/reactions":
            return self.send_json(404, {"error": "not found"})
        cid = (parse_qs(u.query).get("cid") or [""])[0]
        conn = db()
        try:
            res = {"counts": counts_for(conn), "mine": []}
            if CID_RE.match(cid):
                res["mine"] = [f"{n}:{k}" for n, k in conn.execute(
                    "SELECT n, kind FROM reactions WHERE cid = ?", (cid,))]
        finally:
            conn.close()
        self.send_json(200, res)

    def do_POST(self):
        if urlparse(self.path).path != "/api/react":
            return self.send_json(404, {"error": "not found"})
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            return self.send_json(415, {"error": "json only"})
        if limited(self.client_ip()):
            return self.send_json(429, {"error": "slow down"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0 or length > 512:
                raise ValueError
            d = json.loads(self.rfile.read(length))
            cid, n, kind, on = d["cid"], int(d["n"]), d["kind"], bool(d["on"])
            if not isinstance(cid, str) or not CID_RE.match(cid) or kind not in KINDS:
                raise ValueError
            if n not in valid_numbers():
                raise ValueError
        except Exception:
            return self.send_json(400, {"error": "bad request"})
        conn = db()
        try:
            with conn:
                if on:
                    # one reaction per device per photo: love replaces like and vice versa
                    conn.execute("DELETE FROM reactions WHERE cid=? AND n=? AND kind<>?",
                                 (cid, n, kind))
                    conn.execute("INSERT OR IGNORE INTO reactions VALUES (?,?,?,?)",
                                 (cid, n, kind, int(time.time())))
                else:
                    conn.execute("DELETE FROM reactions WHERE cid=? AND n=? AND kind=?",
                                 (cid, n, kind))
            c = counts_for(conn, n).get(str(n), [0, 0])
        finally:
            conn.close()
        self.send_json(200, {"n": n, "love": c[0], "like": c[1]})


if __name__ == "__main__":
    db().close()
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
