; Instalador de SIDE B (Inno Setup 6). Compilar: ISCC installer\SideB.iss  →  dist\SideB-Setup-<versión>.exe
; Se instala solo para el usuario actual (sin permisos de administrador), en %LOCALAPPDATA%\Programs\SIDE B.
; la versión: el CI la pasa con /DAppVersion=<etiqueta>
#ifndef AppVersion
  #define AppVersion "1.3.0"
#endif

[Setup]
AppId={{6B1E5C2A-7A43-4F2E-9C1B-1ADB0B0C0D1E}
AppName=SIDE B
AppVersion={#AppVersion}
AppVerName=SIDE B {#AppVersion}
AppPublisher=Matthew Garay
AppCopyright=© 2026 Matthew Garay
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

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
; restos de Lado B (versiones 1.0 a 1.2): programa, accesos directos e inicio con Windows los cambia la propia app
Type: filesandordirs; Name: "{autopf}\Lado B"
Type: files; Name: "{autoprograms}\Lado B.lnk"
Type: filesandordirs; Name: "{autoprograms}\Lado B"
Type: files; Name: "{autodesktop}\Lado B.lnk"

[Files]
Source: "..\dist\SideB.exe"; DestDir: "{app}"; Flags: ignoreversion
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
// Lado B abierto bloquearía el borrado de su carpeta: se cierra antes de instalar
function PrepareToInstall(var NeedsRestart: Boolean): String;
var Code: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /T /IM LadoB.exe', '', SW_HIDE, ewWaitUntilTerminated, Code);
  Result := '';
end;
