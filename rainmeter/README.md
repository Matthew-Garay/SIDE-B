# SIDE B para Rainmeter

Una skin de [Rainmeter](https://www.rainmeter.net) con lo que suena en SIDE B: portada, título, artista, la línea de la letra, espectro en vivo, barra de tiempo y botones de anterior, reproducir/pausa y siguiente.

## Instalar

1. Instala Rainmeter 4.4 o superior.
2. Copia la carpeta `SideB` a `Documentos\Rainmeter\Skins\`.
3. En Rainmeter: **Actualizar todo** y luego **Skins › SideB › SideB.ini › Cargar**.
4. Abre SIDE B (la ventana o el widget). Sin SIDE B abierto la skin dice «Abre SIDE B».

Arrástrala a donde quieras. Clic derecho › **Editar skin** para cambiar el color de acento (`Accent`) o el fondo (`Back`).

## Cómo funciona

- Lee `http://127.0.0.1:8765/now` una vez por segundo: la canción actual en JSON (título, artista, tiempos ya formateados, progreso, la línea de letra que suena y el enlace a la portada). Solo funciona en tu equipo.
- La portada se descarga solo cuando cambia (`DownloadFile\portada.img`).
- Los botones mandan la orden a SIDE B con `curl.exe` (viene con Windows 10 y 11) y la cabecera `X-Mono: 1`, sin abrir ventanas. Esa cabecera es la que impide que una web cualquiera controle tu música.
- El espectro lo calcula Rainmeter (plugin AudioLevel) con tu salida de audio predeterminada.
- La línea de la letra aparece cuando SIDE B ya la tiene (la pide al mostrar la canción).
