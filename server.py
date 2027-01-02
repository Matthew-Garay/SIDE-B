"""Ayudante local del visualizador: lee la canción de Spotify desde Windows,
captura el audio del sistema y lo envía a la página por Server-Sent Events.

Uso:  .venv\\Scripts\\python server.py   (abre http://127.0.0.1:8765)
"""
import asyncio
import hashlib
import html
import json
import re
import sys
import threading
import time
import unicodedata
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode, urlparse
from urllib.request import Request, urlopen

import numpy as np

import spotify_api
import stats

HOST, PORT = "127.0.0.1", 8765  # solo local: no exponer en la red
WEB = Path(__file__).resolve().parent / "web"
BANDS = 48
FFT_N = 2048

state_lock = threading.Lock()
track = {"id": None}          # última canción conocida
art = {}                      # id -> (mime, bytes)
media = {"loop": None, "session": None, "poke": lambda: None}  # sesión de Spotify y bucle asyncio que la controla
audio = {"bands": [0.0] * BANDS, "bass": 0.0, "level": 0.0, "t": 0.0}


# ---------- análisis de audio ----------
def band_edges(rate, n=FFT_N, bands=BANDS, lo=40.0, hi=16000.0):
    hz = np.geomspace(lo, min(hi, rate / 2 - 1), bands + 1)
    edges = np.clip(np.round(hz * n / rate).astype(int), 1, n // 2)
    for i in range(1, len(edges)):  # cada banda tiene al menos un bin
        edges[i] = max(edges[i], edges[i - 1] + 1)
    return edges


def analyze(samples, rate, window, edges):
    """samples: mono float32 de longitud FFT_N -> (bandas 0..1, rms)."""
    mag = np.abs(np.fft.rfft(samples * window)) * 2 / window.sum()
    vals = np.array([mag[a:b].max() for a, b in zip(edges[:-1], edges[1:])])
    db = 20 * np.log10(vals + 1e-9)
    bands = np.clip((db + 66) / 54, 0, 1)  # -66 dB..-12 dB -> 0..1
    return bands, float(np.sqrt(np.mean(samples ** 2)))


# ---------- letras (LRCLIB: base pública de letras sincronizadas) ----------
LRC_TIME = re.compile(r"\[(\d+):(\d+(?:\.\d+)?)\]")
lyrics_cache = {}  # id de canción -> dict


def parse_lrc(text):
    """'[01:02.50] hola' -> [[62.5, 'hola'], ...] ordenado (admite varias marcas por línea)."""
    out = []
    for line in (text or "").splitlines():
        stamps = LRC_TIME.findall(line)
        words = LRC_TIME.sub("", line).strip()
        out += [[int(m) * 60 + float(s), words] for m, s in stamps]
    return sorted(out, key=lambda x: x[0])


WORD_TAG = re.compile(r"<\d+:\d+(?:\.\d+)?>")  # marcas de karaoke palabra a palabra


def now_playing(t, lyr=None, now=None):
    """La canción actual en una sola respuesta, para widgets externos (Rainmeter): posición calculada al momento,
    tiempos ya formateados y la línea de letra que suena (si la app ya la tiene)."""
    now = time.time() if now is None else now
    dur = float(t.get("duration") or 0)
    pos = float(t.get("position") or 0) + (now - t["t"] if t.get("playing") and t.get("t") else 0)
    pos = max(0.0, min(pos, dur) if dur else pos)
    line = ""
    for at, text in (lyr or {}).get("synced") or []:
        if at > pos:
            break
        line = " ".join(WORD_TAG.sub("", text).split())
    mmss = lambda x: f"{int(x) // 60}:{int(x) % 60:02d}"
    return {"id": t.get("id") or "", "title": t.get("title") or "", "artist": t.get("artist") or "",
            "album": t.get("album") or "", "app": t.get("app") or "", "playing": bool(t.get("playing")),
            "position": round(pos, 1), "duration": round(dur, 1), "progress": round(pos / dur, 4) if dur else 0,
            "elapsed": mmss(pos), "total": mmss(dur), "line": line,
            "art_url": f"http://{HOST}:{PORT}{t['art']}" if t.get("art") else ""}


def lrclib(path, params):
    req = Request(f"https://lrclib.net/api/{path}?{urlencode(params)}", headers=UA)
    with urlopen(req, timeout=8) as r:
        return json.load(r)


def fetch_lyrics(t):
    q = {"track_name": t["title"], "artist_name": t["artist"]}
    try:
        d = lrclib("get", {**q, "album_name": t.get("album") or "", "duration": round(t.get("duration") or 0)})
    except HTTPError as e:
        if e.code != 404:
            raise
        hits = lrclib("search", q)  # sin coincidencia exacta: el mejor resultado de la búsqueda
        d = next((h for h in hits if h.get("syncedLyrics")), hits[0] if hits else {})
    return {"synced": parse_lrc(d.get("syncedLyrics")), "plain": d.get("plainLyrics") or "",
            "instrumental": bool(d.get("instrumental"))}


# ---------- portadas en alta resolución (catálogo público de Apple, gratis y sin clave) ----------
UA = {"User-Agent": "SideB/1.4 (+https://github.com/Matthew-Garay/SIDE-B)"}
hd_art, hd_tried, hd_urls = set(), set(), {}  # hd_urls: id -> URL pública de la portada (para el historial)
cover_urls = {}  # id -> /covers/... copia local de la portada de Windows (si iTunes no tiene la HD)


def nfc(text):
    """Spotify da los acentos descompuestos ('u' + tilde suelta): unirlos para buscar y mostrar bien."""
    return unicodedata.normalize("NFC", text or "")


def norm(text):
    text = "".join(c for c in unicodedata.normalize("NFKD", text or "") if not unicodedata.combining(c))  # sin acentos
    text = re.sub(r"\s*[(\[].*?[)\]]", "", (text or "").lower())  # "(Deluxe)", "[Remastered]"
    text = re.sub(r"\s+-\s+.*$", "", text)                       # " - Single", " - EP"
    return re.sub(r"[\W_]+", " ", text).strip()


def hd_art_url(results, artist, album):
    """URL de 1000 px solo si álbum y primer artista coinciden claramente; si no, None."""
    want_al, want_ar = norm(album), norm(artist.split(",")[0])
    for r in results:
        al, ar = norm(r.get("collectionName")), norm(r.get("artistName"))
        same_album = al and want_al and (al == want_al or al.startswith(want_al) or want_al.startswith(al))
        same_artist = want_ar and (want_ar in ar or ar in want_ar)
        url = r.get("artworkUrl100") or ""
        if same_album and same_artist and (urlparse(url).hostname or "").endswith(".mzstatic.com"):
            return url.replace("100x100bb", "1000x1000bb")
    return None


def deezer_art_url(results, artist, album):
    """Igual que hd_art_url pero con resultados de Deezer (para álbumes que iTunes no tiene)."""
    as_itunes = [{"collectionName": r.get("title"), "artistName": (r.get("artist") or {}).get("name"),
                  "artworkUrl100": r.get("cover_xl") or ""} for r in results if isinstance(r, dict)]
    want_al, want_ar = norm(album), norm(artist.split(",")[0])
    for r in as_itunes:
        al, ar = norm(r["collectionName"]), norm(r["artistName"])
        same_album = al and want_al and (al == want_al or al.startswith(want_al) or want_al.startswith(al))
        same_artist = want_ar and ar and (want_ar in ar or ar in want_ar)
        if same_album and same_artist and (urlparse(r["artworkUrl100"]).hostname or "").endswith(".dzcdn.net"):
            return r["artworkUrl100"]
    return None


def fetch_hd_art(tid, artist, album):
    try:
        q = urlencode({"term": f"{artist.split(',')[0]} {album}", "entity": "album", "limit": 10})
        with urlopen(Request("https://itunes.apple.com/search?" + q, headers=UA), timeout=6) as r:
            url = hd_art_url(json.load(r).get("results", []), artist, album)
        if not url:  # segunda fuente: Deezer (API pública, portadas de 1000 px)
            q = urlencode({"q": f"{artist.split(',')[0]} {album}", "limit": 10})
            with urlopen(Request("https://api.deezer.com/search/album?" + q, headers=UA), timeout=6) as r:
                url = deezer_art_url(json.load(r).get("data", []), artist, album)
        if not url:
            return
        with urlopen(Request(url, headers=UA), timeout=8) as r:
            data = r.read(5_000_000)
        if data.startswith(bytes([0xFF, 0xD8, 0xFF])):  # solo JPEG válido
            art[tid] = ("image/jpeg", data)
            hd_art.add(tid)
            hd_urls[tid] = url
            media["poke"]()  # avisar ya a la página
    except Exception as e:
        print(f"[portada HD] {e!r}")


# Apps de música por orden de preferencia (parte del identificador de Windows). Los navegadores van al final:
# así YouTube Music, SoundCloud o Deezer web funcionan, pero no le quitan el sitio a una app de música que suena.
MUSIC_APPS = [("spotify", "Spotify"), ("youtube-music", "YouTube Music"), ("youtubemusic", "YouTube Music"),
              ("applemusic", "Apple Music"), ("apple.music", "Apple Music"), ("tidal", "TIDAL"), ("deezer", "Deezer"),
              ("amazon", "Amazon Music"), ("zunemusic", "Reproductor multimedia"), ("musicbee", "MusicBee"),
              ("foobar", "foobar2000"), ("aimp", "AIMP"), ("winamp", "Winamp"), ("vlc", "VLC"), ("itunes", "iTunes")]
BROWSERS = [("chrome", "Chrome"), ("msedge", "Edge"), ("firefox", "Firefox"), ("opera", "Opera"), ("brave", "Brave")]


def app_name(aumid):
    low = (aumid or "").lower()
    return next((name for key, name in MUSIC_APPS + BROWSERS if key in low), "tu reproductor")


def in_history(track, sid, prefer="auto"):
    """Un vídeo del navegador sin álbum no es una canción: no entra al historial, salvo que se eligiera navegador o YouTube."""
    browser = any(k in (sid or "").lower() for k, _ in BROWSERS)
    return bool(track.get("album")) or not browser or prefer in ("browser", "youtube")


SOURCES = {"auto", "spotify", "youtube", "applemusic", "deezer", "tidal", "amazon", "browser"}  # la app que eligió la persona


def pick_session(sessions, last_id=None, prefer="auto"):
    """La app que suena (primero la elegida); si varias suenan, la de más preferencia; si ninguna, la última usada o la mejor."""
    def rank(x):
        low = x.source_app_user_model_id.lower()
        if prefer != "auto" and (prefer in low or (prefer in ("browser", "youtube") and any(k in low for k, _ in BROWSERS))):
            return -1  # YouTube Music sin app de escritorio suena en el navegador
        for k, (key, _) in enumerate(MUSIC_APPS + BROWSERS):
            if key in low:
                return k
        return len(MUSIC_APPS) + len(BROWSERS)

    def playing(x):
        try:
            return int(x.get_playback_info().playback_status) == 4
        except Exception:
            return False

    sounding = sorted((x for x in sessions if playing(x)), key=rank)
    if sounding:
        return sounding[0]
    return (next((x for x in sessions if x.source_app_user_model_id == last_id), None)
            or min(sessions, key=rank, default=None))


def self_check():
    stats.self_check()
    spotify_api.self_check()
    hit = [{"collectionName": "Loco (Deluxe)", "artistName": "Al2 El Aldeano",
            "artworkUrl100": "https://is1-ssl.mzstatic.com/x/100x100bb.jpg"}]
    assert hd_art_url(hit, "Al2 El Aldeano, Otro", "Loco") == "https://is1-ssl.mzstatic.com/x/1000x1000bb.jpg"
    assert hd_art_url(hit, "Otro Artista", "Loco") is None

    class Ses:  # sesión de Windows simulada
        def __init__(self, aumid, status):
            self.source_app_user_model_id, self.status = aumid, status

        def get_playback_info(self):
            return type("I", (), {"playback_status": self.status})()
    sp, yt, cr = Ses("Spotify.exe", 5), Ses("com.github.th-ch.youtube-music", 4), Ses("Chrome", 4)
    assert pick_session([sp, cr, yt]) is yt            # suena YouTube Music: gana a Chrome y a Spotify en pausa
    assert pick_session([sp, Ses("Chrome", 5)]) is sp   # nada suena: Spotify
    assert pick_session([sp, cr], last_id="Chrome") is cr
    assert pick_session([sp, Ses("Chrome", 5)], prefer="youtube").source_app_user_model_id == "Chrome"  # eligió YouTube Music
    sp2 = Ses("Spotify.exe", 4)
    assert pick_session([yt, sp2], prefer="spotify") is sp2  # suenan las dos: gana la elegida
    assert not in_history({"album": ""}, "Chrome") and in_history({"album": ""}, "Chrome", "youtube")
    assert in_history({"album": "Disco"}, "Chrome") and in_history({"album": ""}, "Spotify.exe")
    assert audio_silent({"t": 0.0, "level": 0.5}, now=10) and audio_silent({"t": 10.0, "level": 0}, now=10)
    assert not audio_silent({"t": 9.9, "level": 0.5}, now=10)
    assert app_name("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic") == "Reproductor multimedia"
    dz = [{"title": "LA OBSESIÓN", "artist": {"name": "La Obsesion"}, "cover_xl": "https://cdn-images.dzcdn.net/images/cover/x/1000x1000.jpg"}]
    assert deezer_art_url(dz, "La Obsesión", "LA OBSESIÓN") == dz[0]["cover_xl"]
    assert deezer_art_url(dz, "Otro", "LA OBSESIÓN") is None
    assert deezer_art_url([{**dz[0], "cover_xl": "https://evil.com/a.jpg"}], "La Obsesión", "LA OBSESIÓN") is None
    assert hd_art_url([{**hit[0], "artworkUrl100": "https://evil.com/100x100bb.jpg"}], "Al2 El Aldeano", "Loco") is None
    assert norm("El Autobús") == norm("El Autobús") == "el autobus"
    assert nfc("ú") == "ú"
    assert norm("Black Panther: The Album, Music From and Inspired By") == norm("Black Panther The Album Music From And Inspired By")
    assert parse_lrc("[00:01.50] hola\n[01:02.00][00:00.20] adiós\nsin marca") == \
        [[0.2, "adiós"], [1.5, "hola"], [62.0, "adiós"]]
    assert parse_lrc(None) == []
    rate = 48000
    t = np.arange(FFT_N) / rate
    window, edges = np.hanning(FFT_N).astype(np.float32), band_edges(rate)
    bands, rms = analyze((0.5 * np.sin(2 * np.pi * 100 * t)).astype(np.float32), rate, window, edges)
    peak = int(bands.argmax())
    assert edges[peak] <= 100 * FFT_N / rate <= edges[peak + 1] + 1, "100 Hz cae en la banda equivocada"
    assert bands[peak] > 0.8 and bands[-1] < 0.2 and 0.3 < rms < 0.4
    silent, _ = analyze(np.zeros(FFT_N, np.float32), rate, window, edges)
    assert silent.max() == 0


def audio_silent(a, now=None):
    """Sin audio nuevo en 0,25 s (el loopback no entrega datos en silencio) o con nivel cero."""
    return (now or time.time()) - a["t"] > 0.25 or a.get("level", 0) <= 0


def audio_worker():
    import pyaudiowpatch as pyaudio

    while True:
        p = stream = None
        try:
            p = pyaudio.PyAudio()
            wasapi = p.get_host_api_info_by_type(pyaudio.paWASAPI)
            dev = p.get_device_info_by_index(wasapi["defaultOutputDevice"])
            if not dev.get("isLoopbackDevice"):
                dev = next(lb for lb in p.get_loopback_device_info_generator() if dev["name"] in lb["name"])
            rate, ch = int(dev["defaultSampleRate"]), dev["maxInputChannels"]
            stream = p.open(format=pyaudio.paFloat32, channels=ch, rate=rate, input=True,
                            input_device_index=dev["index"], frames_per_buffer=512)
            print(f"[audio] capturando: {dev['name']} ({rate} Hz)")
            window, edges = np.hanning(FFT_N).astype(np.float32), band_edges(rate)
            ring, last = np.zeros(FFT_N, np.float32), 0.0
            while True:
                chunk = np.frombuffer(stream.read(512, exception_on_overflow=False), np.float32)
                mono = chunk.reshape(-1, ch).mean(axis=1)
                ring = np.concatenate([ring[len(mono):], mono])
                if time.time() - last < 1 / 30:  # la página recibe 30 por segundo: analizar más es trabajo tirado
                    continue
                last = time.time()
                bands, rms = analyze(ring, rate, window, edges)
                with state_lock:
                    audio.update(bands=[round(float(b), 3) for b in bands],
                                 bass=round(float(bands[:6].mean()), 3), level=round(rms, 4), t=time.time())
        except Exception as e:  # dispositivo cambiado / desconectado: reintentar
            print(f"[audio] {e!r}; reintento en 2 s")
        finally:  # cerrar lo de este intento: si no, cada reintento dejaba un PortAudio abierto (memoria y recursos)
            for close in (getattr(stream, "close", None), getattr(p, "terminate", None)):
                try:
                    close and close()
                except Exception:
                    pass
        time.sleep(2)


# ---------- canción actual (Windows Media Session) ----------
async def read_thumbnail(ref):
    from winsdk.windows.storage.streams import Buffer, DataReader, InputStreamOptions

    stream = await ref.open_read_async()
    buf = Buffer(stream.size)
    await stream.read_async(buf, buf.capacity, InputStreamOptions.READ_AHEAD)
    data = bytearray(buf.length)
    DataReader.from_buffer(buf).read_bytes(data)
    data = bytes(data)
    return ("image/png" if data[:4] == b"\x89PNG" else "image/jpeg"), data


async def media_loop():
    from winsdk.windows.media.control import \
        GlobalSystemMediaTransportControlsSessionManager as Manager

    mgr = await Manager.request_async()
    loop, wake = asyncio.get_running_loop(), asyncio.Event()

    def poke(*_):  # lo llaman hilos de Windows: pasar al bucle de forma segura
        loop.call_soon_threadsafe(wake.set)

    def sessions_changed(*_):
        media["resub"] = True
        poke()

    media.update(loop=loop, poke=poke, resub=True)
    mgr.add_sessions_changed(sessions_changed)
    while True:
        try:
            s = pick_session(list(mgr.get_sessions()), media.get("watched_id"), media.get("prefer", "auto"))
            media["session"] = s
            sid = s.source_app_user_model_id if s is not None else None
            if s is not None and (media["resub"] or sid != media.get("watched_id")):  # app nueva o reiniciada: suscribirse
                s.add_media_properties_changed(poke)
                s.add_playback_info_changed(poke)
                s.add_timeline_properties_changed(poke)
                media["watched"], media["watched_id"], media["resub"] = s, sid, False  # mantener viva la sesión suscrita
            if s is None:
                with state_lock:
                    track.clear()
                    track.update(id=None, source=None)
                stats.tick({})
            else:
                props = await s.try_get_media_properties_async()
                title, artist, album = nfc(props.title), nfc(props.artist), nfc(props.album_title)
                info, tl = s.get_playback_info(), s.get_timeline_properties()
                tid = hashlib.sha1(f"{title}|{artist}|{album}".encode()).hexdigest()[:12]
                if tid not in art and props.thumbnail:
                    try:
                        art[tid] = await read_thumbnail(props.thumbnail)
                    except Exception as e:
                        print(f"[media] sin portada: {e!r}")
                if title and tid not in hd_tried:
                    hd_tried.add(tid)
                    threading.Thread(target=fetch_hd_art, args=(tid, artist, album), daemon=True).start()
                while len(art) > 40:  # no acumular portadas en sesiones largas
                    art.pop(next(iter(art)))
                with state_lock:
                    track.clear()
                    track.update(
                        id=tid if title else None, title=title, artist=artist,
                        album=album, track_number=props.track_number or None, playing=int(info.playback_status) == 4,
                        shuffle=bool(info.is_shuffle_active), repeat=int(info.auto_repeat_mode or 0),
                        can_shuffle=bool(info.controls.is_shuffle_enabled), can_repeat=bool(info.controls.is_repeat_enabled),
                        position=tl.position.total_seconds(), duration=tl.end_time.total_seconds(),
                        art=(f"/art/{tid}" + ("?hd" if tid in hd_art else "")) if tid in art else None, t=updated_at(tl),
                        source="spotify" if "spotify" in sid.lower() else "app", app=app_name(sid))
            if s is not None:
                with state_lock:
                    now_track = dict(track)
                tid = now_track.get("id")
                if tid in art and tid not in hd_art and tid not in cover_urls:
                    cover_urls[tid] = stats.save_cover(*art[tid])
                stats.tick(now_track if in_history(now_track, sid, media.get("prefer", "auto")) else {},
                           hd_urls.get(tid) or cover_urls.get(tid))
        except Exception as e:
            print(f"[media] {e!r}")
        try:
            await asyncio.wait_for(wake.wait(), timeout=1.0)
        except asyncio.TimeoutError:
            pass
        wake.clear()


def updated_at(tl):
    """La posición de Windows corresponde a last_updated_time, no a ahora."""
    try:
        ts = tl.last_updated_time.timestamp()
        return ts if 0 < time.time() - ts < 86400 else time.time()
    except Exception:
        return time.time()


# ---------- volumen de Spotify (Core Audio por ctypes: volumen de la app, no del sistema) ----------
def _guid(s):
    import ctypes
    from uuid import UUID
    return (ctypes.c_byte * 16).from_buffer_copy(UUID(s).bytes_le)


def spotify_volume(set_to=None):
    """Devuelve el volumen 0..1 de las sesiones de audio de Spotify (y lo cambia si set_to). None si no suena."""
    import ctypes
    from ctypes import POINTER, WINFUNCTYPE, byref, c_float, c_int, c_uint, c_void_p, wintypes
    ole, k32 = ctypes.windll.ole32, ctypes.windll.kernel32
    k32.OpenProcess.restype = wintypes.HANDLE  # por defecto ctypes lo trunca a int de 32 bits
    ole.CoInitializeEx(None, 0)  # los hilos del servidor HTTP no traen COM iniciado

    def call(ptr, idx, *args, types=()):
        fn = ctypes.cast(ptr, POINTER(POINTER(c_void_p)))[0][idx]
        hr = WINFUNCTYPE(ctypes.HRESULT, c_void_p, *types)(fn)(ptr, *args)
        return hr

    def release(ptr):
        if ptr:
            call(ptr, 2)

    enum, dev, mgr, sessions = c_void_p(), c_void_p(), c_void_p(), c_void_p()
    ole.CoCreateInstance(byref(_guid("BCDE0395-E52F-467C-8E3D-C4579291692E")), None, 1,
                         byref(_guid("A95664D2-9614-4F35-A746-DE8DB63617E6")), byref(enum))
    found = []
    try:
        call(enum, 4, 0, 1, byref(dev), types=(c_int, c_int, POINTER(c_void_p)))  # altavoces por defecto (render, multimedia)
        call(dev, 3, byref(_guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F")), 23, None, byref(mgr),
             types=(c_void_p, c_uint, c_void_p, POINTER(c_void_p)))
        call(mgr, 5, byref(sessions), types=(POINTER(c_void_p),))
        n = c_int()
        call(sessions, 3, byref(n), types=(POINTER(c_int),))
        for i in range(n.value):
            ctl, ctl2, vol, pid = c_void_p(), c_void_p(), c_void_p(), wintypes.DWORD()
            call(sessions, 4, i, byref(ctl), types=(c_int, POINTER(c_void_p)))
            call(ctl, 0, byref(_guid("bfb7ff88-7239-4fc9-8fa2-07c950be9c6d")), byref(ctl2), types=(c_void_p, POINTER(c_void_p)))
            call(ctl2, 14, byref(pid), types=(POINTER(wintypes.DWORD),))
            h = k32.OpenProcess(0x1000, False, pid.value)
            name, size = ctypes.create_unicode_buffer(520), wintypes.DWORD(520)
            ok = h and k32.QueryFullProcessImageNameW(h, 0, name, byref(size))
            if h:
                k32.CloseHandle(h)
            if ok and name.value.lower().endswith("\\spotify.exe"):
                call(ctl, 0, byref(_guid("87CE5498-68D6-44E5-9215-6DA47EF883D8")), byref(vol), types=(c_void_p, POINTER(c_void_p)))
                if set_to is not None:
                    call(vol, 3, c_float(set_to), None, types=(c_float, c_void_p))
                v = c_float()
                call(vol, 4, byref(v), types=(POINTER(c_float),))
                found.append(v.value)
                release(vol)
            release(ctl2)
            release(ctl)
    finally:
        for p in (sessions, mgr, dev, enum):
            release(p)
    return max(found) if found else None


ACTIONS = {"toggle", "next", "prev", "seek", "shuffle", "repeat", "volume", "source", "show"}
SP_ACTIONS = {"sp_client", "sp_login", "sp_logout", "sp_play", "sp_queue", "sp_like"}  # API web de Spotify (opcional)
LOCAL_HOSTS = (f"{HOST}:{PORT}", f"localhost:{PORT}")


async def control(action, value):
    s = media["session"]
    if s is None:
        return False
    if action == "toggle":
        return await s.try_toggle_play_pause_async()
    if action == "next":
        return await s.try_skip_next_async()
    if action == "prev":
        return await s.try_skip_previous_async()
    if action == "shuffle":
        return await s.try_change_shuffle_active_async(value)
    if action == "repeat":
        from winsdk.windows.media import MediaPlaybackAutoRepeatMode
        return await s.try_change_auto_repeat_mode_async(MediaPlaybackAutoRepeatMode(value))
    return await s.try_change_playback_position_async(int(value * 10_000_000))  # unidades de 100 ns

# ---------- servidor HTTP ----------
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        # portadas y muestras no cambian bajo la misma URL (la HD lleva ?hd): que el navegador las guarde
        immutable = self.path.startswith(("/art/", "/vendor/", "/covers/"))
        self.send_header("Cache-Control", "max-age=31536000, immutable" if immutable else "no-store")
        super().end_headers()

    def do_GET(self):
        u = urlparse(self.path)
        if u.path in ("/stats", "/callback") or u.path.startswith("/sp/"):
            if self.headers.get("Host") not in LOCAL_HOSTS:  # contra DNS rebinding: datos de la cuenta solo para la propia página
                return self.send_error(403)
            return self.account(u.path, parse_qs(u.query))
        if self.path == "/events":
            return self.events()
        if self.path.startswith("/lyrics"):
            return self.lyrics()
        if u.path == "/now":  # para widgets de Rainmeter: lectura sola, sin datos de la cuenta
            with state_lock:
                t = dict(track)
            return self.json(now_playing(t, lyrics_cache.get(t.get("id"))), ascii=False)
        if self.path == "/volume":
            return self.json({"volume": self.volume()})
        if self.path.startswith("/art/"):
            item = art.get(urlparse(self.path).path[5:])
        elif u.path.startswith("/covers/"):
            if self.headers.get("Host") not in LOCAL_HOSTS:  # el historial es tuyo: solo para la propia página
                return self.send_error(403)
            item = stats.read_cover(u.path[8:])
        else:
            return super().do_GET()
        if not item:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", item[0])
        self.send_header("Content-Length", str(len(item[1])))
        self.end_headers()
        self.wfile.write(item[1])

    def lyrics(self):
        tid = parse_qs(urlparse(self.path).query).get("id", [""])[0]
        with state_lock:
            t = dict(track)
        if not tid or tid != t.get("id"):  # solo la canción que suena ahora
            return self.send_error(404)
        if tid not in lyrics_cache:
            try:
                lyrics_cache[tid] = fetch_lyrics(t)
                while len(lyrics_cache) > 200:  # sesiones largas: se olvidan las letras más antiguas
                    lyrics_cache.pop(next(iter(lyrics_cache)))
            except HTTPError as e:
                print(f"[letra] {e!r}")
                return self.send_error(429 if e.code == 429 else 502)  # 429: la API de letras pide esperar
            except Exception as e:
                print(f"[letra] {e!r}")
                return self.send_error(502)
        self.json(lyrics_cache[tid])

    def account(self, path, q):
        arg = lambda k: q.get(k, [""])[0]
        if path == "/stats":
            days = int(arg("days")) if arg("days").isdigit() else 7
            return self.json(stats.summary(max(1, min(days, 365))))
        if path == "/callback":
            try:
                spotify_api.finish_login(arg("code"), arg("state"))
                msg = "SIDE B ya está conectado con tu cuenta de Spotify. Puedes cerrar esta pestaña."
            except spotify_api.SpotifyError as e:
                msg = str(e)
            out = (f'<!doctype html><meta charset="utf-8"><title>SIDE B</title><body style="font:16px system-ui;'
                   f'display:grid;place-items:center;height:90vh"><p>{html.escape(msg)}</p></body>').encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            return self.wfile.write(out)
        calls = {"/sp/status": spotify_api.status, "/sp/queue": spotify_api.queue, "/sp/playlists": spotify_api.playlists,
                 "/sp/liked": spotify_api.liked, "/sp/search": lambda: spotify_api.search(arg("q"), arg("type") or "all", int(arg("offset") or "0") if (arg("offset") or "0").isdigit() else -1),
                 "/sp/artist": lambda: spotify_api.artist(arg("id")), "/sp/album": lambda: spotify_api.album(arg("id")),
                 "/sp/playlist": lambda: spotify_api.playlist(arg("id")), "/sp/show": lambda: spotify_api.show(arg("id")),
                 "/sp/saved": lambda: spotify_api.saved(arg("kind"))}
        if path not in calls:
            return self.send_error(404)
        self.json(self.sp(calls[path]))

    @staticmethod
    def sp(fn):
        """Ejecuta una llamada a la API de Spotify y traduce los fallos a {ok: false, error, msg}."""
        try:
            return {"ok": True, "data": fn()}
        except spotify_api.SpotifyError as e:
            return {"ok": False, "error": e.kind, "msg": str(e)}
        except Exception as e:
            print(f"[spotify] {e!r}")
            return {"ok": False, "error": "api", "msg": "Error inesperado al hablar con Spotify."}

    def json(self, obj, ascii=True):
        out = json.dumps(obj, ensure_ascii=ascii).encode()  # ascii=False: Rainmeter muestra acentos, no \u00e1
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    @staticmethod
    def sp_action(action, value):
        if action == "sp_client":
            return spotify_api.set_client_id(value)
        if action == "sp_login":  # se abre en el navegador del sistema (ahí suele estar la sesión de Spotify)
            return webbrowser.open(spotify_api.login_url())
        if action == "sp_logout":
            return spotify_api.logout()
        if action == "sp_play":  # una URI, [canción, álbum/lista] (dentro de su contexto) o {"uris", "index"} (varias)
            if isinstance(value, dict):
                return spotify_api.play_tracks(value["uris"], value["index"])
            return spotify_api.play(*value) if isinstance(value, list) else spotify_api.play(value)
        if action == "sp_queue":
            return spotify_api.enqueue(value)
        return spotify_api.like(value)

    @staticmethod
    def volume(value=None):
        try:
            return spotify_volume(value)
        except Exception as e:
            print(f"[volumen] {e!r}")
            return None

    def do_POST(self):
        # Solo la propia página: la cabecera propia obliga a un preflight CORS que no respondemos,
        # así que otras webs no pueden mandar órdenes al reproductor.
        if (self.path != "/control" or self.headers.get("X-Mono") != "1"
                or self.headers.get("Host") not in LOCAL_HOSTS):
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 4096:  # cabe una lista de 50 canciones
                raise ValueError("tamaño")
            body = json.loads(self.rfile.read(length))
            action, value = body.get("action"), body.get("value")
            if action not in ACTIONS | SP_ACTIONS:
                raise ValueError("acción")
            if action == "seek":
                value = float(value)
                if not 0 <= value <= 86400:
                    raise ValueError("posición")
            elif action == "volume":
                value = float(value)
                if not 0 <= value <= 1:
                    raise ValueError("volumen")
            elif action == "shuffle":
                if not isinstance(value, bool):
                    raise ValueError("aleatorio")
            elif action == "repeat":
                if value not in (0, 1, 2) or isinstance(value, bool):
                    raise ValueError("repetir")
            elif action == "sp_play" and isinstance(value, dict):  # {"uris": [...], "index": n}: varias, empezando por una
                if set(value) != {"uris", "index"}:
                    raise ValueError("uris")
            elif action == "sp_play" and isinstance(value, list):
                if len(value) != 2 or not all(isinstance(v, str) and spotify_api.URI.match(v) for v in value):
                    raise ValueError("uri")
            elif action in ("sp_play", "sp_queue"):
                if not isinstance(value, str) or not spotify_api.URI.match(value):
                    raise ValueError("uri")
            elif action == "source":
                if value not in SOURCES:
                    raise ValueError("app")
            elif action == "sp_like":
                if not isinstance(value, bool):
                    raise ValueError("me gusta")
            elif action == "sp_client":
                if not isinstance(value, str) or not spotify_api.CLIENT_ID.match(value.strip().lower()):
                    raise ValueError("client id")
                value = value.strip().lower()
        except (ValueError, TypeError, AttributeError, json.JSONDecodeError) as e:
            return self.send_error(400, str(e))
        if action in SP_ACTIONS:
            return self.json(self.sp(lambda: self.sp_action(action, value)))
        if action == "show":  # otra copia de SIDE B que se abre pide a esta que muestre su ventana
            fn = media.get("show")
            if fn:
                threading.Thread(target=fn, daemon=True).start()
            return self.json({"ok": bool(fn)})
        if action == "source":  # la app de música preferida: la elige el bucle de sesiones en su próxima vuelta
            media["prefer"] = value
            return self.json({"ok": True})
        if action == "volume":  # Core Audio, no la sesión multimedia
            v = self.volume(value)
            return self.json({"ok": v is not None, "volume": v})
        if media["loop"] is None:
            return self.send_error(503)
        try:
            ok = bool(asyncio.run_coroutine_threadsafe(control(action, value), media["loop"]).result(3))
        except Exception as e:
            print(f"[control] {e!r}")
            ok = False
        self.json({"ok": ok, "spotify": media["session"] is not None})

    def events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        last, silent_sent = None, False
        try:
            while True:
                with state_lock:
                    t = dict(track)
                    a = dict(audio)
                tj = json.dumps(t, sort_keys=True)
                if tj != last or time.time() % 2 < 0.034:
                    last = tj
                    self.wfile.write(f"event: track\ndata: {json.dumps(t)}\n\n".encode())
                silent = audio_silent(a)
                if not (silent and silent_sent):  # en pausa o silencio basta con avisar una vez
                    if silent:
                        a.update(bands=[0.0] * BANDS, bass=0.0, level=0.0)
                    self.wfile.write(f"event: audio\ndata: {json.dumps(a)}\n\n".encode())
                silent_sent = silent
                self.wfile.flush()
                time.sleep(1 / 30)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


if __name__ == "__main__":
    self_check()
    threading.Thread(target=audio_worker, daemon=True).start()
    threading.Thread(target=lambda: asyncio.run(media_loop()), daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), partial(Handler, directory=str(WEB)))
    server.daemon_threads = True
    url = f"http://{HOST}:{PORT}/"
    print(f"Visualizador en {url}  (Ctrl+C para salir)")
    if "--no-browser" not in sys.argv:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
