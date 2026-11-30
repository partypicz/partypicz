#!/usr/bin/env bash
# Start (or stop) the server for an event from source, on a laptop or small server.
#
#   scripts/party-start.sh              start in the background and wait until it answers
#   scripts/party-start.sh --stop       stop the server (and the keep-awake helper)
#   scripts/party-start.sh --status     show whether it is running
#
# Options (before or after the command):
#   --env-file PATH   settings file to load (default: .env.local, else .env)
#   --keep-url        keep PUBLIC_URL from the settings file instead of using this machine's address
#   --build           rebuild before starting (otherwise only when the build is missing or older than the source)
#   --help
#
# Environment (variables already set in your shell win over the settings file):
#   PORT (3000), DATA_DIR (./data), ADMIN_PASSWORD, PUBLIC_URL, PARTYPICZ_BUILD_DIR (.next),
#   PUBLIC_URL_MODE=fixed (same as --keep-url), PARTY_LAN_IP (skip the address detection),
#   PARTY_RUN_DIR (where the pid files and server.log go; default ./.party-run), PARTY_BIND (0.0.0.0).
#
# The admin password is never printed.
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

# Values given on the command line / shell win over the settings file.
OVR_PORT="${PORT-}"; OVR_DATA_DIR="${DATA_DIR-}"; OVR_ADMIN_PASSWORD="${ADMIN_PASSWORD-}"; OVR_PUBLIC_URL="${PUBLIC_URL-}"

ACTION=start
ENV_FILE=""
KEEP_URL=0
FORCE_BUILD=0
[ "${PUBLIC_URL_MODE:-}" = "fixed" ] && KEEP_URL=1

while [ $# -gt 0 ]; do
  case "$1" in
    --stop) ACTION=stop ;;
    --status) ACTION=status ;;
    --keep-url) KEEP_URL=1 ;;
    --build) FORCE_BUILD=1 ;;
    --env-file) shift; ENV_FILE="${1:-}" ;;
    --env-file=*) ENV_FILE="${1#*=}" ;;
    -h|--help) sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $1 (try --help)" >&2; exit 2 ;;
  esac
  shift
done

RUN_DIR="${PARTY_RUN_DIR:-$ROOT/.party-run}"
mkdir -p "$RUN_DIR"
PID_FILE="$RUN_DIR/server.pid"
CAFF_FILE="$RUN_DIR/caffeinate.pid"
LOG_FILE="$RUN_DIR/server.log"

is_alive() { [ -n "${1:-}" ] && kill -0 "$1" 2>/dev/null; }
read_pid() { [ -f "$1" ] && cat "$1" 2>/dev/null || true; }
port_listeners() { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null || true; }

# ---------- stop / status ----------
if [ "$ACTION" = stop ] || [ "$ACTION" = status ]; then
  pid="$(read_pid "$PID_FILE")"; cpid="$(read_pid "$CAFF_FILE")"
  if [ "$ACTION" = status ]; then
    if is_alive "$pid"; then echo "Server running (pid $pid). Log: $LOG_FILE"; else echo "Server not running (from this script)."; fi
    if is_alive "$cpid"; then echo "Keep-awake (caffeinate) running (pid $cpid)."; fi
    exit 0
  fi
  if is_alive "$pid"; then
    kids="$(pgrep -P "$pid" 2>/dev/null || true)"
    kill "$pid" 2>/dev/null
    for _ in $(seq 1 20); do is_alive "$pid" || break; sleep 0.5; done
    # The server child normally ends with its parent; make sure.
    for k in $kids; do is_alive "$k" && kill "$k" 2>/dev/null; done
    sleep 0.5
    for k in $kids; do is_alive "$k" && kill -9 "$k" 2>/dev/null; done
    is_alive "$pid" && kill -9 "$pid" 2>/dev/null
    echo "Server stopped."
  else
    echo "No server started by this script is running."
  fi
  if is_alive "$cpid"; then kill "$cpid" 2>/dev/null; echo "Keep-awake stopped."; fi
  rm -f "$PID_FILE" "$CAFF_FILE"
  exit 0
fi

# ---------- load settings ----------
if [ -z "$ENV_FILE" ]; then
  if [ -f "$ROOT/.env.local" ]; then ENV_FILE="$ROOT/.env.local"
  elif [ -f "$ROOT/.env" ]; then ENV_FILE="$ROOT/.env"; fi
fi
if [ -n "$ENV_FILE" ]; then
  if [ ! -f "$ENV_FILE" ]; then echo "Settings file not found: $ENV_FILE" >&2; exit 1; fi
  set -a; . "$ENV_FILE"; set +a
  echo "Settings loaded from: $ENV_FILE"
else
  echo "No .env.local or .env found: using defaults (set ADMIN_PASSWORD, or one is generated and printed in the log)."
fi
[ -n "$OVR_PORT" ] && PORT="$OVR_PORT"
[ -n "$OVR_DATA_DIR" ] && DATA_DIR="$OVR_DATA_DIR"
[ -n "$OVR_ADMIN_PASSWORD" ] && ADMIN_PASSWORD="$OVR_ADMIN_PASSWORD"
[ -n "$OVR_PUBLIC_URL" ] && PUBLIC_URL="$OVR_PUBLIC_URL"
PORT="${PORT:-3000}"
BUILD_DIR="${PARTYPICZ_BUILD_DIR:-.next}"
DATA_DIR="${DATA_DIR:-$ROOT/data}"
case "$DATA_DIR" in /*) ;; *) DATA_DIR="$ROOT/$DATA_DIR" ;; esac
FILE_URL="${PUBLIC_URL:-}"
export PORT DATA_DIR PARTYPICZ_BUILD_DIR="$BUILD_DIR"

# ---------- refuse if the port is taken ----------
pid="$(read_pid "$PID_FILE")"
if is_alive "$pid"; then
  echo "Already running (pid $pid). Stop it first: scripts/party-start.sh --stop" >&2; exit 1
fi
rm -f "$PID_FILE"
holders="$(port_listeners "$PORT" | tr '\n' ' ')"
if [ -n "$holders" ]; then
  echo "Port $PORT is already in use (process id: $holders)." >&2
  echo "If it is an earlier server: stop it with 'kill $holders' (or scripts/party-start.sh --stop if this script started it)," >&2
  echo "or choose another port: PORT=3100 scripts/party-start.sh" >&2
  exit 1
fi

# ---------- this machine's LAN address ----------
detect_ip() {
  local ip="" iface
  if [ -n "${PARTY_LAN_IP:-}" ]; then echo "$PARTY_LAN_IP"; return; fi
  if [ "$(uname)" = "Darwin" ]; then
    for iface in en0 en1 en2 en3; do
      ip="$(ipconfig getifaddr "$iface" 2>/dev/null || true)"
      [ -n "$ip" ] && { echo "$ip"; return; }
    done
    iface="$(route -n get default 2>/dev/null | awk '/interface:/{print $2; exit}')"
    [ -n "$iface" ] && ip="$(ipconfig getifaddr "$iface" 2>/dev/null || true)"
  else
    ip="$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<NF;i++) if($i=="src"){print $(i+1); exit}}')"
    [ -z "$ip" ] && ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  fi
  echo "$ip"
}

if [ "$KEEP_URL" = 1 ]; then
  if [ -z "$FILE_URL" ]; then echo "--keep-url used but PUBLIC_URL is empty. Set it in $ENV_FILE." >&2; exit 1; fi
  PUBLIC_URL="$FILE_URL"
  echo "Using the fixed PUBLIC_URL from your settings: $PUBLIC_URL"
else
  IP="$(detect_ip)"
  if [ -z "$IP" ]; then
    if [ -n "$FILE_URL" ]; then
      echo "WARNING: could not detect this machine's address (no Wi-Fi/Ethernet connection?). Using PUBLIC_URL from your settings: $FILE_URL" >&2
      PUBLIC_URL="$FILE_URL"
    else
      echo "Could not detect this machine's address. Connect to the network, or set PUBLIC_URL (and use --keep-url)." >&2; exit 1
    fi
  else
    PUBLIC_URL="http://$IP:$PORT"
    echo "Detected address: $IP  ->  PUBLIC_URL=$PUBLIC_URL"
    if [ -n "$FILE_URL" ] && [ "${FILE_URL%/}" != "$PUBLIC_URL" ]; then
      echo "WARNING: PUBLIC_URL in your settings is $FILE_URL, which differs. Using $PUBLIC_URL for this run."
      echo "         Guest QR codes and the TV link use the new address: update the start URL on the TV if it was saved with the old one."
    fi
  fi
fi
export PUBLIC_URL

# ---------- build when needed ----------
need_build=""
if [ "$FORCE_BUILD" = 1 ]; then need_build="requested with --build"
elif [ ! -f "$ROOT/$BUILD_DIR/BUILD_ID" ] || [ ! -f "$ROOT/$BUILD_DIR/standalone/server.js" ]; then need_build="no build found in $BUILD_DIR"
elif [ -n "$(find src drizzle package.json next.config.ts -newer "$ROOT/$BUILD_DIR/BUILD_ID" -type f -print -quit 2>/dev/null)" ]; then need_build="source is newer than the build"
fi
if [ -n "$need_build" ]; then
  echo "Building ($need_build). This takes a minute or two..."
  if ! npm run build > "$RUN_DIR/build.log" 2>&1; then
    echo "Build failed. Last lines of $RUN_DIR/build.log:" >&2; tail -n 20 "$RUN_DIR/build.log" >&2; exit 1
  fi
  echo "Build finished."
fi

# ---------- start ----------
echo "Starting on port $PORT (data: $DATA_DIR)..."
: > "$LOG_FILE"
HOSTNAME="${PARTY_BIND:-0.0.0.0}" nohup node scripts/start.mjs >> "$LOG_FILE" 2>&1 &
SERVER_PID=$!
echo "$SERVER_PID" > "$PID_FILE"
disown "$SERVER_PID" 2>/dev/null || true

ok=""
for _ in $(seq 1 90); do
  if ! is_alive "$SERVER_PID"; then
    echo "The server stopped during start-up. Last log lines:" >&2; tail -n 20 "$LOG_FILE" >&2
    rm -f "$PID_FILE"; exit 1
  fi
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" 2>/dev/null || true)"
  [ "$code" = "200" ] && { ok=1; break; }
  sleep 1
done
if [ -z "$ok" ]; then
  echo "The server did not answer on /api/health within 90 s. See $LOG_FILE" >&2; exit 1
fi

# ---------- keep the machine awake ----------
if [ "$(uname)" = "Darwin" ] && command -v caffeinate >/dev/null 2>&1; then
  nohup caffeinate -dimsu -w "$SERVER_PID" >/dev/null 2>&1 &
  echo $! > "$CAFF_FILE"
  disown $! 2>/dev/null || true
  echo "Keep-awake: on while the server runs (caffeinate). Keep the lid open, or use a closed lid with power and a display attached."
else
  echo "Keep-awake: not set up on this system. Turn off sleep in the system settings."
fi

# ---------- summary ----------
echo
echo "Server is up (pid $SERVER_PID)."
echo "  Admin:   $PUBLIC_URL/admin    (user: ${ADMIN_USERNAME:-admin}, password: the ADMIN_PASSWORD from your settings)"
echo "  Log:     $LOG_FILE"
echo "  Stop:    scripts/party-start.sh --stop"
echo "  Guests:  the guest link and QR code are on the event's Share tab in the admin."
echo "  TV:      the TV wall link is on the event page (button \"TV wall\"); the short link /tv/<code> is on the Share tab if enabled."
if command -v sqlite3 >/dev/null 2>&1 && [ -f "$DATA_DIR/partypicz.db" ]; then
  codes="$(sqlite3 -readonly "$DATA_DIR/partypicz.db" "select tv_code from events where tv_code is not null and tv_code != ''" 2>/dev/null || true)"
  for c in $codes; do echo "  TV short link: $PUBLIC_URL/tv/$c"; done
fi
