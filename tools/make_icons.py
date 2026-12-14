#!/usr/bin/env python3
"""Generates the PWA icons (run from the repo root: python3 tools/make_icons.py)."""
from PIL import Image, ImageDraw, ImageFilter
import math, os

def gradient(size):
    img = Image.new("RGB", (size, size))
    px = img.load()
    c1, c2 = (124, 92, 255), (34, 211, 238)  # violet -> cyan
    for y in range(size):
        for x in range(size):
            t = (x + y) / (2 * (size - 1))
            px[x, y] = tuple(int(c1[i] + (c2[i] - c1[i]) * t) for i in range(3))
    return img

def sparkle(draw, cx, cy, r, fill):
    pts = []
    for i in range(8):
        ang = math.pi / 4 * i - math.pi / 2
        rad = r if i % 2 == 0 else r * 0.28
        pts.append((cx + rad * math.cos(ang), cy + rad * math.sin(ang)))
    draw.polygon(pts, fill=fill)

def make(size, maskable=False):
    S = size * 4  # supersample
    base = gradient(S)
    d = ImageDraw.Draw(base)
    scale = 0.30 if maskable else 0.38  # keep glyph inside the maskable safe zone
    sparkle(d, S * 0.5, S * 0.5, S * scale, (255, 255, 255))
    sparkle(d, S * 0.74, S * 0.27, S * scale * 0.34, (255, 255, 255))
    if not maskable:
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
        out = Image.new("RGBA", (S, S), (0, 0, 0, 0)); out.paste(base, (0, 0), mask)
    else:
        out = base.convert("RGBA")
    return out.resize((size, size), Image.LANCZOS)

def badge(size=96):
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    sparkle(ImageDraw.Draw(img), S / 2, S / 2, S * 0.46, (255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)

os.makedirs("icons", exist_ok=True)
make(192).save("icons/icon-192.png"); make(512).save("icons/icon-512.png")
make(512, True).save("icons/maskable-512.png"); make(180).save("icons/apple-touch-icon.png")
make(48).save("icons/favicon-48.png"); badge().save("icons/badge-96.png")
print("icons written")
