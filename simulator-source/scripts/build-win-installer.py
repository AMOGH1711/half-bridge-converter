#!/usr/bin/env python3
"""Build the Windows installer with NSIS from the unpacked app that electron-builder made (dist/win-unpacked).

On Windows itself, `npm run dist:win` builds an installer with electron-builder directly. This script is for
building on Linux or macOS, where electron-builder's own installer step needs Wine: the uninstaller here is
written by NSIS on the user's PC instead. Uses the makensis that electron-builder downloads.

Run from the project folder after `npx electron-builder --win dir --x64`:  python3 scripts/build-win-installer.py
"""
import json
import os
import pathlib
import platform
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "dist" / "win-unpacked"
CACHE = pathlib.Path(os.environ.get("ELECTRON_BUILDER_CACHE", pathlib.Path.home() / ".cache" / "electron-builder"))


def find(pattern):
    hits = sorted(h for h in CACHE.glob(pattern) if h.is_dir())
    if not hits:
        sys.exit(f"build-win-installer.py: {pattern} not found under {CACHE}; run electron-builder for Windows once first")
    return hits[-1]


def main():
    version = json.loads((ROOT / "package.json").read_text())["version"]
    if not (SRC / "Half-Bridge Simulator.exe").exists():
        sys.exit("build-win-installer.py: dist/win-unpacked is missing; run: npx electron-builder --win dir --x64")
    nsis = find("nsis-3*/nsis-3*")
    plugins = find("nsis-resources-*/nsis-resources-*") / "plugins" / "x86-unicode"
    makensis = nsis / ("mac" if platform.system() == "Darwin" else "linux") / "makensis"
    if platform.system() == "Windows":
        makensis = nsis / "makensis.exe"

    # uninstall list: only what the installer put there
    lines = []
    for p in sorted(SRC.iterdir()):
        lines.append(f'  RMDir /r "$INSTDIR\\{p.name}"' if p.is_dir() else f'  Delete "$INSTDIR\\{p.name}"')
    (ROOT / "build" / "installer-files.nsh").write_text("\n".join(lines) + "\n", encoding="utf-8")

    out = ROOT / "dist" / f"Half-Bridge Simulator Setup {version}.exe"
    env = dict(os.environ, NSISDIR=str(nsis))
    cmd = [str(makensis), "-V2", "-INPUTCHARSET", "UTF8",
           f"-DSRCDIR={SRC}", f"-DOUTFILE={out}", f"-DICON={ROOT / 'build' / 'icon.ico'}",
           f"-DVERSION={version}", f"-DPLUGINS={plugins}", str(ROOT / "build" / "installer.nsi")]
    subprocess.run(cmd, check=True, env=env, cwd=ROOT / "build")
    print(f"{out.name}: {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
