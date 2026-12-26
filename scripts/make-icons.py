"""Makes every app icon size from assets/icon-source.jpg (a square picture).
Run from the project folder: python3 scripts/make-icons.py   (needs: pip install pillow)
To change the icon, replace assets/icon-source.jpg and run this again."""
from PIL import Image

src = Image.open("assets/icon-source.jpg").convert("RGB")
# Trim a thin border: the exported picture has a faint coloured line along two edges.
trim = round(src.width * 0.004)
src = src.crop((trim, trim, src.width - trim, src.height - trim))
s = min(src.size)
src = src.crop((0, 0, s, s))

def sized(size):
    return src.resize((size, size), Image.LANCZOS)

def maskable(size):
    # Android may crop icons to a circle, so the picture is shrunk into the middle 80%
    # over a smooth background made from the colours in its four corners.
    corners = [src.getpixel(p) for p in [(5, 5), (s - 6, 5), (5, s - 6), (s - 6, s - 6)]]
    bg = Image.new("RGB", (2, 2))
    bg.putdata(corners)
    bg = bg.resize((size, size), Image.BILINEAR)
    inner = round(size * 0.8)
    bg.paste(src.resize((inner, inner), Image.LANCZOS), ((size - inner) // 2, (size - inner) // 2))
    return bg

out = "public/icons/"
sized(180).save(out + "apple-touch-icon.png")  # iPhone home screen (iOS rounds the corners itself)
sized(192).save(out + "icon-192.png")
sized(512).save(out + "icon-512.png")
maskable(512).save(out + "icon-maskable-512.png")
sized(64).save(out + "favicon.png")  # browser tab
print("Icons written to", out)
