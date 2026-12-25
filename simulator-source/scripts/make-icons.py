#!/usr/bin/env python3
"""Draw the app icon and write build/icon.png, build/icon.ico (Windows), build/icon.icns (macOS) and
app/icon.png (window icon). Needs rsvg-convert and Pillow.

The icon is a three-level switch-node waveform (the bridge midpoint swinging +Vin/2, 0, -Vin/2) over the
output voltage's start-up response with its overshoot."""
import io
import pathlib
import struct
import subprocess

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
BUILD.mkdir(exist_ok=True)


def svg(margin, detail=True):
    """margin: transparent border in px on a 1024 canvas (macOS icons keep about 100 px)."""
    s = (1024 - 2 * margin) / 960
    grid = "".join(
        f'<path d="M{x} 96V928" stroke="#ffffff" stroke-opacity=".09" stroke-width="5"/>' for x in (192, 352, 512, 672, 832)
    ) + "".join(
        f'<path d="M96 {y}H928" stroke="#ffffff" stroke-opacity=".09" stroke-width="5"/>' for y in (220, 380, 540, 700, 860)
    ) if detail else ""
    w = 56 if detail else 84
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c5578"/><stop offset="1" stop-color="#0a2133"/></linearGradient></defs>
<g transform="translate({margin} {margin}) scale({s}) translate(-32 -32)">
<rect x="32" y="32" width="960" height="960" rx="210" fill="url(#bg)"/>
{grid}
<path d="M150 380H232V200H362V380H442V560H572V380H652V200H782V380H874" fill="none" stroke="#ffffff" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M150 852C252 852 300 592 402 592C484 592 502 694 582 694C652 694 700 658 874 662" fill="none" stroke="#ff9a2e" stroke-width="{w}" stroke-linecap="round"/>
</g></svg>"""


def render(svg_text, size):
    out = subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), "-f", "png"],
                         input=svg_text.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(out)).convert("RGBA")


def png_bytes(img):
    b = io.BytesIO()
    img.save(b, "PNG")
    return b.getvalue()


full, simple, mac = svg(24), svg(16, detail=False), svg(100)
(BUILD / "icon.svg").write_text(full)

big = render(full, 1024)
big.save(BUILD / "icon.png")
big.resize((512, 512), Image.LANCZOS).save(ROOT / "app" / "icon.png")

# Windows .ico: PNG-compressed entries; the small sizes use the simpler, thicker drawing.
sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
entries = [png_bytes(render(simple if n <= 32 else full, n)) for n in sizes]
head = struct.pack("<HHH", 0, 1, len(sizes))
offset = 6 + 16 * len(sizes)
dirs = b""
for n, data in zip(sizes, entries):
    dirs += struct.pack("<BBBBHHII", n % 256, n % 256, 0, 0, 1, 32, len(data), offset)
    offset += len(data)
(BUILD / "icon.ico").write_bytes(head + dirs + b"".join(entries))

# macOS .icns with PNG entries
icns_types = [("icp4", 16), ("icp5", 32), ("icp6", 64), ("ic07", 128), ("ic08", 256), ("ic09", 512),
              ("ic10", 1024), ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512)]
body = b""
cache = {}
for t, n in icns_types:
    if n not in cache:
        cache[n] = png_bytes(render(mac, n))
    body += t.encode() + struct.pack(">I", 8 + len(cache[n])) + cache[n]
(BUILD / "icon.icns").write_bytes(b"icns" + struct.pack(">I", 8 + len(body)) + body)

for f in ("icon.png", "icon.ico", "icon.icns"):
    print(f, (BUILD / f).stat().st_size, "bytes")
