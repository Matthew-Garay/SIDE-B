"""Escribe build/version.txt para PyInstaller (--version-file): nombre, versión, autor y copyright en las
propiedades de SideB.exe (clic derecho › Propiedades › Detalles). Uso: python tools/version_file.py [1.4.0]"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def version_text(ver):
    parts = [int(x) for x in re.findall(r"\d+", ver)][:4]
    if not parts:
        raise ValueError(f"versión no válida: {ver!r}")
    t = tuple(parts + [0] * (4 - len(parts)))
    fields = {"CompanyName": "Matthew Garay", "FileDescription": "SIDE B",  # es el nombre que Windows muestra en el mezclador de volumen y en el Administrador de tareas
              "FileVersion": ver, "InternalName": "SideB", "LegalCopyright": "© 2026 Matthew Garay. Licencia MIT.",
              "OriginalFilename": "SideB.exe", "ProductName": "SIDE B", "ProductVersion": ver}
    strings = ",\n".join(f"          StringStruct({k!r}, {v!r})" for k, v in fields.items())
    return f"""VSVersionInfo(
  ffi=FixedFileInfo(filevers={t}, prodvers={t}, mask=0x3f, flags=0x0, OS=0x40004, fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([StringTable('040a04b0', [
{strings}])]),
    VarFileInfo([VarStruct('Translation', [0x040a, 1200])])
  ]
)
"""


def default_version():  # la del instalador, si no se pasa ninguna
    with open(os.path.join(ROOT, "installer", "SideB.iss"), encoding="utf-8-sig") as f:
        return re.search(r'#define AppVersion "([^"]+)"', f.read()).group(1)


if __name__ == "__main__":
    ver = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else default_version()
    out = os.path.join(ROOT, "build", "version.txt")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(version_text(ver))
    print(out)
