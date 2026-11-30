#!/bin/sh
# PartyPicz album, run by the nginx image before nginx starts:
#  0. fills an empty site or album folder with the samples
#  1. fills the pages' link-preview tags (title, description, picture) from site/site.json
#  2. serves the album open or closed, from "closesAt" in site/site.json
#  3. closes it by itself when that time comes (checked every minute)
# Change site.json, then restart the container to apply it.
set -eu

HTML=/usr/share/nginx/html
OPT=/opt/partypicz
SITE="$HTML/site/site.json"
CONF=/etc/nginx/conf.d/default.conf
export ALBUM_API="${ALBUM_API:-album-api:8000}"
PUBLIC_URL="${PUBLIC_URL:-}"
PUBLIC_URL="${PUBLIC_URL%/}"

log() { echo "partypicz-album: $*"; }

# ---- 0. first start: an empty site or album folder gets the samples, to edit ----
seed() { # sample, folder
  mkdir -p "$2"
  if [ -z "$(ls -A "$2" 2>/dev/null)" ]; then
    cp -R "$1/." "$2/"
    # files you can edit on the host: owned by PUID:PGID when given
    [ -n "${PUID:-}" ] && chown -R "${PUID}:${PGID:-$PUID}" "$2" 2>/dev/null || true
    log "$2 was empty: filled with the samples"
  fi
}
seed "$OPT/sample/site" "$HTML/site"
seed "$OPT/sample/photos" "$HTML/album/photos"

if [ -f "$SITE" ] && jq empty "$SITE" 2>/dev/null; then
  site="$SITE"
else
  [ -f "$SITE" ] && log "WARNING: $SITE is not valid JSON, using defaults"
  site=/dev/null
fi
val() { jq -r "$1 // empty" "$site" 2>/dev/null || true; }

# ---- 1. link previews ----
title="$(val .title)"; title="${title:-Our photos}"
desc="$(val .message)"; desc="${desc:-$title}"
img="$(val .shareImage)"; [ -n "$img" ] || img="$(val .cover.image)"
if [ -n "$img" ] && [ -n "$PUBLIC_URL" ]; then
  img_home="$PUBLIC_URL/site/$img"; img_album="$img_home"
elif [ -n "$img" ]; then
  img_home="site/$img"; img_album="../site/$img"
  log "PUBLIC_URL is not set: link previews may show no picture"
else
  img_home=""; img_album=""
fi
render() { # template, output, picture, page address
  jq -Rr --arg t "$title" --arg d "$desc" --arg i "$3" --arg u "$4" \
    'gsub("__TITLE__"; $t | @html) | gsub("__DESCRIPTION__"; $d | @html)
     | gsub("__IMAGE__"; $i | @html) | gsub("__URL__"; $u | @html)' "$1" > "$2"
}
render "$OPT/templates/index.html" "$HTML/index.html" "$img_home" "${PUBLIC_URL:+$PUBLIC_URL/}"
render "$OPT/templates/album/index.html" "$HTML/album/index.html" "$img_album" "${PUBLIC_URL:+$PUBLIC_URL/album/}"

# ---- 2. open or closed ----
# "closesAt" is an ISO time with its offset: 2027-07-01T00:00:00+01:00 (or ...Z).
closes_at="$(val .closesAt)"
closes=""
if [ -n "$closes_at" ]; then
  closes="$(jq -rn --arg v "$closes_at" '
    $v | capture("^(?<b>\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d)(?<s>:\\d\\d)?(\\.\\d+)?(?<z>Z|[+-]\\d\\d:?\\d\\d)$")
    | ((.b + (.s // ":00") + "Z") | fromdateiso8601)
      - (if .z == "Z" then 0 else (.z | capture("(?<g>[+-])(?<h>\\d\\d):?(?<m>\\d\\d)")
          | (if .g == "+" then 1 else -1 end) * ((.h | tonumber) * 3600 + (.m | tonumber) * 60)) end)
  ' 2>/dev/null || true)"
  [ -n "$closes" ] || log "WARNING: closesAt \"$closes_at\" is not like 2027-07-01T00:00:00+01:00: the album will not close by itself"
fi

use() { envsubst '${ALBUM_API}' < "$OPT/nginx/$1.conf" > "$CONF"; }
if [ -n "$closes" ] && [ "$(date +%s)" -ge "$closes" ]; then
  use closed; log "album CLOSED (closesAt $closes_at)"
else
  use open
  if [ -n "$closes" ]; then
    log "album open until $closes_at"
    # ---- 3. close it on time ----
    (
      while sleep 60; do
        if [ "$(date +%s)" -ge "$closes" ]; then
          use closed && nginx -s reload && log "album CLOSED (closesAt $closes_at)"
          exit 0
        fi
      done
    ) &
  else
    log "album open (no closesAt)"
  fi
fi
