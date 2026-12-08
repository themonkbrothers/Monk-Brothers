"""Build the final MONK BROTHERS logo as pure vector paths (no font needed to display it).

Outputs
  brand/logo-*.svg            primary lockup: mountain + THE + MONK + BROTHERS
  brand/mark-*.svg            mountain + THE only (favicon, sleeve tag)
  site/src/logo-paths.json    path data the website composes into inline SVG / 3D textures
  site/public/fonts/*.woff2   subset web fonts
"""
import json
import os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools import subset

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FONTS = os.path.join(ROOT, "fonts-src")
BRAND = os.path.join(ROOT, "brand")
SITE = os.path.join(ROOT, "site")
os.makedirs(BRAND, exist_ok=True)
os.makedirs(os.path.join(SITE, "public", "fonts"), exist_ok=True)
os.makedirs(os.path.join(SITE, "src"), exist_ok=True)

ITALIC = os.path.join(FONTS, "Saira-Italic[wdth,wght].ttf")


def instance(path, **axes):
    f = TTFont(path)
    return instantiateVariableFont(f, axes, inplace=False)


def text_path(font, text, cap_px, x0, baseline, tracking=0.0, target_width=None):
    """Return (svg_path_d, width_px) for text set at cap height cap_px.

    tracking is extra space between letters in px. If target_width is given the
    tracking is solved so the run is exactly that wide (ink to ink)."""
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    cap = font["OS/2"].sCapHeight or font["head"].unitsPerEm * 0.7
    s = cap_px / cap
    names = [cmap[ord(c)] for c in text]

    def ink_width(track):
        x = 0.0
        first_l, last_r = None, None
        for i, n in enumerate(names):
            bp = BoundsPen(gs)
            gs[n].draw(bp)
            if bp.bounds:
                l, _, r, _ = bp.bounds
                if first_l is None:
                    first_l = x + l * s
                last_r = x + r * s
            x += gs[n].width * s + (track if i < len(names) - 1 else 0)
        return (last_r - first_l), first_l

    if target_width is not None:
        w0, _ = ink_width(0.0)
        tracking = (target_width - w0) / max(1, len(names) - 1)
    w, first_l = ink_width(tracking)

    pen = SVGPathPen(gs, ntos=lambda v: ("%.2f" % v).rstrip("0").rstrip("."))
    x = x0 - first_l
    for n in names:
        tp = TransformPen(pen, (s, 0, 0, -s, x, baseline))
        gs[n].draw(tp)
        x += gs[n].width * s + tracking
    return pen.getCommands(), w


heavy = instance(ITALIC, wdth=125, wght=820)
medium = instance(ITALIC, wdth=125, wght=600)
bold = instance(ITALIC, wdth=125, wght=760)

# ---- geometry (viewBox 0 0 1000 600) ---------------------------------------
W = 1000
LEFT, RIGHT = 70, 930            # MONK spans this
monk_d, monk_w = text_path(heavy, "MONK", 150, LEFT, 470, tracking=10, target_width=RIGHT - LEFT)
bro_d, bro_w = text_path(medium, "BROTHERS", 44, LEFT + 8, 548, target_width=RIGHT - LEFT - 16)

# Mountain: one thick outline with three peaks, the middle one tallest.
# Drawn as a filled polygon (outer edge + offset inner edge) so it prints as a solid shape.
peaks = [(215, 300), (352, 168), (414, 226), (500, 38), (594, 214), (650, 160), (785, 300)]
# Snow cap on the middle peak: solid down to a jagged snow line.
apex, lv, rv = peaks[3], peaks[2], peaks[4]


def edge_x(a, b, y):
    return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1])


yl, yr = 150, 144
snow_pts = [apex, (edge_x(apex, rv, yr), yr), (540, 134), (523, 152), (505, 128), (487, 150), (470, 136),
            (edge_x(apex, lv, yl), yl)]
snow = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in snow_pts) + " Z"
# THE sits in the belly of the middle peak, under the snow line.
THE_CAP, THE_W, THE_CX = 34, 112, 504


def ink_v(font, text, cap_px, baseline):
    """Top and bottom of the inked glyphs in SVG coordinates."""
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    s = cap_px / (font["OS/2"].sCapHeight or font["head"].unitsPerEm * 0.7)
    lo, hi = 1e9, -1e9
    for ch in text:
        bp = BoundsPen(gs)
        gs[cmap[ord(ch)]].draw(bp)
        if bp.bounds:
            lo, hi = min(lo, bp.bounds[1]), max(hi, bp.bounds[3])
    return baseline - hi * s, baseline - lo * s


monk_top, monk_bot = ink_v(heavy, "MONK", 150, 470)
bro_top, _ = ink_v(medium, "BROTHERS", 44, 548)
GAP = bro_top - monk_bot                      # MONK -> BROTHERS spacing
_, the_bot0 = ink_v(bold, "THE", THE_CAP, 0)  # ink below baseline (0 for caps)
THE_BASE = monk_top - GAP - the_bot0          # same spacing THE -> MONK
print(f"gap MONK->BROTHERS {GAP:.1f}  THE baseline {THE_BASE:.1f}")
the_d, the_w = text_path(bold, "THE", THE_CAP, 0, 0, target_width=THE_W)
the_d, _ = text_path(bold, "THE", THE_CAP, THE_CX - the_w / 2, THE_BASE, target_width=THE_W)

stroke = 22
mountain_line = "M" + " L".join(f"{x} {y}" for x, y in peaks)


def outline_polyline(pts, half, base_y):
    """Filled outline of a thick polyline: mitred joins, ends cut flat on base_y."""
    import math

    def norm(a, b):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dx, dy)
        return (-dy / L, dx / L)

    def isect(p1, d1, p2, d2):
        den = d1[0] * d2[1] - d1[1] * d2[0]
        t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den
        return (p1[0] + d1[0] * t, p1[1] + d1[1] * t)

    segs = list(zip(pts[:-1], pts[1:]))
    sides = []
    for sgn in (1, -1):
        out = []
        lines = []
        for a, b in segs:
            n = norm(a, b)
            off = (a[0] + n[0] * half * sgn, a[1] + n[1] * half * sgn)
            lines.append((off, (b[0] - a[0], b[1] - a[1])))
        out.append(isect(lines[0][0], lines[0][1], (0, base_y), (1, 0)))
        for (p1, d1), (p2, d2) in zip(lines[:-1], lines[1:]):
            out.append(isect(p1, d1, p2, d2))
        out.append(isect(lines[-1][0], lines[-1][1], (0, base_y), (1, 0)))
        sides.append(out)
    poly = sides[0] + sides[1][::-1]
    return "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in poly) + " Z"


mountain_fill = outline_polyline(peaks, stroke / 2, 300)

data = {
    "viewBox": [0, 0, W, 580],
    "mountain": mountain_fill,
    "mountainLine": mountain_line,
    "snow": snow,
    "the": the_d,
    "monk": monk_d,
    "brothers": bro_d,
    "markViewBox": [195, 20, 610, 300],
}
with open(os.path.join(SITE, "src", "logo-paths.json"), "w") as fh:
    json.dump(data, fh)


def logo_svg(color, the_color=None, mark_only=False, bg=None):
    the_color = the_color or color
    vb = data["markViewBox"] if mark_only else data["viewBox"]
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, vb))}">',
        f"<title>The Monk Brothers</title>",
    ]
    if bg:
        parts.append(f'<rect x="{vb[0]}" y="{vb[1]}" width="{vb[2]}" height="{vb[3]}" fill="{bg}"/>')
    parts += [
        f'<path d="{mountain_fill}" fill="{color}"/>',
        f'<path d="{snow}" fill="{color}"/>',
        f'<path d="{the_d}" fill="{the_color}"/>',
    ]
    if not mark_only:
        parts += [f'<path d="{monk_d}" fill="{color}"/>', f'<path d="{bro_d}" fill="{color}"/>']
    parts.append("</svg>")
    return "\n".join(parts)


variants = {
    "logo-white.svg": logo_svg("#ffffff"),
    "logo-black.svg": logo_svg("#111111"),
    "logo-orange-the.svg": logo_svg("#ffffff", the_color="#f26b1d"),
    "logo-on-black.svg": logo_svg("#ffffff", bg="#0b0b0c"),
    "logo-on-sand.svg": logo_svg("#111111", bg="#ebe3d3"),
    "mark-white.svg": logo_svg("#ffffff", mark_only=True),
    "mark-black.svg": logo_svg("#111111", mark_only=True),
    "mark-orange.svg": logo_svg("#f26b1d", mark_only=True),
}
for name, svg in variants.items():
    with open(os.path.join(BRAND, name), "w", encoding="utf-8") as fh:
        fh.write(svg)
with open(os.path.join(SITE, "public", "favicon.svg"), "w", encoding="utf-8") as fh:
    fh.write(logo_svg("#f26b1d", mark_only=True))

# ---- web fonts --------------------------------------------------------------
UNICODES = list(range(0x20, 0x7F)) + list(range(0xA0, 0x100)) + [
    0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20B9, 0x2192, 0x2190, 0x00D7, 0x2715,
]
for src, out in [
    ("Saira[wdth,wght].ttf", "saira.woff2"),
    ("Saira-Italic[wdth,wght].ttf", "saira-italic.woff2"),
    ("Manrope[wght].ttf", "manrope.woff2"),
    ("KaushanScript-Regular.ttf", "kaushan.woff2"),
]:
    f = TTFont(os.path.join(FONTS, src))
    has_rupee = 0x20B9 in f.getBestCmap()
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=UNICODES)
    sub.subset(f)
    p = os.path.join(SITE, "public", "fonts", out)
    f.flavor = "woff2"
    f.save(p)
    print(f"{out}: {os.path.getsize(p)//1024} KB  rupee={has_rupee}")

print("MONK width", round(monk_w), "BROTHERS width", round(bro_w), "THE width", round(the_w))
