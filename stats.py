"""Historial de escuchas y estadísticas ("tu semana en SIDE B").

Una canción cuenta como escuchada cuando suena 30 s seguidos (como hace Spotify). Cada escucha es una línea
en %APPDATA%\\SideB\\history.jsonl y los minutos por día van en minutes.json. Todo se queda en este equipo.
"""
import hashlib
import json
import os
import re
import threading
import time
from collections import Counter
from datetime import datetime, timedelta

DIR = os.path.join(os.environ.get("APPDATA", "."), "SideB")
HISTORY = os.path.join(DIR, "history.jsonl")
MINUTES = os.path.join(DIR, "minutes.json")
COVERS = os.path.join(DIR, "covers")  # portadas de Spotify cuando iTunes no tiene la del álbum
COVER_NAME = re.compile(r"^[0-9a-f]{20}\.(jpg|png)$")
PLAY_AFTER = 30  # segundos para contar una escucha
lock = threading.Lock()
state = {"id": None, "secs": 0.0, "logged": False, "last": None, "pending": 0.0, "flushed": time.time()}


def _day(ts):
    return datetime.fromtimestamp(ts).strftime("%Y-%m-%d")


def _read_minutes(path=None):
    try:
        with open(path or MINUTES, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _flush(now):
    if state["pending"] < 1:
        return
    d = _read_minutes()
    day = _day(now)
    d[day] = round(d.get(day, 0) + state["pending"] / 60, 2)
    os.makedirs(DIR, exist_ok=True)
    tmp = MINUTES + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f)
    os.replace(tmp, MINUTES)
    state["pending"], state["flushed"] = 0.0, now


def save_cover(mime, data):
    """Guarda la portada (pequeña) que da Windows y devuelve su URL local para el historial."""
    ext = {"image/jpeg": "jpg", "image/png": "png"}.get(mime)
    if not ext or not data or len(data) > 1_000_000:
        return None
    name = f"{hashlib.sha1(data).hexdigest()[:20]}.{ext}"
    path = os.path.join(COVERS, name)
    try:
        if not os.path.exists(path):
            os.makedirs(COVERS, exist_ok=True)
            with open(path + ".tmp", "wb") as f:
                f.write(data)
            os.replace(path + ".tmp", path)
    except OSError as e:
        print(f"[historial] {e!r}")
        return None
    return "/covers/" + name


def read_cover(name):
    if not COVER_NAME.match(name):  # solo nombres que generamos: sin rutas relativas
        return None
    try:
        with open(os.path.join(COVERS, name), "rb") as f:
            return ("image/jpeg" if name.endswith("jpg") else "image/png", f.read())
    except OSError:
        return None


def tick(track, art_url=None, now=None):
    """Lo llama el bucle de la sesión multimedia (≈1 vez por segundo) con la canción actual."""
    now = now or time.time()
    with lock:
        tid, playing = track.get("id"), track.get("playing")
        if tid != state["id"]:
            state.update(id=tid, secs=0.0, logged=False)
        dt = min(now - state["last"], 2.0) if state["last"] else 0.0  # sin saltos tras suspender el equipo
        state["last"] = now
        if not (tid and playing):
            return
        state["secs"] += dt
        state["pending"] += dt
        if state["secs"] >= PLAY_AFTER and not state["logged"]:
            state["logged"] = True
            rec = {"t": round(now), "title": track.get("title"), "artist": track.get("artist"),
                   "album": track.get("album"), "art": art_url}
            try:
                os.makedirs(DIR, exist_ok=True)
                with open(HISTORY, "a", encoding="utf-8") as f:
                    f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            except OSError as e:
                print(f"[historial] {e!r}")
        if now - state["flushed"] > 60:
            try:
                _flush(now)
            except OSError as e:
                print(f"[historial] {e!r}")


def summary(days=7, now=None, history=None, minutes=None):
    """Top canciones y artistas, escuchas, minutos y minutos por día de los últimos `days` días."""
    now = now or time.time()
    since = datetime.fromtimestamp(now).replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=days - 1)
    plays = []
    try:
        with open(history or HISTORY, encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue  # una línea rota no tumba el resumen
                if isinstance(r, dict) and r.get("t", 0) >= since.timestamp():
                    plays.append(r)
    except OSError:
        pass
    mins = _read_minutes(minutes)
    tracks = Counter((p.get("title"), p.get("artist")) for p in plays)
    arts = {(p.get("title"), p.get("artist")): p.get("art") for p in plays if p.get("art")}
    album_art = {(p.get("album"), p.get("artist")): p.get("art") for p in plays if p.get("art") and p.get("album")}
    album_of = {(p.get("title"), p.get("artist")): p.get("album") for p in plays}
    artist_art = {p.get("artist"): p.get("art") for p in plays if p.get("art")}
    artists = Counter(a.strip() for p in plays for a in (p.get("artist") or "").split(",")[:1] if a.strip())
    hours = Counter(datetime.fromtimestamp(p["t"]).hour for p in plays)
    per_day = [((since + timedelta(days=k)).strftime("%Y-%m-%d"), mins.get((since + timedelta(days=k)).strftime("%Y-%m-%d"), 0))
               for k in range(days)]
    return {
        "days": days, "plays": len(plays), "minutes": round(sum(m for _, m in per_day)),
        "per_day": [{"day": d, "min": round(m)} for d, m in per_day],
        "top_tracks": [{"title": t, "artist": a, "count": c, "art": arts.get((t, a)) or album_art.get((album_of.get((t, a)), a))}
                       for (t, a), c in tracks.most_common(10)],
        "top_artists": [{"artist": a, "count": c, "art": next((v for k, v in artist_art.items() if k and k.startswith(a)), None)}
                        for a, c in artists.most_common(10)],
        "top_hour": hours.most_common(1)[0][0] if hours else None,
    }


def self_check():
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        h, m = os.path.join(tmp, "h.jsonl"), os.path.join(tmp, "m.json")
        now = datetime(2026, 12, 9, 22, 0).timestamp()
        with open(h, "w", encoding="utf-8") as f:
            for k, (t, a) in enumerate([("A", "X, Y"), ("A", "X, Y"), ("B", "Z"), ("C", "X")]):
                f.write(json.dumps({"t": now - 3600 * k, "title": t, "artist": a, "art": "u" if t == "A" else None}) + "\n")
            f.write("roto\n")
            f.write(json.dumps({"t": now - 86400 * 30, "title": "Vieja", "artist": "Q"}) + "\n")  # fuera de la semana
        with open(m, "w") as f:
            json.dump({"2026-12-09": 30.4, "2026-12-03": 10, "2026-12-01": 99}, f)
        s = summary(7, now, h, m)
        assert s["plays"] == 4 and s["minutes"] == 40, s
        assert s["top_tracks"][0] == {"title": "A", "artist": "X, Y", "count": 2, "art": "u"}
        assert s["top_artists"][0]["artist"] == "X" and s["top_artists"][0]["count"] == 3
        assert [d["day"] for d in s["per_day"]][0] == "2026-12-03" and len(s["per_day"]) == 7
