# Party run-book: slideshow on a TV

A step-by-step guide for running the photo slideshow at a home party: one laptop
runs the server, a TV shows the wall, guests send photos from their phones by
scanning a QR code. Addresses in this guide are placeholders (`192.168.x.y`):
use your own.

## Party-night checklist

Tick these on the day, in order.

- [ ] Laptop on power, lid open (or closed with power, keyboard and display attached), joined to the **party Wi-Fi**.
- [ ] Laptop's Wi-Fi auto-join for your usual network is off, so it does not jump back.
- [ ] Start the server: `cd partypicz && npm run party` (or `scripts/party-start.sh`).
- [ ] Read the first lines of its output: the **Detected address** is the party network's address, not your home one.
- [ ] If the script printed a **WARNING** about a changed address: update the TV's start URL (see "If the address changed").
- [ ] Open the admin URL it prints, sign in, open the event: **QR & sharing** tab shows the guest link and QR.
- [ ] TV is on the party Wi-Fi, the TV browser opens the TV link (`/tv/<code>` or `/wall/<key>`), photos show.
- [ ] TV screen stays on (screensaver off, see below).
- [ ] Scan the QR with a phone that is **on the party Wi-Fi**, send a photo: it appears on the TV within seconds.
- [ ] Start the music app on the TV, check it keeps playing while the slideshow runs.
- [ ] Put the QR card or table sign where guests can see it (the wall also shows the QR after every few photos).
- [ ] Know how to remove a photo from your phone (admin, event, Photos tab, select, delete).

After the party: `npm run party:stop`, back up `data/` (see the end of this guide).

## Before the party (days ahead)

### 1. Party network

The laptop, the TV and every guest's phone must be on the **same network** and
able to reach each other. A router's guest Wi-Fi often blocks that on purpose.

On a GL.iNet router (for example the GL-MT3000):

1. Open the router's admin page (LuCI, the advanced panel): **Network > Wireless**.
2. **Edit** the guest SSID, tab **Advanced**: make sure **Isolate Clients** is **unticked**. With it ticked, phones cannot reach the laptop and uploads fail.
3. Give the laptop a fixed address: **Network > DHCP and DNS > Static Leases**, add the laptop's Wi-Fi (or Ethernet) MAC address with an address such as `192.168.x.y`. This keeps the address the same every time it joins.
4. Prefer Ethernet for the laptop if the router has a free port (more stable than Wi-Fi). The TV is fine on Wi-Fi.
5. On the laptop, turn **Auto-Join off** for your usual home network (System Settings > Wi-Fi > the network > Auto-Join), so it stays on the party network.
6. Join the laptop and the TV to the **party network**. They should both be able to open the admin URL printed by the start script.

The server runs over plain HTTP on the local network. That is intended: the
guest page uses the phone's normal photo picker, which works without HTTPS. Only
the direct-camera mode needs HTTPS (see "Capture mode" below).

### 2. Settings file

Copy `.env.example` to `.env.local` (it is not committed) and set at least:

```
ADMIN_PASSWORD=<choose a long password>
DEFAULT_CAPTURE_MODE=picker
REQUIRE_GUEST_NAME=true          # optional: every upload carries a name
```

`PUBLIC_URL` can stay empty or hold your address from earlier tests: the start
script replaces it with the laptop's current address on each start (unless you
pass `--keep-url`). The full list is in [Configuration](configuration.md).

### 3. Event settings in the admin

- **Capture mode:** `picker` (photo library, several photos at once). `camera` and `both` only work on HTTPS.
- **Frames:** leave frames at **None** for a borderless slideshow.
- **Wall:** layout **Slideshow**, interval as you like (default 10 s), periodic QR card on (text, every N photos), "hide address" if you do not want the web address on screen.
- **Wi-Fi QR (optional):** in the wall settings, enter the party network name and password so guests can join by scanning. The password is stored only in the local database. "Where to show it": top right, always (default), or in the QR card, taking turns with the guest QR (uses the "every N photos" count; falls back to top right on layouts that show several photos or when the always-on guest QR is on).
- **TV short code (optional):** enable it on the **QR & sharing** tab (TV link card) for a short link `http://192.168.x.y:3000/tv/<code>` that is easy to type on a TV remote.
- Photos publish immediately; you delete bad ones afterwards.

### 4. The TV

1. Install a browser on the TV that can be set to open one page at start. We used **FreeKiosk** (open source) on a Google TV and set it up from the laptop over `adb`: see [TV setup](tv.md). Fully Kiosk Browser works too but shows a licence banner unless you buy it.
2. Set the **start URL** to the TV link: the short link (`/tv/<code>`) or the long one (`/wall/<key>`), from the event page, **TV wall** button. The address in it is the laptop's address **on the party network**.
3. Keep the screen on with the **TV's own settings** (screensaver off, sleep timer off, "stay awake" in developer options if the TV has it). The browser's wake lock is not available over plain HTTP, so do not rely on it. Turn on the kiosk browser's "Keep screen on" too.
4. The wall makes no sound, so the music app keeps playing. Check it for 30 minutes before the day.

### 5. Test run on the party network

1. Start the server with the script (see below), with the laptop and a phone on the party network.
2. Scan the guest QR with the phone, send a few photos, check they appear on the TV.
3. Delete one from the admin on your phone and check it leaves the wall within seconds.
4. Let it run for 30 minutes with the music app. Nothing should pause or go to sleep.

## Party day

### Start

```
cd partypicz
npm run party
```

(the same as `scripts/party-start.sh`). The script:

- loads `.env.local`,
- finds the laptop's network address and sets `PUBLIC_URL=http://192.168.x.y:3000` for this run, warning if it differs from the value in your file,
- builds the app if there is no build or the source is newer,
- starts the server in the background (log in `.party-run/server.log`) and waits until it answers,
- on macOS keeps the laptop awake while the server runs (`caffeinate`),
- refuses to start if the port is already taken, and says how to stop the other process,
- prints the admin URL and, if the `sqlite3` tool is available, the TV short link.

Options: `--keep-url` (use the address from your file), `--build` (rebuild now), `--env-file PATH`, `--status`, `--stop`. `PORT=3100 npm run party` uses another port.

The admin password is never printed. If you did not set one, a password is
generated on first start and written in `.party-run/server.log`.

### Checks

- Admin loads at the printed URL and you can sign in (from your phone too).
- Guest QR scan from a phone on the party Wi-Fi: upload appears on the TV.
- TV link works; music plays; the TV does not dim.

### If the address changed

The guest QR and the TV link contain the laptop's address. If the laptop got a
different address (new network, no reservation), the script prints a warning:

1. Restart with the script: `npm run party:stop`, then `npm run party`. The QR codes in the admin and on the wall use the new address.
2. The **TV short code** (`/tv/<code>`) and the long key stay valid, but the TV's saved start URL still has the **old host**. Open the TV browser's settings and change the start URL host to the new address, keeping the path (`/tv/<code>`).
3. Printed QR cards with the old address stop working: reprint, or fix the address reservation so it never changes.

### Delete or hide photos from a phone

Open the admin URL on your phone, sign in, open the event, **Photos** tab: tap photos to select them, then delete or hide. The wall drops them within seconds.

### Stop

```
npm run party:stop
```

This stops the server and the keep-awake helper. Nothing keeps running.

## After the party

1. `npm run party:stop`.
2. **Back up** the `data/` folder (photos and database): copy the whole folder, or use **Admin > Settings > Data > Download a backup** to get the backup ZIP. Keep it on another disk.
3. Share the result: **Favorites** (star the best ones, "best of" ZIP), **Gallery link** (private link and password for friends and family), or download the album ZIP from the event.
4. Put things back: macOS Wi-Fi **Auto-Join on** for your usual network, sleep settings as before, TV start URL cleared if you like.
5. Do not publish `data/`, `.env.local` or `.party-run/`: they hold photos, your password and logs. They are ignored by git.

## Docker alternative

For other users: the same app runs from a container, no Node install. You need
Docker (OrbStack or Docker Desktop on macOS).

```
cp .env.example .env
# edit .env: ADMIN_PASSWORD, PUBLIC_URL=http://192.168.x.y:3000, DEFAULT_CAPTURE_MODE=picker
export PARTYPICZ_IMAGE=partypicz-local     # your own build; without it compose pulls the published image
docker compose build                        # only when you run your own build
docker compose up -d
docker compose logs -f
```

- `PUBLIC_URL` needs the laptop's network address here too: the container cannot detect it. Edit `.env` and run `docker compose up -d` again if the address changes.
- Data lives in the `partypicz-data` volume, or in a folder if you set `DATA_PATH=./data`.
- Stop: `docker compose down` (the data stays). The Docker route does not keep the Mac awake: use `caffeinate -dimsu` in another terminal.
- Settings such as `REQUIRE_GUEST_NAME`, `SECURE_COOKIES` and `DEFAULT_CAPTURE_MODE` go in `.env`, which compose passes to the container.
