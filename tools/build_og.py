"""1200x630 social preview: final logo, tagline, offer, three tees."""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
P = lambda *a: os.path.join(ROOT, *a)

W, H = 1200, 630
og = Image.new("RGB", (W, H), "#0b0b0c")
# warm glow
glow = Image.new("L", (W, H), 0)
ImageDraw.Draw(glow).ellipse((620, 80, 1260, 700), fill=120)
glow = glow.filter(ImageFilter.GaussianBlur(120))
og.paste(Image.new("RGB", (W, H), "#f26b1d"), (0, 0), glow)

logo = Image.open(P("brand", "png", "logo-white.png")).convert("RGBA")
logo = logo.crop(logo.getchannel("A").getbbox())
lw = 470
logo = logo.resize((lw, int(lw * logo.height / logo.width)), Image.LANCZOS)
og.paste(logo, (70, 92), logo)

script = ImageFont.truetype(P("fonts-src", "KaushanScript-Regular.ttf"), 46)
d = ImageDraw.Draw(og)
y = 92 + logo.height + 30
d.text((72, y), "Stay Grounded.", font=script, fill="#ffffff")
d.text((72 + d.textlength("Stay Grounded. ", font=script), y), "Think Beyond.", font=script, fill="#f26b1d")

from fontTools.ttLib import TTFont  # noqa: F401  (fonts already subset; use Manrope TTF for labels)
label = ImageFont.truetype(P("fonts-src", "Manrope[wght].ttf"), 30)
try:
    label.set_variation_by_axes([800])
except Exception:
    pass
d.rounded_rectangle((70, y + 84, 470, y + 140), radius=28, fill="#f26b1d")
d.text((92, y + 95), "Christmas offer  ₹799", font=label, fill="#170a03")

tees = ["men-wanderer-navy", "men-grind-black", "women-essential-off-white"]
x0, ys = 600, [70, 250, 430]
for i, n in enumerate(tees):
    im = Image.open(P("site", "public", "img", "products", n + ".webp")).convert("RGB")
    tw = 540
    im = im.resize((tw, int(tw * im.height / im.width)), Image.LANCZOS)
    im = im.crop((0, 0, tw, 170))
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), radius=18, fill=255)
    og.paste(im, (x0 + (i % 2) * 30, ys[i] - 30 + i * 10), mask)

og.save(P("site", "public", "img", "og.jpg"), quality=88)
print("og.jpg written")
