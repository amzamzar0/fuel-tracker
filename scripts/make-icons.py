"""Generates the app icons in public/icons. Run: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw

def icon(size, pad_ratio=0.0):
    s = 1024
    img = Image.new("RGB", (s, s))
    d = ImageDraw.Draw(img)
    # Vertical blue gradient background (iOS adds its own rounded corners).
    for y in range(s):
        t = y / s
        d.line([(0, y), (s, y)], fill=(int(10 + 20 * t), int(132 - 40 * t), int(255 - 30 * t)))
    # White fuel drop, scaled down for the maskable safe zone when pad_ratio > 0.
    k = 1 - pad_ratio
    cx, cy, r = s / 2, s * 0.5 + 90 * k, 250 * k
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill="white")
    tip = cy - r * 2.05
    d.polygon([(cx, tip), (cx - r * 0.93, cy - r * 0.37), (cx + r * 0.93, cy - r * 0.37)], fill="white")
    # Small blue highlight inside the drop
    d.arc([cx - r * 0.62, cy - r * 0.62, cx + r * 0.62, cy + r * 0.62], 100, 170, fill=(10, 122, 245), width=int(44 * k))
    return img.resize((size, size), Image.LANCZOS)

out = "public/icons/"
icon(180).save(out + "apple-touch-icon.png")
icon(192).save(out + "icon-192.png")
icon(512).save(out + "icon-512.png")
icon(512, pad_ratio=0.2).save(out + "icon-maskable-512.png")
