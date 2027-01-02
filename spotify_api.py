"""Spotify Web API (opcional): cola, "me gusta", listas y búsqueda.

Inicio de sesión PKCE: no hace falta secreto, solo el Client ID de una app propia creada en
https://developer.spotify.com/dashboard con la Redirect URI http://127.0.0.1:8765/callback.
Los tokens se guardan en %APPDATA%\\SideB\\spotify.json (solo en este equipo).
"""
import base64
import hashlib
import json
import os
import re
import secrets
import threading
from concurrent.futures import ThreadPoolExecutor
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

DIR = os.path.join(os.environ.get("APPDATA", "."), "SideB")
FILE = os.path.join(DIR, "spotify.json")
REDIRECT = "http://127.0.0.1:8765/callback"
SCOPES = ("user-read-playback-state user-modify-playback-state user-read-currently-playing "
          "user-library-read user-library-modify playlist-read-private playlist-read-collaborative")
CLIENT_ID = re.compile(r"^[0-9a-f]{32}$")
# Client ID de la app de SIDE B en Spotify: con él basta «Conectar con Spotify». No es secreto (PKCE, sin client secret).
BUILTIN_ID = ""
URI = re.compile(r"^spotify:(track|album|playlist|artist|show|episode|audiobook):[A-Za-z0-9]{22}$")
ID = re.compile(r"^[A-Za-z0-9]{22}$")
MESSAGES = {
    "config": "Falta el Client ID de tu app de Spotify.",
    "auth": "Tu sesión de Spotify caducó o se cerró: vuelve a conectar.",
    "expired": "Spotify cierra la sesión de las apps cada 6 meses: vuelve a iniciar sesión (un clic).",
    "premium": "Esto requiere Spotify Premium.",
    "device": "No hay ningún dispositivo de Spotify activo: abre Spotify y dale a reproducir.",
    "limit": "Spotify pide esperar {s} s (límite de la API).",
    "net": "Sin conexión con Spotify.",
    "api": "Spotify devolvió un error ({s}).",
    "hidden": "Spotify no deja ver las canciones de esta lista desde apps como SIDE B (pasa con las listas creadas por Spotify). Puedes reproducirla entera.",
}
SESSION_DAYS = 180  # Spotify caduca el refresh token 6 meses después de autorizar, aunque se renueve (desde jul. 2026)
lock = threading.Lock()
pending = {}  # state -> code_verifier del inicio de sesión en curso (solo en memoria)


class SpotifyError(Exception):
    def __init__(self, kind, **fmt):
        super().__init__(MESSAGES[kind].format(**fmt))
        self.kind = kind


def load():
    try:
        with open(FILE, encoding="utf-8") as f:
            d = json.load(f)
        d = d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        d = {}
    if not d.get("client_id") and CLIENT_ID.match(BUILTIN_ID):
        d["client_id"] = BUILTIN_ID
    return d


def save(d):
    os.makedirs(DIR, exist_ok=True)
    tmp = FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f)
    os.replace(tmp, FILE)  # escritura atómica: un corte no deja el archivo a medias


def pkce_pair():
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def status():
    d = load()
    at = d.get("auth_at")
    days = max(0, SESSION_DAYS - int((time.time() - at) // 86400)) if isinstance(at, (int, float)) and d.get("refresh_token") else None
    return {"configured": bool(d.get("client_id")), "connected": bool(d.get("refresh_token")), "redirect": REDIRECT,
            "days_left": days, "expired": bool(d.get("expired"))}


def set_client_id(cid):
    if not isinstance(cid, str) or not CLIENT_ID.match(cid):
        raise ValueError("client_id")
    with lock:
        d = load()
        save(d if d.get("client_id") == cid else {"client_id": cid})  # otra app: empezar sesión de cero


def logout():
    with lock:
        d = load()
        save({"client_id": d["client_id"]} if d.get("client_id") else {})  # también borra el aviso de caducidad


def login_url():
    d = load()
    if not d.get("client_id"):
        raise SpotifyError("config")
    verifier, challenge = pkce_pair()
    state = secrets.token_urlsafe(16)
    pending.clear()
    pending[state] = verifier
    return "https://accounts.spotify.com/authorize?" + urlencode({
        "client_id": d["client_id"], "response_type": "code", "redirect_uri": REDIRECT,
        "code_challenge_method": "S256", "code_challenge": challenge, "state": state, "scope": SCOPES})


def _token(form):
    req = Request("https://accounts.spotify.com/api/token", data=urlencode(form).encode(),
                  headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urlopen(req, timeout=10) as r:
        return json.load(r)


def _store(d, t):
    d.update(access_token=t["access_token"], expires=time.time() + int(t.get("expires_in", 3600)) - 60)
    if t.get("refresh_token"):
        d["refresh_token"] = t["refresh_token"]
    save(d)


def finish_login(code, state):
    verifier = pending.pop(state or "", None)  # el state impide que otra web complete un inicio de sesión ajeno
    if not verifier or not code:
        raise SpotifyError("auth")
    with lock:
        d = load()
        try:
            t = _token({"grant_type": "authorization_code", "code": code, "redirect_uri": REDIRECT,
                        "client_id": d.get("client_id", ""), "code_verifier": verifier})
            d.pop("expired", None)
            d["auth_at"] = time.time()  # Spotify no dice cuándo caduca: contamos los 180 días desde aquí
            _store(d, t)
        except HTTPError:
            raise SpotifyError("auth")
        except URLError:
            raise SpotifyError("net")


def _access(force=False):
    with lock:
        d = load()
        if not d.get("client_id"):
            raise SpotifyError("config")
        if not d.get("refresh_token"):
            raise SpotifyError("auth")
        if force or time.time() > d.get("expires", 0):  # token caducado: se renueva solo
            try:
                _store(d, _token({"grant_type": "refresh_token", "refresh_token": d["refresh_token"],
                                  "client_id": d["client_id"]}))
            except HTTPError as e:
                if e.code in (400, 401):  # invalid_grant: caducó (6 meses) o se revocó; no reintentar, volver a conectar
                    save({"client_id": d["client_id"], "expired": True})
                    raise SpotifyError("expired")
                raise SpotifyError("api", s=e.code)
            except URLError:
                raise SpotifyError("net")
        return d["access_token"]


def classify(code, body, retry_after=None):
    try:
        reason = (json.loads(body or b"{}").get("error") or {}).get("reason", "")
    except (ValueError, AttributeError):
        reason = ""
    if code == 429:
        return SpotifyError("limit", s=retry_after or "unos")
    if code == 401:
        return SpotifyError("auth")
    if reason == "PREMIUM_REQUIRED" or (code == 403 and "premium" in str(body).lower()):
        return SpotifyError("premium")
    if reason == "NO_ACTIVE_DEVICE" or (code == 404 and "device" in str(body).lower()):
        return SpotifyError("device")
    return SpotifyError("api", s=code)


def api(method, path, body=None, retry=True):
    req = Request("https://api.spotify.com/v1" + path, method=method,
                  data=json.dumps(body).encode() if body is not None else (b"" if method in ("PUT", "POST") else None),
                  headers={"Authorization": "Bearer " + _access(), "Content-Type": "application/json"})
    try:
        with urlopen(req, timeout=10) as r:
            raw = r.read()
            return json.loads(raw) if raw else None
    except HTTPError as e:
        if e.code == 401 and retry:
            _access(force=True)
            return api(method, path, body, False)
        raise classify(e.code, e.read(), e.headers.get("Retry-After"))
    except (URLError, TimeoutError):  # sin red, o Spotify tardó más de 10 s (antes salía «Error inesperado»)
        raise SpotifyError("net")


# ---------- vistas simplificadas para la página ----------
def _img(images):
    images = sorted(images or [], key=lambda i: i.get("width") or 0)
    good = [i for i in images if (i.get("width") or 0) >= 64]
    return (good or images or [{}])[0].get("url")


def track_view(t):
    if not t:
        return None
    return {"uri": t.get("uri"), "id": t.get("id"), "name": t.get("name"),
            "artists": ", ".join(a.get("name", "") for a in t.get("artists") or []) or (t.get("show") or {}).get("name", ""),
            "img": _img((t.get("album") or {}).get("images") or t.get("images")),
            "album": (t.get("album") or {}).get("name"), "dur": t.get("duration_ms"), "explicit": bool(t.get("explicit")),
            "artist_list": [{"id": a.get("id"), "name": a.get("name")} for a in t.get("artists") or [] if a.get("id")],
            "album_id": (t.get("album") or {}).get("id")}


def queue():
    q = api("GET", "/me/player/queue") or {}
    return {"current": track_view(q.get("currently_playing")), "queue": [track_view(t) for t in (q.get("queue") or [])[:30]]}


def playlist_view(x):
    return {"uri": x.get("uri"), "id": x.get("id"), "name": x.get("name"), "img": _img(x.get("images")),
            "count": (x.get("tracks") or x.get("items") or {}).get("total"), "owner": (x.get("owner") or {}).get("display_name")}


def playlists():
    p = api("GET", "/me/playlists?limit=50") or {}
    return [playlist_view(x) for x in p.get("items") or [] if x]


def album_view(a):
    return {"uri": a.get("uri"), "id": a.get("id"), "name": a.get("name"), "img": _img(a.get("images")),
            "artists": ", ".join(x.get("name", "") for x in a.get("artists") or []),
            "year": (a.get("release_date") or "")[:4], "total": a.get("total_tracks"), "type": a.get("album_type")}


def artist_view(a):
    return {"uri": a.get("uri"), "id": a.get("id"), "name": a.get("name"), "img": _img(a.get("images"))}


def show_view(x):  # podcast
    return {"uri": x.get("uri"), "id": x.get("id"), "name": x.get("name"), "img": _img(x.get("images")), "owner": x.get("publisher")}


def episode_view(x):  # la fecha va donde irían los artistas
    return {"uri": x.get("uri"), "id": x.get("id"), "name": x.get("name"), "img": _img(x.get("images")),
            "artists": x.get("release_date") or "", "dur": x.get("duration_ms"), "explicit": bool(x.get("explicit"))}


def audiobook_view(x):
    return {"uri": x.get("uri"), "id": x.get("id"), "name": x.get("name"), "img": _img(x.get("images")),
            "artists": ", ".join(a.get("name", "") for a in x.get("authors") or [])}


SEARCH_TYPES = {"track": ("tracks", track_view), "artist": ("artists", artist_view),
                "album": ("albums", album_view), "playlist": ("playlists", playlist_view),
                "show": ("shows", show_view), "episode": ("episodes", episode_view), "audiobook": ("audiobooks", audiobook_view)}


def search(q, kind="all", offset=0):
    """Como en Spotify: «all» trae canciones, artistas, álbumes y listas; un tipo solo trae su página siguiente
    (Spotify da como máximo 10 por petición desde feb. 2026, pero deja paginar con offset)."""
    q = (q or "").strip()[:100]
    if kind != "all" and kind not in SEARCH_TYPES or not isinstance(offset, int) or not 0 <= offset <= 990:
        raise ValueError("búsqueda")
    out = {k: [] for k, _ in SEARCH_TYPES.values()}
    if not q:
        return {**out, "more": False}
    types = list(SEARCH_TYPES) if kind == "all" else [kind]
    r = api("GET", f"/search?type={','.join(types)}&limit=10&offset={offset}&q=" + quote(q)) or {}
    for t in types:
        key, view = SEARCH_TYPES[t]
        out[key] = [view(x) for x in (r.get(key) or {}).get("items") or [] if x]  # Spotify mete huecos (null) en listas
    out["more"] = kind != "all" and bool((r.get(SEARCH_TYPES[kind][0]) or {}).get("next"))
    return out


def _pages(path, pages):
    """Junta varias páginas de una lista de Spotify (los límites por página bajaron en 2026)."""
    out = []
    for _ in range(pages):
        r = api("GET", path) or {}
        out += [x for x in r.get("items") or [] if x]
        nxt = r.get("next")
        if not nxt:
            break
        path = nxt.removeprefix("https://api.spotify.com/v1")
    return out


def artist(aid):
    """El artista, sus canciones populares y su discografía. /top-tracks está cerrado para estas apps (403 desde 2026):
    las populares salen de buscar artist:"Nombre", que Spotify ordena por relevancia, quedándose solo con las suyas."""
    if not ID.match(aid or ""):
        raise ValueError("id")
    with ThreadPoolExecutor(2) as pool:  # la discografía (3 páginas) a la vez que el artista y sus populares
        albums = pool.submit(_pages, f"/artists/{aid}/albums?include_groups=album,single&limit=10", 3)
        a = artist_view(api("GET", f"/artists/{aid}") or {})
        name = (a.get("name") or "").replace('"', "")
        hits = ((api("GET", "/search?type=track&limit=10&q=" + quote(f'artist:"{name}"')) or {}).get("tracks") or {}).get("items") or [] if name else []
        top = [track_view(t) for t in hits if t and any(x.get("id") == aid for x in t.get("artists") or [])]
        return {"artist": a, "top": top, "albums": [album_view(x) for x in albums.result()]}


def album(aid):
    if not ID.match(aid or ""):
        raise ValueError("id")
    a = api("GET", f"/albums/{aid}") or {}
    img = _img(a.get("images"))
    tracks = [x for x in (a.get("tracks") or {}).get("items") or [] if x]
    return {"album": album_view(a), "tracks": [{**track_view(t), "img": img, "n": t.get("track_number")} for t in tracks]}


def show(sid):
    """Un podcast y sus episodios más recientes."""
    if not ID.match(sid or ""):
        raise ValueError("id")
    return {"show": show_view(api("GET", f"/shows/{sid}") or {}), "episodes": [episode_view(x) for x in _pages(f"/shows/{sid}/episodes?limit=50", 1)]}


SAVED = {"albums": ("/me/albums?limit=50", "album", album_view), "shows": ("/me/shows?limit=50", "show", show_view)}


def saved(kind):
    """Tu biblioteca: álbumes o podcasts guardados (los primeros 100)."""
    if kind not in SAVED:
        raise ValueError("biblioteca")
    path, key, view = SAVED[kind]
    return [view(x[key]) for x in _pages(path, 2) if x.get(key)]


def playlist(pid):
    """Canciones de una lista (las editoriales de Spotify no están disponibles para estas apps)."""
    if not ID.match(pid or ""):
        raise ValueError("id")
    try:
        rows = _pages(f"/playlists/{pid}/items?limit=50", 4)  # hasta 200: /tracks se retiró en 2026, ahora es /items con "item"
    except SpotifyError as e:
        if e.kind == "api":  # 403/404: listas editoriales de Spotify, cerradas para apps en modo desarrollo
            raise SpotifyError("hidden") from e
        raise
    return [track_view(x.get("item") or x.get("track")) for x in rows if (x.get("item") or x.get("track")) and not x.get("is_local")]


def liked():
    cur = api("GET", "/me/player/currently-playing") or {}
    item = cur.get("item") or {}
    tid = item.get("id")
    if not tid:
        return {"id": None, "liked": False}
    alb = item.get("album") or {}
    # los datos completos de la que suena (Windows solo da el primer artista), para el disco y el título
    info = {"name": item.get("name"), "artists": [a.get("name") for a in item.get("artists") or [] if a.get("name")],
            "year": (alb.get("release_date") or "")[:4], "n": item.get("track_number"), "total": alb.get("total_tracks")}
    # /me/tracks se retiró en feb. 2026: ahora la biblioteca va por URIs
    return {"id": tid, **info, "liked": bool((api("GET", "/me/library/contains?uris=" + quote("spotify:track:" + tid)) or [False])[0])}


def like(on):
    tid = liked()["id"]
    if not tid:
        raise SpotifyError("device")
    api("PUT" if on else "DELETE", "/me/library?uris=" + quote("spotify:track:" + tid))
    return {"id": tid, "liked": bool(on)}


def play(uri, context=None):
    """Una canción suelta, un álbum/lista/artista, o una canción dentro de su álbum o lista (así Spotify tiene cola)."""
    if not URI.match(uri or "") or (context and not (URI.match(context) and context.split(":")[1] in ("album", "playlist"))):
        raise ValueError("uri")
    single = uri.startswith(("spotify:track:", "spotify:episode:"))  # canciones y episodios suenan sueltos; lo demás es un contexto
    if context and uri.startswith("spotify:track:"):
        body = {"context_uri": context, "offset": {"uri": uri}}
    else:
        body = {"uris": [uri]} if single else {"context_uri": uri}
    api("PUT", "/me/player/play", body)


def play_tracks(uris, index=0):
    """Varias canciones empezando por una (desde una búsqueda o las populares): como en Spotify, después sigue con las demás."""
    if not (isinstance(uris, list) and 1 <= len(uris) <= 50 and all(isinstance(u, str) and URI.match(u) and u.startswith("spotify:track:") for u in uris)
            and isinstance(index, int) and not isinstance(index, bool) and 0 <= index < len(uris)):
        raise ValueError("uris")
    api("PUT", "/me/player/play", {"uris": uris, "offset": {"position": index}})


def enqueue(uri):
    if not URI.match(uri or "") or not uri.startswith(("spotify:track:", "spotify:episode:")):
        raise ValueError("uri")
    api("POST", "/me/player/queue?uri=" + quote(uri))


def self_check():
    v, c = pkce_pair()
    assert 43 <= len(v) <= 128 and "=" not in c and len(c) == 43
    assert URI.match("spotify:track:" + "a" * 22) and not URI.match("spotify:track:../x") and not URI.match("https://x")
    assert classify(429, b"", "7").kind == "limit" and "7 s" in str(classify(429, b"", "7"))
    assert classify(403, b'{"error":{"status":403,"reason":"PREMIUM_REQUIRED"}}').kind == "premium"
    assert classify(404, b'{"error":{"reason":"NO_ACTIVE_DEVICE"}}').kind == "device"
    assert classify(500, b"nope").kind == "api"
    t = track_view({"uri": "u", "id": "i", "name": "n", "artists": [{"name": "A"}, {"name": "B"}],
                    "album": {"images": [{"url": "big", "width": 640}, {"url": "small", "width": 64}, {"url": "tiny", "width": 32}]}})
    assert t["artists"] == "A, B" and t["img"] == "small"
    assert track_view(None) is None
