@echo off
rem Genera dist\SideB.exe (un solo archivo, sin necesitar Python), dist\carpeta\SideB\ (la versión en carpeta que
rem usa el instalador) y, si está Inno Setup 6, el instalador dist\SideB-Setup-<versión>.exe. Uso: build.bat [versión]   (sin versión, la de installer\SideB.iss)
rem Usa .venv si existe; si no (CI), pyinstaller del PATH. Busca ISCC en el PATH y en las carpetas habituales.
cd /d "%~dp0"
set "PYI=pyinstaller"
if exist .venv\Scripts\pyinstaller.exe set "PYI=.venv\Scripts\pyinstaller"
set "PY=python"
if exist .venv\Scripts\python.exe set "PY=.venv\Scripts\python"
%PY% tools\version_file.py %1 || exit /b 1
set OPTS=--noconfirm --clean --windowed --name SideB --icon sideb.ico --version-file build\version.txt ^
  --add-data "web;web" --add-data "sideb.ico;." ^
  --hidden-import winsdk.windows.media.control --hidden-import winsdk.windows.media ^
  --hidden-import winsdk.windows.storage.streams --hidden-import winsdk.windows.foundation ^
  --hidden-import pyaudiowpatch
rem SideB.exe suelto (un solo archivo, para quien no quiere instalar)
%PYI% %OPTS% --onefile app.py || exit /b 1
rem carpeta para el instalador: arranca sin descomprimir nada en %TEMP% y sin el lanzador intermedio
%PYI% %OPTS% --onedir --distpath dist\carpeta app.py || exit /b 1
set "ISCC="
for /f "delims=" %%i in ('where ISCC.exe 2^>nul') do if not defined ISCC set "ISCC=%%i"
if not defined ISCC if exist "%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe" set "ISCC=%LOCALAPPDATA%\Programs\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\Inno Setup 6\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\Inno Setup 6\ISCC.exe" set "ISCC=%ProgramFiles%\Inno Setup 6\ISCC.exe"
if not defined ISCC (echo Sin Inno Setup 6: solo se genera dist\SideB.exe& exit /b 0)
if "%~1"=="" ("%ISCC%" /Q installer\SideB.iss) else ("%ISCC%" /Q "/DAppVersion=%~1" installer\SideB.iss)
