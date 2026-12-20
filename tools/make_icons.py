#!/usr/bin/env python3
"""Generate the app's PNG icons with the Python standard library only.

iOS ignores SVG home screen icons, so we draw a water drop on a blue
square and write plain PNG files. Run from anywhere:
    python3 tools/make_icons.py
"""
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "icons")

TOP = (56, 189, 248)      # sky blue
BOTTOM = (29, 78, 216)    # deep blue
DROP = (255, 255, 255)


def drop_inside(x, y):
    """True if (x, y) in unit space (0..1) is inside the drop shape."""
    cx, cy, r = 0.5, 0.60, 0.22          # round bottom of the drop
    if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
        return True
    # Pointed top: a triangle whose sides touch the circle.
    tip_y = 0.17
    if tip_y <= y <= cy:
        t = (y - tip_y) / (cy - tip_y)
        half = r * t ** 0.9            # gentle curve toward the tip
        return abs(x - cx) <= half
    return False


def render(size):
    ss = 3  # supersampling for smooth edges
    rows = []
    for py in range(size):
        row = bytearray([0])  # PNG filter byte
        for px in range(size):
            hit = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) / size
                    y = (py + (sy + 0.5) / ss) / size
                    hit += drop_inside(x, y)
            a = hit / (ss * ss)
            t = py / max(1, size - 1)
            bg = [round(TOP[i] + (BOTTOM[i] - TOP[i]) * t) for i in range(3)]
            px_rgb = [round(bg[i] + (DROP[i] - bg[i]) * a) for i in range(3)]
            row.extend(px_rgb)
        rows.append(bytes(row))
    return b"".join(rows)


def write_png(path, size):
    raw = render(size)

    def chunk(tag, data):
        c = tag + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)  # 8-bit RGB
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)
    print("wrote", os.path.relpath(path), size)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for name, size in [("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)]:
        write_png(os.path.join(OUT, name), size)
