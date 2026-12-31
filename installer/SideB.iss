; Instalador de SIDE B (Inno Setup 6). Compilar: ISCC installer\SideB.iss  →  dist\SideB-Setup-<versión>.exe
; Se instala solo para el usuario actual (sin permisos de administrador), en %LOCALAPPDATA%\Programs\SIDE B.
; la versión: el CI la pasa con /DAppVersion=<etiqueta>
#ifndef AppVersion
  #define AppVersion "1.4.7"
#endif

[Setup]
AppId={{6B1E5C2A-7A43-4F2E-9C1B-1ADB0B0C0D1E}
AppName=SIDE B
AppVersion={#AppVersion}
AppVerName=SIDE B {#AppVersion}
AppPublisher=Matthew Garay
AppCopyright=© 2026 Matthew Garay
AppPublisherURL=https://github.com/Matthew-Garay
AppSupportURL=https://github.com/Matthew-Garay/SIDE-B/issues
AppUpdatesURL=https://github.com/Matthew-Garay/SIDE-B/releases
AppComments=Creado por Matthew Garay. Software libre (MIT).
VersionInfoDescription=Instalador de SIDE B, creado por Matthew Garay
; la licencia MIT con el copyright de Matthew Garay, como página del asistente
LicenseFile=..\LICENSE
DefaultDirName={autopf}\SIDE B
DefaultGroupName=SIDE B
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=SideB-Setup-{#AppVersion}
SetupIconFile=..\sideb.ico
UninstallDisplayIcon={app}\SideB.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=yes
; mismo AppId que Lado B: Windows lo trata como una actualización (una sola entrada en «Aplicaciones»).
; Pero se instala en la carpeta nueva, y la de Lado B se borra abajo.
UsePreviousAppDir=no
UsePreviousGroup=no
ShowLanguageDialog=auto

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "pt"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "it"; MessagesFile: "compiler:Languages\Italian.isl"

; créditos visibles al instalar: bienvenida y final, en los seis idiomas
[Messages]
es.WelcomeLabel2=Esto instalará [name/ver] en tu equipo.%n%nCreado por Matthew Garay. Software libre con licencia MIT.%nhttps://github.com/Matthew-Garay/SIDE-B
en.WelcomeLabel2=This will install [name/ver] on your computer.%n%nMade by Matthew Garay. Free software under the MIT license.%nhttps://github.com/Matthew-Garay/SIDE-B
pt.WelcomeLabel2=Isto vai instalar [name/ver] no seu computador.%n%nCriado por Matthew Garay. Software livre com licença MIT.%nhttps://github.com/Matthew-Garay/SIDE-B
fr.WelcomeLabel2=Ceci va installer [name/ver] sur votre ordinateur.%n%nCréé par Matthew Garay. Logiciel libre sous licence MIT.%nhttps://github.com/Matthew-Garay/SIDE-B
de.WelcomeLabel2=Hiermit wird [name/ver] auf deinem Computer installiert.%n%nErstellt von Matthew Garay. Freie Software unter der MIT-Lizenz.%nhttps://github.com/Matthew-Garay/SIDE-B
it.WelcomeLabel2=Verrà installato [name/ver] sul tuo computer.%n%nCreato da Matthew Garay. Software libero con licenza MIT.%nhttps://github.com/Matthew-Garay/SIDE-B
es.FinishedLabel=[name] ya está instalado. Ábrelo desde el menú Inicio.%n%nSIDE B, creado por Matthew Garay. Gracias por usarlo.
en.FinishedLabel=[name] is installed. Open it from the Start menu.%n%nSIDE B, made by Matthew Garay. Thanks for using it.
pt.FinishedLabel=[name] está instalado. Abra-o pelo menu Iniciar.%n%nSIDE B, criado por Matthew Garay. Obrigado por usar.
fr.FinishedLabel=[name] est installé. Ouvrez-le depuis le menu Démarrer.%n%nSIDE B, créé par Matthew Garay. Merci de l’utiliser.
de.FinishedLabel=[name] ist installiert. Öffne es über das Startmenü.%n%nSIDE B, erstellt von Matthew Garay. Danke fürs Benutzen.
it.FinishedLabel=[name] è installato. Aprilo dal menu Start.%n%nSIDE B, creato da Matthew Garay. Grazie per usarlo.

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; restos de Lado B (versiones 1.0 a 1.2): programa, accesos directos e inicio con Windows los cambia la propia app
Type: filesandordirs; Name: "{autopf}\Lado B"
Type: files; Name: "{autoprograms}\Lado B.lnk"
Type: filesandordirs; Name: "{autoprograms}\Lado B"
Type: files; Name: "{autodesktop}\Lado B.lnk"

[Files]
; SIDE B en carpeta (SideB.exe + _internal): arranca sin descomprimir en %TEMP% y Restart Manager puede cerrarlo
Source: "..\dist\carpeta\SideB\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\LICENSE"; DestDir: "{app}"; DestName: "LICENSE.txt"
Source: "..\THIRD_PARTY_NOTICES.md"; DestDir: "{app}"
Source: "..\licenses\*"; DestDir: "{app}\licenses"

[Icons]
Name: "{group}\SIDE B"; Filename: "{app}\SideB.exe"
Name: "{group}\{cm:UninstallProgram,SIDE B}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\SIDE B"; Filename: "{app}\SideB.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\SideB.exe"; Description: "{cm:LaunchProgram,SIDE B}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "{sys}\taskkill.exe"; Parameters: "/F /T /IM SideB.exe"; Flags: runhidden; RunOnceId: "CerrarSideB"

[Registry]
; quita el inicio con Windows al desinstalar (lo crea la app si se activa en Ajustes)
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "SideB"; Flags: uninsdeletevalue
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: none; ValueName: "LadoB"; Flags: uninsdeletevalue

[Code]
// Antes de copiar: Lado B abierto bloquearía el borrado de su carpeta, y SIDE B abierto, la sustitución de SideB.exe.
// A SIDE B primero se le pide cerrar (WM_CLOSE: guarda y sale limpio); a los 8 s (Python tarda ~4 s en salir del todo) se fuerza lo que quede, que es el
// lanzador de PyInstaller del .exe de un solo archivo: no responde a Restart Manager y daba el error 5 al actualizar.
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM LadoB.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  if Exec(ExpandConstant('{sys}\taskkill.exe'), '/IM SideB.exe', '', SW_HIDE, ewWaitUntilTerminated, Code) and (Code = 0) then
  begin
    Sleep(8000);
    Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM SideB.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  end;
  Result := '';
end;
