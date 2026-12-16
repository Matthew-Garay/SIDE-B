@echo off
rem Todas las pruebas: karaoke, colores/contraste, traducciones, tarjetas, servidor (seguridad y validacion) y ajustes del widget.
rem Usa .venv si existe; si no (CI), el python del PATH.
cd /d "%~dp0"
set "PY=python"
if exist .venv\Scripts\python.exe set "PY=.venv\Scripts\python"
for %%t in (tests\*.test.mjs) do node "%%t" || exit /b 1
%PY% -m unittest discover -s tests -v || exit /b 1
echo.
echo Todas las pruebas pasaron.
