# The albums

An album is PartyPicz's page for **after** the event: a thank-you page for the
hosts, every photo for everyone who came, a slideshow with music for the TV,
loves and likes, a "Download all" ZIP, and a closing date. Every event gets its
own album at its own address, published from the event's **Album** tab in the
admin. It's optional and separate from the app: two small containers, no
database to set up.

| Folder | Image | What it is |
|---|---|---|
| [`web/`](web) | `ghcr.io/partypicz/partypicz-album` | nginx: serves every album at its own address |
| [`api/`](api) | `ghcr.io/partypicz/partypicz-album-api` | the album server: receives the photos from the app, builds the albums, keeps the reactions; and the album tools (Python and ffmpeg) |

## Setting it up

**1. A domain for the albums.** Each album's address is the event's name, a
random tag and your domain: `https://jane-harry-7k3q.example.com`. Point every
name under the domain at the album web server once, and every album you
publish afterwards works straight away:

- **Cloudflare Tunnel:** add a public hostname with `*` as the subdomain,
  your domain, and `http://localhost:8080` (your `ALBUM_PORT`) as the service.
  Hostnames you've added by name (the app's own, others) keep working: an exact
  name wins over `*`.
- **Your own reverse proxy:** a wildcard DNS record (`*.example.com`) and a
  wildcard certificate, proxying every name to `ALBUM_PORT` with its `Host`
  header unchanged.

Keep album addresses one level under the domain (`name-tag.example.com`, as
PartyPicz makes them): a wildcard certificate, Cloudflare's included, covers
one level only.

**2. Settings,** in the same `.env` as the app:

```ini
ALBUM_DOMAIN=example.com                 # the albums are https://<album>.example.com
ALBUM_ADMIN_TOKEN=<openssl rand -hex 32> # shared by the app and the album server
```

**3. Start** with `docker compose --profile album up -d`. On the first start the
album server makes a sample, `https://jane-harry-sample.<your domain>`, to see
how an album looks (`ALBUM_SAMPLE=false` to skip it; delete it with
`docker compose run --rm album-api delete-album jane-harry-sample`).

## Publishing an album

In the admin, open the event and its **Album** tab.

1. **Check the words**, filled in from the event: the title, a line above it
   ("Just married", optional), the date line, the thank-you message, and the
   day the album closes (30 days on by default).
2. **End event and publish album.** It closes uploads and ends the event, as
   *End the event now* does, then sends the event's visible photos to the album
   server, which builds the album: thumbnails, screen copies, full-size copies
   under neutral names (no guest names), and the "Download all" ZIP. The tab
   shows the progress, then the album's address with **Copy**, **Open** and a
   QR code to download. Once the event has ended, the button just says
   **Publish album**.
3. **Share the address** with that event's guests: a message, an email, the QR
   code on a card.

The cover and the polaroids on the landing page are the hosts' favourites
(star them in the Photos tab), else photos spread through the event. The colour
is the event's accent colour.

**Rebuild album** after photos are added (an import, a late guest with uploads
reopened), hidden or deleted, or after changing the words. Only new photos are
sent, so a rebuild takes seconds. The address stays the same, and every love
and like stays on its photo.

**Delete album** removes it from the album server with its loves and likes:
its address shows "No album here" from then on. Deleting the event deletes its
album too. Publishing again gives a new address.

### Every address is unique

The random tag at the end of each album's address means:

- guests of one event can't guess another event's album from its names;
- a new album never gets an old one's address, so a link from an earlier
  party never opens a later party's album;
- an address that isn't an album, or no longer is, shows "No album here".

The addresses are unlisted, not secret: anyone with the link can open the album,
as with a shared photo album link. For a real lock, put an access rule in front
of one album's address at your proxy (Cloudflare Access, for example: a code by
email or a password).

### Closing

At the end of the closing day (the server's time zone, `TZ`) the album closes
by itself, checked every minute: the photos, the ZIP and the reactions stop
being served, and the landing page shows only its thank-you message. Nothing is
deleted. To reopen it, move the closing date in the Album tab and rebuild.

## Where everything is

```
albums/                      ALBUMS_PATH: back this one up
  _music/                    the default songs, for every album without its own
  jane-harry-7k3q/           one album
    album.json               its record: the event it belongs to, the photo order
    source/                  the full-size photos as received (kept for rebuilds)
    cache/                   thumbnails and screen copies, made once per photo
    closed                   there once the album has closed
    public/                  what its address serves
      index.html  album/index.html
      site/site.json         its words, colour and closing date
      site/img/              the cover and polaroids
      album/photos/          thumb/ large/ orig/ photos.json Jane-Harry.zip
```

Loves and likes are in the `album-reactions` volume, kept per album and per
photo.

### Words the Album tab doesn't have

`site.json` takes a few more fields, kept when the app rebuilds the album. Edit
`albums/<album>/public/site/site.json`; they show on the next visit (in link
previews after the next rebuild):

| Field | Example | What it does |
|---|---|---|
| `subtitle` | `"แซม & อเล็กซ์"` | A second line under the title (another language or script) |
| `message2` | `"Merci d'être venus"` | A second line under the message, smaller, in italics |
| `thanks` | `"Thank you!"` | The album page's footer, if it should differ from the message |
| `closedMessage` | `"This album has now closed."` | Shown once it has closed |
| `labels` | `{"seeAll": "Voir les photos"}` | Your own words for the buttons, see below |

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

## Music

Four sample songs play with every album's slideshow until you choose others.

**For one album, in the admin:** once the album is published, its Album tab
has a **Music** section: *Default songs*, *Our own songs* or *No music*. With
*Our own songs*, **Add songs** takes MP3, M4A, AAC, OGG, Opus, WAV or FLAC
files (up to 60 MB each) from your phone or computer. Each is set to the same
loudness as the others on the album server and plays at once, no rebuild
needed; they play in the order added, titled from their file names. Remove one
with its bin button, or go back to the default songs.

**The default songs, for every album, on the server:** put your songs in
`album-music/` and run:

```bash
docker compose run --rm album-api level-music              # the default songs, for every album
docker compose run --rm album-api level-music <album>      # one album's own songs
```

Either way every song comes out at the same loudness (EBU R128, −14 LUFS,
128 kbit/s) as `01.mp3`, `02.mp3`..., with `tracks.json`, the playlist:

```json
[{ "file": "01.mp3", "title": "City Sunshine" }]
```

Titles come from the file names (a leading `01 - ` is dropped); edit
`tracks.json` to change them. An empty list: the slideshow plays without music
and hides the music buttons.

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

## The album tools

For an album made without the app (photos from elsewhere), or to look after any
album: `docker compose run --rm album-api <command>`.

| Command | What it does |
|---|---|
| `list` | Every album, its address, photo count, open or closed |
| `new-album "Jane & Harry"` | A new album from the photos in `album-source/` (`ALBUM_SOURCE_PATH`; sub-folders after the photos beside them), with a new address. Edit its `site.json`, then `build-album` |
| `build-album <album>` | Rebuilds an album: one made with `new-album` reads `album-source/` again (photos added or removed); one the app published keeps its photos |
| `level-music [<album>]` | See [Music](#music) |
| `reset-reactions <album>` | Deletes every love and like of one album |
| `delete-album <album>` | Deletes one album: its address shows "No album here" |

`new-album` reads JPEG, PNG, WebP and HEIC. Photos sent through PartyPicz carry
no location or device details (they are removed at upload); photos from
elsewhere keep theirs in the full-size copy and the ZIP.

## Behind a reverse proxy or tunnel

The web server listens on port 80 inside the container (`ALBUM_PORT`, 8080, on
the host) and finds the album from the first part of the address, so the proxy
must pass the `Host` header through. Each visitor may send `ALBUM_RATE_PER_MIN`
reactions a minute: the album server tells visitors apart by `CF-Connecting-IP`
(Cloudflare), then `X-Real-IP`. Behind another proxy that hides visitors'
addresses, all visitors share one allowance; raise `ALBUM_RATE_PER_MIN` if that
matters.

The album server's admin API (what the app uses to publish) is never served by
the web server, and refuses any call without `ALBUM_ADMIN_TOKEN`. Don't publish
its port.

## Changing the pages

The pages are plain HTML, CSS and JavaScript, with no build step:
[`web/html/index.html`](web/html/index.html) (landing page) and
[`web/html/album/index.html`](web/html/album/index.html) (album, viewer,
slideshow, reactions). The album server fills them in for each album, and
refreshes every album's pages when it starts, so a new version reaches the
albums already published. Build your own images with
`docker compose --profile album build`. The sample pictures are drawn by
[`web/sample-art.html`](web/sample-art.html): open it in a browser with
`?s=1` to `?s=5`.
