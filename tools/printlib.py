"""Helpers for the print-ready artwork (build_print_files.py): ink separation from the mockup
sheet, raster-to-vector tracing (OpenCV contours, smoothed by upsampling), brand vectors."""
import json
import os
import re

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
K = 4
XS = [147, 423, 698, 975, 1252]          # men's sheet cell columns (source px)
YS = [160, 394, 629, 863, 1099]          # rows
DESIGNS = ["essential", "wanderer", "grind", "roadster"]
COLORS = ["black", "off-white", "olive", "navy"]
LP = json.load(open(os.path.join(ROOT, "site", "src", "logo-paths.json")))

_sheet = None


def sheet():
    global _sheet
    if _sheet is None:
        _sheet = np.asarray(Image.open(os.path.join(ROOT, "source", "hd", "mens-collection-4x.png")).convert("RGB"))
    return _sheet


def back_crop(design, color="black"):
    """The back tee of one cell (4x sheet pixels)."""
    r, c = DESIGNS.index(design), COLORS.index(color)
    x0, x1, y0, y1 = XS[c] * K, XS[c + 1] * K, YS[r] * K, YS[r + 1] * K
    return np.ascontiguousarray(sheet()[y0:int(y0 + 0.86 * (y1 - y0)), int(x0 + 0.5 * (x1 - x0)):x1])


def front_crop(design, color="black"):
    r, c = DESIGNS.index(design), COLORS.index(color)
    x0, x1, y0, y1 = XS[c] * K, XS[c + 1] * K, YS[r] * K, YS[r + 1] * K
    return np.ascontiguousarray(sheet()[y0:int(y0 + 0.86 * (y1 - y0)), x0:int(x0 + 0.55 * (x1 - x0))])


def ramp(x, a, b):
    return np.clip((x - a) / (b - a), 0, 1)


def inks(rgb):
    """Soft ink maps on a dark tee: orange, light (white) and mid (grey) tones."""
    f = rgb.astype(np.float32)
    L = f[..., 0] * 0.299 + f[..., 1] * 0.587 + f[..., 2] * 0.114
    sat = f.max(2) - f.min(2)
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    H, S, V = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    hue = 1 - ramp(np.abs(H - 13), 7, 12)                   # OpenCV hue: orange ~13
    orange = hue * ramp(S, 90, 150) * ramp(V, 90, 150)
    neutral = 1 - ramp(sat, 45, 85)
    return dict(L=L, orange=orange, neutral=neutral)


def hires(p, U, blur=0.55):
    """Soft map -> smooth hi-res map (cubic upsampling + blur, so edges come out as curves)."""
    hr = cv2.resize(p.astype(np.float32), None, fx=U, fy=U, interpolation=cv2.INTER_CUBIC)
    if blur:
        hr = cv2.GaussianBlur(hr, (0, 0), U * blur)
    return hr


def clean(mask, min_area):
    """Drop specks smaller than min_area (px) and fill holes smaller than it."""
    m = mask.astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m, 8)
    keep = np.zeros(n, bool)
    keep[1:] = st[1:, 4] >= min_area
    m = keep[lab].astype(np.uint8)
    inv = 1 - m
    n, lab, st, _ = cv2.connectedComponentsWithStats(inv, 4)
    small = np.zeros(n, bool)
    small[1:] = st[1:, 4] < min_area
    m[small[lab]] = 1
    return m


def path_d(mask, eps=0.7, min_area=20, dx=0.0, dy=0.0):
    """Binary mask -> SVG path data (evenodd: holes are separate subpaths)."""
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if abs(cv2.contourArea(c)) < min_area:
            continue
        a = cv2.approxPolyDP(c, eps, True)[:, 0, :].astype(np.float64)
        if len(a) < 3:
            continue
        a += (dx + 0.5, dy + 0.5)
        out.append("M" + " ".join(f"{x:.1f},{y:.1f}" for x, y in a) + "Z")
    return "".join(out)


def path_bbox(*ds):
    xs, ys = [], []
    for d in ds:
        for cmd, args in re.findall(r"([MLHVQCZ])([^MLHVQCZ]*)", d):
            v = [float(t) for t in re.findall(r"-?\d*\.?\d+", args)]
            if cmd == "H":
                xs += v
            elif cmd == "V":
                ys += v
            elif v:
                xs += v[0::2]
                ys += v[1::2]
    return min(xs), min(ys), max(xs), max(ys)


def vec_group(parts, left, top, width, fill):
    """Brand vector paths scaled to a width, top-left at (left, top)."""
    bb = path_bbox(*parts)
    s = width / (bb[2] - bb[0])
    tx, ty = left - bb[0] * s, top - bb[1] * s
    paths = "".join(f'<path d="{d}"/>' for d in parts)
    return f'<g transform="translate({tx:.2f} {ty:.2f}) scale({s:.6f})" fill="{fill}">{paths}</g>', \
        (bb[3] - bb[1]) * s


LOGO = [LP["mountain"], LP["snow"], LP["the"], LP["monk"], LP["brothers"]]
MARK = [LP["mountain"], LP["snow"]]
WORD = [LP["monk"], LP["brothers"]]


def aspect(parts):
    bb = path_bbox(*parts)
    return (bb[2] - bb[0]) / (bb[3] - bb[1])
