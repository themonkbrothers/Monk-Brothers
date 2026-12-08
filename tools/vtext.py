"""Text-as-vector helpers shared by the brand and sheet builders (fontTools, no font needed to display)."""
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen


def instance(path, **axes):
    return instantiateVariableFont(TTFont(path), axes, inplace=False)


def _scale(font, cap_px):
    return cap_px / (font["OS/2"].sCapHeight or font["head"].unitsPerEm * 0.7)


def text_path(font, text, cap_px, x0, baseline, tracking=0.0, target_width=None):
    """Return (svg_path_d, ink_width) for text set at cap height cap_px, ink starting at x0.

    If target_width is given the tracking is solved so the run is exactly that wide (ink to ink)."""
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    s = _scale(font, cap_px)
    names = [cmap[ord(c)] for c in text]

    def ink_width(track):
        x, first_l, last_r = 0.0, None, None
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
        gs[n].draw(TransformPen(pen, (s, 0, 0, -s, x, baseline)))
        x += gs[n].width * s + tracking
    return pen.getCommands(), w


def ink_v(font, text, cap_px, baseline):
    """Top and bottom of the inked glyphs in SVG coordinates."""
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    s = _scale(font, cap_px)
    lo, hi = 1e9, -1e9
    for ch in text:
        bp = BoundsPen(gs)
        gs[cmap[ord(ch)]].draw(bp)
        if bp.bounds:
            lo, hi = min(lo, bp.bounds[1]), max(hi, bp.bounds[3])
    return baseline - hi * s, baseline - lo * s


def fit_text(font, text, box):
    """Vector text whose ink fills box = (x0, y0, x1, y1) exactly (height by scale, width by tracking)."""
    x0, y0, x1, y1 = box
    top, bot = ink_v(font, text, 100, 0)          # ink extent at cap 100, baseline 0
    cap = 100 * (y1 - y0) / (bot - top)
    baseline = y1 - bot * cap / 100
    d, _ = text_path(font, text, cap, x0, baseline, target_width=x1 - x0)
    return d
