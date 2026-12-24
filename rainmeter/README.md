# SIDE B para Rainmeter

Una skin de [Rainmeter](https://www.rainmeter.net) con lo que suena en SIDE B: portada, título, artista, la línea de la letra, espectro en vivo, barra de tiempo y botones de anterior, reproducir/pausa y siguiente.

## Instalar

1. Instala [Rainmeter](https://www.rainmeter.net) 4.4 o superior.
2. Descarga **`SideB-Rainmeter-<versión>.rmskin`** de [la última versión de SIDE B](https://github.com/Matthew-Garay/SIDE-B/releases/latest) y ábrelo con doble clic: el instalador de Rainmeter la instala y la carga.
3. Abre SIDE B (la ventana o el widget). Sin SIDE B abierto la skin dice «Abre SIDE B».

A mano: copia la carpeta `SideB` a `Documentos\Rainmeter\Skins\` y en Rainmeter usa **Actualizar todo** y **Skins › SideB › SideB.ini › Cargar**.

Arrástrala a donde quieras. Clic derecho › **Editar skin** para cambiar el color de acento (`Accent`) o el fondo (`Back`).

## Cómo funciona

- Lee `http://127.0.0.1:8765/now` una vez por segundo: la canción actual en JSON (título, artista, tiempos ya formateados, progreso, la línea de letra que suena y el enlace a la portada). Solo funciona en tu equipo.
- La portada se descarga solo cuando cambia (`DownloadFile\portada.img`).
- Los botones mandan la orden a SIDE B con `curl.exe` (viene con Windows 10 y 11) y la cabecera `X-Mono: 1`, sin abrir ventanas. Esa cabecera es la que impide que una web cualquiera controle tu música.
- El espectro lo calcula Rainmeter (plugin AudioLevel) con tu salida de audio predeterminada.
- La línea de la letra aparece cuando SIDE B ya la tiene (la pide al mostrar la canción).
