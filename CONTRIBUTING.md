# Cómo contribuir a SIDE B

Gracias por echar una mano. SIDE B es una app de Windows hecha con Python (servidor local y ventanas) y JavaScript sin framework (la interfaz y el 3D).

## Preparar el entorno

Necesitas Windows 10 u 11, Python 3.10, Node.js 18 o superior (solo para las pruebas) e [Inno Setup 6](https://jrsoftware.org/isinfo.php) (solo para el instalador).

```bat
py -3.10 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\pythonw app.py            :: la app completa
.venv\Scripts\pythonw app.py --widget   :: empieza como widget
```

El servidor local usa siempre `127.0.0.1:8765`. No lo cambies: la sesión de Spotify (redirect URI) y lo que guarda la ventana (localStorage de WebView2) dependen de ese origen.

## Pruebas

```bat
run_tests.bat
```

Ejecuta todas las pruebas de Node (`tests\*.test.mjs`: karaoke, contraste, traducciones, tarjetas y esquemas del tutorial) y de Python (`tests\test_backend.py`: seguridad del servidor, API de Spotify, ajustes del widget, migración desde Lado B). Las pruebas nunca mandan órdenes reales al reproductor ni a Spotify y no tocan tus datos: usan un puerto libre y carpetas temporales.

GitHub Actions las ejecuta en cada push y pull request (`.github/workflows/tests.yml`). Un PR con las pruebas en rojo no se fusiona.

## Estilo

- Cambios pequeños y enfocados: un PR, un problema.
- Sin dependencias nuevas si unas líneas o la plataforma ya lo resuelven.
- Comentarios en español y solo para explicar el porqué.
- Todo texto visible se escribe en español en `web/index.html` o `web/app.js` y se traduce en `web/i18n.js` (ver abajo). La prueba de traducciones falla si falta alguno.
- Nada de logotipos ni marcas de terceros en la interfaz, el icono o las tarjetas. Menciona las apps por su nombre, en texto.

## Añadir un texto o un idioma

- **Un texto nuevo:** añade una fila a `DICT` en `web/i18n.js` con el texto en español como clave y `[en, pt, fr, de, it]` como valor. Si el texto lleva datos variables («Conectado a X»), usa una fila de `PATTERNS`.
- **Un idioma nuevo:**
  1. Añade su código a `LANGS` y a `COLS` en `web/i18n.js`.
  2. Añade una columna más a cada fila de `DICT` y `PATTERNS`, en el mismo orden que `COLS`.
  3. Añade el idioma a `[Languages]` de `installer/SideB.iss` (Inno Setup trae los textos del asistente).
  4. Ejecuta `node tests\i18n.test.mjs`: avisa de cada fila incompleta.

## Añadir una app de música

SIDE B no habla con cada app: lee los controles multimedia de Windows (SMTC), así que ya funciona con cualquier app que aparezca ahí. Para darle nombre, guía y prioridad a una nueva:

1. Añade su identificador de Windows (AUMID) y su nombre a `MUSIC_APPS` en `server.py`.
2. Si se puede elegir en Ajustes, añade una clave a `SOURCES` en `server.py`, a `SOURCE_NAMES` y a `GUIDES` en `web/app.js`, y al menú `wsSource` de `web/index.html` (con sus traducciones).
3. `pick_session()` ya le da prioridad a la elegida. Añade un caso a la autocomprobación de `server.py`.

## Publicar una versión

1. Sube la versión en `web/index.html` (Acerca de), en `#define AppVersion` de `installer/SideB.iss` y, si cambia algo para el usuario, en el `README.md`.
2. Haz commit y crea la etiqueta: `git tag v1.4.8` y `git push origin v1.4.8`.
3. `.github/workflows/release.yml` pasa las pruebas, comprueba que la etiqueta coincide con la versión de Acerca de, compila con PyInstaller `SideB.exe` (un solo archivo, para usar sin instalar) y la versión en carpeta que instala `SideB-Setup-<versión>.exe` (Inno Setup; arranca más rápido y no descomprime nada en `%TEMP%`), calcula los SHA-256 y crea el Release con los tres archivos.

En local, `build.bat 1.4.8` hace lo mismo que el CI (sin el Release).

## Firma de código y SmartScreen

Los `.exe` sin firma muestran el aviso «Windows protegió tu PC» de SmartScreen la primera vez. Se pasa con **Más información › Ejecutar de todas formas**, y el aviso desaparece cuando el archivo gana reputación (descargas sin incidencias) o cuando está firmado.

[SignPath Foundation](https://signpath.org) firma gratis proyectos open source. Cuando el repo sea público y tenga historial y releases hechas por el CI:

1. Comprueba que se cumplen sus [condiciones](https://signpath.org/terms): licencia OSI (MIT, ya está), repositorio público, builds reproducibles desde el CI y sin malware ni funciones ocultas.
2. Pide el alta en <https://signpath.org/apply> con la URL del repo y una descripción del proyecto.
3. Cuando lo aprueben, instala la GitHub App de SignPath en el repo y añade el paso de firma que indican a `release.yml`, entre «Compilar» y «SHA-256» (los hashes deben calcularse sobre los `.exe` ya firmados).
4. Añade en el README la línea que pide SignPath sobre la firma («Free code signing provided by SignPath.io, certificate by SignPath Foundation»).

La firma no quita el aviso al instante: SmartScreen sigue necesitando reputación, pero la acumula por certificado y no por archivo, así que cada versión nueva hereda la de las anteriores.

## Web del proyecto

La web está en `docs/` (GitHub Pages, rama `main`, carpeta `/docs`). `docs/index.html` es la versión en español y `docs/en/index.html` la inglesa. Para usar un dominio propio, crea `docs/CNAME` con el dominio en una sola línea (por ejemplo `sideb.example.com`) y en tu proveedor de DNS un registro `CNAME` de ese nombre a `<usuario>.github.io`.
