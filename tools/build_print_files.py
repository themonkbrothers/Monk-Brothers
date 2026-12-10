"""Print-ready artwork for the printing team.

The original designs exist only inside the AI mockup sheet (each back print ~95 px wide there),
so every print is redrawn as vector artwork:
  * logo, mountain mark, MONK / BROTHERS wordmark, sun, underline bar: exact brand vectors
  * Wanderer scene, Grind dumbbell + slash, Roadster tyre tracks: traced from the 4x mockup
    (black tee: best contrast), split into inks (white / grey / orange), smoothed into curves
  * Essential contour lines: drawn from a height field (clean, even lines)
Each design gets one set of shapes; the inks change per tee colour (light inks on black, olive
and navy; dark inks on off-white; orange stays).

    python build_print_files.py            (MB_PRINT_OUT=<dir> to write elsewhere)

Writes, under Downloads/Monk Brothers Print Files:
  00 All Designs - Overview.pdf/.png
  01 The Essential/ ... 04 The Roadster/   each: <Design> - All Colours.pdf/.png, and one folder
      per colour with every placement as PNG (300 DPI, transparent), SVG and PDF (vector), plus
      a placement preview
  05 Logos/        brand logo + mark, vector and PNG
  PRINT SPEC.pdf   sizes, placements, ink colours, notes
"""
import base64
import html
import json
import os
import shutil
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from printlib import (LOGO, MARK, ROOT, WORD, aspect, back_crop, clean, hires, inks, path_bbox, path_d, ramp,
                      vec_group)

OUT = os.environ.get("MB_PRINT_OUT") or os.path.join(os.path.expanduser("~"), "Downloads", "Monk Brothers Print Files")
TMP = os.path.join(ROOT, "tools", ".tmp", "print")
NODE_PATH = os.environ.get("NODE_PATH") or os.path.join(os.environ.get("APPDATA", ""), "nvm", "v22.21.1", "node_modules")
DPI = 300
ORANGE = "#F26B1D"
INKS = {
    "dark": dict(MAIN="#FFFFFF", GREY="#9C9C9C", LINE="#C4C4C4", ORANGE=ORANGE),
    "light": dict(MAIN="#1C1B1A", GREY="#6E6A64", LINE="#3B3936", ORANGE=ORANGE),
}
COLOURS = [  # (key, label, tee preview colour, ink set)
    ("black", "Black", "#1b1b1b", "dark"),
    ("off-white", "Off-White", "#efe7da", "light"),
    ("olive", "Olive", "#4b4a2b", "dark"),
    ("navy", "Navy", "#1d2a45", "dark"),
]
DESIGNS = [  # (key, folder title, tagline)
    ("essential", "The Essential", "Minimal. Versatile. Timeless."),
    ("wanderer", "The Wanderer", "For the ones who ride, explore and never settle."),
    ("grind", "The Grind", "Discipline in motion."),
    ("roadster", "The Roadster", "Built for the road. Worn everywhere."),
]
# Sizes from the brand (2026-12-09): the printer's machine takes up to 22 in, and the backs should cover
# the back fully. Backs are 22 in tall (the most a size M tee takes), with the width the artwork needs.
MAX_W, MAX_H = 22.0, 22.0          # full-back print box, inches
CHEST_W, GRIND_FRONT_W = 3.0, 6.0  # front logo widths, inches
MARK_W = 5.0                       # Essential upper-back mark
TOPO_W, TOPO_H = 22.0, 16.0        # Essential lower-back contour lines (full back width)


# ---- art: each returns dict(w, h, body) in print px; body uses @MAIN@ @GREY@ @LINE@ @ORANGE@ ----------

def comp_bbox(mask, min_area=60):
    n, lab, st, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    keep = [s for s in st[1:] if s[4] >= min_area]
    x0 = min(s[0] for s in keep)
    y0 = min(s[1] for s in keep)
    x1 = max(s[0] + s[2] for s in keep)
    y1 = max(s[1] + s[3] for s in keep)
    return x0, y0, x1, y1


def zone(a, z):
    out = np.zeros_like(a)
    x0, y0, x1, y1 = (max(0, int(t)) for t in z)
    out[y0:y1, x0:x1] = a[y0:y1, x0:x1]
    return out


TRACED = {
    # crop-px boxes on the black-tee back (552 px wide): composition box, ink zones, vector items
    "wanderer": dict(box=(66, 152, 438, 706), white=(60, 225, 446, 612), grey=None, orange=(195, 148, 410, 332),
                     sun=True, mark=None, word=(150, 600, 400, 680), bar=(200, 676, 340, 708)),
    "grind": dict(box=(90, 170, 432, 628), white=(85, 302, 440, 500), grey=(85, 302, 440, 500),
                  orange=(95, 424, 412, 564), sun=False, mark=(105, 168, 422, 300), word=(150, 540, 410, 630), bar=None,
                  mark_scale=0.88, mark_lift=9),
    "roadster": dict(box=(94, 164, 448, 712), white=(94, 266, 448, 627), grey=(94, 266, 448, 627),
                     orange=(188, 372, 448, 627), sun=False, mark=(155, 162, 412, 268), word=(150, 622, 412, 712),
                     bar=None),
}


def traced_art(key):
    cfg = TRACED[key]
    rgb = back_crop(key, "black")
    m = inks(rgb)
    L = m["L"]
    white_s = ramp(L, 95, 150) * m["neutral"] * (1 - m["orange"])
    grey_s = ramp(L, 52, 88) * m["neutral"] * (1 - m["orange"])
    bx0, by0, bx1, by1 = cfg["box"]
    S = min(MAX_W * DPI / (bx1 - bx0), MAX_H * DPI / (by1 - by0))
    W, H = int(round((bx1 - bx0) * S)), int(round((by1 - by0) * S))
    U = S
    sub = lambda a: a[by0:by1, bx0:bx1]
    zb = lambda z: (z[0] - bx0, z[1] - by0, z[2] - bx0, z[3] - by0)
    speck = (U * 1.4) ** 2
    layers = []

    def hr_mask(soft, z, thr=0.5, blur=0.55):
        hm = hires(zone(sub(soft), zb(z)), U, blur)[:H, :W]
        return clean(hm > thr, speck)

    whi = hr_mask(white_s, cfg["white"])
    if cfg["grey"]:
        gry = hr_mask(grey_s, cfg["grey"], blur=0.5)
        # visible grey only, minus slivers thinner than ~1.3 mm (AI edge shading: unprintable in register),
        # then tucked 2-3 px under the white it touches so the inks meet without a gap
        vis = (gry.astype(bool) & ~whi.astype(bool)).astype(np.uint8)
        vis = cv2.morphologyEx(vis, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
        trap = cv2.dilate(vis, np.ones((7, 7), np.uint8)).astype(bool) & whi.astype(bool)
        gry = clean((vis.astype(bool) | trap).astype(np.uint8), speck)
        layers.append(("GREY", path_d(gry, min_area=speck)))
    layers.append(("MAIN", path_d(whi, min_area=speck)))
    org = hr_mask(m["orange"], cfg["orange"])
    if cfg["sun"]:
        # a true circle, fitted to the sun's free edge, cut where the mountains overlap it
        o = (zone(m["orange"], cfg["orange"]) > 0.5).astype(np.uint8)
        o = clean(o, 30)
        cs, _ = cv2.findContours(o, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        c = max(cs, key=cv2.contourArea)[:, 0, :].astype(np.float64)
        wm = cv2.dilate((white_s > 0.35).astype(np.uint8), np.ones((9, 9), np.uint8))
        free = c[wm[c[:, 1].astype(int), c[:, 0].astype(int)] == 0]
        A = np.c_[2 * free[:, 0], 2 * free[:, 1], np.ones(len(free))]
        bvec = (free ** 2).sum(1)
        cx, cy, k = np.linalg.lstsq(A, bvec, rcond=None)[0]
        r = np.sqrt(k + cx * cx + cy * cy)
        disk = np.zeros((H, W), np.uint8)
        cv2.circle(disk, (int(round((cx - bx0) * S * 16)), int(round((cy - by0) * S * 16))), int(round(r * S * 16)),
                   1, -1, cv2.LINE_AA, 4)
        org = disk & cv2.dilate(org, np.ones((5, 5), np.uint8))
        org = clean(org, speck)
    layers.append(("ORANGE", path_d(org, min_area=speck)))

    vec = []
    if cfg["mark"]:
        # the brand mark, fitted inside the mockup mark's box (centred, bottom-aligned)
        x0, y0, x1, y1 = comp_bbox(zone(white_s, cfg["mark"]) > 0.5)
        w = min(x1 - x0, (y1 - y0) * aspect(MARK)) * cfg.get("mark_scale", 0.96)
        bot = y1 - cfg.get("mark_lift", 0)
        g, _ = vec_group(MARK, ((x0 + x1) / 2 - w / 2 - bx0) * S, (bot - w / aspect(MARK) - by0) * S, w * S, "@MAIN@")
        vec.append(g)
    if cfg["word"]:
        wz = zone(white_s, cfg["word"]) > 0.5
        n, lab, st, _ = cv2.connectedComponentsWithStats(wz.astype(np.uint8), 8)
        big = [s for s in st[1:] if s[3] > 0.6 * max(t[3] for t in st[1:])]       # the MONK letters
        x0, y0 = min(s[0] for s in big), min(s[1] for s in big)
        x1 = max(s[0] + s[2] for s in big)
        g, _ = vec_group(WORD, (x0 - bx0) * S, (y0 - by0) * S, (x1 - x0) * S, "@MAIN@")
        vec.append(g)
    if cfg["bar"]:
        x0, y0, x1, y1 = comp_bbox(zone(m["orange"], cfg["bar"]) > 0.5, 20)
        h = (y1 - y0) * S
        vec.append(f'<rect x="{(x0 - bx0) * S:.1f}" y="{(y0 - by0) * S:.1f}" width="{(x1 - x0) * S:.1f}" '
                   f'height="{h:.1f}" rx="{h / 2:.1f}" fill="@ORANGE@"/>')
    body = "".join(f'<path id="ink-{k.lower()}" fill="@{k}@" fill-rule="evenodd" d="{d}"/>' for k, d in layers if d)
    body += "".join(vec)
    return dict(w=W, h=H, body=body)


def topo_art():
    """Contour lines across the lower back: a sloping field with two hills and a soft swell; lines at
    even heights, two of them orange."""
    W, H = int(TOPO_W * DPI), int(TOPO_H * DPI)
    q = 2  # field computed at half resolution
    gw, gh = W // q + 1, H // q + 1
    u = np.linspace(0, 1, gw)[None, :]
    v = np.linspace(0, 1, gh)[:, None]
    asp = TOPO_W / TOPO_H
    # hills in height units (x scaled by the aspect): a big one left of centre, a small one right
    hill = lambda x0, y0, sx, sy, a: a * np.exp(-(((u - x0) * asp / sx) ** 2 + ((v - y0) / sy) ** 2))
    # height grows downward and to the right, so a hill lifts the lines over it (as on the mockup)
    G, T = 3.3, 0.42
    h = (G * v - T * u + hill(0.40, 0.36, 0.28, 0.80, 0.95) + hill(0.83, 0.10, 0.20, 0.26, 0.55)
         + 0.05 * np.sin(2 * np.pi * (u * 1.1 + v * 0.3)) + 0.035 * np.sin(2 * np.pi * (u * 2.3 - v * 0.8) + 1.3))
    # evenly spaced lines; the top ones run off over the hilltops
    levels = G * (0.12 + 0.066 * np.arange(13))
    hi_orange = {5, 9}
    grey_paths, orange_paths = [], []
    for i, lv in enumerate(levels):
        mask = (h > lv).astype(np.uint8)
        if mask.sum() == 0 or mask.all():
            continue
        cs, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        for c in cs:
            p = c[:, 0, :].astype(np.float64)
            if len(p) < 30:
                continue
            inside = (p[:, 0] > 1) & (p[:, 0] < gw - 2) & (p[:, 1] > 1) & (p[:, 1] < gh - 2)
            # split the closed boundary into the runs that are inside the canvas
            idx = np.flatnonzero(inside)
            if len(idx) < 20:
                continue
            runs, start = [], idx[0]
            for a, b in zip(idx[:-1], idx[1:]):
                if b != a + 1:
                    runs.append((start, a))
                    start = b
            runs.append((start, idx[-1]))
            if len(runs) > 1 and runs[0][0] == 0 and runs[-1][1] == len(p) - 1:   # wraps around
                runs[0] = (runs[-1][0], runs[0][1] + len(p))
                runs.pop()
            for a, b in runs:
                seg = p[np.arange(a, b + 1) % len(p)]
                if len(seg) < 25:
                    continue
                closed = len(seg) >= len(p) - 2
                k = 9
                if closed:
                    seg = np.concatenate([seg[-k:], seg, seg[:k]])
                pad = np.pad(seg, ((k, k), (0, 0)), mode="edge")
                ker = np.exp(-0.5 * (np.arange(-k, k + 1) / 3.5) ** 2)
                ker /= ker.sum()
                sm = np.stack([np.convolve(pad[:, j], ker, "same")[k:-k] for j in (0, 1)], 1)
                if closed:
                    sm = sm[k:-k]
                sm = cv2.approxPolyDP((sm * q * 16).astype(np.int32).reshape(-1, 1, 2), 8, closed)[:, 0, :] / 16.0
                d = "M" + " ".join(f"{x:.1f},{y:.1f}" for x, y in sm) + ("Z" if closed else "")
                (orange_paths if i in hi_orange else grey_paths).append(d)
    sw_g, sw_o = 0.075 * DPI * TOPO_W / 16, 0.12 * DPI * TOPO_W / 16   # line weight scales with the block
    body = (f'<path id="ink-line" fill="none" stroke="@LINE@" stroke-width="{sw_g:.1f}" stroke-linecap="round" '
            f'stroke-linejoin="round" d="{"".join(grey_paths)}"/>'
            f'<path id="ink-orange" fill="none" stroke="@ORANGE@" stroke-width="{sw_o:.1f}" stroke-linecap="round" '
            f'stroke-linejoin="round" d="{"".join(orange_paths)}"/>')
    return dict(w=W, h=H, body=body)


def logo_art(width_in, parts=LOGO):
    W = int(round(width_in * DPI))
    H = int(round(W / aspect(parts)))
    g, _ = vec_group(parts, 0, 0, W, "@MAIN@")
    return dict(w=W, h=H, body=g)


# ---- placements per design --------------------------------------------------------------------------
# Garment geometry for the previews, in inches: x from the centre line, y down from the high point of
# the shoulder (HPS). Oversized size M: 22 in chest (flat), 29 in body length.
LEN = 29.0
FRONT_DROP, BACK_DROP = 3.6, 1.0   # neckline depth at centre front / centre back

POS = {  # anchor -> (side, position text, (w, h) -> top-left x, y on the garment)
    "chest": ("FRONT", "Wearer's left chest. Logo centre 4 in (10 cm) from the centre front; top edge 7 in "
                       "(18 cm) below the high point of the shoulder (HPS).", lambda w, h: (4.0 - w / 2, 7.0)),
    "front": ("FRONT", "Centred on the front. Top edge 6.5 in (16.5 cm) below HPS, about 3 in (7.5 cm) under the "
                       "neckline.", lambda w, h: (-w / 2, 6.5)),
    "back": ("BACK", "Centred on the back. Top edge 3.5 in (9 cm) below HPS, about 2.5 in (6 cm) under the "
                     "collar seam.", lambda w, h: (-w / 2, 3.5)),
    "mark": ("BACK", "Centred on the back. Top edge 4 in (10 cm) below HPS.", lambda w, h: (-w / 2, 4.0)),
    "low": ("BACK", "Centred on the back, running the full width of the back (side seam to side seam on size M). "
                    "Bottom edge 2 in (5 cm) above the hem.",
            lambda w, h: (-w / 2, LEN - 2.0 - h)),
}


def placements():
    chest = logo_art(CHEST_W)
    P = {"essential": [("Left chest logo", chest, "chest"), ("Upper back mark", logo_art(MARK_W, MARK), "mark"),
                       ("Lower back contour lines", topo_art(), "low")]}
    for key in ("wanderer", "grind", "roadster"):
        front = (("Centre chest logo", logo_art(GRIND_FRONT_W), "front") if key == "grind"
                 else ("Left chest logo", chest, "chest"))
        P[key] = [front, ("Full back print", traced_art(key), "back")]
    out = {}
    for key, items in P.items():
        out[key] = []
        for name, art, anchor in items:
            side, text, at = POS[anchor]
            x, y = at(art["w"] / DPI, art["h"] / DPI)
            out[key].append(dict(name=name, art=art, anchor=anchor, side=side, text=text, x=x, y=y))
    return out


# ---- inks -------------------------------------------------------------------------------------------

INK_NAMES = {"dark": dict(MAIN="White", GREY="Grey", LINE="Light grey", ORANGE="Orange"),
             "light": dict(MAIN="Black", GREY="Warm grey", LINE="Charcoal", ORANGE="Orange")}
PANTONE = {"#FFFFFF": "Opaque white ink", "#9C9C9C": "≈ Pantone Cool Gray 7 C", "#C4C4C4": "≈ Pantone Cool Gray 3 C",
           "#F26B1D": "≈ Pantone 1585 C", "#1C1B1A": "≈ Pantone Neutral Black C", "#6E6A64": "≈ Pantone Warm Gray 11 C",
           "#3B3936": "≈ Pantone Black 7 C"}


def ink_keys(art):
    return [k for k in ("MAIN", "GREY", "LINE", "ORANGE") if f"@{k}@" in art["body"]]


def paint(body, inkset):
    for k, v in INKS[inkset].items():
        body = body.replace(f"@{k}@", v)
    return body


def svg_doc(art, inkset, title):
    w_in, h_in = art["w"] / DPI, art["h"] / DPI
    return (f'<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{w_in:.3f}in" height="{h_in:.3f}in" '
            f'viewBox="0 0 {art["w"]} {art["h"]}"><title>{title}</title>{paint(art["body"], inkset)}</svg>\n')


def art_pdf_html(svg, art):
    w, h = art["w"] / DPI, art["h"] / DPI
    body = svg.split("?>", 1)[1]
    return (f'<!doctype html><html><head><meta charset="utf-8"><style>@page{{size:{w:.4f}in {h:.4f}in;margin:0}}'
            f'html,body{{margin:0;background:transparent;width:{w:.4f}in;height:{h:.4f}in;overflow:hidden}}'
            f'svg{{display:block;width:{w:.4f}in;height:{h:.4f}in}}</style></head><body>{body}</body></html>')


# ---- tee sketch with the prints at true scale ----------------------------------------------------------

_uid = [0]
VIEW = "-19.4 -1.7 38.8 32.4"        # room for the guide labels
VIEW_TIGHT = "-18.2 -.4 36.4 29.8"


def shade(hex_, f):
    r, g, b = (int(hex_[i:i + 2], 16) for i in (1, 3, 5))
    cs = [c + (255 - c) * (f - 1) if f >= 1 else c * f for c in (r, g, b)]
    return "#%02x%02x%02x" % tuple(int(round(min(255, max(0, c)))) for c in cs)


def neckline(nd):
    return f"M-4,0 C-3.75,{nd * .45:.2f} -2.4,{nd} 0,{nd} C2.4,{nd} 3.75,{nd * .45:.2f} 4,0"


def tee_outline(back):
    nd = BACK_DROP if back else FRONT_DROP
    r = [(12.4, 1.7), (17.9, 8.2), (12.4, 12.8), (11.0, 12.2)]  # shoulder, cuff out, cuff in, underarm
    d = f"M0,{nd} C2.4,{nd} 3.75,{nd * .45:.2f} 4,0 " + " ".join(f"L{x},{y}" for x, y in r)
    d += f" L11,{LEN - .5} Q11,{LEN} 10.5,{LEN} L-10.5,{LEN} Q-11,{LEN} -11,{LEN - .5} "
    d += " ".join(f"L{-x},{y}" for x, y in reversed(r))
    return d + f" L-4,0 C-3.75,{nd * .45:.2f} -2.4,{nd} 0,{nd}Z"


def tee_svg(tee_hex, inkset, side, items, guides=False):
    _uid[0] += 1
    cid = f"tee{_uid[0]}"
    back, dark = side == "BACK", inkset == "dark"
    nd = BACK_DROP if back else FRONT_DROP
    outline = tee_outline(back)
    seam = "rgba(255,255,255,.13)" if dark else "rgba(0,0,0,.15)"
    s = [f'<svg class="tee" viewBox="{VIEW if guides else VIEW_TIGHT}" xmlns="http://www.w3.org/2000/svg">',
         f'<defs><clipPath id="{cid}"><path d="{outline}"/></clipPath></defs>',
         f'<path d="{outline}" fill="{tee_hex}" stroke="{"#000" if dark else "#8d877c"}" '
         f'stroke-opacity="{.55 if dark else .8}" stroke-width=".07" stroke-linejoin="round"/>']
    if not back:  # inside of the back neck, seen through the front neckline
        s.append(f'<path d="M-4,0 C-3.75,.45 -2.4,{BACK_DROP} 0,{BACK_DROP} C2.4,{BACK_DROP} 3.75,.45 4,0 '
                 f'C3.75,{FRONT_DROP * .45:.2f} 2.4,{FRONT_DROP} 0,{FRONT_DROP} '
                 f'C-2.4,{FRONT_DROP} -3.75,{FRONT_DROP * .45:.2f} -4,0Z" fill="{shade(tee_hex, .72 if dark else .86)}"/>')
    s.append(f'<g clip-path="url(#{cid})" fill="none">'
             f'<path d="{neckline(nd)}" stroke="{shade(tee_hex, 1.08 if dark else .95)}" stroke-width="1.5"/>'
             f'<g stroke="{seam}" stroke-width=".06">'
             f'<path d="M12.4,1.7 Q11.5,7 11,12.2 M-12.4,1.7 Q-11.5,7 -11,12.2"/>'
             f'<path d="M17.26,7.43 L11.76,12.03 M-17.26,7.43 L-11.76,12.03"/>'
             f'<path d="M-11,{LEN - 1} L11,{LEN - 1}"/>'
             f'<path d="{neckline(nd)}" transform="translate(0 .75)"/></g></g>')
    for it in items:
        a = it["art"]
        s.append(f'<svg x="{it["x"]:.3f}" y="{it["y"]:.3f}" width="{a["w"] / DPI:.3f}" height="{a["h"] / DPI:.3f}" '
                 f'viewBox="0 0 {a["w"]} {a["h"]}">{paint(a["body"], inkset)}</svg>')
    if guides:
        s.append(guide_marks(items))
    s.append("</svg>")
    return "".join(s)


def guide_marks(items):
    G = "#1683ff"

    def txt(x, y, t, anchor="middle"):
        fs = .72
        w = .56 * fs * len(t) + .55
        x0 = x - w / 2 if anchor == "middle" else x - .15
        return (f'<rect x="{x0:.2f}" y="{y - fs * .9:.2f}" width="{w:.2f}" height="{fs * 1.25:.2f}" rx=".22" '
                f'fill="#fff" fill-opacity=".94" stroke="none"/>'
                f'<text x="{x0 + w / 2:.2f}" y="{y:.2f}" text-anchor="middle" font-size="{fs}" '
                f'font-family="Manrope, Arial" font-weight="800" fill="{G}" stroke="none">{t}</text>')

    def vdim(x, y0, y1, label):
        out = (f'<path d="M{x:.2f},{y0:.2f} V{y1:.2f} M{x - .3:.2f},{y0:.2f} h.6 M{x - .3:.2f},{y1:.2f} h.6"/>')
        return out, txt(x + .35, (y0 + y1) / 2 + .25, label, "start")

    g, t = [f'<g fill="none" stroke="{G}" stroke-width=".06">',
            f'<path d="M0,-1.2 V{LEN + .8}" stroke-dasharray=".5 .3" stroke-opacity=".5"/>',
            '<path d="M-6.5,0 H6.5" stroke-dasharray=".25 .2"/>'], [txt(6.8, .25, "HPS", "start")]
    for it in items:
        w, h = it["art"]["w"] / DPI, it["art"]["h"] / DPI
        x, y = it["x"], it["y"]
        g.append(f'<rect x="{x:.3f}" y="{y:.3f}" width="{w:.3f}" height="{h:.3f}" stroke-dasharray=".3 .2"/>')
        size = f'{w:.1f} × {h:.1f} in'
        xd = x + w + .7
        if it["anchor"] == "low":
            t.append(txt(x + w / 2, y - .45, size))
            p, l = vdim(xd, y + h, LEN, f"{LEN - y - h:g} in")
        else:
            t.append(txt(x + w / 2, y + h + 1.0, size))
            p, l = vdim(xd, 0, y, f"{y:g} in")
        g.append(p)
        t.append(l)
        if it["anchor"] == "chest":
            cx, yd = x + w / 2, y - .6
            g.append(f'<path d="M0,{yd:.2f} H{cx:.2f} M{cx:.2f},{yd - .3:.2f} v.6"/>')
            t.append(txt(cx / 2, yd - .3, f"{cx:g} in"))
    g.append("</g>")
    return "".join(g + t)


# ---- HTML pages (rendered by Chrome to PDF and PNG) -------------------------------------------------------

PAGE_W, PAGE_H = 1587, 1123   # A3 landscape at 96 px/in


def font_css():
    def face(fam, file, extra):
        b64 = base64.b64encode(open(os.path.join(ROOT, "site", "public", "fonts", file), "rb").read()).decode()
        return f"@font-face{{font-family:{fam};src:url(data:font/woff2;base64,{b64}) format('woff2');{extra}}}"
    return (face("Saira", "saira.woff2", "font-weight:100 900;font-stretch:50% 125%") +
            face("Manrope", "manrope.woff2", "font-weight:200 800"))


CSS = """
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:#efece6}
body{font-family:Manrope,Arial,sans-serif;color:#161514;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.page{padding:50px 64px 40px;position:relative;overflow:hidden;display:flex;flex-direction:column;break-after:page}
.page:last-child{break-after:auto}
.hd{display:flex;align-items:center;gap:30px;border-bottom:2px solid #161514;padding-bottom:20px;flex:none}
.hd .logo{height:70px;width:auto;flex:none}
.hd .t{border-left:1px solid #bdb6aa;padding-left:30px}
.hd h1{font-family:Saira;font-weight:800;font-stretch:76%;font-size:50px;line-height:.95;letter-spacing:.01em;text-transform:uppercase}
.hd p{font-size:17px;color:#5d5850;margin-top:6px}
.hd .meta{margin-left:auto;text-align:right;font-size:13px;color:#5d5850;line-height:1.5;text-transform:uppercase;letter-spacing:.12em}
.hd .meta b{color:#161514;font-size:22px;display:block;letter-spacing:0;text-transform:none}
.sw{display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:-2px;margin-right:7px;border:1px solid rgba(0,0,0,.28)}
.meta .sw{width:20px;height:20px;vertical-align:-3px}
.lab{font-family:Saira;font-weight:700;font-stretch:85%;letter-spacing:.16em;text-transform:uppercase;font-size:14px;color:#5d5850}
.mut{color:#8a847a}
table{border-collapse:collapse;width:100%;font-size:14px}
th{font-family:Saira;font-weight:700;font-stretch:85%;letter-spacing:.12em;text-transform:uppercase;font-size:12px;color:#5d5850;text-align:left;padding:7px 10px;border-bottom:1.5px solid #161514}
td{padding:8px 10px;border-bottom:1px solid #d4cfc5;vertical-align:top;line-height:1.45}
td b{font-weight:800}
.foot{margin-top:auto;padding-top:12px;font-size:12px;color:#8a847a;display:flex;justify-content:space-between;flex:none}
svg.tee{display:block;width:100%;height:auto}
.views{display:flex;gap:36px;margin:14px 0 6px;flex:none}
.views figure{flex:1;text-align:center}
.views svg.tee{height:var(--vh);width:auto;max-width:100%;margin:0 auto}
.views figcaption{margin-top:2px}
.fill{flex:1;display:flex;flex-direction:column;justify-content:center;min-height:0}
.files{margin-top:14px;background:#fff;border:1px solid #d9d3c8;border-radius:6px;padding:10px 16px;font-size:13px;line-height:1.5}
.files .lab{margin-bottom:4px}
.legend{display:flex;gap:40px;justify-content:center;font-size:14px;margin-top:22px}
.legend span.sw{margin-left:12px}
.grid4{display:grid;grid-template-columns:90px repeat(4,1fr);column-gap:18px;row-gap:4px;align-items:center;margin-top:16px}
.grid4 .rl{writing-mode:vertical-rl;transform:rotate(180deg);justify-self:center}
.grid4 .ch{text-align:center;padding-bottom:4px}
.ov{display:grid;grid-template-columns:140px repeat(4,1fr);column-gap:14px;row-gap:22px;align-items:center;margin-top:14px}
.ov .pair{display:flex;gap:4px}
.ov .pair svg{width:50%}
.ov .dn{font-family:Saira;font-weight:800;font-stretch:78%;font-size:24px;line-height:1;text-transform:uppercase}
.ov .dn small{display:block;font-family:Manrope;font-weight:500;font-size:12px;color:#8a847a;text-transform:none;margin-top:6px;line-height:1.35}
.ov .ch{text-align:center}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:44px;margin-top:22px}
h2{font-family:Saira;font-weight:800;font-stretch:80%;font-size:24px;text-transform:uppercase;letter-spacing:.02em;margin:0 0 10px}
h2 .n{color:#F26B1D;margin-right:8px}
.cols p,.cols li{font-size:15px;line-height:1.55;margin-bottom:8px}
.cols ul{padding-left:18px}
.box{background:#fff;border:1px solid #d9d3c8;border-radius:6px;padding:18px 22px;margin-bottom:22px}
.big{font-family:Saira;font-weight:800;font-stretch:72%;font-size:110px;line-height:.86;text-transform:uppercase;letter-spacing:.005em}
.big .o{color:#F26B1D}
"""


def logo_svg(fill="#161514", cls="logo", style=""):
    g, h = vec_group(LOGO, 0, 0, 1000, fill)
    return (f'<svg class="{cls}" style="{style}" viewBox="0 0 1000 {h:.1f}" '
            f'xmlns="http://www.w3.org/2000/svg">{g}</svg>')


def page_doc(pages, title):
    return (f'<!doctype html><html><head><meta charset="utf-8"><title>{html.escape(title)}</title><style>{font_css()}'
            f'{CSS}@page{{size:{PAGE_W}px {PAGE_H}px;margin:0}}.page{{width:{PAGE_W}px;height:{PAGE_H}px}}</style>'
            f'</head><body>{"".join(pages)}</body></html>')


def header(title, sub, meta):
    return (f'<div class="hd">{logo_svg()}<div class="t"><h1>{title}</h1><p>{sub}</p></div>'
            f'<div class="meta">{meta}</div></div>')


def foot(right=""):
    return (f'<div class="foot"><span>THE MONK BROTHERS · themonkbrothers.com · Print artwork, December 2026</span>'
            f'<span>{right}</span></div>')


def size_cell(it):
    w, h = it["art"]["w"] / DPI, it["art"]["h"] / DPI
    return f'<b>{w:.2f} × {h:.2f} in</b><br><span class="mut">{w * 2.54:.1f} × {h * 2.54:.1f} cm</span>'


def inks_cell(art, inkset):
    return "<br>".join(f'<span class="sw" style="background:{INKS[inkset][k]}"></span>{INK_NAMES[inkset][k]} '
                       f'<span class="mut">{INKS[inkset][k]}</span>' for k in ink_keys(art))


def side_items(items, side):
    return [it for it in items if it["side"] == side]


def short(title):
    return title.replace("The ", "")


def stem(d, colour, it):
    a = it["art"]
    return f'{short(d[1])} {colour[1]} - {it["side"]} {it["name"]} ({a["w"] / DPI:.1f} x {a["h"] / DPI:.1f} in)'


def placement_page(d, colour, P, both_inks=False, page_no=""):
    dkey, dtitle, tag = d
    ckey, clabel, tee, inkset = colour
    items = P[dkey]
    if both_inks:
        ink_head = "<th>Inks on Black / Olive / Navy</th><th>Inks on Off-White</th>"
        ink_row = lambda it: f'<td>{inks_cell(it["art"], "dark")}</td><td>{inks_cell(it["art"], "light")}</td>'
    else:
        ink_head = "<th>Inks</th>"
        ink_row = lambda it: f'<td>{inks_cell(it["art"], inkset)}</td>'
    rows = "".join(f'<tr><td><b>{it["side"]}</b><br>{it["name"]}</td><td>{size_cell(it)}</td><td>{it["text"]}</td>'
                   f'{ink_row(it)}</tr>' for it in items)
    meta = (f'Tee colour<b><span class="sw" style="background:{tee}"></span>{clabel}</b>' if not both_inks
            else 'Placement guide<b>All four colours</b>')
    vh = 540 if both_inks or len(items) < 3 else 455
    return (f'<div class="page">{header(dtitle, tag, meta)}<div class="views" style="--vh:{vh}px">'
            f'<figure>{tee_svg(tee, inkset, "FRONT", side_items(items, "FRONT"), True)}'
            f'<figcaption class="lab">Front</figcaption></figure>'
            f'<figure>{tee_svg(tee, inkset, "BACK", side_items(items, "BACK"), True)}'
            f'<figcaption class="lab">Back</figcaption></figure></div>'
            f'<table><tr><th style="width:200px">Placement</th><th style="width:170px">Print size</th>'
            f'<th>Position (size M; blue lines are guides, not print)</th>{ink_head}</tr>{rows}</table>'
            f'{files_box(d, colour, items) if not both_inks else ""}{foot(page_no)}</div>')


def files_box(d, colour, items):
    names = "".join(f'<div>{html.escape(stem(d, colour, it))} <span class="mut">.png · .svg · .pdf</span></div>'
                    for it in items)
    return (f'<div class="files"><div class="lab">Print files in this folder</div>{names}'
            f'<div class="mut">PNG: 300 DPI, transparent, real size (DTG / DTF). SVG / PDF: vector, one shape per ink '
            f'(screen print). Black, Olive and Navy use the same white-ink artwork.</div></div>')


def design_page(d, P):
    dkey, dtitle, tag = d
    items = P[dkey]
    cells = ['<div></div>'] + [f'<div class="ch lab"><span class="sw" style="background:{c[2]}"></span>{c[1]}</div>'
                               for c in COLOURS]
    for side in ("FRONT", "BACK"):
        cells.append(f'<div class="rl lab">{side}</div>')
        cells += [tee_svg(c[2], c[3], side, side_items(items, side)) for c in COLOURS]
    sizes = " &nbsp;·&nbsp; ".join(f'<b>{it["side"].title()} {it["name"].lower()}</b> '
                                   f'{it["art"]["w"] / DPI:.1f} × {it["art"]["h"] / DPI:.1f} in' for it in items)
    return (f'<div class="page">{header(dtitle, tag, "Colourways<b>Black · Off-White · Olive · Navy</b>")}'
            f'<div class="fill"><div class="grid4">{"".join(cells)}</div>'
            f'<p style="margin-top:16px;font-size:15px;text-align:center">{sizes}</p>{legend()}</div>{foot()}</div>')


def legend():
    part = lambda inkset: "".join(f'<span class="sw" style="background:{v}"></span>{INK_NAMES[inkset][k]}'
                                  for k, v in INKS[inkset].items())
    return (f'<div class="legend"><div><b>Inks on Black, Olive, Navy:</b>{part("dark")}</div>'
            f'<div><b>Inks on Off-White:</b>{part("light")}</div></div>')


def overview_page(P):
    cells = ['<div></div>'] + [f'<div class="ch lab"><span class="sw" style="background:{c[2]}"></span>{c[1]}</div>'
                               for c in COLOURS]
    for dkey, dtitle, tag in DESIGNS:
        items = P[dkey]
        cells.append(f'<div class="dn">{dtitle}<small>{tag}</small></div>')
        for c in COLOURS:
            cells.append(f'<div class="pair">{tee_svg(c[2], c[3], "FRONT", side_items(items, "FRONT"))}'
                         f'{tee_svg(c[2], c[3], "BACK", side_items(items, "BACK"))}</div>')
    return (f'<div class="page">{header("The Collection", "4 designs × 4 tee colours · front and back", "Overview<b>All designs</b>")}'
            f'<div class="fill"><div class="ov">{"".join(cells)}</div>{legend()}</div>{foot()}</div>')


def spec_pages(P):
    folders = [
        ("00 All Designs - Overview", "Every design on every tee colour, front and back (PDF + PNG)."),
        ("01 The Essential … 04 The Roadster", "One folder per design: an <b>All Colours</b> sheet, and a folder per "
                                               "tee colour (Black, Off-White, Olive, Navy) with every print file and a "
                                               "<b>placement preview</b>."),
        ("05 Logos", "Brand logo and mountain mark: SVG, PDF and 8000 px PNG."),
        ("06 Reference Mockups", "The men's and women's collection mockups the designs come from."),
        ("PRINT SPEC.pdf", "This document."),
    ]
    p1 = (f'<div class="page"><div style="display:flex;align-items:flex-end;justify-content:space-between;'
          f'border-bottom:2px solid #161514;padding-bottom:28px">'
          f'<div><div class="lab" style="margin-bottom:14px">Print specification · December 2026</div>'
          f'<div class="big">Print<br>Artwork <span class="o">Spec</span></div>'
          f'<p style="font-size:19px;color:#5d5850;margin-top:16px">4 designs · 4 tee colours · men\'s and women\'s '
          f'oversized tees</p></div>{logo_svg(cls="", style="width:360px;flex:none")}</div>'
          f'<div class="cols"><div>'
          f'<h2><span class="n">01</span>What is in this folder</h2><div class="box"><table>'
          + "".join(f'<tr><td style="width:250px"><b>{a}</b></td><td>{b}</td></tr>' for a, b in folders) +
          f'</table></div>'
          f'<h2><span class="n">02</span>Which file to use</h2><div class="box"><table>'
          f'<tr><td style="width:120px"><b>PNG</b></td><td>DTG, DTF and heat transfer. 300 DPI, transparent background, '
          f'already at the real print size: print at 100 %.</td></tr>'
          f'<tr><td><b>SVG / PDF</b></td><td>Screen printing, or any resizing. Vector artwork: every ink is a separate '
          f'shape, so separations are clean and it scales without losing quality. Page size = print size.</td></tr>'
          f'<tr><td><b>Placement preview</b></td><td>Where each print goes on the tee, with measurements.</td></tr>'
          f'</table></div></div><div>'
          f'<h2><span class="n">03</span>Before production</h2><div class="box"><ul>'
          f'<li>Print one sample (strike-off) of each design on each tee colour and match the inks to the hex values '
          f'on the next page. The Pantone numbers are close suggestions only.</li>'
          f'<li>The artwork was redrawn as clean vector from the collection mockups (folder 06). Where the mockup and '
          f'the files differ slightly, follow the files.</li>'
          f'<li>Files for Black, Olive and Navy tees use white ink, so they look empty on a white screen. Open the '
          f'placement preview to see them on the tee.</li>'
          f'<li>Back prints are sized to cover the back: 22 in (56 cm) tall, the maximum of a 22 in machine. Each '
          f'artwork keeps its own proportions, so its width is what the art needs; the Essential contour lines run '
          f'the full 22 in width. Do not stretch the files to a different shape.</li>'
          f'<li>Positions are for size M. For XS–S and the women\'s fit, scale the back prints to 90 % and keep the '
          f'same distance from the shoulder.</li></ul></div>'
          f'<h2><span class="n">04</span>Not printed</h2><div class="box"><ul>'
          f'<li>The small orange tab on the wearer’s right sleeve in the mockups is a woven label, sewn in. It is not a '
          f'print.</li>'
          f'<li>Blue lines and numbers in the previews are guides only.</li></ul></div>'
          f'</div></div>{foot("1")}</div>')
    rows = ""
    for dkey, dtitle, tag in DESIGNS:
        for i, it in enumerate(P[dkey]):
            rows += (f'<tr><td>{"<b>" + dtitle + "</b>" if i == 0 else ""}</td><td><b>{it["side"]}</b> · '
                     f'{it["name"]}</td><td>{size_cell(it)}</td><td>{it["text"]}</td></tr>')
    ink_rows = lambda inkset: "".join(
        f'<tr><td><span class="sw" style="background:{v};width:22px;height:22px"></span><b>{INK_NAMES[inkset][k]}</b>'
        f'</td><td>{v}</td><td>{PANTONE[v]}</td></tr>' for k, v in INKS[inkset].items())
    p2 = (f'<div class="page">{header("Sizes, placement &amp; inks", "All measurements for an oversized size M "
                                      "(22 in chest flat, 29 in body length)", "Page<b>2</b>")}'
          f'<table style="margin-top:16px"><tr><th style="width:170px">Design</th><th style="width:230px">Placement</th>'
          f'<th style="width:190px">Print size</th><th>Position</th></tr>{rows}</table>'
          f'<div class="cols" style="margin-top:20px;gap:36px"><div><h2>Inks on Black, Olive and Navy tees</h2>'
          f'<table>{ink_rows("dark")}</table><p class="mut" style="font-size:13px;margin-top:8px">Dark tees: print a '
          f'white underbase under grey and orange.</p></div>'
          f'<div><h2>Inks on the Off-White tee</h2><table>{ink_rows("light")}</table>'
          f'<p class="mut" style="font-size:13px;margin-top:8px">Orange is the same on every colour.</p></div></div>'
          f'{foot("2")}</div>')
    pages = [p1, p2]
    for i, d in enumerate(DESIGNS):
        pages.append(placement_page(d, COLOURS[0], P, both_inks=True, page_no=str(i + 3)))
    return pages


# ---- build ---------------------------------------------------------------------------------------------

def node(script, *args):
    env = dict(os.environ, NODE_PATH=NODE_PATH)
    r = subprocess.run(["node", os.path.join(ROOT, "tools", script), *args], env=env, capture_output=True,
                       text=True, encoding="utf-8")
    if r.returncode:
        raise RuntimeError((r.stderr or r.stdout)[-1500:])
    return r.stdout


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def main():
    if os.path.isdir(OUT) and os.path.exists(os.path.join(OUT, "PRINT SPEC.pdf")):
        shutil.rmtree(OUT)   # our own earlier output
    os.makedirs(OUT, exist_ok=True)
    shutil.rmtree(TMP, ignore_errors=True)
    os.makedirs(TMP)
    P = placements()
    jobs, copies, done = [], [], set()

    def page_jobs(pages, title, base, scale=None):
        hp = os.path.join(TMP, f"page{len(jobs):03d}.html")
        write(hp, page_doc(pages, title))
        jobs.append(dict(type="pdf", html=hp, out=base + ".pdf", single=len(pages) == 1))
        if scale:
            jobs.append(dict(type="shot", html=hp, out=base + ".png", w=PAGE_W, h=PAGE_H, scale=scale))

    for di, d in enumerate(DESIGNS):
        dkey, dtitle, tag = d
        ddir = os.path.join(OUT, f"{di + 1:02d} {dtitle}")
        for c in COLOURS:
            ckey, clabel, tee, inkset = c
            cdir = os.path.join(ddir, clabel)
            for pi, it in enumerate(P[dkey]):
                a = it["art"]
                name = stem(d, c, it)
                svg = svg_doc(a, inkset, html.escape(f'The Monk Brothers - {dtitle} - {it["side"]} {it["name"]}'))
                write(os.path.join(cdir, name + ".svg"), svg)
                k = f"{dkey}-{pi}-{inkset}"
                if k not in done:
                    done.add(k)
                    write(os.path.join(TMP, k + ".svg"), svg)
                    write(os.path.join(TMP, k + ".html"), art_pdf_html(svg, a))
                    jobs.append(dict(type="png", svg=os.path.join(TMP, k + ".svg"), out=os.path.join(TMP, k + ".png"),
                                     width=a["w"], dpi=DPI))
                    jobs.append(dict(type="pdf", html=os.path.join(TMP, k + ".html"), out=os.path.join(TMP, k + ".pdf"),
                                     single=True))
                copies += [(os.path.join(TMP, k + e), os.path.join(cdir, name + e)) for e in (".png", ".pdf")]
            page_jobs([placement_page(d, c, P)], f"{dtitle} - {clabel}",
                      os.path.join(cdir, f"{short(dtitle)} {clabel} - Placement preview"), 2.5)
        page_jobs([design_page(d, P)], f"{dtitle} - All Colours", os.path.join(ddir, f"{dtitle} - All Colours"), 3)
    page_jobs([overview_page(P)], "The Monk Brothers - All Designs", os.path.join(OUT, "00 All Designs - Overview"), 3)
    page_jobs(spec_pages(P), "The Monk Brothers - Print Spec", os.path.join(OUT, "PRINT SPEC"))

    jp = os.path.join(TMP, "jobs.json")
    json.dump(jobs, open(jp, "w"), indent=0)
    print(f"{len(jobs)} render jobs")
    print(node("print-export.cjs", jp).strip().splitlines()[-1])
    for src, dst in copies:
        shutil.copyfile(src, dst)

    brand = os.path.join(ROOT, "brand")
    for sub, ext in (("SVG", ".svg"), ("PDF", ".pdf"), ("PNG", ".png")):
        src = brand if sub == "SVG" else os.path.join(brand, sub.lower())
        dst = os.path.join(OUT, "05 Logos", sub)
        os.makedirs(dst, exist_ok=True)
        for f in sorted(os.listdir(src)):
            if f.endswith(ext):
                shutil.copyfile(os.path.join(src, f), os.path.join(dst, f))
    ref = os.path.join(OUT, "06 Reference Mockups")
    os.makedirs(ref, exist_ok=True)
    for f in ("monk-brothers-mens-collection-final.jpg", "monk-brothers-womens-collection-final.jpg"):
        shutil.copyfile(os.path.join(brand, "final", f), os.path.join(ref, f))
    n = sum(len(fs) for _, _, fs in os.walk(OUT))
    print(f"wrote {n} files to {OUT}")


if __name__ == "__main__":
    main()
