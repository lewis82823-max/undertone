"""Draws the Undertone app icon (1024x1024, opaque) into App/Assets.xcassets.

A speech bubble wrapped in onion-like layers (Tor) with a keyhole (encryption),
in the app's colours. Rerun to regenerate: python3 scripts/make-icon.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

S = 4096  # draw large, then downscale for smooth edges
BG, BG2 = (11, 13, 16), (26, 32, 40)
ACCENT = (255, 214, 10)

img = Image.new("RGB", (S, S), BG)

# Soft radial glow behind the mark.
glow = Image.new("L", (S, S), 0)
ImageDraw.Draw(glow).ellipse((S * 0.12, S * 0.10, S * 0.88, S * 0.86), fill=255)
glow = glow.filter(ImageFilter.GaussianBlur(S * 0.12))
img = Image.composite(Image.new("RGB", (S, S), BG2), img, glow)

from PIL import ImageChops

def shape_mask(inset):
    """Filled speech bubble (rounded body + tail at the bottom left) as one shape."""
    m = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(m)
    x0, y0, x1, y1 = S * 0.17 + inset, S * 0.19 + inset, S * 0.83 - inset, S * 0.69 - inset
    md.rounded_rectangle((x0, y0, x1, y1), radius=(S * 0.50 - 2 * inset) * 0.40, fill=255)
    # Tail: a triangle hanging from the body's lower left, shrinking with the layer.
    k = inset / S
    md.polygon([(S * (0.26 + k * 0.9), y1 - S * 0.06), (S * (0.43 - k * 0.2), y1 - S * 0.02),
                (S * (0.20 + k * 1.6), S * (0.84 - k * 1.9))], fill=255)
    return m

def mix(a, b, t):
    return tuple(round(a[i] * (1 - t) + b[i] * t) for i in range(3))

# Three layers, outer ones fading into the background: onion routing.
w = S * 0.024
for inset, t in [(0, 0.72), (S * 0.048, 0.42), (S * 0.096, 0.0)]:
    ring = ImageChops.subtract(shape_mask(inset), shape_mask(inset + w))
    img.paste(Image.new("RGB", (S, S), mix(ACCENT, BG2, t)), mask=ring)

d = ImageDraw.Draw(img)

# Keyhole in the centre of the innermost bubble.
cx, cy = S * 0.50, S * 0.42
r = S * 0.055
d.ellipse((cx - r, cy - r * 1.35, cx + r, cy + r * 0.65), fill=ACCENT)
d.polygon([(cx - r * 0.55, cy), (cx + r * 0.55, cy), (cx + r * 0.85, cy + r * 2.0), (cx - r * 0.85, cy + r * 2.0)], fill=ACCENT)

out = Path(__file__).resolve().parent.parent / "App/Assets.xcassets/AppIcon.appiconset"
out.mkdir(parents=True, exist_ok=True)
img.resize((1024, 1024), Image.LANCZOS).save(out / "AppIcon.png", optimize=True)
(out / "Contents.json").write_text("""{
  "images" : [
    { "filename" : "AppIcon.png", "idiom" : "universal", "platform" : "ios", "size" : "1024x1024" }
  ],
  "info" : { "author" : "xcode", "version" : 1 }
}
""")
(out.parent / "Contents.json").write_text('{\n  "info" : { "author" : "xcode", "version" : 1 }\n}\n')
print(out / "AppIcon.png")
