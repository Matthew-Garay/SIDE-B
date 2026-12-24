"""Empaqueta la skin de Rainmeter como .rmskin (doble clic → el instalador de Rainmeter la instala y la carga).
Un .rmskin es un ZIP con RMSKIN.ini en la raíz y la skin en Skins\\, más un pie de 16 bytes: el tamaño del ZIP
(int64 LE), un byte de opciones a 0 y "RMSKIN\\0" (igual que auto-rmskin-package de Rainmeter).
Uso: python tools/rmskin.py [1.4.3]  →  dist/SideB-Rainmeter-<versión>.rmskin"""
import io
import os
import struct
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIN = os.path.join(ROOT, "rainmeter", "SideB")


def build(ver):
    ini = ("[rmskin]\r\nName=SIDE B\r\nAuthor=Matthew Garay\r\nVersion=" + ver + "\r\nLoadType=Skin\r\n"
           "Load=SideB\\SideB.ini\r\nMinimumRainmeter=4.4.0.3397\r\nMinimumWindows=10.0\r\n")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("RMSKIN.ini", ini)
        for base, _, files in os.walk(SKIN):
            for name in files:
                if name.lower() in ("readme.md",) or base.split(os.sep)[-1] == "DownloadFile":
                    continue  # nada que no sea la skin (ni portadas descargadas)
                full = os.path.join(base, name)
                z.write(full, "Skins/SideB/" + os.path.relpath(full, SKIN).replace(os.sep, "/"))
    data = buf.getvalue()
    return data + struct.pack("<Q", len(data)) + b"\x00RMSKIN\x00"


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from version_file import default_version
    ver = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] else default_version()
    out = os.path.join(ROOT, "dist", f"SideB-Rainmeter-{ver}.rmskin")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "wb") as f:
        f.write(build(ver))
    print(out)
