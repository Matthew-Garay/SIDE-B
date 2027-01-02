"""Pruebas del ayudante (servidor local) y de los ajustes del widget.

    .venv\\Scripts\\python -m unittest discover -s tests -v
"""
import http.client
import ctypes
import json
import os
import sys
import tempfile
import threading
import unittest
from functools import partial
from http.server import ThreadingHTTPServer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import server  # noqa: E402

OK_HOST = f"{server.HOST}:{server.PORT}"


class Ayudante(unittest.TestCase):
    """Un servidor real en un puerto libre; nunca se manda una orden válida (movería tu música)."""

    @classmethod
    def setUpClass(cls):
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), partial(server.Handler, directory=str(server.WEB)))
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def req(self, method, path, body=None, host=OK_HOST, **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.httpd.server_address[1], timeout=10)
        c.request(method, path, body=body, headers={"Host": host, **headers})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r.status, data

    def control(self, payload, **headers):
        return self.req("POST", "/control", json.dumps(payload), **{"X-Mono": "1", "Content-Type": "application/json", **headers})[0]

    def test_autocomprobacion(self):
        server.self_check()  # letras, portadas HD, FFT, estadísticas y Spotify

    def test_otra_copia_pide_mostrar_la_ventana(self):
        called = threading.Event()
        server.media["show"] = called.set
        try:
            st, body = self.req("POST", "/control", json.dumps({"action": "show"}),
                                **{"X-Mono": "1", "Content-Type": "application/json"})
            self.assertEqual((st, json.loads(body)["ok"]), (200, True))
            self.assertTrue(called.wait(2))
            self.assertEqual(self.control({"action": "show"}, Host="evil.example:8765"), 403)  # otras webs no
        finally:
            server.media.pop("show", None)
        self.assertFalse(json.loads(self.req("POST", "/control", json.dumps({"action": "show"}), **{"X-Mono": "1"})[1])["ok"])

    def test_ahora_suena_para_widgets(self):
        st, body = self.req("GET", "/now")
        self.assertEqual(st, 200)
        d = json.loads(body.decode("utf-8"))
        self.assertTrue({"title", "artist", "elapsed", "total", "progress", "line", "art_url", "playing"} <= d.keys())

    def test_pagina_y_motor_3d_locales(self):
        st, html = self.req("GET", "/")
        self.assertEqual(st, 200)
        self.assertIn(b'"three": "./vendor/three.module.js"', html)  # sin depender de internet
        self.assertEqual(self.req("GET", "/vendor/three.module.js")[0], 200)

    def test_ordenes_solo_desde_la_propia_pagina(self):
        self.assertEqual(self.req("POST", "/control", "{}")[0], 403)  # sin la cabecera propia
        self.assertEqual(self.control({"action": "toggle"}, Host="evil.example:8765"), 403)  # DNS rebinding

    def test_ordenes_validadas(self):
        self.assertEqual(self.control({"action": "borrar_todo"}), 400)
        self.assertEqual(self.control({"action": "volume", "value": 7}), 400)
        self.assertEqual(self.control({"action": "repeat", "value": True}), 400)
        self.assertEqual(self.control({"action": "sp_play", "value": "javascript:alert(1)"}), 400)
        T, A = "spotify:track:" + "a" * 22, "spotify:album:" + "b" * 22
        self.assertEqual(self.control({"action": "sp_play", "value": [T, "javascript:x"]}), 400)  # canción dentro de su álbum
        self.assertEqual(self.control({"action": "sp_play", "value": [T, A, A]}), 400)
        self.assertEqual(self.req("POST", "/control", "x" * 5000, **{"X-Mono": "1"})[0], 400)  # demasiado grande

    def test_datos_de_cuenta_protegidos(self):
        for path in ("/stats", "/sp/status", "/callback", "/covers/" + "0" * 20 + ".jpg"):
            self.assertEqual(self.req("GET", path, host="evil.example")[0], 403, path)
        st, body = self.req("GET", "/stats?days=30")
        self.assertEqual(st, 200)
        d = json.loads(body)
        self.assertEqual(d["days"], 30)
        self.assertEqual(len(d["per_day"]), 30)

    def test_letra_solo_de_la_cancion_actual(self):
        self.assertEqual(self.req("GET", "/lyrics?id=otra-cancion")[0], 404)

    def test_no_sale_de_la_carpeta_web(self):
        st, body = self.req("GET", "/../server.py")
        self.assertFalse(st == 200 and b"def self_check" in body)


class AjustesWidget(unittest.TestCase):
    """Los valores vienen de la página: solo se aceptan los conocidos. Usa un archivo temporal, no el tuyo."""

    def setUp(self):
        import app
        self.app = app
        self.tmp = tempfile.TemporaryDirectory()
        self.old_cfg, app.CFG = app.CFG, os.path.join(self.tmp.name, "widget.json")
        self.api = app.Api()

    def tearDown(self):
        self.app.CFG = self.old_cfg
        self.tmp.cleanup()

    def test_valores_por_defecto(self):
        st = self.api.widget_settings()
        self.assertEqual((st["layer"], st["locked"], st["first"]), ("desktop", True, True))

    def test_rechaza_valores_desconocidos(self):
        for key, value in (("layer", "encima"), ("locked", "si"), ("corner", "zz"), ("setup", 1), ("autostart", "on"), ("otra", True)):
            self.assertFalse(self.api.set_widget(key, value), (key, value))

    def test_guarda_y_recuerda(self):
        self.assertTrue(self.api.set_widget("locked", False))
        self.assertTrue(self.api.set_widget("setup", True))
        self.assertTrue(self.api.set_widget("corner", "br"))  # widget cerrado: se aplica al abrirlo
        with open(self.app.CFG, encoding="utf-8") as f:
            saved = json.load(f)
        self.assertEqual((saved["locked"], saved["setup"], saved["corner"]), (False, True, "br"))
        self.assertFalse(self.app.Api().widget_settings()["first"])

    def test_posicion_por_monitores(self):
        from types import SimpleNamespace as S
        from unittest import mock
        portatil = [S(x=0, y=0, width=1920, height=1080)]
        con_monitor = portatil + [S(x=1920, y=0, width=2560, height=1440)]
        with mock.patch.object(self.app.webview, "screens", portatil, create=True):
            self.api._widget_moved(100, 200)
        with mock.patch.object(self.app.webview, "screens", con_monitor, create=True):
            self.api._widget_moved(3000, 50)
        pos = self.app.Api()._cfg["pos"]
        self.assertEqual(pos[self.app.screens_key(portatil)], [100, 200])  # cada disposición guarda la suya
        self.assertEqual(pos[self.app.screens_key(con_monitor)], [3000, 50])
        self.assertEqual(self.app.screens_key(list(reversed(con_monitor))), self.app.screens_key(con_monitor))



class ClientIdIncluido(unittest.TestCase):
    """Con el Client ID de SIDE B basta iniciar sesión; uno guardado por el usuario manda."""

    def setUp(self):
        import spotify_api
        self.sp, self.tmp = spotify_api, tempfile.TemporaryDirectory()
        self.old = (spotify_api.FILE, spotify_api.DIR, spotify_api.BUILTIN_ID)
        spotify_api.DIR = self.tmp.name
        spotify_api.FILE = os.path.join(self.tmp.name, "spotify.json")

    def tearDown(self):
        self.sp.FILE, self.sp.DIR, self.sp.BUILTIN_ID = self.old
        self.tmp.cleanup()

    def test_incluido_y_propio(self):
        self.sp.BUILTIN_ID = ""
        self.assertFalse(self.sp.status()["configured"])
        self.sp.BUILTIN_ID = "a" * 32
        self.assertTrue(self.sp.status()["configured"])
        self.assertEqual(self.sp.load()["client_id"], "a" * 32)
        self.sp.set_client_id("b" * 32)
        self.assertEqual(self.sp.load()["client_id"], "b" * 32)
        self.sp.BUILTIN_ID = "no-valido"
        os.remove(self.sp.FILE)
        self.assertFalse(self.sp.status()["configured"])

    def test_api_de_2026(self):
        """Búsqueda con 10 como máximo y «me gusta» por /me/library (sin llamar a Spotify)."""
        calls, real = [], self.sp.api
        def fake(method, path, body=None, retry=True):
            calls.append((method, path))
            return ({"item": {"id": "x" * 22, "name": "Tema", "artists": [{"name": "A"}, {"name": "B"}], "track_number": 3,
                              "album": {"name": "Disco", "release_date": "2025-06-06", "total_tracks": 12}}}
                    if "currently-playing" in path else [True] if "contains" in path else {})
        self.sp.api = fake
        try:
            self.sp.search("al2")
            self.assertIn("limit=10", calls[-1][1])
            now = self.sp.liked()  # también los datos completos de la que suena: Windows solo da el primer artista
            self.assertEqual((now["liked"], now["name"], now["artists"], now["year"], now["n"], now["total"]), (True, "Tema", ["A", "B"], "2025", 3, 12))
            self.assertTrue(calls[-1][1].startswith("/me/library/contains?uris=spotify%3Atrack%3A"))
            self.sp.like(True)
            self.assertEqual(calls[-1][0], "PUT")
            self.assertTrue(calls[-1][1].startswith("/me/library?uris="))
        finally:
            self.sp.api = real

    def test_sesion_caducada(self):
        """A los 180 días Spotify responde invalid_grant: se marca para volver a conectar y se cuentan los días."""
        import time
        from urllib.error import HTTPError
        self.sp.save({"client_id": "a" * 32, "refresh_token": "r", "expires": 0, "auth_at": time.time() - 175 * 86400})
        self.assertEqual(self.sp.status()["days_left"], 5)
        real = self.sp._token
        def caducado(form):
            raise HTTPError("u", 400, "invalid_grant", {}, None)
        self.sp._token = caducado
        try:
            with self.assertRaises(self.sp.SpotifyError) as e:
                self.sp._access()
            self.assertEqual(e.exception.kind, "expired")
        finally:
            self.sp._token = real
        st = self.sp.status()
        self.assertTrue(st["expired"] and st["configured"] and not st["connected"])



class Portadas(unittest.TestCase):
    """Portadas del historial: copia local segura y la del álbum para canciones sin portada."""

    def setUp(self):
        import stats
        self.st, self.tmp = stats, tempfile.TemporaryDirectory()
        self.old = stats.COVERS
        stats.COVERS = os.path.join(self.tmp.name, "covers")

    def tearDown(self):
        self.st.COVERS = self.old
        self.tmp.cleanup()

    def test_guardar_y_leer(self):
        jpg = bytes([0xFF, 0xD8, 0xFF]) + b"x" * 50
        url = self.st.save_cover("image/jpeg", jpg)
        self.assertTrue(url.startswith("/covers/") and url.endswith(".jpg"))
        self.assertEqual(self.st.read_cover(url[8:]), ("image/jpeg", jpg))
        self.assertIsNone(self.st.save_cover("text/html", b"<b>"))
        for mala in ("../history.jsonl", "..%2fx.jpg", "a.jpg", url[8:].replace(".jpg", ".exe")):
            self.assertIsNone(self.st.read_cover(mala))

    def test_portada_del_album(self):
        h = os.path.join(self.tmp.name, "h.jsonl")
        with open(h, "w", encoding="utf-8") as f:
            f.write(json.dumps({"t": 2e9, "title": "A", "artist": "X", "album": "Disco", "art": "u"}) + "\n")
            f.write(json.dumps({"t": 2e9, "title": "B", "artist": "X", "album": "Disco", "art": None}) + "\n")
        s = self.st.summary(7, now=2e9 + 60, history=h, minutes=os.path.join(self.tmp.name, "m.json"))
        self.assertEqual({t["title"]: t["art"] for t in s["top_tracks"]}, {"A": "u", "B": "u"})



class SpotifyVistas(unittest.TestCase):
    """Búsqueda, artista, álbum y lista con la API simulada: nunca llama a Spotify ni toca tu reproducción."""

    def setUp(self):
        import spotify_api
        self.sp, self.calls, self.real = spotify_api, [], spotify_api.api
        img = [{"url": "u300", "width": 300}, {"url": "u64", "width": 64}]
        alb = {"uri": "spotify:album:" + "b" * 22, "id": "b" * 22, "name": "Disco", "images": img, "artists": [{"name": "X"}],
               "release_date": "2024-05-01", "total_tracks": 2, "album_type": "album"}
        trk = {"uri": "spotify:track:" + "a" * 22, "id": "a" * 22, "name": "Tema", "artists": [{"name": "X", "id": "c" * 22}], "track_number": 1}
        otro = {**trk, "id": "f" * 22, "name": "De otro", "artists": [{"name": "X Tributo", "id": "e" * 22}]}
        def fake(method, path, body=None, retry=True):
            self.calls.append((method, path, body))
            if path.startswith("/search"):
                return {"tracks": {"items": [{**trk, "album": alb, "duration_ms": 200500, "explicit": True}, {**otro, "album": alb}], "next": "x"},
                        "artists": {"items": [{"uri": "spotify:artist:" + "c" * 22, "id": "c" * 22, "name": "X", "images": img}]},
                        "albums": {"items": [alb, None]},
                        "playlists": {"items": [None, {"uri": "spotify:playlist:" + "d" * 22, "id": "d" * 22, "name": "L", "images": img,
                                                       "items": {"total": 7}, "owner": {"display_name": "Y"}}]}}
            if path.startswith("/me/albums"):
                return {"items": [{"album": alb}, {"album": None}], "next": None}
            if path.startswith("/me/shows"):
                return {"items": [{"show": {"uri": "spotify:show:" + "g" * 22, "id": "g" * 22, "name": "Pod", "publisher": "Radio"}}], "next": None}
            if "/albums?" in path:  # discografía en páginas de 10
                return {"items": [alb], "next": None if "offset=10" in path else "https://api.spotify.com/v1/artists/" + "c" * 22 + "/albums?offset=10&limit=10"}
            if path.startswith("/artists/"):
                return {"uri": "spotify:artist:" + "c" * 22, "id": "c" * 22, "name": "X", "images": img}
            if path.startswith("/albums/"):
                return {**alb, "tracks": {"items": [trk]}}
            if path.startswith("/playlists/" + "d" * 22):
                return {"items": [{"item": {**trk, "album": alb}}, {"item": trk, "is_local": True}, {"item": None}], "next": None}
            if path.startswith("/playlists/"):
                raise self.sp.SpotifyError("api", s=404)
            show = {"uri": "spotify:show:" + "g" * 22, "id": "g" * 22, "name": "Pod", "images": img, "publisher": "Radio"}
            ep = {"uri": "spotify:episode:" + "h" * 22, "id": "h" * 22, "name": "Cap 1", "images": img, "duration_ms": 60000, "release_date": "2026-01-02"}
            if path.startswith("/shows/"):
                return {**show, "episodes": {}} if "/episodes" not in path else {"items": [ep, None], "next": None}
            return {}
        spotify_api.api = fake

    def tearDown(self):
        self.sp.api = self.real

    def test_busca_como_spotify(self):
        r = self.sp.search("x")  # «Todo»: los cuatro tipos en una petición, sin huecos
        self.assertEqual([len(r[k]) for k in ("tracks", "artists", "albums", "playlists")], [2, 1, 1, 1])
        self.assertEqual((r["tracks"][0]["artist_list"], r["tracks"][0]["album_id"]), ([{"id": "c" * 22, "name": "X"}], "b" * 22))
        self.assertIn("type=track,artist,album,playlist,show,episode,audiobook&limit=10&offset=0", self.calls[-1][1])
        self.assertEqual((r["albums"][0]["year"], r["albums"][0]["img"]), ("2024", "u64"))
        self.assertEqual((r["tracks"][0]["dur"], r["tracks"][0]["explicit"], r["tracks"][0]["album"]), (200500, True, "Disco"))
        self.assertEqual((r["playlists"][0]["count"], r["playlists"][0]["owner"]), (7, "Y"))
        self.assertFalse(r["more"])  # en «Todo» no se pagina

    def test_podcasts_audiolibros_y_tu_biblioteca(self):
        fake = self.sp.api
        self.sp.api = lambda m, p, b=None, retry=True: self.calls.append((m, p, b)) or {
            "shows": {"items": [{"uri": "spotify:show:" + "g" * 22, "id": "g" * 22, "name": "Pod", "publisher": "Radio"}]},
            "episodes": {"items": [{"uri": "spotify:episode:" + "h" * 22, "id": "h" * 22, "name": "Cap", "duration_ms": 5, "release_date": "2026-01-02"}]},
            "audiobooks": {"items": [{"uri": "spotify:audiobook:" + "i" * 22, "id": "i" * 22, "name": "Libro", "authors": [{"name": "A"}, {"name": "B"}]}]}}
        r = self.sp.search("x")
        self.assertEqual((r["shows"][0]["owner"], r["episodes"][0]["artists"], r["audiobooks"][0]["artists"]), ("Radio", "2026-01-02", "A, B"))
        self.sp.api = fake
        d = self.sp.show("g" * 22)  # página de un podcast: sus episodios, sin huecos
        self.assertEqual((d["show"]["name"], [e["name"] for e in d["episodes"]]), ("Pod", ["Cap 1"]))
        self.assertEqual([a["name"] for a in self.sp.saved("albums")], ["Disco"])
        self.assertEqual([x["owner"] for x in self.sp.saved("shows")], ["Radio"])
        with self.assertRaises(ValueError):
            self.sp.saved("../me")
        self.sp.play("spotify:episode:" + "h" * 22)  # un episodio suena suelto; un podcast o audiolibro, como contexto
        self.sp.play("spotify:audiobook:" + "i" * 22)
        self.assertEqual([c[2] for c in self.calls[-2:]], [{"uris": ["spotify:episode:" + "h" * 22]}, {"context_uri": "spotify:audiobook:" + "i" * 22}])
        self.sp.enqueue("spotify:episode:" + "h" * 22)
        with self.assertRaises(ValueError):
            self.sp.enqueue("spotify:show:" + "g" * 22)

    def test_busca_un_tipo_con_mas_paginas(self):
        r = self.sp.search("x", "track", 20)
        self.assertIn("type=track&limit=10&offset=20", self.calls[-1][1])
        self.assertTrue(r["more"])  # Spotify dio "next": hay «Mostrar más»
        self.assertEqual(self.sp.search("  ")["more"], False)
        for bad in (("x", "episodio", 0), ("x", "track", -1), ("x", "track", 1000), ("x", "track", "10")):
            with self.assertRaises(ValueError):
                self.sp.search(*bad)

    def test_artista_con_discografia_en_paginas(self):
        r = self.sp.artist("c" * 22)
        self.assertEqual((r["artist"]["name"], len(r["albums"])), ("X", 2))  # junta las dos páginas
        self.assertEqual([t["name"] for t in r["top"]], ["Tema"])  # populares: solo las suyas, no las de «X Tributo»
        self.assertTrue(any('artist%3A%22X%22' in c[1] for c in self.calls))
        with self.assertRaises(ValueError):
            self.sp.artist("../me")

    def test_album_y_lista(self):
        r = self.sp.album("b" * 22)
        self.assertEqual((r["album"]["name"], r["tracks"][0]["img"], r["tracks"][0]["n"]), ("Disco", "u64", 1))
        self.assertEqual([t["name"] for t in self.sp.playlist("d" * 22)], ["Tema"])  # sin locales ni huecos
        with self.assertRaises(self.sp.SpotifyError) as e:
            self.sp.playlist("e" * 22)
        self.assertEqual(e.exception.kind, "hidden")

    def test_spotify_lento_es_sin_conexion(self):
        from unittest import mock
        self.sp.api = self.real
        with mock.patch.object(self.sp, "_access", return_value="t"), mock.patch.object(self.sp, "urlopen", side_effect=TimeoutError("lento")):
            with self.assertRaises(self.sp.SpotifyError) as e:
                self.sp.api("GET", "/me")
        self.assertEqual(e.exception.kind, "net")  # «Sin conexión con Spotify», no «Error inesperado»

    def test_reproducir_varias_desde_una(self):
        uris = ["spotify:track:" + c * 22 for c in "abc"]
        self.sp.play_tracks(uris, 1)
        self.assertEqual(self.calls[-1][2], {"uris": uris, "offset": {"position": 1}})  # suena la 2.ª y siguen las demás
        for bad in ((uris, 3), (uris, -1), (uris, True), ([], 0), (["spotify:album:" + "b" * 22], 0), ("x", 0)):
            with self.assertRaises(ValueError):
                self.sp.play_tracks(*bad)

    def test_reproducir_dentro_del_album(self):
        T, A = "spotify:track:" + "a" * 22, "spotify:album:" + "b" * 22
        self.sp.play(T, A)
        self.assertEqual(self.calls[-1][2], {"context_uri": A, "offset": {"uri": T}})  # así Spotify sabe qué sigue
        self.sp.play(T)
        self.assertEqual(self.calls[-1][2], {"uris": [T]})
        with self.assertRaises(ValueError):
            self.sp.play(T, "spotify:artist:" + "c" * 22)


class PaqueteRainmeter(unittest.TestCase):
    """El .rmskin que se publica con cada versión: ZIP + pie de 16 bytes que exige el instalador de Rainmeter."""

    def test_rmskin_valido(self):
        import io, struct, zipfile
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "tools"))
        import rmskin
        data = rmskin.build("9.9.9")
        self.assertEqual(data[-8:], b"\x00RMSKIN\x00")
        self.assertEqual(struct.unpack("<Q", data[-16:-8])[0], len(data) - 16)  # tamaño del ZIP sin el pie
        z = zipfile.ZipFile(io.BytesIO(data[:-16]))
        ini = z.read("RMSKIN.ini").decode()
        self.assertIn("Load=SideB\\SideB.ini", ini)
        self.assertIn("Version=9.9.9", ini)
        self.assertIn("Skins/SideB/SideB.ini", z.namelist())


class AudioReintentos(unittest.TestCase):
    def test_cierra_el_motor_de_audio_antes_de_reintentar(self):
        """Con la tarjeta de sonido fallando, cada reintento creaba un PyAudio nuevo sin cerrar el anterior."""
        from unittest import mock
        made = []

        class Stream:
            closed = False
            def read(self, *a, **k): raise OSError(-9999, "Unanticipated host error")
            def close(self): self.closed = True

        class PA:
            def __init__(self): self.stream, self.ended = Stream(), False; made.append(self)
            def get_host_api_info_by_type(self, _): return {"defaultOutputDevice": 0}
            def get_device_info_by_index(self, _): return {"isLoopbackDevice": True, "name": "x", "defaultSampleRate": 48000, "maxInputChannels": 2, "index": 0}
            def open(self, **k): return self.stream
            def terminate(self): self.ended = True

        fake = type(sys)("pyaudiowpatch"); fake.PyAudio, fake.paWASAPI, fake.paFloat32 = PA, 13, 1
        naps = iter(range(2))
        def nap(_):
            if next(naps, None) is None:
                raise KeyboardInterrupt  # cortar el bucle infinito tras dos reintentos
        with mock.patch.dict(sys.modules, {"pyaudiowpatch": fake}), mock.patch.object(server.time, "sleep", nap):
            with self.assertRaises(KeyboardInterrupt):
                server.audio_worker()
        self.assertGreaterEqual(len(made), 2)
        self.assertTrue(all(pa.ended and pa.stream.closed for pa in made[:-1]), "cada intento fallido debe cerrar su stream y su PyAudio")


class AhoraSuena(unittest.TestCase):
    """/now: la canción actual en una sola respuesta, para widgets de Rainmeter y similares."""
    T = {"id": "a", "title": "Canción", "artist": "X", "album": "Y", "app": "Spotify", "playing": True,
         "position": 10.0, "t": 1000.0, "duration": 200.0, "art": "/art/a?hd"}
    L = {"synced": [[5.0, "<00:05.00>uno <00:06.00>dos"], [14.0, "tres"], [20.0, "cuatro"]]}

    def test_posicion_al_momento_y_linea_de_letra(self):
        n = server.now_playing(self.T, self.L, now=1005.0)
        self.assertEqual((n["position"], n["elapsed"], n["total"], n["progress"]), (15.0, "0:15", "3:20", 0.075))
        self.assertEqual(n["line"], "tres")
        self.assertEqual(n["art_url"], f"http://{OK_HOST}/art/a?hd")
        self.assertEqual(server.now_playing(self.T, self.L, now=996.0)["line"], "uno dos")  # sin las marcas de karaoke

    def test_en_pausa_no_avanza_y_no_pasa_del_final(self):
        self.assertEqual(server.now_playing({**self.T, "playing": False}, None, now=1500.0)["position"], 10.0)
        self.assertEqual(server.now_playing(self.T, None, now=9999.0)["elapsed"], "3:20")

    def test_sin_cancion(self):
        n = server.now_playing({"id": None}, None)
        self.assertEqual((n["title"], n["playing"], n["art_url"], n["line"], n["total"]), ("", False, "", "", "0:00"))


class UnaSolaInstancia(unittest.TestCase):
    def test_la_segunda_copia_lo_detecta(self):
        import app
        name = f"Local\\SideB-prueba-{os.getpid()}"
        first, h1 = app.claim_instance(name)
        second, h2 = app.claim_instance(name)
        self.assertEqual((first, second), (True, False))
        for h in (h1, h2):
            ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(h))


class BandejaEnSeisIdiomas(unittest.TestCase):
    def test_cada_texto_en_los_seis_idiomas(self):
        import app
        self.assertEqual(app.TRAY_LANGS, ("es", "en", "pt", "fr", "de", "it"))  # el mismo orden que la página (i18n.js)
        for key, texts in app.TRAY.items():
            self.assertEqual(len(texts), 6, key)
            self.assertTrue(all(isinstance(t, str) and t.strip() for t in texts), key)
        self.assertEqual(app.tray_text("quit", "en"), "Quit")
        self.assertEqual(app.tray_text("quit", "de"), "Beenden")
        self.assertEqual(app.tray_text("quit", "xx"), "Salir")  # idioma desconocido: español
        self.assertIn("Ctrl+Alt+Space", app.tray_text("toggle", "en"))  # los atajos se nombran como en cada teclado


class Migracion(unittest.TestCase):
    """De Lado B a SIDE B, con carpetas temporales: nunca toca tus datos ni el registro."""

    def setUp(self):
        import app
        self.app = app
        self.tmp = tempfile.TemporaryDirectory()
        self.appdata, self.pics = os.path.join(self.tmp.name, "AppData"), os.path.join(self.tmp.name, "Pictures")
        os.makedirs(os.path.join(self.appdata, "LadoB", "webview"))
        os.makedirs(os.path.join(self.pics, "Lado B"))
        for rel, text in (("LadoB/history.jsonl", "{}\n"), ("LadoB/webview/ajustes", "x"), ("../Pictures/Lado B/t.png", "p")):
            with open(os.path.join(self.appdata, rel), "w", encoding="utf-8") as f:
                f.write(text)

    def tearDown(self):
        self.tmp.cleanup()

    def test_trae_todo_una_sola_vez(self):
        self.assertEqual(self.app.migrate_from_lado_b(self.appdata, self.pics), (True, True))
        self.assertTrue(os.path.isfile(os.path.join(self.appdata, "SideB", "history.jsonl")))
        self.assertTrue(os.path.isfile(os.path.join(self.appdata, "SideB", "webview", "ajustes")))  # idioma, tema, formato…
        self.assertTrue(os.path.isfile(os.path.join(self.pics, "SIDE B", "t.png")))
        self.assertFalse(os.path.exists(os.path.join(self.appdata, "LadoB")))
        self.assertEqual(self.app.migrate_from_lado_b(self.appdata, self.pics), (False, False))  # la segunda vez no hace nada

    def test_no_pisa_datos_nuevos(self):
        os.makedirs(os.path.join(self.appdata, "SideB"))
        self.assertEqual(self.app.migrate_from_lado_b(self.appdata, self.pics)[0], False)
        self.assertTrue(os.path.isdir(os.path.join(self.appdata, "LadoB")))  # lo viejo se queda donde estaba

    def _shared(self, origin):
        ls = os.path.join(self.appdata, "pywebview", "EBWebView", "Default", "Local Storage", "leveldb")
        os.makedirs(ls)
        for name, data in (("000003.log", b"\x00_http://" + origin + b"\x00\x01mono-lang"), ("LOCK", b"")):
            with open(os.path.join(ls, name), "wb") as f:
                f.write(data)

    def test_ajustes_de_la_carpeta_compartida(self):
        # versiones anteriores a 1.2 guardaban idioma, tema y app en la carpeta compartida de pywebview
        self._shared(b"127.0.0.1:8765")
        os.makedirs(os.path.join(self.appdata, "SideB"))
        self.assertTrue(self.app.migrate_shared_storage(self.appdata))
        dst = os.path.join(self.appdata, "SideB", "webview", "EBWebView", "Default", "Local Storage", "leveldb")
        self.assertTrue(os.path.isfile(os.path.join(dst, "000003.log")))
        self.assertFalse(os.path.exists(os.path.join(dst, "LOCK")))  # el candado es del proceso que la tenía abierta
        self.assertTrue(os.path.isdir(os.path.join(self.appdata, "pywebview")))  # se copia: puede ser de otras apps
        self.assertFalse(self.app.migrate_shared_storage(self.appdata))  # ya tiene los suyos: no los pisa

    def test_no_trae_ajustes_de_otras_apps(self):
        self._shared(b"127.0.0.1:9999")
        self.assertFalse(self.app.migrate_shared_storage(self.appdata))
        self.assertFalse(os.path.exists(os.path.join(self.appdata, "SideB", "webview")))

    def test_carpeta_imagenes_real(self):
        self.assertTrue(os.path.isdir(self.app.pictures_dir()))

if __name__ == "__main__":
    unittest.main()
