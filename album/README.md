# The album

The album is PartyPicz's page for **after** the event: a thank-you page for the
hosts, every photo for everyone who came, a slideshow with music for the TV,
loves and likes, a "Download all" ZIP, and a closing date. It's optional and
separate from the app: two small containers, no database to set up.

| Folder | Image | What it is |
|---|---|---|
| [`web/`](web) | `ghcr.io/partypicz/partypicz-album` | nginx serving the landing page and the album |
| [`api/`](api) | `ghcr.io/partypicz/partypicz-album-api` | the reactions API and the album tools (Python and ffmpeg) |

The quick version of the setup is in the [main README](../README.md#the-album-after-the-event).
This page covers everything.

## How it fits together

```
album-site/        your site            -> /usr/share/nginx/html/site      (album)
  site.json          words, pictures, closing date                         /site (album-api)
  img/               cover and gallery pictures
  music/             01.mp3 ... and tracks.json (made by level-music)
album-photos/      the built album      -> /usr/share/nginx/html/album/photos (album)
  photos.json        the photo list                                        /album (album-api)
  thumb/ large/ orig/
  <name>.zip
album-source/      the event's photos   -> /photos (album-api, read-only)
album-music/       your songs           -> /music-in (album-api, read-only)
```

| Address | Page |
|---|---|
| `/` | Landing page: title, cover, message, buttons, polaroids, countdown |
| `/?tv` | The same, with **Start the slideshow** selected for a TV remote |
| `/album/` | The album: grid, viewer, reactions, Save, Download all |
| `/album/#slideshow` | Starts the slideshow straight away, full screen, with music |
| `/api/...` | The reactions API (proxied to `album-api`) |

On the first start, an empty `album-site/` or `album-photos/` is filled with the
samples: five pictures, four songs and a demo album, so the site works right
away and you have real files to edit. Once you've built your own album, the
samples are gone from `album-photos/`; delete the sample pictures from
`album-site/img/` when you no longer need them.

## site.json

Every field is optional. Restart the album container after a change
(`docker compose --profile album restart album`): the page itself reads
`site.json` on every visit, but the link previews and the closing date are set
at start.

| Field | Example | What it does |
|---|---|---|
| `title` | `"Jane & Harry"` | Big title, browser tab, link previews |
| `subtitle` | `"แซม & อเล็กซ์"` | A second line under the title (another language or script) |
| `eyebrow` | `"Just married"` | Small line above the title |
| `date` | `"14 June 2027"` | Shown under the title, as written |
| `message` | `"Thank you all for coming"` | The thank-you message; also the link preview's text and the album's footer |
| `message2` | `"Merci d'être venus"` | A second line, smaller, in italics |
| `thanks` | `"Thank you!"` | The album page's footer, if it should differ from `message` |
| `cover` | `{"image": "img/cover.jpg", "caption": "Here's to us"}` | The big picture at the top, with its caption |
| `gallery` | `[{"image": "img/a.jpg", "caption": "Party time"}]` | Polaroids under the buttons, as many as you like |
| `shareImage` | `"img/og.jpg"` | Picture for link previews (default: the cover). About 1200×630 works everywhere |
| `closesAt` | `"2027-07-31T23:59:59+01:00"` | When the album closes; with its offset (`+01:00`, `-05:00` or `Z`). Empty: never |
| `closedMessage` | `"This album has now closed."` | Shown once it has closed |
| `accent` | `"#e86aa6"` | The main colour (buttons, title) |
| `locale` | `"fr-FR"` | Language for the closing date in the countdown (default: the visitor's) |
| `labels` | `{"seeAll": "Voir les photos"}` | Your own words for the buttons and labels, see below |

Image paths are relative to `album-site/`. Pictures look best at about 1600 px
on the long side.

### Your own words for the buttons

The pages are in English. Any label can be replaced in `labels`, for another
language or just other words:

| Key | Default |
|---|---|
| `photos` | photos |
| `seeAll` | See all the photos |
| `slideshow` | Start the slideshow |
| `downloadAll` | Download all |
| `availableFor` | Photos available for |
| `days`, `hours`, `minutes`, `seconds` | days, hours, minutes, seconds |
| `availableUntil` | Photos available until |
| `lastDay` | Last day: save your favourites! |
| `saveHint` | Tap a photo, then ⬇ to save it |
| `tapTip` | Tap a photo to see it large |
| `reactTip` | Love & like your favourites |
| `lovedFirst` | Most loved first |
| `tapToSave` | Tap to save |
| `save` | Save |
| `pressForMusic` | Tap or press OK for music |

## Building the album

```bash
docker compose run --rm album-api build-album
```

reads every photo in `album-source/` (JPEG, PNG, WebP, HEIC; sub-folders
after the photos beside them), in file-name order, and writes `album-photos/`
from scratch. A file it can't read is skipped and named at the end.

- `thumb/` 600 px and `large/` 1600 px copies, without any metadata;
- `orig/` full-size copies, renamed `<ALBUM_NAME>-0001.jpg` and so on, so no
  guest names show (JPEGs are copied as they are; others become JPEGs);
- `<ALBUM_NAME>.zip` with every full-size photo (`ALBUM_ZIP=false` to skip it);
- `photos.json`, the list the pages read.

Where to get the photos from:

- **The cloud export.** If the app sends albums to a Nextcloud on the same
  machine, point `ALBUM_SOURCE_PATH` at the event's folder in Nextcloud's data
  directory (e.g. `/srv/nextcloud/data/<user>/files/PartyPicz/2027-06-14 Jane & Harry`).
  The export names files in upload order, so the album keeps that order.
- **The admin's ZIP.** Download the album from the event's page in the admin
  and unpack it into `album-source/`.

Loves and likes are kept by photo number. Rebuilding with the same photos keeps
them; adding or removing photos in the middle moves them to other photos, so
clear them then:

```bash
docker compose run --rm album-api reset-reactions
```

## Music

```bash
docker compose run --rm album-api level-music
```

takes every song in `album-music/` (MP3, M4A, AAC, OGG, Opus, WAV, FLAC), in
file-name order, and writes `album-site/music/01.mp3`, `02.mp3`... all at the
same loudness (EBU R128, −14 LUFS, 128 kbit/s), plus `tracks.json`, the
playlist:

```json
[{ "file": "01.mp3", "title": "City Sunshine" }]
```

Titles come from the file names (a leading `01 - ` is dropped); edit
`tracks.json` to change them. No `tracks.json` or an empty list: the slideshow
plays without music and hides the music buttons.

The music plays only with the slideshow. Visitors can skip a song (button or
`n`) and mute it (remembered on their device). Browsers that block sound until
a tap show "Tap or press OK for music".

The four sample songs are from FreePD, dedicated to the public domain under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): free to use and
share, no attribution needed. Use only music you have the right to share:
the album sends it to every visitor.

## TVs

Open `https://<album>/?tv` in the TV's browser. **Start the slideshow** is
selected: one press of OK starts it full screen with music. On the remote:
OK or Play/Pause pauses, left and right change photo, up and down show the
buttons, Back leaves. On Android TV, a kiosk browser with "start URL" and
"keep screen on" makes it a one-button setup: [TV setup](../docs/tv.md) shows
how we did it with FreeKiosk, set up from a computer over `adb`.

## Closing

With `closesAt` set, the landing page counts down, and at that time the
`album` container switches itself to its closed configuration (checked every
minute): `/album/` sends visitors home, `/api/` answers 410, and the landing
page shows `closedMessage` instead of the buttons. Files are not deleted.
To reopen, move or empty `closesAt` and restart the container.

## Behind a reverse proxy or tunnel

The album listens on port 80 inside the container (`ALBUM_PORT`, 8080, on the
host). Point your proxy or Cloudflare Tunnel at it. Each visitor may send
`ALBUM_RATE_PER_MIN` reactions a minute: the API tells visitors apart by
`CF-Connecting-IP` (Cloudflare), then `X-Real-IP`. Behind another proxy that
hides visitors' addresses, all visitors share one allowance; raise
`ALBUM_RATE_PER_MIN` if that matters.

`ALBUM_API` (default `album-api:8000`) is where the site finds the API, for a
setup without Compose.

## Without Compose

```bash
mkdir -p album-site album-photos          # yours, not root's
docker network create album
docker run -d --name album-api --network album --restart unless-stopped \
  -v album-reactions:/data -v "$PWD/album-photos:/album" -v "$PWD/album-site:/site" \
  ghcr.io/partypicz/partypicz-album-api:latest
docker run -d --name album --network album --restart unless-stopped -p 8080:80 \
  -e ALBUM_API=album-api:8000 -e PUBLIC_URL=https://photos.example.com \
  -e PUID="$(id -u)" -e PGID="$(id -g)" \
  -v "$PWD/album-site:/usr/share/nginx/html/site" \
  -v "$PWD/album-photos:/usr/share/nginx/html/album/photos" \
  ghcr.io/partypicz/partypicz-album:latest

# build the album from a folder of photos
docker run --rm -e ALBUM_NAME="Jane & Harry" -e PUID="$(id -u)" -e PGID="$(id -g)" \
  -v "/path/to/photos:/photos:ro" -v "$PWD/album-photos:/album" \
  ghcr.io/partypicz/partypicz-album-api:latest build-album
```

## Changing the pages

The pages are plain HTML, CSS and JavaScript, with no build step:
[`web/html/index.html`](web/html/index.html) (landing page) and
[`web/html/album/index.html`](web/html/album/index.html) (album, viewer,
slideshow, reactions). Build your own image with
`docker compose --profile album build album`. The sample pictures are drawn by
[`web/sample-art.html`](web/sample-art.html): open it in a browser with
`?s=1` to `?s=5`.
