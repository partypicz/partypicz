<div align="center">

<img src="docs/assets/logo.svg" alt="" width="80" height="80" />

# PartyPicz

**Every guest's photos, in one place, and a lovely album afterwards.**
Guests scan a QR code, their camera opens, and every picture lands in your private album.
After the party, share it all on a page of its own, with a slideshow and music.
Self-hosted. No app to install, no account to create.

[![Tests](https://github.com/partypicz/partypicz/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/partypicz/partypicz/actions/workflows/tests.yml)
[![Release](https://img.shields.io/github/v/release/partypicz/partypicz)](https://github.com/partypicz/partypicz/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](LICENSE)

[Quick start](#quick-start) | [Features](#features) | [Deploy](#deploy-both-apps-with-docker-compose) | [Settings](#settings) | [The album](#the-album-after-the-event) | [Documentation](#documentation)

<img src="docs/assets/screenshots/hero.png" alt="Guest page on a phone next to the admin dashboard" width="900" />

</div>

---

At a wedding, a birthday or a company party, the best photos end up scattered
across a hundred phones and never get shared. PartyPicz fixes that with one QR
code on each table:

1. **Scan.** The guest's phone opens a page, not an app store.
2. **Shoot.** The camera opens straight away. One tap, and the photo is sent.
3. **Done.** It's in your album, with the guest's name, ready to download as a ZIP.

Then, after the party, the **album** puts every photo on a page of its own for
everyone who came: a thank-you page, the photos, a slideshow with music, and a
heart on their favourites.

You run it yourself, on your own server, with Docker. The photos never leave
your machine.

> PartyPicz is based on [Guestroll](https://github.com/achedon12/guestroll) by
> **achedon12**, released under the MIT licence. All of Guestroll's work is in
> here; PartyPicz adds the album, a slideshow wall for TVs, server-side cloud
> settings and a few things learned at real parties. Thank you, achedon12. 💛

## Features

**For guests**
- 📷 Camera opens directly from the QR code. iPhone and Android, no install.
- 🔁 Uploads keep going on a weak 4G connection: resized on the phone, queued, retried, resumed when back online, and kept on the phone until sent, even if the guest closes the page.
- 🎬 **Videos**, if the hosts turn them on: short clips filmed or picked from the library, kept as filmed, played in the album and on the wall.
- 🙋 Optional name prompt so the hosts know who took what.
- 🖼️ **Frames and filters** applied on the phone: an instant-print border with the event name, the event's color, or a logo stamp; black & white, warm, vintage, vivid.
- 📝 **Guestbook**: a few words or a voice note for the hosts, moderated, exported as a ZIP.
- 🎯 **Photo challenges**: prompts guests pick before shooting ("The dance floor", "The cake"), with their progress.
- 🔒 Guests see their own photos and can delete them; the hosts decide whether to share the album with everyone. The album belongs to the hosts.
- 🌍 English, French, Italian, Spanish and German, picked from the phone's language, switchable on the page.
- 🌗 Light and dark themes.

**For hosts**
- 🗂️ As many events as you want, each with its own link, QR code and accent color; duplicate one to start next year's.
- 📥 Import the photographer's shots into the same album.
- 👥 **Several admin accounts**: owners run everything, organizers only the events you give them.
- 🔐 Optional access code per event, so a QR code shared on social media isn't enough.
- ✅ Moderation: publish right away and hide later, or approve each photo first.
- ⭐ **Favorites**: star your picks for a "best of" ZIP, or a gallery link that only shows them.
- 📺 **Live wall** for a projector or TV: one print at a time, a mosaic, a grid or a full-screen slideshow, with names, challenges, guestbook messages, a QR card every few photos, an optional Wi-Fi QR for the venue's network, and a sign-in-free TV link with a short code.
- 🎨 **QR code designer**: colors, dot and corner shapes, your logo in the middle, a caption. Every preset is scan-tested.
- 🖨️ Printable A4 table card, plus PNG (up to 4096 px) and SVG exports.
- 🗣️ A default language per album, for a wedding in Italy with Italian guests.
- ⏰ Uploads close on a schedule, with an optional per-guest photo limit.
- 📦 One-click ZIP of the whole album, streamed (works for albums of several GB).
- 🎬 **Slideshow video**: an MP4 of the album with transitions and your music, made in the browser, 16:9 or 9:16.
- 📊 Stats: uploads over time, views, downloads, storage, top photographers.
- 🔑 **Gallery links**: a private link + password to the album, for family or for guests afterwards. Expiry, view-only or downloads, revocable.
- ☁️ **Cloud export**: each event's originals go to their own Nextcloud (or any WebDAV) folder, by hand or when uploads close. The send card shows exactly where.
- ✉️ **Automatic emails** through your SMTP server: when uploads close, a summary for you and the album link for guests who asked for it. You choose what goes out.
- 🔔 Admin alerts by email or **webhook** (ntfy, Discord, Slack, signed JSON for Home Assistant): photos waiting for approval, new guestbook messages, failed sign-ins, disk almost full.

**After the event: the album** (optional)
- 📮 **One button** in the event's Album tab: *End event and publish album*. Each event's album gets its own address (`jane-harry-7k3q.example.com`); **Rebuild** after late photos keeps the address and every love.
- 💌 A landing page for the couple or the hosts: cover picture, thank-you message, polaroids, a closing date.
- 🖼️ A fast photo album for everyone: thumbnails, full-screen viewer with pinch-zoom, save any photo, **Download all** as a ZIP.
- ▶️ **Slideshow with music**: one button, full screen, songs levelled to the same loudness, skip and mute. A TV remote works it (`/?tv`).
- ❤️ **Loves and likes** on each photo, no account needed; the most loved come first.
- ⏳ A countdown and an **automatic closing date**: the photos stop being served, the thank-you page stays.

**For whoever runs the server**
- 🐳 One container for the app (two more for the optional album), multi-arch (`amd64`, `arm64`, so a Raspberry Pi works too).
- 🗃️ No external database: SQLite plus a folder of files in one volume, or photos in any **S3-compatible bucket** (AWS, R2, B2, Garage…).
- 🛡️ Private by design: photos are never public files, and every request is checked. See [Security](docs/security.md).
- 🧩 **Swappable capture component**: ship your own camera UI without touching the upload code. See [Customization](docs/customization.md).
- 💾 **Backup and restore** from the admin in one ZIP, and automatic deletion of ended events after a delay you choose.
- ⚙️ Configured with environment variables: port, data path, `PUID`/`PGID`, time zone, limits.

## Quick start

Just the app, to try it:

```bash
docker run -d --name partypicz \
  -p 3000:3000 \
  -v partypicz-data:/data \
  -e ADMIN_PASSWORD='choose-a-long-password' \
  -e PUBLIC_URL='https://photos.example.com' \
  ghcr.io/partypicz/partypicz:latest
```

Open `http://localhost:3000/admin`, sign in as `admin`, create an event and
print its QR code.

> [!IMPORTANT]
> Phone browsers only open the camera on **HTTPS** pages. Put PartyPicz behind a
> reverse proxy with a certificate before the event (or a Cloudflare Tunnel).
> The [deployment guide](docs/deployment.md) has copy-paste setups for Caddy,
> Traefik and nginx.

## Deploy both apps with Docker Compose

There are two apps, three images:

| Image | What it is | Port |
|---|---|---|
| `ghcr.io/partypicz/partypicz` | **The app**: guests send photos, you manage events, the live wall | 3000 |
| `ghcr.io/partypicz/partypicz-album` | **The albums** (nginx): every event's album at its own address | 8080 |
| `ghcr.io/partypicz/partypicz-album-api` | **The album server**: builds the albums the app publishes, keeps loves and likes, the album tools | internal |

All three are built for `amd64` and `arm64` (a Raspberry Pi works).

**1. Get the files.** Download `partypicz-vX.Y.Z-compose.zip` from the
[latest release](https://github.com/partypicz/partypicz/releases/latest) (a
`docker-compose.yml` pinned to that version and a commented `.env.example`), or
clone this repository.

**2. Settings.** Copy `.env.example` to `.env` (Compose refuses to start
without a `.env` file) and fill in at least:

```ini
PUBLIC_URL=https://party.example.com        # the app's address, encoded in the QR codes
ADMIN_PASSWORD=choose-a-long-password        # the admin account's password
TZ=Europe/London                             # your time zone
PUID=1000                                    # your user and group (`id -u`, `id -g`): the files
PGID=1000                                    #   PartyPicz writes on this machine belong to you
ALBUM_DOMAIN=example.com                     # albums at https://<album>.example.com (only with the albums)
ALBUM_ADMIN_TOKEN=<openssl rand -hex 32>     # shared by the app and the album server
```

Every other setting has a working default (ports, folders, limits): see
[Settings](#settings).

**3. Start.**

```bash
docker compose up -d                    # the app only

# or the app and the album: make its folders first, so they belong to you
# (Docker would create missing ones owned by root)
mkdir -p albums album-source album-music
docker compose --profile album up -d
```

Both start again by themselves after a reboot (`restart: unless-stopped`).

**4. Point your domains at them.** The app answers on port `3000`, the albums
on `8080`: every name under `ALBUM_DOMAIN` (a wildcard, `*`). Phones only open
the camera on HTTPS pages, so put both behind HTTPS. Then set
`TRUST_PROXY=true`, and `HOST_BIND=127.0.0.1` and `ALBUM_BIND=127.0.0.1` so
they are only reachable that way.

- **Cloudflare Tunnel** (no open ports, works on a home connection): in Zero
  Trust → Networks → Tunnels → your tunnel → **Public Hostname**, add two
  entries:

  | Subdomain | Domain | Service |
  |---|---|---|
  | `party` | `example.com` | `http://localhost:3000` (the app: `PUBLIC_URL=https://party.example.com`) |
  | `*` | `example.com` | `http://localhost:8080` (every album: `ALBUM_DOMAIN=example.com`) |

  Names you've added one by one keep working: an exact name wins over `*`. If
  Cloudflare doesn't add the `*` DNS record by itself, add a CNAME record `*`
  pointing at the tunnel, like the others.
- **Your own reverse proxy** (Caddy, Traefik, nginx): the
  [deployment guide](docs/deployment.md) has copy-paste setups. The albums need
  a wildcard DNS record and certificate for `*.example.com`, passed to port
  `8080` with the `Host` header unchanged.

**5. Sign in** at `PUBLIC_URL/admin` as `admin`. Forgot to set
`ADMIN_PASSWORD`? A password is generated on the first start and printed once
in `docker logs partypicz`.

### Where everything is kept

Nextcloud or any other cloud is **not** needed: everything stays on the
machine that runs PartyPicz, in ordinary folders you can back up.

| What | Where | Setting |
|---|---|---|
| The database and every photo, video and voice note | the `partypicz-data` Docker volume, or the folder you choose | `DATA_PATH` |
| Every published album: its photos, pages, words, songs | `./albums`, next to `docker-compose.yml` | `ALBUMS_PATH` |
| Loves and likes | the `album-reactions` Docker volume | (none) |

To keep the photos in a folder of your own instead of a Docker volume, for
example in your home directory, set before the first start:

```ini
DATA_PATH=/home/you/partypicz/data        # any folder: the app hands it to PUID:PGID at start
ALBUMS_PATH=/home/you/partypicz/albums    # create it first (mkdir -p), so it belongs to you
```

Photos can also go to an S3-compatible bucket (`STORAGE_DRIVER=s3`). The
**cloud export** is an extra: it copies each event's originals to a Nextcloud
or any WebDAV folder, by hand or when uploads close, on top of what is kept
here. **Backups:** Admin → Settings → Data makes one archive of the database and
photos (`BACKUP_CRON` schedules them); copy `ALBUMS_PATH` as well.

To update: `docker compose pull && docker compose --profile album up -d`.
Database changes apply by themselves; take a backup first (Admin → Settings →
Data). Coming from Guestroll? Point PartyPicz at the same data folder: its
database is taken over at the first start.

## Settings

Every setting lives in `.env`, and every one is optional except the ones above.
The [configuration reference](docs/configuration.md) describes each of the
app's variables; these are the ones most people change.

### The app

| Variable | Default | What it does |
|---|---|---|
| `PUBLIC_URL` | request host | Public address of the app, encoded in QR codes and emails |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin` / generated | The owner account; `ADMIN_PASSWORD` is applied at every start |
| `TZ` | `UTC` | Time zone for schedules and stats |
| `HOST_PORT` / `HOST_BIND` | `3000` / `0.0.0.0` | Published port and interface |
| `DATA_PATH` | `partypicz-data` | Volume or folder for the database and photos |
| `PUID` / `PGID` | `1001` | Owner of the data folder (match your host user for bind mounts) |
| `TRUST_PROXY` | `false` | `true` behind a reverse proxy you control |
| `DEFAULT_LOCALE` | `en` | `en`, `fr`, `it`, `es` or `de` |
| `REQUIRE_GUEST_NAME` | `false` | `true`: guests must give a name before sending photos |
| `DEFAULT_CAPTURE_MODE` | `both` | `both` (camera or photo library), `camera` or `picker` (photo library only), for new events |
| `MAX_UPLOAD_MB` | `25` | Largest photo accepted |
| `STORAGE_DRIVER` | `local` | `s3` for any S3-compatible bucket (`S3_*` settings) |
| `BACKUP_CRON` / `BACKUP_KEEP` | none / `7` | Scheduled backups and how many to keep |
| `SMTP_HOST` ... `SMTP_FROM` | none | Email: closing summaries, album links, alerts |
| `UPDATE_CHECK` | `true` | Tell the owners when a new release is out |

### Cloud export (Nextcloud or any WebDAV)

Set these and each event's originals go to their own folder,
`<CLOUD_FOLDER>/<date> <event name>/` (or the event's own folder name, set in
its settings). The event's **QR & sharing** tab shows exactly where its album
goes before you send it. Leave `CLOUD_URL` empty to set it up from **Admin →
Settings → Data** instead.

| Variable | Default | What it does |
|---|---|---|
| `CLOUD_URL` | none | WebDAV address. Nextcloud: `https://cloud.example.com/remote.php/dav/files/<user>/` |
| `CLOUD_USER` / `CLOUD_PASSWORD` | none | A dedicated account with an app password is safest |
| `CLOUD_FOLDER` | `PartyPicz` | Top folder; each event gets a subfolder inside |
| `CLOUD_AUTO_EXPORT` | `false` | `true`: send each album by itself when its uploads close |
| `CLOUD_ALLOW_PRIVATE` | `false` | `true` for a Nextcloud on your own network |

### The album

| Variable | Default | What it does |
|---|---|---|
| `ALBUM_DOMAIN` | none | The albums' domain: each album is `https://<album>.<ALBUM_DOMAIN>` |
| `ALBUM_ADMIN_TOKEN` | none | Shared secret of the app and the album server (`openssl rand -hex 32`). Albums are on when this and `ALBUM_DOMAIN` are set |
| `ALBUM_API_URL` | `http://album-api:8000` | Where the app reaches the album server |
| `ALBUM_PORT` / `ALBUM_BIND` | `8080` / `0.0.0.0` | Published port and interface of the album web server |
| `ALBUM_ZIP` | `true` | `false`: no "Download all" ZIP (it takes as much space as the photos) |
| `ALBUM_SAMPLE` | `true` | `false`: no "Jane & Harry" sample album on the first start |
| `ALBUMS_PATH` | `./albums` | Every album: photos, pages, words. Back it up |
| `ALBUM_SOURCE_PATH` | `./album-source` | Photos for an album made with the tools (`new-album`) |
| `ALBUM_MUSIC_PATH` | `./album-music` | Your songs, read by `level-music` |
| `ALBUM_RATE_PER_MIN` | `120` | Loves and likes per visitor per minute |
| `ALBUM_IMAGE` / `ALBUM_API_IMAGE` | `...:latest` | Images, to pin a version |

## The album, after the event

| Landing page | Album | Viewer |
|---|---|---|
| <img src="docs/assets/screenshots/album-landing.png" alt="Album landing page: names, cover picture, thank-you message, See all the photos and Start the slideshow buttons" width="220" /> | <img src="docs/assets/screenshots/album-grid.png" alt="Album grid with Download all" width="300" /> | <img src="docs/assets/screenshots/album-viewer.png" alt="Photo viewer with love, like and save buttons" width="300" /> |

Each event gets its own album, at its own address made from the event's name
and a random tag: `https://jane-harry-7k3q.example.com`. Every album stays
separate (its photos, words, music, closing date, loves and likes), and a new
album never reuses an old one's address.

**Once:** set `ALBUM_DOMAIN` and `ALBUM_ADMIN_TOKEN` (see above), start with
`--profile album`, and point every name under the domain at the album server:
a wildcard hostname (`*`) in Cloudflare Tunnel, or a wildcard DNS record and
certificate at your proxy.

**For each event,** in the admin: open the event, then its **Album** tab.

1. Check the words, filled in from the event: title, date, thank-you message,
   and the day the album closes (30 days on by default).
2. Press **End event and publish album**. Uploads close, the event's visible
   photos go to the album server, and the album is built: thumbnails, screen
   copies, neutral file names (no guest names), "Download all".
3. Share the address the tab shows (**Copy**, **Open**, or its QR code) with
   that event's guests. On a TV, open the address with `/?tv`: one press of OK
   starts the slideshow ([TV setup](docs/tv.md)).

**Rebuild album** after photos are added, hidden or deleted, or the words
change: only new photos are sent, the address stays, and every love and like
stays on its photo. At the end of its closing day an album closes by itself and
shows only its thank-you message. **Delete album** removes it: its address
shows "No album here" from then on.

**Music:** four free sample songs play with every slideshow. In the Album tab's
**Music** section, choose *Our own songs* and add yours from your phone or
computer (each set to the same loudness, playing at once), or *No music*.

The default songs for every album, the album tools (an album from a folder of
photos, without the app), extra words and labels: the [album guide](album/README.md).

## Screenshots

| Guest page | Dark theme | Contact sheet |
|---|---|---|
| <img src="docs/assets/screenshots/guest.png" alt="Guest page: the camera in the event color, an exposure counter, the guest's own prints" width="260" /> | <img src="docs/assets/screenshots/guest-dark.png" alt="Guest page in the dark theme" width="260" /> | <img src="docs/assets/screenshots/moderation.png" alt="Moderation contact sheet with three photos selected" width="260" /> |

| QR & sharing | Live wall |
|---|---|
| <img src="docs/assets/screenshots/share.png" alt="QR & sharing tab: the TV link, the guest link, ending the event, gallery links" width="400" /> | <img src="docs/assets/screenshots/wall.png" alt="The live wall as a full-screen slideshow, each photo credited to its photographer" width="400" /> |

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | Install, first event, the day of the event |
| [Deployment](docs/deployment.md) | Docker, Compose, reverse proxies, HTTPS, backups, upgrades |
| [The albums](album/README.md) | Publishing, addresses, music, closing date, TVs, the album tools |
| [Party run-book](docs/party-runbook.md) | Party-night checklist, network, TV, start script, Docker alternative |
| [TV setup](docs/tv.md) | The wall or the album on an Android TV: FreeKiosk, set up over `adb` |
| [Configuration](docs/configuration.md) | Every environment variable of the app |
| [Admin guide](docs/admin-guide.md) | Events, moderation, sharing, live wall, stats |
| [Customization](docs/customization.md) | Replace the capture component, theme, translations |
| [Security](docs/security.md) | Threat model and every protection in place |
| [Architecture](docs/architecture.md) | How the code is organised |
| [HTTP API](docs/api.md) | Routes, payloads and error codes |
| [Development](docs/development.md) | Run locally, tests, conventions |

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md)
first. It takes two minutes and explains the few rules that keep the project secure.

If PartyPicz saved your party photos, a ⭐ helps other people find it.

## Credits and licence

[MIT](LICENSE). PartyPicz is based on [Guestroll](https://github.com/achedon12/guestroll)
© achedon12, also MIT; its copyright notice is kept in [LICENSE](LICENSE).
The sample songs (City Sunshine, Funshine, Happy Whistling Ukulele, Modern
Island Jam) are from FreePD, dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The sample pictures were drawn for
PartyPicz ([album/web/sample-art.html](album/web/sample-art.html)) and are MIT too.
