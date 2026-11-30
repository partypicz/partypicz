# TV setup: the wall or the album on an Android TV

How we ran PartyPicz on a TV at a real party, and set it up from a computer
with `adb`, so the TV needs no typing with the remote.

## What we tested

| | |
|---|---|
| TV | Xiaomi Mi TV MZTU0, Google TV, Android 14 |
| Browser | [FreeKiosk](https://github.com/RushB-fr/freekiosk) 2.1.0-beta.1, open source, installed from its APK |
| Pages | the live wall (TV link) during the party, the album slideshow (`/?tv`) afterwards |
| Music | for the live wall, a music app playing at the same time (FreeKiosk with Lock Mode off lets you switch to it); the album slideshow plays its own |

Why FreeKiosk: Fully Kiosk Browser showed a permanent "Get License" banner
over the page without a paid licence, and TV Bro was clumsy to set up and use
with the remote. FreeKiosk opens one page full screen at start, keeps the
screen on, reloads the page after a network error, and can be set up entirely
over `adb`.

Other Android TVs should behave the same; menu names vary by brand.

## 1. Turn on adb on the TV

1. **Settings → System → About**: select **Android TV OS build** seven times,
   until it says you are a developer.
2. **Settings → System → Developer options**: turn on **USB debugging**.
3. Find the TV's address (**Settings → Network**) and, on your router, give it
   a fixed address (a DHCP reservation): the scripts and the computer find it
   there every time.
4. On the computer (Android platform tools: `brew install android-platform-tools`
   on a Mac):

   ```bash
   adb connect 192.168.1.50:5555
   ```

   The TV asks to allow debugging from this computer: choose **Always allow**.
   `adb devices` then lists it. If your TV only offers **Wireless debugging**,
   pair first with `adb pair <address>:<port>` and the code it shows.

## 2. Install FreeKiosk

Download the APK from FreeKiosk's releases page and install it:

```bash
adb install freekiosk.apk
```

Then allow it to come back to the front by itself after it saves its settings
(once):

```bash
adb shell appops set com.freekiosk SYSTEM_ALERT_WINDOW allow
```

Without this, FreeKiosk saves new settings, restarts, and stays in the
background.

Open FreeKiosk once with the remote, set a **PIN** (it protects its settings),
and set:

| Setting | Value | Why |
|---|---|---|
| Keep Screen On | on | No screensaver over the slideshow |
| Reload on Error | on | The page comes back by itself after a Wi-Fi drop or a server restart |
| Lock Mode | off | So you can switch to a music app and back |
| Launch on Boot | off (or on, for a TV that only shows the wall) | Your choice |

## 3. Point it at a page, from the computer

[`scripts/tv-kiosk.sh`](../scripts/tv-kiosk.sh) sets FreeKiosk's page and
settings over `adb` and brings it to the front:

```bash
FREEKIOSK_PIN=your-pin scripts/tv-kiosk.sh 192.168.1.50 https://photos.example.com/?tv
```

Which page:

| For | Address |
|---|---|
| The live wall during the event | the event's **TV link** (QR & sharing tab): `/wall/<key>`, or `/tv/<CODE>` once you've made a short code |
| The album afterwards | `https://<album>/?tv`: **Start the slideshow** is selected, one press of OK starts it full screen with music |

Run it again whenever the address changes (a new TV link, the server's
address on a party network), or to switch the TV from the wall to the album.

## Tips and pitfalls

- **Test with the real remote.** Our TV had Button Mapper installed: an
  `adb shell input keyevent 23` (OK) opened Settings instead of pressing the
  button in FreeKiosk. The remote itself worked normally.
- **The TV's own screensaver and sleep timer** should be off as well
  (in Settings, under System, Power or Ambient mode, depending on the TV). A page served over
  plain HTTP on a local network cannot ask the browser to keep the screen on.
- **Album slideshow on the remote:** OK or Play/Pause pauses and resumes,
  left and right change photo, up and down show or hide the buttons, Back
  leaves. If the TV blocks sound until a button is pressed, the slideshow shows
  "Tap or press OK for music": press OK once.
- **After the event**, switch the TV to the album with the same script and the
  album's `/?tv` address.
