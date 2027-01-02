<div align="center">

<img src="docs/logo.png" alt="Logo de SIDE B" width="120">

# SIDE B

**Lo que suena en Spotify, YouTube Music o tu app de música favorita, convertido en un disco 3D que gira en tu escritorio de Windows.**

CD, cassette o tocadiscos &nbsp;·&nbsp; Letra en karaoke &nbsp;·&nbsp; Seis idiomas &nbsp;·&nbsp; Licencia MIT

[Descargar](https://github.com/Matthew-Garay/SIDE-B/releases/latest) · [Reportar un problema](https://github.com/Matthew-Garay/SIDE-B/issues/new/choose) · [English](README.en.md)

</div>

<br>

![SIDE B con un CD saliendo de su estuche, la letra sincronizada a la derecha y los controles abajo](docs/capturas/principal.png)

<table>
  <tr>
    <td><img src="docs/capturas/cassette.png" alt="Formato cassette: una pletina con la cinta y su etiqueta con la portada"></td>
    <td><img src="docs/capturas/tocadiscos.png" alt="Formato tocadiscos con tema claro: el vinilo gira bajo el brazo"></td>
  </tr>
  <tr>
    <td align="center">Cassette</td>
    <td align="center">Tocadiscos</td>
  </tr>
</table>

## Instalar

1. Descarga el instalador más reciente (**`SideB-Setup-<versión>.exe`**) desde [la última versión](https://github.com/Matthew-Garay/SIDE-B/releases/latest).
2. Ábrelo y sigue el asistente. Se instala solo para tu usuario, sin permisos de administrador, y crea un acceso en el menú Inicio (y en el escritorio, si lo marcas).
3. Pon música y abre SIDE B.

La **X** de la ventana la esconde en la bandeja (junto al reloj); para cerrar SIDE B del todo: clic derecho en su icono › **Salir**.

Para quitarlo: **Configuración › Aplicaciones › SIDE B › Desinstalar**. Tu historial se queda en `%APPDATA%\SideB` por si lo vuelves a instalar; bórralo si no lo quieres.

> **«Windows protegió tu PC»:** el instalador todavía no está firmado, así que SmartScreen avisa la primera vez. Pulsa **Más información → Ejecutar de todas formas**. Si quieres comprobar el archivo, compara su SHA-256 (`Get-FileHash SideB-Setup-<versión>.exe`) con el de `SHA256SUMS.txt` en la misma release.

**¿Venías de «Lado B»?** Es la misma app con su nombre definitivo. Instala SIDE B encima: al abrirlo trae tu historial, tus portadas, tu sesión de Spotify y tus ajustes de `%APPDATA%\LadoB`, mueve las tarjetas guardadas a `Imágenes\SIDE B` y actualiza el inicio con Windows.

Funciona en Windows 10 y 11 de 64 bits. En Windows 10 necesitas [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/), que suele venir instalado. Si prefieres no instalar nada, en Releases también está **`SideB.exe`** suelto: se abre con doble clic.

## Requisitos

<table>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/windows.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>Windows 10 u 11 de 64 bits</b><br><sub>Se instala solo para tu usuario, sin permisos de administrador.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/navegador.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>WebView2</b><br><sub>Viene con Windows 11 y suele estar en Windows 10.</sub></td>
  </tr>
  <tr>
    <td align="center" valign="top" width="56"><img src="assets/requirements/network.svg" alt="" width="40" height="40"></td>
    <td valign="top"><b>Conexión a internet</b><br><sub>Para las letras, las portadas y Spotify.</sub></td>
  </tr>
</table>

## La primera vez

SIDE B te pregunta tres cosas y no vuelve a preguntar:

| 1. Idioma | 2. Tu app de música |
|---|---|
| ![Selector de idioma con español, inglés, portugués, francés, alemán e italiano](docs/capturas/idioma.png) | ![Elección de la app de música: Spotify, YouTube Music, Apple Music, Deezer, TIDAL, Amazon Music u otra](docs/capturas/app-musica.png) |

3. **Con Spotify**, te ofrece conectar tu cuenta para tener cola, búsqueda, listas y «me gusta». Es opcional: sin conectarla, el disco, la letra y los controles funcionan igual. Se explica en [Conectar Spotify](#conectar-tu-cuenta-de-spotify-opcional).

Con cualquier otra app no hay que conectar nada: SIDE B ve lo que suena en Windows. Al elegirla, te enseña su guía y comprueba en vivo si ya la detecta. La app que elijas tiene prioridad cuando suenan varias; se cambia en **Ajustes › App de música** (y se vuelve a ver su guía).

<img src="docs/capturas/guia-app.png" alt="Guía de YouTube Music en SIDE B: tres pasos y la comprobación «Funciona: suena la canción en Chrome»" width="640">

## Guía por app

En todas, la canción aparece en SIDE B en unos segundos, con letra, portada HD y controles. Si no aparece, comprueba que sale en los controles multimedia de Windows (el panel que se abre al cambiar el volumen).

| App | Cómo | Detalles |
|---|---|---|
| **Spotify** | Abre la app de Spotify o open.spotify.com y pon una canción. | Si conectas tu cuenta (opcional), además tienes cola, búsqueda, listas y «me gusta». Ver [Conectar Spotify](#conectar-tu-cuenta-de-spotify-opcional). |
| **YouTube Music** | Abre music.youtube.com en Chrome, Edge o Firefox, o instala la app de escritorio de YouTube Music. Inicia sesión y pon una canción. | Con la web, deja la pestaña abierta (puede estar en segundo plano). Si no aparece, activa en el navegador la gestión de teclas multimedia (viene activada por defecto). |
| **Apple Music** | Instala Apple Music desde Microsoft Store (o usa iTunes). Inicia sesión y pon una canción. | La web music.apple.com también funciona. |
| **Deezer** | Instala Deezer desde Microsoft Store o abre deezer.com. Inicia sesión y pon una canción. | Con la web, deja la pestaña abierta. |
| **TIDAL** | Instala TIDAL desde tidal.com/download o abre listen.tidal.com. Inicia sesión y pon una canción. | Con la web, deja la pestaña abierta. |
| **Amazon Music** | Instala Amazon Music desde Microsoft Store o abre music.amazon.com. Inicia sesión y pon una canción. | Con la web, deja la pestaña abierta. |
| **Otra app** | VLC, MusicBee, foobar2000, AIMP, Winamp, el Reproductor multimedia de Windows o cualquier web de música. | Si suenan varias, SIDE B elige la que está sonando. |

Los controles de reproducir, pausa y saltar funcionan con todas. El volumen, el aleatorio y el repetir dependen de lo que cada app permita controlar desde Windows.

## Qué hace

- **Tres formatos en 3D que toman los colores de cada portada:** un CD con la portada de borde a borde bajo laca holográfica y los datos completos en el borde: título, todos los artistas (también los de una colaboración), álbum y duración (su estuche se abre en cada canción), un cassette de plástico transparente y un tocadiscos cuyo vinilo es del color del álbum, sale de su funda y se posa en el plato.
- **Un cassette que parece de verdad:** la cinta pasa de una bobina a otra según avanza la canción, y la bobina con menos cinta gira más rápido. Se ve la cinta tensa, la etiqueta lleva portada, título y duración, y una luz indica si suena, está en pausa o parada. Las teclas se hunden al saltar y la cinta avanza o rebobina rápido. Al voltearla aparece la cara B.
- **Aparatos con botones que funcionan:** el reproductor de CD tiene pantalla con pista y tiempo. El tocadiscos tiene START/STOP y 33 o 45 rpm. La pletina tiene grabar, rebobinar, ▶, avanzar, parar y expulsar.
- **El disco sigue a la música:** gira despacio con canciones tranquilas y rápido con las movidas.
- **Letra sincronizada** en karaoke palabra a palabra, de [LRCLIB](https://lrclib.net). Un clic en una línea salta a ese momento.
- **Espectro** alrededor del disco: anillo, onda o puntos (tecla **V**), con anillos en cada golpe de graves.
- **Colores de la portada:** el fondo respira con ellos. Tres temas: portada, claro y oscuro.
- **Portadas en alta calidad** de iTunes y Deezer. Si no las encuentran, usa la de tu app.
- **Seis idiomas:** español, inglés, portugués, francés, alemán e italiano.
- **Controles:** reproducir, pausa, saltar, aleatorio, repetir y volumen, también desde la bandeja y con atajos globales.

### Bajo consumo

Pensado para portátiles y equipos sin tarjeta gráfica:
- La ventana escondida deja de dibujar y se desconecta. El widget se esconde y se duerme mientras un juego o un vídeo ocupan la pantalla completa.
- **Ajustes › Ahorro de energía:** 30 fotogramas por segundo y menos resolución, siempre o solo con batería (la opción por defecto).
- El audio se analiza 30 veces por segundo y el silencio no se vuelve a enviar.
- Portadas y letras quedan en memoria (con límite), y lo que ya no se ve se libera.

Medido en reposo con la versión 1.2.0 y con la actual: de 55 % a 2,5 % de un núcleo, y de 1.175 MB a unos 1.015 MB (casi toda la memoria es de WebView2, el motor de Windows). Para medir en tu equipo: `powershell -ExecutionPolicy Bypass -File tools\medir.ps1`.

### Widget de escritorio

<img src="docs/capturas/widget.png" alt="Widget de SIDE B: el CD girando con el título, la letra y los controles" width="240" align="right">

Como los de Rainmeter: se queda sobre el fondo de pantalla, detrás de las ventanas, y Win+D no lo esconde.

- **Un clic en el disco** enseña la portada en grande.
- **Del tamaño que quieras:** arrastra la esquina de abajo a la derecha (o usa las flechas con el foco en ella). Si lo dejas bajo y ancho, se convierte en una barra.
- Recuerda su posición para cada combinación de monitores: con y sin el monitor externo.
- Se esconde mientras un juego o un vídeo están a pantalla completa.
- En Windows 11 lleva fondo de cristal; en Windows 10, fondo opaco del tema.
- La barra de arriba aparece al pasar el ratón: tema, ajustes, **modo fondo** (el disco y la letra a pantalla completa; **Esc** para salir), ventana completa y cerrar.
- El tema elegido tiñe el fondo del widget.

En **Ajustes** (el engranaje) eliges:
- **Posición:** una esquina o el centro.
- **Bloqueo:** viene activado, para que no se mueva al arrastrar.
- **Tamaño:** para volver al original.
- **Formato:** CD, cassette o tocadiscos.
- **Capa:** en el escritorio o encima de todo.
- **Inicio con Windows.**
- **Movimiento:** siempre animado, como Windows o reducido.
- **App de música e idioma.**

<br clear="right">

### Skin para Rainmeter

Una skin de Rainmeter con la portada, el título, la letra, el espectro y los controles de lo que suena en SIDE B. Descarga **`SideB-Rainmeter-<versión>.rmskin`** de [la última versión](https://github.com/Matthew-Garay/SIDE-B/releases/latest) y ábrelo con doble clic (detalles en [`rainmeter/`](rainmeter/)). Lee `http://127.0.0.1:8765/now`, que también sirve para tus propios widgets.

### Tarjeta para compartir

![Diálogo para compartir con el diseño Funda: la portada con el CD saliendo, el título, una línea de la letra y la barra de tiempo](docs/capturas/tarjeta.png)

Tecla **S** o el botón de compartir. Siete diseños, en tema oscuro o claro (los dos toman el color de la portada):

![Seis diseños de tarjeta: Funda, Historia, Vinilo, Polaroid, Entrada y Letra grande](docs/capturas/tarjetas.png)

| Diseño | Tamaño | Cómo es |
|---|---|---|
| **Funda** | 1080×1350 | El CD saliendo de la funda, con la línea de la letra que sonaba |
| **Historia / Estado** | 1080×1920 | El vinilo saliendo de la funda, para historias de Instagram, estados de WhatsApp y TikTok |
| **Letra grande** | 1080×1920 | La frase que suena, enorme |
| **Vinilo** | 1080×1350 | El disco visto desde arriba con el brazo posado |
| **Polaroid** | 1080×1350 | Foto instantánea con el título escrito a mano |
| **Entrada** | 1080×1350 | Entrada de concierto con fecha, hora, duración y código de barras |
| **Cassette** | 1080×1080 | La cinta con su etiqueta |

En los formatos verticales, la vista previa raya las zonas que tapan Instagram, WhatsApp y TikTok (arriba, abajo y la columna de botones de la derecha), y el diseño deja ese espacio libre.

Para compartirla:
- **Compartir** abre el menú de Windows.
- **Copiar imagen** la copia para pegarla con Ctrl+V en WhatsApp o Instagram.
- **Guardar** la deja en `Imágenes\SIDE B`.

### Tu semana, tu mes y tu año

![Estadísticas de la semana: minutos escuchados, canciones, hora favorita y el top 10 de canciones y artistas con sus portadas](docs/capturas/semana.png)

Tecla **W**: minutos escuchados, canciones, tu hora favorita y el top 10 de canciones y artistas. Una canción cuenta cuando suena 30 segundos, como en Spotify. Todo se guarda solo en tu equipo.

## Atajos

| Tecla | Acción |
|---|---|
| ← → | Canciones anteriores |
| Espacio | Voltear el disco (cara B) |
| K | Reproducir / pausar |
| L | Mostrar u ocultar la letra |
| P | Detener el giro (la música sigue) |
| F | Pantalla completa (Esc para salir) |
| V | Estilo del espectro |
| C | Ver la portada en grande |
| S | Crear tarjeta para compartir |
| W | Tu semana / mes / año |
| ? | Ver todos los atajos |
| Doble clic en el disco | Portada en grande |

Estos funcionan aunque SIDE B no esté en primer plano:

| Atajo | Acción |
|---|---|
| Ctrl+Alt+Espacio | Reproducir / pausar |
| Ctrl+Alt+→ / ← | Siguiente / anterior |
| Ctrl+Alt+↑ / ↓ | Volumen |
| Ctrl+Alt+B | Mostrar SIDE B |

## Conectar tu cuenta de Spotify (opcional)

Se conecta desde la pestaña **Cola** del panel lateral, o al principio si eliges Spotify. Con la cuenta conectada tienes:
- **Cola:** lo que suena y lo que viene. Si está vacía, SIDE B te dice por qué: suena una canción suelta, sin lista ni álbum.
- **Buscar, como en Spotify:** resultados mientras escribes, con filtros Todo · Canciones · Artistas · Álbumes · Listas · Podcasts · Episodios · Audiolibros, un resultado principal, duración y etiqueta E de cada canción, «Mostrar más» de 10 en 10, doble clic para reproducir (y después siguen las demás de la lista, como en Spotify) y búsquedas recientes. El nombre de cada artista abre su página, con **Populares**, **Álbumes** y **Sencillos y EP**; la portada de una canción abre su álbum; la canción que suena en Spotify sale en verde.
- **Listas:** tus listas y las que sigues, tus álbumes guardados y tus podcasts; ábrelos para ver sus canciones o episodios.
- **Reproducir y añadir a la cola** desde cualquier sitio. Una canción de un álbum o una lista suena dentro de ese álbum o lista, así que Spotify sabe qué sigue.
- **«Me gusta»** de lo que suena, con el corazón de los controles.

![Paso 2 del tutorial: un esquema del formulario de Spotify con cada casilla señalada y botones para copiar los valores](docs/capturas/tutorial.png)

Spotify pide que cada persona registre una «app» gratis en su cuenta, una sola vez. SIDE B te guía en 3 pasos, con un esquema de cada pantalla y botones para copiar cada valor:

1. **Abre Spotify:** entra en [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) con tu cuenta y acepta los términos si es la primera vez.
2. **Crea la app:** pulsa *Create app* y rellena:
   - *App name:* `SIDE B`
   - *App description:* `Visualizador de música`
   - *Redirect URIs:* `http://127.0.0.1:8765/callback` (pulsa *Add*)

   Marca *Web API*, acepta los términos y pulsa *Save*.
3. **Pega el Client ID:** cópialo de *Basic Information* y pégalo en SIDE B. Después pulsa *Conectar con Spotify* y acepta en el navegador. **No** copies el *Client secret*: no hace falta.

**Lo que conviene saber de Spotify (normas de 2026):**
- **Premium:** Spotify pide Premium para crear apps de desarrollador y para reproducir o añadir a la cola desde otra app.
- **La sesión dura 6 meses:** Spotify la cierra 180 días después de iniciar sesión, aunque uses SIDE B todos los días.
  - Una semana antes, SIDE B avisa y la pestaña **Cola** muestra **Renovar sesión**.
  - Si caduca, pulsa **Volver a conectar** (un clic: tu Client ID se queda guardado).
- **Búsqueda:** Spotify da como mucho 10 resultados de cada tipo por búsqueda a este tipo de apps.
- **Lo que Spotify ya no permite:** las canciones más escuchadas de un artista, las listas creadas por Spotify (como «Éxitos de hoy»: se pueden reproducir enteras, pero no ver por dentro) y los vídeos o Canvas, que no están en su API.

## Privacidad

Todo funciona en tu equipo, con un servidor local en `127.0.0.1:8765` que no se puede abrir desde otros dispositivos. No hay cuentas, analíticas ni telemetría. La tipografía y el motor 3D van dentro de la app, así que no se descargan de ningún CDN.

SIDE B solo se conecta a internet para:
- pedir letras a LRCLIB (envía título, artista, álbum y duración de la canción);
- buscar portadas en alta resolución en iTunes y Deezer (envía artista y álbum) y descargarlas;
- hablar con la API de Spotify, solo si conectas tu cuenta (con tu propio Client ID).

Lo que suena lo lee de los controles multimedia de Windows; el audio del espectro se analiza en memoria y no se graba ni se envía.

El historial, las portadas guardadas y el inicio de sesión de Spotify están en `%APPDATA%\SideB`. Para borrarlos, borra esa carpeta.

## Problemas comunes

| Qué pasa | Qué hacer |
|---|---|
| El disco no gira y no hay espectro | **Ajustes › Movimiento › Siempre animado.** Con «Como Windows» y los efectos de animación de Windows apagados, el disco se queda quieto. |
| No aparece la canción | Abre la [guía de tu app](#guía-por-app) en **Ajustes › App de música**: te dice en vivo si SIDE B la detecta. Comprueba también que sale en los controles multimedia de Windows. |
| «Spotify cierra la sesión de las apps cada 6 meses» | Normal: pulsa **Volver a conectar**. |
| La búsqueda da error | Actualiza a la 1.2.0: Spotify cambió sus límites en 2026. |
| El espectro no se mueve | El audio tiene que salir por tu salida predeterminada de Windows. |
| No sale la letra | La canción no tiene letra sincronizada en LRCLIB. |
| El widget no se ve | Ábrelo desde la bandeja (el icono junto al reloj) o en **Ajustes › Posición**. |
| SIDE B no se abre | Puede que ya esté abierto: búscalo en la bandeja. |

## Para desarrolladores

Todo el detalle (pruebas, idiomas, apps nuevas, publicar versiones y firma) está en [CONTRIBUTING.md](CONTRIBUTING.md). Lo básico: Python 3.10+, Node.js 18+ (solo para las pruebas) e [Inno Setup 6](https://jrsoftware.org/isinfo.php) (solo para el instalador).

```bat
py -3.10 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt   :: la app y PyInstaller, en las versiones probadas
.venv\Scripts\pythonw app.py            :: app completa
.venv\Scripts\pythonw app.py --widget   :: empieza como widget
run_tests.bat                           :: todas las pruebas
build.bat [versión]                     :: dist\SideB.exe y dist\SideB-Setup-<versión>.exe
```

| Archivo | Qué hace |
|---|---|
| `app.py` | Ventanas (pywebview/WebView2), widget, bandeja, atajos globales e inicio con Windows |
| `server.py` | Servidor local: elige la app que suena (SMTC de Windows), analiza el audio (FFT), letras y portadas |
| `spotify_api.py` | API web de Spotify con PKCE (sin secretos), caducidad de 180 días incluida |
| `stats.py` | Historial y estadísticas de escucha |
| `web/` | La interfaz: `app.js` (3D, letra, paneles), `cards.js` (tarjetas para compartir), three.js (incluido en `web/vendor`), karaoke, colores, traducciones (`i18n.js`), portadas de muestra (`samples.js`), tipografía (`fonts/`) y esquemas del tutorial (`tut/`) |
| `tools/medir.ps1` | Mide la RAM y la CPU de SIDE B y de su WebView2 |
| `docs/` | Capturas del README y la web del proyecto (GitHub Pages) |
| `installer/SideB.iss` | Instalador de Inno Setup, por usuario y en 6 idiomas |
| `tests/` | Pruebas: karaoke, contraste, traducciones completas, tarjetas y zonas seguras, seguridad del servidor, API de Spotify, ajustes del widget y migración desde Lado B |
| `.github/` | Pruebas en cada push (Actions), release automática al subir una etiqueta `v*` y plantillas de issues |

Las pruebas nunca mandan órdenes reales al reproductor ni a Spotify, ni tocan tus ajustes: usan un puerto libre y archivos temporales.

**Para añadir una app de música:** SIDE B no habla con cada app. Lee los controles multimedia de Windows (SMTC), así que funciona con cualquier app que aparezca ahí. Para darle nombre y prioridad a una nueva:
1. Añade su identificador de Windows y su nombre a `MUSIC_APPS` en `server.py`.
2. Si se puede elegir en Ajustes, añade una clave a `SOURCES` en `server.py`, a `SOURCE_NAMES` y a `GUIDES` en `web/app.js` y al menú `wsSource` de `web/index.html`.
3. `pick_session()` ya le da prioridad a la elegida. La autocomprobación de `server.py` tiene ejemplos.

Las funciones de la cuenta de Spotify (cola, búsqueda, listas y «me gusta») están aparte, en `spotify_api.py`.

**Para añadir un idioma:** añade una columna en `DICT` y `PATTERNS` de `web/i18n.js` y su código en `LANGS`. La prueba `tests/i18n.test.mjs` avisa si falta alguna traducción.

## Créditos

Creado por **Matthew Garay** ([GitHub](https://github.com/Matthew-Garay) · [1911.garay.perez@gmail.com](mailto:1911.garay.perez@gmail.com)). En la app: pestaña **Créditos** del panel lateral, el logo **SIDE B** de arriba a la izquierda o **Ajustes › Acerca de SIDE B**.

Usa:
- [three.js](https://threejs.org) para el 3D;
- [pywebview](https://pywebview.flowrl.com) para las ventanas;
- [PyAudioWPatch](https://github.com/s0d3s/PyAudioWPatch) para el audio;
- [LRCLIB](https://lrclib.net) para las letras;
- iTunes y Deezer para las portadas.

SIDE B es un proyecto independiente: no está afiliado a Spotify, YouTube Music, Apple Music, iTunes, Deezer, TIDAL, Amazon Music, LRCLIB, Microsoft Windows, Instagram, WhatsApp, TikTok ni a ninguna otra marca citada, ni lo patrocinan o aprueban. Sus nombres son marcas de sus dueños; SIDE B no usa sus logotipos.

La tipografía es [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) (OFL-1.1), incluida en la app.

## Licencia

[MIT](LICENSE): puedes usarlo, cambiarlo y compartirlo, también con fines comerciales, si mantienes el aviso de copyright. Las licencias de las bibliotecas incluidas están en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) y en `licenses/`.

## Contacto

<div align="center">

<a href="https://matthew-garay.github.io/SIDE-B/" title="Página de SIDE B"><img src="assets/contact/web.svg" alt="Página de SIDE B" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://github.com/Matthew-Garay" title="GitHub"><img src="assets/contact/github.svg" alt="GitHub" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://www.linkedin.com/in/matthewgarayperez/" title="LinkedIn"><img src="assets/contact/linkedin.svg" alt="LinkedIn" width="52" height="52"></a>&nbsp;&nbsp;&nbsp;&nbsp;<a href="mailto:1911.garay.perez@gmail.com" title="Gmail"><img src="assets/contact/gmail.svg" alt="Gmail" width="52" height="52"></a>

</div>

<br>

---

<div align="center">

<sub><b>SIDE B</b> &nbsp;·&nbsp; <a href="LICENSE">Licencia MIT</a></sub><br>
<sub>Creado por Matthew Garay.</sub>

</div>
