#!/usr/bin/env python3
"""Prepare slideshow music: every track at the same loudness, and the playlist.

  level_music.py [IN] [OUT]      (defaults: /music-in and /site/music)

Reads every audio file in IN (mp3, m4a, aac, ogg, opus, wav, flac), in name order,
and writes OUT/01-<tag>.mp3, OUT/02-<tag>.mp3, ... (a new tag each run) at the same loudness (two-pass EBU R128:
-14 LUFS, peaks under -1.5 dBTP; 128 kbit/s, 44.1 kHz, tags stripped), then
OUT/tracks.json, the playlist the album's slideshow plays:

  [{"file": "01-3fa9c2.mp3", "title": "First song"}, ...]

Titles come from the file names ("01 - First song.mp3" -> "First song"); edit
tracks.json to change them. Files already in OUT are replaced.
"""
import json
import os
import re
import secrets
import subprocess
import sys

AUDIO = (".mp3", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".flac")
TARGET = "I=-14:TP=-1.5:LRA=11"


def measure(path):
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-vn",
         "-af", f"loudnorm={TARGET}:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True, check=True)
    # The JSON block is the last {...} in ffmpeg's log.
    block = r.stderr[r.stderr.rindex("{"):r.stderr.rindex("}") + 1]
    return json.loads(block)


def level(src, dst):
    m = measure(src)
    af = (f"loudnorm={TARGET}:measured_I={m['input_i']}:measured_TP={m['input_tp']}"
          f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}"
          f":offset={m['target_offset']}:linear=true")
    subprocess.run(
        ["ffmpeg", "-v", "error", "-y", "-i", src, "-vn", "-af", af,
         "-ar", "44100", "-b:a", "128k", "-map_metadata", "-1", dst], check=True)
    return float(m["input_i"])


def title_of(name):
    base = os.path.splitext(name)[0]
    base = re.sub(r"^\d+\s*[-._)]\s*", "", base)  # "01 - Song" -> "Song"
    return base.replace("_", " ").strip() or name


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "/music-in"
    out = sys.argv[2] if len(sys.argv) > 2 else "/site/music"
    names = sorted(f for f in os.listdir(src) if f.lower().endswith(AUDIO) and not f.startswith("."))
    if not names:
        sys.exit(f"no audio files found in {src}")
    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if re.fullmatch(r"\d{2,3}(-[0-9a-f]{6})?\.mp3", f):
            os.remove(os.path.join(out, f))
    tracks = []
    # New names on every run: a cached copy of an earlier song can't play in its place.
    run = secrets.token_hex(3)
    for i, name in enumerate(names, start=1):
        file = f"{i:02d}-{run}.mp3"
        before = level(os.path.join(src, name), os.path.join(out, file))
        tracks.append({"file": file, "title": title_of(name)})
        print(f"{file}  {before:6.1f} LUFS -> -14  {name}")
    with open(os.path.join(out, "tracks.json"), "w", encoding="utf-8") as f:
        json.dump(tracks, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"{len(tracks)} tracks ready in {out}")


if __name__ == "__main__":
    main()
