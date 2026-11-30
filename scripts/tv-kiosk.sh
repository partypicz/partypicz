#!/usr/bin/env bash
# Point FreeKiosk on an Android TV at a page, over adb. See docs/tv.md.
#
#   FREEKIOSK_PIN=your-pin scripts/tv-kiosk.sh <tv-address[:port]> <url>
#
# Examples:
#   the live wall:  scripts/tv-kiosk.sh 192.168.1.50 https://party.example.com/tv/ABCD
#   the album:      scripts/tv-kiosk.sh 192.168.1.50 'https://photos.example.com/?tv'
#
# Sets the page, Keep Screen On and Reload on Error, then brings FreeKiosk to the
# front. FreeKiosk's PIN comes from FREEKIOSK_PIN, so it isn't kept in this file.
# Needs once on the TV: adb shell appops set com.freekiosk SYSTEM_ALERT_WINDOW allow
set -euo pipefail

if [ $# -ne 2 ] || [ -z "${FREEKIOSK_PIN:-}" ]; then
  sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'
  exit 2
fi
TV="$1"; URL="$2"
case "$TV" in *:*) ;; *) TV="$TV:5555" ;; esac

adb connect "$TV" >/dev/null || true
adb -s "$TV" get-state >/dev/null 2>&1 || { echo "Can't reach $TV over adb: is USB debugging on, and this computer allowed?" >&2; exit 1; }

echo "FreeKiosk on $TV -> $URL"
# FreeKiosk saves these settings and restarts itself.
adb -s "$TV" shell am start -n com.freekiosk/.MainActivity \
  --es pin "'$FREEKIOSK_PIN'" \
  --es url "'$URL'" \
  --ez auto_reload true \
  --ez keep_screen_on true >/dev/null

# If Android kept it from coming back by itself, bring it to the front.
sleep 6
adb -s "$TV" shell am start -n com.freekiosk/.MainActivity >/dev/null 2>&1 || true
echo "Done."
