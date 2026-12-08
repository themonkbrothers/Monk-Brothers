"""Final collection sheets at 4x (5016 px) so they stay sharp when zoomed in.

Base layer: AI super-resolution of the original sheets (source/hd/*-4x.png, Cloudinary e_upscale,
stitched from two overlapping halves).
On top, everything that has to read crisply is drawn as vectors at full resolution:
  * the final logo on every chest and in the header
  * the MONK / BROTHERS wordmark on the Wanderer, Grind and Roadster back prints
  * the colour pills under each cell
Outputs
  brand/final/monk-brothers-{men,women}s-collection-final.png / .jpg   (8000 x 8000, vectors drawn at 8000)
  brand/final/monk-brothers-{men,women}s-collection-final.pdf          (vector logos/wordmarks/pills: sharp at any zoom)
  site/public/img/sheets/{men,women}.webp (1800) and {men,women}-hd.webp (3600)
  site/public/img/products/{id}.webp (780 wide) and products/hd/{id}.webp (1400 wide)
Debug boxes: set MB_DEBUG_DIR.
"""
import json
import os
import re
import subprocess
import cv2
import numpy as np
from PIL import Image, ImageDraw
from vtext import instance, fit_text

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
HD = os.path.join(ROOT, "source", "hd")
OUT_FINAL = os.path.join(ROOT, "brand", "final")
OUT_PROD = os.path.join(ROOT, "site", "public", "img", "products")
OUT_PROD_HD = os.path.join(OUT_PROD, "hd")
OUT_SHEET = os.path.join(ROOT, "site", "public", "img", "sheets")
TMP = os.environ.get("MB_TMP") or os.path.join(ROOT, "tools", ".tmp")
DEBUG = os.environ.get("MB_DEBUG_DIR")
for d in (OUT_FINAL, OUT_PROD, OUT_PROD_HD, OUT_SHEET, TMP):
    os.makedirs(d, exist_ok=True)

K = 4
N = 1254 * K          # working canvas (AI 4x upscale)
OUT = 8000            # export size: vector layers are rendered natively at this size
COLLECTIONS = ["essential", "wanderer", "grind", "roadster"]
COLORS = ["black", "off-white", "olive", "navy"]
PILL_TEXT = {"black": "BLACK", "off-white": "OFF-WHITE", "olive": "OLIVE", "navy": "NAVY"}

SHEETS = {
    "men": dict(xs=[147, 423, 698, 975, 1252], ys=[160, 394, 629, 863, 1099], header=(520, 2, 736, 104), crop_h=0.852),
    "women": dict(xs=[148, 422, 697, 973, 1250], ys=[196, 425, 650, 872, 1102], header=(528, 3, 724, 97), crop_h=0.862),
}
# chest print search windows as fractions of a cell (x0, y0, x1, y1) and expected centre
WIN = {
    ("men", "text"): ((0.22, 0.13, 0.54, 0.37), (0.37, 0.25)),
    ("men", "grind"): ((0.12, 0.10, 0.48, 0.44), (0.29, 0.27)),
    ("women", "text"): ((0.23, 0.36, 0.47, 0.55), (0.34, 0.44)),
}
# where the old MONK / BROTHERS wordmark sits on the back prints (cell fractions)
BACK = {
    ("men", "wanderer"): (0.652, 0.661, 0.839, 0.746),
    ("men", "grind"): (0.652, 0.589, 0.853, 0.661),
    ("men", "roadster"): (0.656, 0.671, 0.855, 0.746),
    ("women", "wanderer"): (0.669, 0.736, 0.833, 0.805),
    ("women", "grind"): (0.666, 0.709, 0.841, 0.775),
    ("women", "roadster"): (0.662, 0.736, 0.838, 0.798),
}

LP = json.load(open(os.path.join(ROOT, "site", "src", "logo-paths.json")))
PILL_FONT = instance(os.path.join(ROOT, "fonts-src", "Manrope[wght].ttf"), wght=760)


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


LOGO_PARTS = [LP["mountain"], LP["snow"], LP["the"], LP["monk"], LP["brothers"]]
LOGO_BB = path_bbox(*LOGO_PARTS)
WORD_BB = path_bbox(LP["monk"], LP["brothers"])
LOGO_ASPECT = (LOGO_BB[2] - LOGO_BB[0]) / (LOGO_BB[3] - LOGO_BB[1])
MONK_BLOCK_CENTER = ((WORD_BB[1] + WORD_BB[3]) / 2 - LOGO_BB[1]) / (LOGO_BB[3] - LOGO_BB[1])


def hexc(rgb):
    return "#%02x%02x%02x" % tuple(int(round(max(0, min(255, v)))) for v in rgb)


def logo_g(parts, bb, left, top, width, fill, opacity=1.0):
    s = width / (bb[2] - bb[0])
    tx, ty = left - bb[0] * s, top - bb[1] * s
    paths = "".join(f'<path d="{d}"/>' for d in parts)
    op = f' fill-opacity="{opacity}"' if opacity < 1 else ""
    return f'<g transform="translate({tx:.2f} {ty:.2f}) scale({s:.5f})" fill="{fill}"{op}>{paths}</g>'


def lum(arr):
    return (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]).astype(np.float32)


def inpaint_roi(big, mask, radius):
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        return
    m = radius * 3
    x0, x1 = max(0, xs.min() - m), min(big.shape[1], xs.max() + m + 1)
    y0, y1 = max(0, ys.min() - m), min(big.shape[0], ys.max() + m + 1)
    big[y0:y1, x0:x1] = cv2.inpaint(np.ascontiguousarray(big[y0:y1, x0:x1]), mask[y0:y1, x0:x1], radius,
                                     cv2.INPAINT_TELEA)


def find_print(big, box, expect, dark_shirt):
    """Old chest print inside box: returns (mask, bbox) in sheet pixels."""
    x0, y0, x1, y1 = box
    win = big[y0:y1, x0:x1]
    L = lum(win)
    bg = cv2.medianBlur(np.clip(L, 0, 255).astype(np.uint8), 55).astype(np.float32)
    diff = L - bg
    raw = ((diff > 38) if dark_shirt else (diff < -34)).astype(np.uint8)
    merged = cv2.morphologyEx(raw, cv2.MORPH_CLOSE, np.ones((12, 17), np.uint8))
    merged = cv2.dilate(merged, np.ones((7, 7), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(merged)
    ex, ey = expect[0] - x0, expect[1] - y0
    best, best_score = None, -1e9
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if w < 40 or area < 210:
            continue
        dist = np.hypot(x + w / 2 - ex, y + h / 2 - ey)
        score = area * min(w / max(h, 1), 3.0) - dist * 40
        if score > best_score:
            best, best_score = i, score
    if best is None:
        return None, None
    x, y, w, h, _ = stats[best]
    comp = (lab == best).astype(np.uint8)
    # a print can be in pieces (mountain above the wordmark): take neighbours that line up with it
    for i in range(1, n if w / max(h, 1) > 2.2 else 0):
        if i == best:
            continue
        xi, yi, wi, hi, ai = stats[i]
        if ai < 70:
            continue
        cxi = xi + wi / 2
        if x - 0.15 * w <= cxi <= x + 1.15 * w and yi >= y - 1.8 * h and yi + hi <= y + 1.2 * h:
            comp |= (lab == i).astype(np.uint8)
            nx0, ny0 = min(x, xi), min(y, yi)
            nx1, ny1 = max(x + w, xi + wi), max(y + h, yi + hi)
            x, y, w, h = nx0, ny0, nx1 - nx0, ny1 - ny0
    mask = np.zeros(big.shape[:2], np.uint8)
    sub = cv2.dilate(raw * comp, np.ones((9, 9), np.uint8), iterations=2)
    mask[y0:y1, x0:x1] = sub * 255
    return mask, (x0 + x, y0 + y, w, h)


def find_wordmark(big, ebox, dark_shirt):
    """Old back-print wordmark (+ optional orange underline) near the expected box."""
    x0, y0, x1, y1 = ebox
    W, H = x1 - x0, y1 - y0
    wx0, wy0 = int(max(0, x0 - 0.4 * W)), int(max(0, y0 - 0.8 * H))
    wx1, wy1 = int(min(N, x1 + 0.4 * W)), int(min(N, y1 + 1.4 * H))
    win = big[wy0:wy1, wx0:wx1].astype(np.int32)
    L = lum(win)
    bg = cv2.medianBlur(np.clip(L, 0, 255).astype(np.uint8), 75).astype(np.float32)
    diff = L - bg
    R, G, B = win[..., 0], win[..., 1], win[..., 2]
    orange = (R > 140) & (R - B > 75) & (R - G > 40) & (G > 40)
    text = ((diff > 45) if dark_shirt else (diff < -45)) & ~orange
    to = lambda st_i: (st_i[0] + wx0, st_i[1] + wy0, st_i[0] + st_i[2] + wx0, st_i[1] + st_i[3] + wy0)

    # 1) MONK: letter-sized components in a row around the expected box
    n, lab, st, _ = cv2.connectedComponentsWithStats(text.astype(np.uint8), connectivity=8)
    keep = np.zeros(text.shape, bool)
    letters = []
    for i in range(1, n):
        if st[i][4] < 10:
            continue
        g0, g1, g2, g3 = to(st[i])
        cx, cy = (g0 + g2) / 2, (g1 + g3) / 2
        if x0 - 0.08 * W <= cx <= x1 + 0.08 * W and y0 - 0.1 * H <= cy <= y1 + 0.1 * H and \
                0.25 * H <= g3 - g1 <= 0.85 * H and g2 - g0 <= 0.45 * W:
            letters.append((i, g0, g1, g2, g3))
    if not letters:
        return None
    hmax = max(l[4] - l[2] for l in letters)
    big_l = [l for l in letters if l[4] - l[2] > 0.6 * hmax]      # MONK letters, not the small BROTHERS ones
    m0, m1 = min(l[1] for l in big_l), min(l[2] for l in big_l)
    m2, m3 = max(l[3] for l in big_l), max(l[4] for l in big_l)
    mh, mw = m3 - m1, m2 - m0
    for l in big_l:
        keep |= lab == l[0]
    # 2) BROTHERS: small components in the band just under MONK, same width
    for i in range(1, n):
        if st[i][4] < 6:
            continue
        g0, g1, g2, g3 = to(st[i])
        if m0 - 0.08 * mw <= g0 and g2 <= m2 + 0.08 * mw and m3 - 0.05 * mh <= g1 and g3 <= m3 + 0.85 * mh \
                and g3 - g1 <= 0.6 * mh:
            keep |= lab == i
    t = keep.copy()
    ty, tx = np.nonzero(t)
    res = {"text": (tx.min() + wx0, ty.min() + wy0, tx.max() + 1 + wx0, ty.max() + 1 + wy0)}
    # 3) underline: a thin, wide orange bar just under the text
    tb3 = res["text"][3]
    n2, lab2, st2, _ = cv2.connectedComponentsWithStats(orange.astype(np.uint8), connectivity=8)
    o = np.zeros(text.shape, bool)
    for i in range(1, n2):
        g0, g1, g2, g3 = to(st2[i])
        if st2[i][4] > 30 and m0 - 0.1 * mw <= g0 and g2 <= m2 + 0.1 * mw and tb3 - 0.2 * mh <= g1 <= tb3 + 0.8 * mh \
                and g3 - g1 <= 0.7 * mh and g2 - g0 >= max(0.15 * mw, 2.5 * (g3 - g1)):
            o |= lab2 == i
    keep |= o
    # ink colour: the strongest-contrast half of the text pixels
    vals = win[t]
    c = lum(vals[None])[0]
    order = np.argsort(c)
    core = vals[order[len(order) // 2:]] if dark_shirt else vals[order[: len(order) // 2]]
    res["ink"] = np.median(core, axis=0)
    if o.sum() > 60:
        oy, ox = np.nonzero(o)
        res["bar"] = (ox.min() + wx0, oy.min() + wy0, ox.max() + 1 + wx0, oy.max() + 1 + wy0)
        ov = win[o]
        sat = ov.max(1) - ov.min(1)
        res["bar_ink"] = np.median(ov[sat >= np.percentile(sat, 70)], axis=0)
    mask = np.zeros(big.shape[:2], np.uint8)
    mask[wy0:wy1, wx0:wx1] = cv2.dilate(keep.astype(np.uint8), np.ones((9, 9), np.uint8), iterations=2) * 255
    res["mask"] = mask
    return res


def runs(flags):
    """Contiguous True runs as (start, end) pairs."""
    out, start = [], None
    for i, f in enumerate(flags):
        if f and start is None:
            start = i
        if not f and start is not None:
            out.append((start, i))
            start = None
    if start is not None:
        out.append((start, len(flags)))
    return out


PILL_H = {"men": 24.5, "women": 24.0}   # pill height, source px
PILL_Y = {"men": 23.0, "women": 15.8}   # pill centre, source px above the cell bottom
PILL_DX, PILL_MINW, PILL_PAD = 4, 108, 18  # ~4 px right of the cell centre; width = max(108, text + 2 x 18)


def find_pills(big, gender, xs, ys, r):
    """Geometry + colours of the four colour pills under row r.

    The pills follow a fixed rule (centred on their text, min width 108 px, 18 px side padding), so only
    the text is measured; the pill is rebuilt from it."""
    cy0 = (ys[r + 1] - PILL_Y[gender]) * K
    h = PILL_H[gender] * K
    pills = []
    for c, color in enumerate(COLORS):
        cx = ((xs[c] + xs[c + 1]) / 2 + PILL_DX) * K
        hw0 = PILL_MINW * K / 2
        ref = np.median(big[int(cy0 - 0.2 * h):int(cy0 + 0.2 * h), int(cx - hw0 + 0.12 * h):int(cx - hw0 + 0.35 * h)]
                        .reshape(-1, 3), axis=0).astype(np.float32)
        Lref = lum(ref[None])[0]
        wx0, wx1 = int(cx - 0.5 * PILL_MINW * K), int(cx + 0.5 * PILL_MINW * K)
        wy0, wy1 = int(cy0 - 0.38 * h), int(cy0 + 0.38 * h)
        win = big[wy0:wy1, wx0:wx1].astype(np.float32)
        tm = (np.abs(lum(win) - Lref) > 70).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(tm, connectivity=8)
        keep = np.zeros(tm.shape, bool)
        for i in range(1, n):
            x, y, w, hh, area = st[i]
            if area >= 8 and x > 0 and x + w < tm.shape[1] and y > 0 and y + hh < tm.shape[0]:
                keep |= lab == i
        ty, tx = np.nonzero(keep)
        tb = (tx.min() + wx0, ty.min() + wy0, tx.max() + 1 + wx0, ty.max() + 1 + wy0)
        tcx, tcy = (tb[0] + tb[2]) / 2, (tb[1] + tb[3]) / 2
        hw = (max(PILL_MINW * K, (tb[2] - tb[0]) + 2 * PILL_PAD * K) + 2 * K) / 2
        tvals = win[keep]
        tl = lum(tvals[None])[0]
        order = np.argsort(tl)
        core = tvals[order[len(order) // 2:]] if tl.mean() > Lref else tvals[order[: len(order) // 2]]
        pills.append(dict(color=color, box=[tcx - hw, tcy - h / 2, tcx + hw, tcy + h / 2], fill=ref, text_box=tb,
                          ink=np.median(core, axis=0)))
    return pills


def neck_center(big, x0, x1, y0, y1):
    """Centre line of a model's neck (skin columns) inside the box, or None."""
    reg = big[int(y0):int(y1), int(x0):int(x1)].astype(np.int32)
    R, G, B = reg[..., 0], reg[..., 1], reg[..., 2]
    skin = (R > 95) & (G > 40) & (B > 20) & (R - G > 20) & (R - B > 35)
    col = skin.mean(0)
    rr = [ru for ru in runs(col > 0.3) if ru[1] - ru[0] > (x1 - x0) * 0.04]
    if not rr:
        return None
    a, b = max(rr, key=lambda ru: col[ru[0]:ru[1]].sum())
    return x0 + (a + b) / 2


NODE_PATH = os.environ.get("NODE_PATH") or os.path.join(os.environ.get("APPDATA", ""), "nvm", "v22.21.1", "node_modules")


def make_pdf(base_jpg, print_svg, flat_svg, out_pdf):
    """Vector PDF of a sheet (photo layer + vector layers) through headless Chrome."""
    env = dict(os.environ, NODE_PATH=NODE_PATH)
    r = subprocess.run(["node", os.path.join(ROOT, "tools", "sheet-pdf.cjs"), base_jpg, print_svg, flat_svg, out_pdf,
                        str(N)], env=env, capture_output=True, text=True)
    if r.returncode:
        print("PDF skipped:", (r.stderr or r.stdout).strip()[-300:])


GRIND_W = []  # men's Grind chest logo width as a fraction of the cell: the women's line uses the same print


def render_svg(svg_body, name, px):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N} {N}" width="{N}" height="{N}">{svg_body}</svg>'
    sp, pp = os.path.join(TMP, name + ".svg"), os.path.join(TMP, name + ".png")
    with open(sp, "w", encoding="utf-8") as fh:
        fh.write(svg)
    subprocess.run(["node", os.path.join(ROOT, "tools", "render-svg.mjs"), sp, pp, str(px)], check=True,
                   capture_output=True)
    return np.asarray(Image.open(pp).convert("RGBA")).astype(np.float32) / 255.0


def process(gender, cfg, report):
    big = np.asarray(Image.open(os.path.join(HD, f"{gender}s-collection-4x.png")).convert("RGB")).copy()
    assert big.shape[:2] == (N, N), big.shape
    xs, ys = cfg["xs"], cfg["ys"]
    printed, flat, boxes = [], [], []

    # ---- chest prints -> final logo ------------------------------------------------------------
    for r, coll in enumerate(COLLECTIONS):
        for c, color in enumerate(COLORS):
            cx0, cx1, cy0, cy1 = xs[c] * K, xs[c + 1] * K, ys[r] * K, ys[r + 1] * K
            cw, ch = cx1 - cx0, cy1 - cy0
            kind = "grind" if (gender == "men" and coll == "grind") else "text"
            (fx0, fy0, fx1, fy1), (ex, ey) = WIN[(gender, kind)]
            box = (int(cx0 + fx0 * cw), int(cy0 + fy0 * ch), int(cx0 + fx1 * cw), int(cy0 + fy1 * ch))
            dark = color != "off-white"
            mask, bb = find_print(big, box, (cx0 + ex * cw, cy0 + ey * ch), dark)
            key = f"{gender}-{coll}-{color}"
            if mask is None:
                report[key] = "no chest print found"
                continue
            inpaint_roi(big, mask, 9)
            bx, by, bw, bh = bb
            if kind == "grind":
                width = bw * 1.0
                left = bx + bw / 2 - width / 2
                top = by + bh / 2 - width / LOGO_ASPECT / 2
                GRIND_W.append(width / cw)
            elif coll == "grind" and GRIND_W:
                # women's Grind: same big centred chest logo as the men's, centred on the model's neck line
                width = float(np.mean(GRIND_W)) * cw
                cyc = by + bh / 2 + 0.02 * ch
                nx = neck_center(big, cx0, cx0 + 0.55 * cw, by + bh / 2 - 0.20 * ch, by + bh / 2 - 0.13 * ch)
                cxc = nx if nx is not None else bx + bw / 2 - 0.04 * cw
                left, top = cxc - width / 2, cyc - width / LOGO_ASPECT / 2
                report[key + "-grind-centre"] = "neck" if nx is not None else "fallback"
            else:
                width = bw * 1.06
                left = bx + bw / 2 - width / 2
                top = by + bh / 2 - MONK_BLOCK_CENTER * width / LOGO_ASPECT
            ink = (238, 238, 234) if dark else (30, 29, 28)
            printed.append(logo_g(LOGO_PARTS, LOGO_BB, left, top, width, hexc(ink), 0.96))
            boxes.append(((left, top, left + width, top + width / LOGO_ASPECT), (0, 255, 0)))

    # ---- back prints -> final wordmark ---------------------------------------------------------
    for r, coll in enumerate(COLLECTIONS):
        if (gender, coll) not in BACK:
            continue
        fx0, fy0, fx1, fy1 = BACK[(gender, coll)]
        for c, color in enumerate(COLORS):
            cx0, cx1, cy0, cy1 = xs[c] * K, xs[c + 1] * K, ys[r] * K, ys[r + 1] * K
            cw, ch = cx1 - cx0, cy1 - cy0
            ebox = (cx0 + fx0 * cw, cy0 + fy0 * ch, cx0 + fx1 * cw, cy0 + fy1 * ch)
            wm = find_wordmark(big, ebox, color != "off-white")
            key = f"{gender}-{coll}-{color}-back"
            if wm is None:
                report[key] = "no back wordmark found"
                continue
            inpaint_roi(big, wm["mask"], 9)
            t0, t1, t2, t3 = wm["text"]
            width = t2 - t0
            s = width / (WORD_BB[2] - WORD_BB[0])
            hh = (WORD_BB[3] - WORD_BB[1]) * s
            top = (t1 + t3) / 2 - hh / 2
            printed.append(logo_g([LP["monk"], LP["brothers"]], WORD_BB, t0, top, width, hexc(wm["ink"]), 0.97))
            boxes.append(((t0, t1, t2, t3), (0, 200, 255)))
            if "bar" in wm:
                b0, b1, b2, b3 = wm["bar"]
                gap = max(b1 - t3, 0.06 * hh)
                bh = b3 - b1
                ny = top + hh + gap
                printed.append(f'<rect x="{b0:.1f}" y="{ny:.1f}" width="{b2 - b0:.1f}" height="{bh:.1f}" '
                               f'rx="{bh / 2:.1f}" fill="{hexc(wm["bar_ink"])}"/>')
            report[key] = "ok" + (" +bar" if "bar" in wm else "")

    # ---- header logo --------------------------------------------------------------------------
    hx0, hy0, hx1, hy1 = [v * K for v in cfg["header"]]
    reg = big[hy0:hy1, hx0:hx1]
    L = lum(reg)
    hm = ((L > 120) & (np.abs(reg[..., 0].astype(int) - reg[..., 2].astype(int)) < 60)).astype(np.uint8)
    hm = cv2.dilate(hm, np.ones((12, 12), np.uint8), iterations=2)
    mask = np.zeros(big.shape[:2], np.uint8)
    mask[hy0:hy1, hx0:hx1] = hm * 255
    inpaint_roi(big, mask, 15)
    th = (hy1 - hy0) * 0.92
    width = th * LOGO_ASPECT
    left = (hx0 + hx1) / 2 - width / 2
    flat.append('<filter id="hs" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="13"/></filter>')
    flat.append(f'<g filter="url(#hs)" opacity="0.55">{logo_g(LOGO_PARTS, LOGO_BB, left, hy0 + 5, width, "#000")}</g>')
    flat.append(logo_g(LOGO_PARTS, LOGO_BB, left, hy0, width, "#fafaf8"))

    # the women's header model: bits of the old logo peek out from under the backpack strap -> plain shirt
    if gender == "women":
        x0, y0, x1, y1 = [v * K for v in (1108, 114, 1150, 142)]
        m = (lum(big[y0:y1, x0:x1]) > 70).astype(np.uint8)
        mask = np.zeros(big.shape[:2], np.uint8)
        mask[y0:y1, x0:x1] = cv2.dilate(m, np.ones((9, 9), np.uint8), iterations=2) * 255
        inpaint_roi(big, mask, 9)

    # ---- colour pills -------------------------------------------------------------------------
    for r in range(4):
        for p in find_pills(big, gender, xs, ys, r):
            x0, y0, x1, y1 = p["box"]
            e = 3
            x0, y0, x1, y1 = x0 - e, y0 - e, x1 + e, y1 + e
            flat.append(f'<rect x="{x0:.1f}" y="{y0:.1f}" width="{x1 - x0:.1f}" height="{y1 - y0:.1f}" '
                        f'rx="{(y1 - y0) / 2:.1f}" fill="{hexc(p["fill"])}"/>')
            flat.append(f'<path d="{fit_text(PILL_FONT, PILL_TEXT[p["color"]], p["text_box"])}" fill="{hexc(p["ink"])}"/>')
            boxes.append(((x0, y0, x1, y1), (255, 0, 255)))

    # ---- composite at OUT px: photo layer resampled, vector layers rendered natively --------------
    clean = Image.fromarray(big)
    base_jpg = os.path.join(TMP, f"{gender}-base.jpg")
    clean.save(base_jpg, quality=95, subsampling=0)          # photo layer for the PDF
    base = np.asarray(clean.resize((OUT, OUT), Image.LANCZOS)).astype(np.float32)
    del clean
    sig = 7 * OUT / N
    Lb = lum(base)
    small = cv2.resize(Lb, (OUT // 8, OUT // 8), interpolation=cv2.INTER_AREA)
    Lm = cv2.resize(cv2.GaussianBlur(small, (0, 0), sig), (OUT, OUT), interpolation=cv2.INTER_LINEAR)
    Ls = cv2.GaussianBlur(Lb, (0, 0), sig)
    shade = np.clip(Ls / np.maximum(Lm, 1.0), 0.82, 1.12)[..., None]
    del Lb, Ls, Lm, small

    pr = render_svg("".join(printed), f"{gender}-print", OUT)
    a = pr[..., 3:4]
    base = base * (1 - a) + np.clip(pr[..., :3] * 255.0 * shade, 0, 255) * a
    del pr, a, shade
    fl = render_svg("".join(flat), f"{gender}-flat", OUT)
    a = fl[..., 3:4]
    base = base * (1 - a) + fl[..., :3] * 255.0 * a
    del fl, a
    full = Image.fromarray(np.clip(base + 0.5, 0, 255).astype(np.uint8))
    del base

    # ---- exports ------------------------------------------------------------------------------
    stem = os.path.join(OUT_FINAL, f"monk-brothers-{gender}s-collection-final")
    full.save(stem + ".png", compress_level=6)
    full.save(stem + ".jpg", quality=94, subsampling=0)
    make_pdf(base_jpg, os.path.join(TMP, f"{gender}-print.svg"), os.path.join(TMP, f"{gender}-flat.svg"), stem + ".pdf")
    full.resize((1800, 1800), Image.LANCZOS).save(os.path.join(OUT_SHEET, f"{gender}.webp"), quality=86, method=6)
    full.resize((3600, 3600), Image.LANCZOS).save(os.path.join(OUT_SHEET, f"{gender}-hd.webp"), quality=86, method=6)

    sc = OUT / 1254
    for r, coll in enumerate(COLLECTIONS):
        for c, color in enumerate(COLORS):
            x0, x1 = int((xs[c] + 2) * sc), int((xs[c + 1] - 2) * sc)
            y0 = int((ys[r] + 2) * sc)
            y1 = int((ys[r] + (ys[r + 1] - ys[r]) * cfg["crop_h"]) * sc)
            cell = full.crop((x0, y0, x1, y1))
            name = f"{gender}-{coll}-{color}.webp"
            cell.resize((1400, int(1400 * cell.height / cell.width)), Image.LANCZOS).save(
                os.path.join(OUT_PROD_HD, name), quality=86, method=6)
            cell.resize((780, int(780 * cell.height / cell.width)), Image.LANCZOS).save(
                os.path.join(OUT_PROD, name), quality=84, method=6)

    if DEBUG:
        dbg = full.resize((N // 2, N // 2), Image.LANCZOS)
        d = ImageDraw.Draw(dbg)
        for (b0, b1, b2, b3), col in boxes:
            d.rectangle([b0 / 2, b1 / 2, b2 / 2, b3 / 2], outline=col, width=2)
        dbg.save(os.path.join(DEBUG, f"hd-debug-{gender}.png"))


if __name__ == "__main__":
    report = {}
    for g, cfg in SHEETS.items():
        process(g, cfg, report)
    print(json.dumps(report, indent=0))
