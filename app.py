"""App de escritorio: el visualizador en su propia ventana (sin navegador) y un modo widget
pequeño, sin marco y siempre encima. Usa WebView2, el motor web que ya trae Windows.

Uso:  .venv\\Scripts\\pythonw app.py            ventana completa
      .venv\\Scripts\\pythonw app.py --widget   empieza como widget en el escritorio (arranque con Windows)
      .venv\\Scripts\\pythonw app.py --tray     solo el icono de la bandeja

Atajos globales: Ctrl+Alt+Espacio reproducir/pausar, Ctrl+Alt+→/← siguiente/anterior,
Ctrl+Alt+↑/↓ volumen de Spotify, Ctrl+Alt+B mostrar SIDE B.
"""
import asyncio
import base64
import subprocess
import winreg
import ctypes
import json
from urllib.request import Request, urlopen
import os
import shutil
import sys
import threading
import time
import traceback
from functools import partial
from http.server import ThreadingHTTPServer

import webview

import server

URL = f"http://{server.HOST}:{server.PORT}/"
FROZEN = getattr(sys, "frozen", False)  # empaquetado como SideB.exe (PyInstaller)
ICON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sideb.ico")
CFG = os.path.join(os.environ.get("APPDATA", "."), "SideB", "widget.json")  # posición y capa del widget
LAYERS = ("top", "desktop")  # encima de todo / en el escritorio, detrás de las ventanas (como Rainmeter)
CORNERS = ("tl", "tr", "bl", "br", "cc")  # arriba/abajo/centro + izquierda/derecha/centro
RUN_KEY = r"Software\Microsoft\Windows\CurrentVersion\Run"

if FROZEN:  # el .exe de ventana no tiene consola: sin esto los errores se pierden
    try:
        os.makedirs(os.path.dirname(CFG), exist_ok=True)
        _log = os.path.join(os.path.dirname(CFG), "error.log")
        if os.path.exists(_log) and os.path.getsize(_log) > 512_000:
            os.replace(_log, _log + ".old")  # el anterior se guarda una vez; no crece sin límite
        sys.stderr = sys.stdout = open(_log, "a", encoding="utf-8", buffering=1)
    except OSError:
        pass


def log(msg):
    print(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)


# Para saber por qué se cerró: cada salida deja su motivo. Un «inicio» sin «fin» = algo lo mató desde fuera.
import atexit  # noqa: E402
import faulthandler  # noqa: E402
try:
    faulthandler.enable(sys.stderr)  # fallos nativos de Python (con la pila de cada hilo)
except (RuntimeError, ValueError, AttributeError):
    pass
sys.excepthook = lambda t, e, tb: log("[error sin capturar]\n" + "".join(traceback.format_exception(t, e, tb)))
threading.excepthook = lambda a: log(f"[error en el hilo {a.thread.name if a.thread else '?'}]\n"
                                     + "".join(traceback.format_exception(a.exc_type, a.exc_value, a.exc_traceback)))
atexit.register(lambda: log(f"[fin] el proceso termina (pid {os.getpid()})"))
PYTHONW = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
AUTOSTART = f'"{sys.executable}" --widget' if FROZEN else f'"{PYTHONW}" "{os.path.abspath(__file__)}" --widget'
ACRYLIC = sys.getwindowsversion().build >= 22621  # el cristal acrílico detrás de una ventana llegó con Windows 11 22H2
HOTKEYS = {  # id: (tecla virtual, acción)  — todas con Ctrl+Alt
    1: (0x20, "toggle"), 2: (0x27, "next"), 3: (0x25, "prev"), 4: (0x26, "vol+"), 5: (0x28, "vol-"), 6: (0x42, "show")}


def pictures_dir():
    """La carpeta Imágenes real de Windows: puede estar en OneDrive o en otro disco, no siempre en ~\\Pictures."""
    class GUID(ctypes.Structure):
        _fields_ = [("a", ctypes.c_ulong), ("b", ctypes.c_ushort), ("c", ctypes.c_ushort), ("d", ctypes.c_ubyte * 8)]
    pictures = GUID(0x33E28130, 0x4E1E, 0x4676, (ctypes.c_ubyte * 8)(0x83, 0x5A, 0x98, 0x39, 0x5C, 0x3B, 0xC3, 0xBB))  # FOLDERID_Pictures
    out = ctypes.c_wchar_p()
    try:
        if ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(pictures), 0, None, ctypes.byref(out)) == 0 and out.value:
            return out.value
    except (OSError, AttributeError):
        pass
    finally:
        ctypes.windll.ole32.CoTaskMemFree(out)
    return os.path.join(os.path.expanduser("~"), "Pictures")


def _move_dir(old, new):
    """Mueve una carpeta si la nueva aún no existe. Si no se puede mover (algo la tiene abierta), la copia."""
    if not os.path.isdir(old) or os.path.exists(new):
        return False
    try:
        os.replace(old, new)
    except OSError:
        try:
            shutil.copytree(old, new)
        except shutil.Error:  # algún archivo bloqueado: se copia todo lo demás
            pass
    return True


def migrate_from_lado_b(appdata=None, pictures=None):
    """La primera vez como SIDE B trae lo de Lado B: historial, portadas, sesión de Spotify, widget y ajustes
    (el almacenamiento de WebView2 va dentro), las tarjetas guardadas y el inicio con Windows."""
    appdata = appdata or os.environ.get("APPDATA", ".")
    pictures = pictures or pictures_dir()
    data = _move_dir(os.path.join(appdata, "LadoB"), os.path.join(appdata, "SideB"))
    cards = _move_dir(os.path.join(pictures, "Lado B"), os.path.join(pictures, "SIDE B"))
    return data, cards


INSTANCE_MUTEX = "Local\\SideB-una-sola-instancia"


def claim_instance(name=INSTANCE_MUTEX):
    """(True, h) si esta es la primera instancia. Windows suelta el mutex al morir el proceso: guardar h mientras viva."""
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.CreateMutexW.restype = ctypes.c_void_p
    h = k32.CreateMutexW(None, False, name)
    return ctypes.get_last_error() != 183, h  # 183 = ERROR_ALREADY_EXISTS


def show_running_instance(tries=6):
    """Pide a la instancia abierta que muestre su ventana. False si no responde (colgada o aún arrancando)."""
    req = Request(URL + "control", data=json.dumps({"action": "show"}).encode(), method="POST",
                  headers={"X-Mono": "1", "Content-Type": "application/json"})
    for _ in range(tries):
        try:
            with urlopen(req, timeout=2) as r:
                return bool(json.load(r).get("ok"))
        except (OSError, ValueError):
            time.sleep(0.5)  # puede estar arrancando: su servidor tarda un momento
    return False


def migrate_shared_storage(appdata=None):
    """Antes de la 1.2, idioma, tema y app elegida se guardaban en la carpeta compartida de pywebview. Si SIDE B
    aún no tiene los suyos y allí hay datos de su origen (127.0.0.1:8765), los copia (sin mover: puede ser de otras apps)."""
    appdata = appdata or os.environ.get("APPDATA", ".")
    rel = os.path.join("EBWebView", "Default", "Local Storage")
    old, new = os.path.join(appdata, "pywebview", rel), os.path.join(appdata, "SideB", "webview", rel)
    if os.path.exists(new) or not os.path.isdir(old):
        return False
    origin = f"{server.HOST}:{server.PORT}".encode()
    found = False
    for root, _, files in os.walk(old):
        for name in files:
            try:
                with open(os.path.join(root, name), "rb") as f:
                    found = found or origin in f.read()
            except OSError:
                pass
    if not found:
        return False
    try:
        shutil.copytree(old, new, ignore=shutil.ignore_patterns("LOCK"))
    except (OSError, shutil.Error):
        return False
    return True


def migrate_autostart():
    """Si Lado B arrancaba con Windows, ahora arranca SIDE B (la entrada vieja apuntaba a LadoB.exe)."""
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_READ | winreg.KEY_SET_VALUE) as k:
            winreg.QueryValueEx(k, "LadoB")
            winreg.DeleteValue(k, "LadoB")
    except OSError:
        return False
    set_autostart(True)
    return True


def autostart_enabled():
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY) as k:
            return winreg.QueryValueEx(k, "SideB")[0] == AUTOSTART
    except OSError:
        return False


def set_autostart(on):
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, RUN_KEY, 0, winreg.KEY_SET_VALUE) as k:
        if on:
            winreg.SetValueEx(k, "SideB", 0, winreg.REG_SZ, AUTOSTART)
        else:
            try:
                winreg.DeleteValue(k, "SideB")
            except FileNotFoundError:
                pass


# Textos de la bandeja y de su aviso, en el orden de idiomas de la página (web/i18n.js). La página dice cuál eligió la persona.
TRAY_LANGS = ("es", "en", "pt", "fr", "de", "it")
TRAY = {
    "show": ("Mostrar SIDE B", "Show SIDE B", "Mostrar SIDE B", "Afficher SIDE B", "SIDE B anzeigen", "Mostra SIDE B"),
    "widget": ("Widget",) * 6,
    "toggle": ("Reproducir / pausar   Ctrl+Alt+Espacio", "Play / pause   Ctrl+Alt+Space", "Tocar / pausar   Ctrl+Alt+Espaço",
               "Lecture / pause   Ctrl+Alt+Espace", "Wiedergabe / Pause   Ctrl+Alt+Leertaste", "Riproduci / pausa   Ctrl+Alt+Spazio"),
    "next": ("Siguiente   Ctrl+Alt+→", "Next   Ctrl+Alt+→", "Próxima   Ctrl+Alt+→", "Suivant   Ctrl+Alt+→", "Weiter   Ctrl+Alt+→", "Successivo   Ctrl+Alt+→"),
    "prev": ("Anterior   Ctrl+Alt+←", "Previous   Ctrl+Alt+←", "Anterior   Ctrl+Alt+←", "Précédent   Ctrl+Alt+←", "Zurück   Ctrl+Alt+←", "Precedente   Ctrl+Alt+←"),
    "autostart": ("Iniciar con Windows", "Start with Windows", "Iniciar com o Windows", "Lancer au démarrage de Windows",
                  "Mit Windows starten", "Avvia con Windows"),
    "quit": ("Salir", "Quit", "Sair", "Quitter", "Beenden", "Esci"),
    "tip_title": ("SIDE B sigue abierto", "SIDE B is still running", "O SIDE B continua aberto", "SIDE B est toujours ouvert",
                  "SIDE B läuft weiter", "SIDE B è ancora aperto"),
    "tip": ("Está en la bandeja, junto al reloj. Para cerrarlo: clic derecho › Salir.",
            "It's in the tray, by the clock. To quit: right-click › Quit.",
            "Está na bandeja, ao lado do relógio. Para fechar: clique com o botão direito › Sair.",
            "Il est dans la zone de notification, près de l’horloge. Pour le fermer : clic droit › Quitter.",
            "Es ist im Infobereich neben der Uhr. Zum Beenden: Rechtsklick › Beenden.",
            "È nell’area di notifica, accanto all’orologio. Per chiuderlo: clic destro › Esci."),
}


def tray_text(key, lang):
    return TRAY[key][TRAY_LANGS.index(lang) if lang in TRAY_LANGS else 0]


def load_cfg():
    try:
        with open(CFG, encoding="utf-8") as f:
            c = json.load(f)
        return c if isinstance(c, dict) else {}
    except (OSError, ValueError):
        return {}


def save_cfg(c):
    try:
        os.makedirs(os.path.dirname(CFG), exist_ok=True)
        with open(CFG, "w", encoding="utf-8") as f:
            json.dump(c, f)
    except OSError:
        traceback.print_exc()


def screens_key(screens):
    """La disposición de monitores (con o sin el externo, etc.): cada una recuerda su posición del widget."""
    return "|".join(sorted(f"{s.x},{s.y},{s.width},{s.height}" for s in screens))


def fullscreen_app_running():
    """Un juego, un vídeo o una presentación a pantalla completa (estados 2, 3 y 4 de Windows)."""
    st = ctypes.c_int(0)
    return ctypes.windll.shell32.SHQueryUserNotificationState(ctypes.byref(st)) == 0 and st.value in (2, 3, 4)


def on_some_screen(x, y):
    # la posición guardada puede ser de un monitor que ya no está conectado
    return any(s.x <= x < s.x + s.width - 40 and s.y <= y < s.y + s.height - 40 for s in webview.screens)


class Api:
    """Métodos que la página puede llamar (window.pywebview.api.*)."""

    def __init__(self):
        self._main = None
        self._widget = None
        self._fs = {}  # ventana -> ¿a pantalla completa?
        self._cfg = load_cfg()
        if self._cfg.get("layer") not in LAYERS:
            self._cfg["layer"] = "desktop"
        if not isinstance(self._cfg.get("locked"), bool):
            self._cfg["locked"] = True  # como un skin fijo: no se arrastra por accidente
        if not isinstance(self._cfg.get("pos"), dict):
            self._cfg["pos"] = {}
        self._hidden = False  # escondido mientras hay algo a pantalla completa
        self._quitting = False  # solo «Salir» de la bandeja cierra de verdad
        self._user_close = 0.0  # cuándo se pulsó la X o Alt+F4 (WM_SYSCOMMAND/SC_CLOSE)
        self._told_tray = False
        self._lang = self._cfg.get("lang") if self._cfg.get("lang") in TRAY_LANGS else "es"  # el último que eligió en la página
        self._tray_items = {}
        self._hwnd = 0
        threading.Thread(target=self._keep_on_desktop, daemon=True).start()

    def _set_fullscreen(self, win, on):
        if self._fs.get(id(win), False) != on:
            win.toggle_fullscreen()
            self._fs[id(win)] = on
            self._focus_page(win)  # cambiar el borde de la ventana le quita el foco a la página: Esc no llegaría

    @staticmethod
    def _focus_page(win):
        """El teclado a la página. pywebview solo enfoca WebView2 la primera vez que se muestra la ventana; después de
        ocultarla, mostrarla o pasar a pantalla completa el foco se queda en el marco y no llega ningún atajo (Esc, F, K…)."""
        try:
            from System import Action
            form = win.native
            form.BeginInvoke(Action(lambda: form.browser.webview.Focus()))
        except Exception:
            traceback.print_exc()

    def _hook_focus(self, win):
        """Cada vez que la ventana se activa (Alt+Tab, clic, bandeja) el foco vuelve a la página."""
        try:
            win.native.Activated += lambda *_: self._focus_page(win)
        except Exception:
            traceback.print_exc()

    def _watch_user_close(self, win):
        """La X y Alt+F4 llegan como WM_SYSCOMMAND/SC_CLOSE justo antes del cierre; el apagado de Windows, el instalador
        (Restart Manager) o un WM_CLOSE de otro programa no. Se anota aquí para que _main_closing solo esconda lo primero."""
        from ctypes import WINFUNCTYPE, c_size_t, c_ssize_t, wintypes
        from System import Action
        proc_t = WINFUNCTYPE(c_ssize_t, wintypes.HWND, wintypes.UINT, c_size_t, c_ssize_t, c_size_t, c_size_t)
        comctl = ctypes.windll.comctl32
        comctl.SetWindowSubclass.argtypes = (wintypes.HWND, proc_t, c_size_t, c_size_t)
        comctl.DefSubclassProc.argtypes = (wintypes.HWND, wintypes.UINT, c_size_t, c_ssize_t)
        comctl.DefSubclassProc.restype = c_ssize_t

        def proc(hwnd, msg, wp, lp, _id, _ref):
            if msg == 0x0112 and (wp & 0xFFF0) == 0xF060:  # WM_SYSCOMMAND + SC_CLOSE
                self._user_close = time.monotonic()
            return comctl.DefSubclassProc(hwnd, msg, wp, lp)

        self._close_proc = proc_t(proc)  # referencia viva: si el recolector lo libera, la ventana se cae
        form = win.native
        attach = lambda *_: comctl.SetWindowSubclass(form.Handle.ToInt64(), self._close_proc, 1, 0)
        try:
            form.Invoke(Action(attach))  # SetWindowSubclass exige el hilo dueño de la ventana
            form.HandleCreated += attach  # si WinForms recrea la ventana, se vuelve a enganchar
        except Exception:
            traceback.print_exc()

    def fullscreen(self):
        self._set_fullscreen(self._main, not self._fs.get(id(self._main), False))
        return self._fs[id(self._main)]  # la página lo guarda para que Esc sepa salir

    def widget_size(self, w, h):
        w, h = int(w), int(h)
        if self._widget and 200 <= w <= 1000 and 120 <= h <= 1200:  # valores que vienen de la página
            self._widget.resize(w, h)

    def ambient(self, from_widget, on):
        """Modo fondo: pantalla completa y sin quedarse encima de las demás ventanas."""
        win = self._widget if from_widget else self._main
        if win is None:
            return
        on = bool(on)
        self._set_fullscreen(win, on)
        if from_widget:
            win.on_top = not on and self._cfg["layer"] == "top"
            if on:  # el widget es una ventana de herramientas sin foco: sin esto no le llegan las teclas (Esc)
                try:
                    from System import Action
                    win.native.Invoke(Action(win.native.Activate))
                except Exception:
                    traceback.print_exc()

    def open_widget(self):
        try:
            self._open_widget()
        except Exception:
            traceback.print_exc()

    def _open_widget(self):
        if self._widget:
            return
        # x/y en píxeles lógicos: pywebview usa la misma escala al mover y al avisar de que se movió
        p = self._cfg["pos"].get(screens_key(webview.screens))  # la posición de esta disposición de monitores
        x, y = p if isinstance(p, list) and len(p) == 2 else (self._cfg.get("x"), self._cfg.get("y"))
        if not (isinstance(x, int) and isinstance(y, int) and on_some_screen(x, y)):
            x = y = None  # centrado
        self._widget = webview.create_window(
            "SIDE B · widget", URL + ("?widget=1" if ACRYLIC else "?widget=1&opaque=1"), js_api=self, width=340, height=560, x=x, y=y, frameless=True,
            on_top=self._cfg["layer"] == "top", resizable=False, transparent=True, shadow=False)
        self._widget.events.closed += self._widget_closed
        self._widget.events.moved += self._widget_moved
        self._widget.events.shown += self._widget_shown
        self._widget.events.shown += lambda: self._hook_focus(self._widget)
        self._main.hide()
        self._sleep_main(True)

    def _widget_moved(self, x, y):
        self._cfg.update(x=x, y=y)
        pos = self._cfg["pos"]
        pos.pop(key := screens_key(webview.screens), None)
        pos[key] = [x, y]
        while len(pos) > 8:  # las disposiciones más antiguas se olvidan
            pos.pop(next(iter(pos)))
        save_cfg(self._cfg)

    def _widget_shown(self):
        # Fondo de cristal acrílico de Windows 11: la página es transparente y DWM pinta detrás el escritorio
        # difuminado. (Con TransparencyKey no sirve: WebView2 dibuja en su propia superficie y no se recorta.)
        from System import Action
        from System.Drawing import Color
        form = self._widget.native
        def glass():
            hwnd = form.Handle.ToInt32()
            self._hwnd = hwnd
            if not ACRYLIC:  # Windows 10: sin cristal, fondo opaco del tema (lo pinta la página, ?opaque=1)
                form.BackColor = Color.FromArgb(17, 17, 19)
                return
            form.BackColor = Color.Black  # el negro del área cliente extendida lo sustituye el cristal
            dwm = ctypes.windll.dwmapi
            dwm.DwmExtendFrameIntoClientArea(hwnd, ctypes.byref((ctypes.c_int * 4)(-1, -1, -1, -1)))
            for attr, val in ((20, 1), (38, 3), (33, 2), (34, -2)):  # oscuro, acrílico, esquinas redondeadas, sin borde
                dwm.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(ctypes.c_int(val)), 4)
        form.Invoke(Action(glass))
        # como un skin de Rainmeter: sin botón en la barra de tareas (WS_EX_TOOLWINDOW, sin WS_EX_APPWINDOW)
        u = ctypes.windll.user32
        if self._hwnd:  # lo guarda glass()
            u.SetWindowLongW(self._hwnd, -20, (u.GetWindowLongW(self._hwnd, -20) | 0x80) & ~0x40000)
            self._pin()
        if self._cfg.get("corner") in CORNERS:  # se eligió una esquina con el widget cerrado
            self._move_to(self._cfg.pop("corner"))

    def _move_to(self, corner):
        # en píxeles reales de la pantalla donde está el widget, dentro del área de trabajo (sin la barra de tareas)
        from System import Action
        from System.Drawing import Point
        from System.Windows.Forms import Screen
        form = self._widget.native
        def go():
            a, b, m = Screen.FromControl(form).WorkingArea, form.Bounds, 24
            x = {"l": a.Left + m, "r": a.Right - b.Width - m, "c": a.Left + (a.Width - b.Width) // 2}[corner[1]]
            y = {"t": a.Top + m, "b": a.Bottom - b.Height - m, "c": a.Top + (a.Height - b.Height) // 2}[corner[0]]
            form.Location = Point(x, y)
        form.Invoke(Action(go))

    def widget_settings(self):
        return {"layer": self._cfg["layer"], "locked": self._cfg["locked"], "autostart": autostart_enabled(),
                "first": not self._cfg.get("setup")}

    def set_widget(self, key, value):
        """Cambia un ajuste del widget. Los valores vienen de la página: se validan."""
        if key == "layer" and value in LAYERS:
            if value != self._cfg["layer"]:
                self.widget_layer(True)
            return True
        if key in ("locked", "setup") and isinstance(value, bool):
            self._cfg[key] = value
        elif key == "autostart" and isinstance(value, bool):
            set_autostart(value)
            return autostart_enabled() == value
        elif key == "corner" and value in CORNERS:
            if self._widget and self._hwnd:
                self._move_to(value)  # el evento «moved» guarda la nueva posición
                return True
            self._cfg["corner"] = value
        else:
            return False
        save_cfg(self._cfg)
        return True

    def _pin(self):
        # como Rainmeter «en el escritorio»: con el escritorio (Progman) de dueño, Win+D no lo esconde
        u = ctypes.windll.user32
        u.SetWindowLongPtrW.argtypes = (ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p)
        owner = u.FindWindowW("Progman", None) if self._cfg["layer"] == "desktop" else None
        u.SetWindowLongPtrW(self._hwnd, -8, owner)  # GWLP_HWNDPARENT = ventana dueña

    def widget_layer(self, toggle=False):
        """Devuelve la capa del widget; con toggle, alterna entre encima de todo y en el escritorio."""
        if toggle:
            self._cfg["layer"] = "desktop" if self._cfg["layer"] == "top" else "top"
            save_cfg(self._cfg)
            if self._widget:
                self._widget.on_top = self._cfg["layer"] == "top"
                if self._hwnd:
                    self._pin()
        return self._cfg["layer"]

    def _keep_on_desktop(self):
        # en modo escritorio, devolver el widget al fondo si otra ventana o un clic lo subió;
        # y esconderlo (y dormirlo) mientras un juego o un vídeo ocupan la pantalla completa
        while True:
            time.sleep(0.5)
            w, hwnd = self._widget, self._hwnd
            hide = bool(w and hwnd and not self._fs.get(id(w)) and fullscreen_app_running())
            if w and hwnd and hide != self._hidden:
                self._hidden = hide
                ctypes.windll.user32.ShowWindow(hwnd, 0 if hide else 4)  # SW_HIDE / SW_SHOWNOACTIVATE
                try:
                    w.evaluate_js(f"window.monoSleep && monoSleep({'true' if hide else 'false'})")
                except Exception:
                    traceback.print_exc()
            if self._widget and self._hwnd and self._cfg["layer"] == "desktop" and not self._fs.get(id(self._widget)):
                ctypes.windll.user32.SetWindowPos(self._hwnd, 1, 0, 0, 0, 0, 0x1 | 0x2 | 0x10)  # HWND_BOTTOM, sin mover/redimensionar/activar

    def _sleep_main(self, on):
        # una ventana oculta sigue dibujando: dormirla para no renderizar dos veces
        self._main.evaluate_js(f"window.monoSleep && monoSleep({'true' if on else 'false'})")

    def open_full(self):
        self._main.show()
        self._sleep_main(False)
        if self._widget:
            w, self._widget = self._widget, None
            w.destroy()

    def _widget_closed(self):
        if self._widget:
            self._fs.pop(id(self._widget), None)
        self._widget = None
        self._hwnd = 0
        self._hidden = False
        self._main.show()
        self._sleep_main(False)

    def _main_closing(self):
        """La X esconde la ventana en la bandeja y solo «Salir» cierra SIDE B. Antes la X destruía la ventana: con el
        widget abierto la app seguía viva y, al cerrar después el widget, quedaba invisible (parecía que se cerraba sola)."""
        user_x, self._user_close = time.monotonic() - self._user_close < 2, 0.0  # la X o Alt+F4 de hace un momento
        if not user_x and not self._quitting:
            log("[fin] cierre pedido por Windows, el instalador u otro programa: se deja cerrar")
        if self._quitting or not user_x or getattr(self, "_tray", None) is None:
            return True  # apagado, actualización o sin bandeja (no habría forma de volver): cerrar sin bloquear
        log("[ventana] X: escondida en la bandeja")

        def hide():  # fuera del hilo de la ventana: evaluate_js esperando aquí la bloquearía
            self._main.hide()
            self._sleep_main(True)
            if not self._told_tray:
                self._told_tray = True
                try:
                    from System.Windows.Forms import ToolTipIcon
                    self._tray.ShowBalloonTip(5000, tray_text("tip_title", self._lang), tray_text("tip", self._lang), ToolTipIcon.Info)
                except Exception:
                    traceback.print_exc()
        threading.Thread(target=self._safe, args=(hide,), daemon=True).start()
        return False

    def quit(self):
        self._quitting = True
        log("[fin] «Salir» desde la bandeja")
        for w in list(webview.windows):
            w.destroy()

    # ---------- reproductor sin pasar por la página (bandeja y atajos globales) ----------
    def media(self, action):
        if action in ("vol+", "vol-"):
            v = server.spotify_volume()
            if v is not None:
                server.spotify_volume(min(1.0, max(0.0, v + (0.05 if action == "vol+" else -0.05))))
            return
        loop = server.media["loop"]
        if loop:
            asyncio.run_coroutine_threadsafe(server.control(action, None), loop)

    def show(self):
        """Ctrl+Alt+B y la bandeja: con el widget abierto pasa a la ventana completa (antes no hacía nada)."""
        if self._widget is not None:
            self.open_full()
        else:
            self._main.show()
            self._sleep_main(False)
        self._main.restore()
        self._focus_page(self._main)

    # ---------- tarjeta para compartir ----------
    def save_card(self, data_url, name):
        """Guarda la imagen que dibuja la página en Imágenes\\SIDE B y la señala en el Explorador."""
        prefix = "data:image/png;base64,"
        if not isinstance(data_url, str) or not data_url.startswith(prefix) or len(data_url) > 20_000_000:
            return None
        png = base64.b64decode(data_url[len(prefix):], validate=True)
        if not png.startswith(b"\x89PNG"):
            return None
        safe = "".join(c for c in str(name) if c.isalnum() or c in " -_")[:60].strip() or "cancion"
        folder = os.path.join(pictures_dir(), "SIDE B")
        os.makedirs(folder, exist_ok=True)
        path = os.path.join(folder, f"SIDE B - {safe} - {time.strftime('%Y%m%d-%H%M%S')}.png")
        with open(path, "wb") as f:
            f.write(png)
        subprocess.Popen(["explorer", "/select,", path])
        return path

    # ---------- icono de la bandeja del sistema ----------
    def start_tray(self):
        """Icono con menú en su propio hilo STA de WinForms (independiente de las ventanas de pywebview)."""
        import clr
        clr.AddReference("System.Windows.Forms")
        clr.AddReference("System.Drawing")
        from System.Drawing import Icon
        from System.Threading import ApartmentState, Thread, ThreadStart
        from System.Windows.Forms import Application, ContextMenuStrip, NotifyIcon, ToolStripMenuItem, ToolStripSeparator

        def run():
            tray = NotifyIcon()
            tray.Icon, tray.Text, tray.Visible = Icon(ICON), "SIDE B", True
            menu = ContextMenuStrip()

            def item(key, fn):
                it = ToolStripMenuItem(tray_text(key, self._lang))
                it.Click += lambda *_: self._safe(fn)
                menu.Items.Add(it)
                self._tray_items[key] = it  # para cambiarle el texto si cambia el idioma
                return it

            item("show", self.open_full)
            item("widget", self.open_widget)
            menu.Items.Add(ToolStripSeparator())
            item("toggle", lambda: self.media("toggle"))
            item("next", lambda: self.media("next"))
            item("prev", lambda: self.media("prev"))
            menu.Items.Add(ToolStripSeparator())
            auto = item("autostart", lambda: None)
            auto.CheckOnClick, auto.Checked = True, autostart_enabled()
            auto.CheckedChanged += lambda *_: self._safe(lambda: set_autostart(auto.Checked))
            menu.Items.Add(ToolStripSeparator())
            item("quit", self.quit)
            tray.ContextMenuStrip = menu
            tray.DoubleClick += lambda *_: self._safe(self.open_full)
            self._tray = tray
            Application.Run()

        t = Thread(ThreadStart(run))
        t.SetApartmentState(ApartmentState.STA)
        t.IsBackground = True
        t.Start()

    def set_lang(self, code):
        """La página avisa del idioma elegido: el menú de la bandeja y su aviso lo siguen, y se recuerda para el próximo arranque."""
        if code not in TRAY_LANGS or code == self._lang:
            return
        self._lang = self._cfg["lang"] = code
        save_cfg(self._cfg)
        menu = getattr(getattr(self, "_tray", None), "ContextMenuStrip", None)
        def relabel():
            for k, it in self._tray_items.items():
                it.Text = tray_text(k, code)
            log(f"[bandeja] idioma {code}: «{self._tray_items['quit'].Text}»" if self._tray_items else f"[bandeja] idioma {code}")
        try:
            if menu is not None and menu.IsHandleCreated:  # el menú vive en su propio hilo: cambiarlo desde ese hilo
                from System import Action
                menu.BeginInvoke(Action(relabel))
            else:
                relabel()  # aún no se ha mostrado nunca: no hay ventana que proteger
        except Exception:
            traceback.print_exc()

    def stop_tray(self):
        tray = getattr(self, "_tray", None)
        if tray:
            tray.Visible = False  # si no, el icono queda "fantasma" hasta pasar el ratón
            tray.Dispose()

    @staticmethod
    def _safe(fn):
        try:
            fn()
        except Exception:
            traceback.print_exc()

    # ---------- atajos de teclado globales ----------
    def start_hotkeys(self):
        def loop():
            u = ctypes.windll.user32
            for hid, (vk, _) in HOTKEYS.items():
                if not u.RegisterHotKey(None, hid, 0x1 | 0x2 | 0x4000, vk):  # Ctrl+Alt, sin repetición
                    print(f"[atajos] Ctrl+Alt+{vk:#x} ya lo usa otra app")
            msg = ctypes.wintypes.MSG()
            while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                if msg.message == 0x0312 and msg.wParam in HOTKEYS:  # WM_HOTKEY
                    action = HOTKEYS[msg.wParam][1]
                    self._safe(self.show if action == "show" else lambda: self.media(action))

        import ctypes.wintypes  # noqa: F401  (MSG)
        threading.Thread(target=loop, daemon=True).start()


def start_backend():
    server.self_check()
    try:
        httpd = ThreadingHTTPServer((server.HOST, server.PORT), partial(server.Handler, directory=str(server.WEB)))
    except OSError:
        print("El puerto ya está en uso: uso el ayudante que ya está abierto.")
        return
    httpd.daemon_threads = True
    threading.Thread(target=server.audio_worker, daemon=True).start()
    threading.Thread(target=lambda: asyncio.run(server.media_loop()), daemon=True).start()
    threading.Thread(target=httpd.serve_forever, daemon=True).start()


if __name__ == "__main__":
    first, _instance = claim_instance()
    if not first and show_running_instance():  # ya hay un SIDE B: se muestra ese y esta copia sale
        log("[inicio] ya había un SIDE B abierto: se muestra ese y esta copia sale")
        sys.exit(0)
    try:  # antes de leer o escribir nada: los datos de Lado B pasan a SIDE B
        migrate_from_lado_b()
        migrate_shared_storage()
        migrate_autostart()
    except Exception:
        traceback.print_exc()
    start_backend()
    api = Api()
    as_widget, as_tray = "--widget" in sys.argv, "--tray" in sys.argv
    api._main = webview.create_window("SIDE B", URL, js_api=api, width=1280, height=820,
                                      min_size=(380, 560), background_color="#FFFFFF", hidden=as_widget or as_tray,
                                      maximized=True)

    api._main.events.shown += lambda: api._hook_focus(api._main)
    api._main.events.shown += lambda: api._watch_user_close(api._main)
    server.media["show"] = api.show  # para que otra copia que se abra le pida mostrarse
    api._main.events.closing += api._main_closing
    api._main.events.closed += lambda: log("[fin] se cerró la ventana principal")
    log(f"[inicio] pid {os.getpid()} {sys.executable} {' '.join(sys.argv[1:])}")

    def boot():
        api.start_tray()
        api.start_hotkeys()
        if as_widget:
            api.open_widget()

    # private_mode=False: que se recuerden tema y formato entre sesiones
    webview.start(boot, private_mode=False, icon=ICON,
                  storage_path=os.path.join(os.path.dirname(CFG), "webview"))  # carpeta propia, no la compartida de pywebview
    api.stop_tray()
