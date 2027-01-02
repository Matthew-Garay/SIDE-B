<div align="center">

<img src="docs/logo.png" alt="Logo de SIDE B" width="120">

# SIDE B

**Whatever is playing on Spotify, YouTube Music or your favorite music app, turned into a 3D record spinning on your Windows desktop.**

CD, cassette or turntable &nbsp;·&nbsp; Karaoke-style lyrics &nbsp;·&nbsp; Six languages &nbsp;·&nbsp; MIT License

[Download](https://github.com/Matthew-Garay/SIDE-B/releases/latest) · [Report a problem](https://github.com/Matthew-Garay/SIDE-B/issues/new/choose) · [Español](README.md)

</div>

<br>

The screenshots show the app in Spanish. It asks for your language the first time you open it.

![SIDE B with a CD sliding out of its case, synced lyrics on the right and the controls below](docs/capturas/principal.png)

<table>
  <tr>
    <td><img src="docs/capturas/cassette.png" alt="Cassette format: a tape deck with the tape and its label showing the cover"></td>
    <td><img src="docs/capturas/tocadiscos.png" alt="Turntable format in the light theme: the record spins under the tonearm"></td>
  </tr>
  <tr>
    <td align="center">Cassette</td>
    <td align="center">Turntable</td>
  </tr>
</table>

## Install

1. Download the latest installer (**`SideB-Setup-<version>.exe`**) from [the latest release](https://github.com/Matthew-Garay/SIDE-B/releases/latest).
2. Open it and follow the wizard. It installs for your user only, without admin rights, and adds a Start menu shortcut (and a desktop one, if you tick it).
3. Play some music and open SIDE B.

The window's **X** hides it in the tray (by the clock); to quit SIDE B for good: right-click its icon › **Quit** (Salir).

To remove it: **Settings › Apps › SIDE B › Uninstall**. Your history stays in `%APPDATA%\SideB` in case you reinstall; delete that folder if you don't want it.

> **"Windows protected your PC":** the installer isn't signed yet, so SmartScreen warns the first time. Click **More info → Run anyway**. To check the file, compare its SHA-256 (`Get-FileHash SideB-Setup-<version>.exe`) with the one in `SHA256SUMS.txt` in the same release.

**Coming from "Lado B"?** It's the same app under its final name. Install SIDE B over it: when it opens, it brings over your history, covers, Spotify session and settings from `%APPDATA%\LadoB`, moves your saved cards to `Pictures\SIDE B` and updates the start-with-Windows entry.

Works on 64-bit Windows 10 and 11. Windows 10 needs [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/), which is usually already installed. If you'd rather not install anything, each release also has a standalone **`SideB.exe`** that opens with a double click.

## Requirements

<table>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/windows.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>64-bit Windows 10 or 11</b><br><sub>Installs for your user only, no administrator rights.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/navegador.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>WebView2</b><br><sub>Included in Windows 11 and usually present in Windows 10.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/network.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>Internet connection</b><br><sub>For lyrics, covers and Spotify.</sub></td>
  </tr>
</table>

## First run

SIDE B asks three things, once:

1. **Language.**
2. **Your music app:** Spotify, YouTube Music, Apple Music, Deezer, TIDAL, Amazon Music or another one.
3. **With Spotify**, it offers to connect your account for queue, search, playlists and likes. It's optional: without it, the record, lyrics and controls work the same. See [Connect Spotify](#connect-your-spotify-account-optional).

Any other app needs no connection: SIDE B sees what's playing on Windows. When you pick one, it shows its guide and checks live whether it already detects it. The app you choose wins when several are playing; change it in **Settings › Music app**.

## Per-app guide

In every case the song shows up in SIDE B within seconds, with lyrics, HD cover and controls. If it doesn't, check that it appears in the Windows media controls (the panel that opens when you change the volume).

| App | How | Details |
|---|---|---|
| **Spotify** | Open the Spotify app or open.spotify.com and play a song. | Connecting your account (optional) adds queue, search, playlists and likes. |
| **YouTube Music** | Open music.youtube.com in Chrome, Edge or Firefox, or install the YouTube Music desktop app. Sign in and play a song. | With the website, keep the tab open (it can be in the background). |
| **Apple Music** | Install Apple Music from the Microsoft Store (or use iTunes). Sign in and play a song. | music.apple.com works too. |
| **Deezer** | Install Deezer from the Microsoft Store or open deezer.com. | With the website, keep the tab open. |
| **TIDAL** | Install TIDAL from tidal.com/download or open listen.tidal.com. | With the website, keep the tab open. |
| **Amazon Music** | Install Amazon Music from the Microsoft Store or open music.amazon.com. | With the website, keep the tab open. |
| **Other apps** | VLC, MusicBee, foobar2000, AIMP, Winamp, Windows Media Player or any music website. | If several are playing, SIDE B picks the one that is actually playing. |

Play, pause and skip work with all of them. Volume, shuffle and repeat depend on what each app lets Windows control.

## What it does

- **Three 3D formats that take each cover's colors:** a CD with the cover edge to edge under a holographic lacquer and the full details around the rim: title, every artist (collaborations included), album and length (its case opens on every song), a clear plastic cassette and a turntable whose record is the album's color, slides out of its sleeve and lands on the platter.
- **A cassette that feels real:** the tape moves from one reel to the other as the song plays, the label carries cover, title and length, and a light shows whether it's playing, paused or stopped. Flip it over to see side B.
- **Devices with working buttons:** the CD player has a display, the turntable has START/STOP and 33/45 rpm, the tape deck has record, rewind, play, fast-forward, stop and eject.
- **The record follows the music:** slow for calm songs, fast for upbeat ones.
- **Synced lyrics**, word by word, from [LRCLIB](https://lrclib.net). Click a line to jump there.
- **Spectrum** around the record: ring, wave or dots (key **V**), with rings on every bass hit.
- **Cover colors** tint the background. Three themes: cover, light and dark.
- **High-quality covers** from iTunes and Deezer, or your app's own.
- **Controls:** play, pause, skip, shuffle, repeat and volume, also from the tray and with global shortcuts.

### Low power use

- A hidden window stops drawing. The widget hides and sleeps while a game or video is fullscreen.
- **Settings › Power saving:** 30 fps and lower resolution, always or on battery only (the default).
- Audio is analyzed 30 times per second and silence isn't sent twice.

### Desktop widget

<img src="docs/capturas/widget.png" alt="SIDE B widget: the spinning CD with title, lyrics and controls" width="240" align="right">

It sits on your wallpaper, behind your windows, and Win+D doesn't hide it.

- **Any size you like:** drag the bottom-right corner (or use the arrow keys while it has focus). Make it short and wide and it becomes a bar.
- Remembers its position for each monitor setup.
- Glass background on Windows 11, opaque on Windows 10.
- The top bar appears on hover: theme, settings, **background mode** (record and lyrics fullscreen; **Esc** to exit), full window and close.

<br clear="right">

### Rainmeter skin

A Rainmeter skin with the cover, title, lyrics, spectrum and controls of what's playing in SIDE B. Download **`SideB-Rainmeter-<version>.rmskin`** from [the latest release](https://github.com/Matthew-Garay/SIDE-B/releases/latest) and double-click it (details in [`rainmeter/`](rainmeter/)). It reads `http://127.0.0.1:8765/now`, which you can also use for your own widgets.

### Share cards

![Share dialog with the Sleeve design: the cover with the CD sliding out, title, a lyric line and the time bar](docs/capturas/tarjeta.png)

Key **S** or the share button. Seven designs, dark or light (both take the cover's color):

![Card designs: Sleeve, Story, Vinyl, Polaroid, Ticket and Big lyric](docs/capturas/tarjetas.png)

| Design | Size | What it looks like |
|---|---|---|
| **Sleeve** | 1080×1350 | The CD sliding out of its sleeve, with the lyric line that was playing |
| **Story / Status** | 1080×1920 | The record sliding out of its sleeve, for Instagram stories, WhatsApp status and TikTok |
| **Big lyric** | 1080×1920 | The line that's playing, huge |
| **Vinyl** | 1080×1350 | The record from above with the tonearm down |
| **Polaroid** | 1080×1350 | An instant photo with a handwritten title |
| **Ticket** | 1080×1350 | A concert ticket with date, time, length and barcode |
| **Cassette** | 1080×1080 | The tape with its label |

In vertical designs, the preview stripes the areas that Instagram, WhatsApp and TikTok cover (top, bottom and TikTok's button column on the right), and the design keeps them clear.

**Share** opens the Windows share menu, **Copy image** copies it for Ctrl+V, **Save** puts it in `Pictures\SIDE B` (your real Pictures folder, even when OneDrive moves it).

### Your week, month and year

Key **W**: minutes listened, plays, your favorite hour and your top 10 songs and artists. A song counts after 30 seconds. Everything stays on your PC.

## Shortcuts

| Key | Action |
|---|---|
| ← → | Previous songs |
| Space | Flip the record (side B) |
| K | Play / pause |
| L | Show or hide lyrics |
| P | Stop spinning (the music keeps playing) |
| F | Fullscreen (Esc to exit) |
| V | Spectrum style |
| C | View the cover full size |
| S | Create a share card |
| W | Your week / month / year |
| ? | All shortcuts |

These work even when SIDE B isn't focused:

| Shortcut | Action |
|---|---|
| Ctrl+Alt+Space | Play / pause |
| Ctrl+Alt+→ / ← | Next / previous |
| Ctrl+Alt+↑ / ↓ | Volume |
| Ctrl+Alt+B | Show SIDE B |

## Connect your Spotify account (optional)

Connect from the **Queue** tab of the side panel, or at the start if you pick Spotify. Once connected you get:
- **Queue:** what's playing and what's next. If it's empty, SIDE B tells you why (a single song is playing, with no playlist or album).
- **Search, like Spotify:** results as you type, with All · Songs · Artists · Albums · Playlists · Podcasts · Episodes · Audiobooks filters, a top result, each song's length and E (explicit) tag, "Show more" in pages of 10, double-click to play (the rest of the list follows, like Spotify) and recent searches. Each artist name opens their page, with **Popular**, **Albums** and **Singles and EPs**; a song's cover opens its album; the song playing on Spotify shows in green.
- **Playlists:** yours and the ones you follow, your saved albums and your podcasts; open them to see their songs or episodes.
- **Play and queue** from anywhere. A song from an album or playlist plays inside it, so Spotify knows what comes next.
- **Like** what's playing with the heart in the controls.

Spotify asks each person to register a free "app" in their account, once. SIDE B walks you through it in 3 steps, with a diagram of each screen and copy buttons:

1. **Open Spotify:** sign in at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) and accept the terms if it's your first time.
2. **Create the app:** click *Create app* and fill in:
   - *App name:* `SIDE B`
   - *App description:* anything, for example `Music visualizer`
   - *Redirect URIs:* `http://127.0.0.1:8765/callback` (click *Add*)

   Tick *Web API*, accept the terms and click *Save*.
3. **Paste the Client ID:** copy it from *Basic Information* and paste it into SIDE B, then click *Connect with Spotify* and accept in your browser. **Don't** copy the *Client secret*: it isn't needed.

**Good to know (Spotify's 2026 rules):** creating developer apps and playing or queueing from another app require Premium; the session lasts 180 days (SIDE B warns a week before and reconnecting is one click); search returns at most 10 results per type. Spotify no longer lets these apps get an artist's top tracks, look inside playlists made by Spotify (they can still be played whole), or play music videos and Canvas, which aren't in its API.

## Privacy

Everything runs on your PC, with a local server on `127.0.0.1:8765` that other devices can't reach. No accounts, analytics or telemetry. The font and the 3D engine ship inside the app, so nothing is loaded from a CDN.

SIDE B only goes online to:
- fetch lyrics from LRCLIB (sends title, artist, album and length of the song);
- look up and download high-resolution covers from iTunes and Deezer (sends artist and album);
- talk to the Spotify API, only if you connect your account (with your own Client ID).

It reads what's playing from the Windows media controls; the spectrum audio is analyzed in memory and never recorded or sent.

History, saved covers and the Spotify session live in `%APPDATA%\SideB`. Delete that folder to erase them.

## Troubleshooting

| Problem | Fix |
|---|---|
| The record doesn't spin and there's no spectrum | **Settings › Motion › Always animated.** With "Like Windows" and Windows animation effects off, the record stays still. |
| The song doesn't show up | Open your app's guide in **Settings › Music app**: it tells you live whether SIDE B sees it. Also check it appears in the Windows media controls. |
| The spectrum doesn't move | Audio must go through your default Windows output. |
| No lyrics | The song has no synced lyrics on LRCLIB. |
| The widget isn't visible | Open it from the tray (the icon by the clock) or **Settings › Position**. |
| SIDE B doesn't open | It may already be running: look for it in the tray. |

## For developers

See [CONTRIBUTING.md](CONTRIBUTING.md) (in Spanish) for setup, tests, adding a language or a music app, releases and code signing. In short:

```bat
py -3.10 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\pythonw app.py      :: run the app
run_tests.bat                     :: all tests (Python and Node)
build.bat [version]               :: dist\SideB.exe and the installer
```

## Credits

Made by **Matthew Garay** ([GitHub](https://github.com/Matthew-Garay) · [1911.garay.perez@gmail.com](mailto:1911.garay.perez@gmail.com)). In the app: the **Credits** tab of the side panel, the **SIDE B** logo at the top left, or **Settings › About SIDE B**.

Built with [three.js](https://threejs.org), [pywebview](https://pywebview.flowrl.com), [PyAudioWPatch](https://github.com/s0d3s/PyAudioWPatch), lyrics from [LRCLIB](https://lrclib.net) and covers from iTunes and Deezer. Font: [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (OFL-1.1), bundled.

SIDE B is an independent project: it is not affiliated with, sponsored or endorsed by Spotify, YouTube Music, Apple Music, iTunes, Deezer, TIDAL, Amazon Music, LRCLIB, Microsoft Windows, Instagram, WhatsApp, TikTok or any other brand mentioned. Their names are trademarks of their owners; SIDE B doesn't use their logos.

## License

[MIT](LICENSE): you can use, change and share it, commercially too, as long as you keep the copyright notice. Bundled libraries' licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and `licenses/`.

## Contact

<div align="center">

<a href="https://matthew-garay.github.io/SIDE-B/" title="SIDE B website"><img src="assets/contact/web.svg" alt="SIDE B website" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://github.com/Matthew-Garay" title="GitHub"><img src="assets/contact/github.svg" alt="GitHub" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://www.linkedin.com/in/matthewgarayperez/" title="LinkedIn"><img src="assets/contact/linkedin.svg" alt="LinkedIn" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="mailto:1911.garay.perez@gmail.com" title="Gmail"><img src="assets/contact/gmail.svg" alt="Gmail" width="52" height="52"></a>

</div>

<br>

---

<div align="center">

<sub><b>SIDE B</b> &nbsp;·&nbsp; <a href="LICENSE">MIT License</a></sub><br>
<sub>Created by Matthew Garay.</sub>

</div>
