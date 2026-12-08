"""Swap the old chest + header logos in both collection sheets for the final logo,
then cut the 32 product photos (front + back pair per cell).

Everything happens on a 3x Lanczos upscale so the new prints stay crisp.
"""
import json
import os
import cv2
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "source")
OUT_FINAL = os.path.join(ROOT, "brand", "final")
OUT_PROD = os.path.join(ROOT, "site", "public", "img", "products")
OUT_SHEET = os.path.join(ROOT, "site", "public", "img", "sheets")
DEBUG = os.environ.get("MB_DEBUG_DIR")
for d in (OUT_FINAL, OUT_PROD, OUT_SHEET):
    os.makedirs(d, exist_ok=True)

K = 3  # upscale factor
COLLECTIONS = ["essential", "wanderer", "grind", "roadster"]
COLORS = ["black", "off-white", "olive", "navy"]

SHEETS = {
    "men": dict(file="mens-collection.png", xs=[147, 423, 698, 975, 1252], ys=[160, 394, 629, 863, 1099],
                header=(520, 2, 736, 104), crop_h=0.852),
    "women": dict(file="womens-collection.png", xs=[148, 422, 697, 973, 1250], ys=[196, 425, 650, 872, 1102],
                  header=(528, 3, 724, 97), crop_h=0.862),
}
# chest search windows as fractions of a cell (x0, y0, x1, y1) and expected centre
WIN = {
    ("men", "text"): ((0.22, 0.13, 0.54, 0.37), (0.37, 0.25)),
    ("men", "grind"): ((0.12, 0.10, 0.48, 0.44), (0.29, 0.27)),
    ("women", "text"): ((0.23, 0.36, 0.47, 0.55), (0.34, 0.44)),
}


def load_logo(name):
    im = Image.open(os.path.join(ROOT, "brand", "png", name)).convert("RGBA")
    return im.crop(im.getchannel("A").getbbox())


LOGO_W = load_logo("logo-white.png")
LOGO_ASPECT = LOGO_W.width / LOGO_W.height
MONK_BLOCK_CENTER = 0.776  # MONK+BROTHERS block centre as a fraction of ink height


def lum(arr):
    return (0.299 * arr[..., 0] + 0.587 * arr[..., 1] + 0.114 * arr[..., 2]).astype(np.float32)


def find_print(big, box, expect, dark_shirt):
    x0, y0, x1, y1 = box
    win = big[y0:y1, x0:x1]
    L = lum(win)
    bg = cv2.medianBlur(np.clip(L, 0, 255).astype(np.uint8), 41).astype(np.float32)
    diff = L - bg
    raw = (diff > 38) if dark_shirt else (diff < -34)
    raw = raw.astype(np.uint8)
    merged = cv2.morphologyEx(raw, cv2.MORPH_CLOSE, np.ones((9, 13), np.uint8))
    merged = cv2.dilate(merged, np.ones((5, 5), np.uint8))
    n, lab, stats, cents = cv2.connectedComponentsWithStats(merged)
    ex, ey = expect[0] - x0, expect[1] - y0
    best, best_score = None, -1e9
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if w < 30 or area < 120:
            continue
        cx, cy = x + w / 2, y + h / 2
        dist = np.hypot(cx - ex, cy - ey)
        score = area * min(w / max(h, 1), 3.0) - dist * 30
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
        if ai < 40:
            continue
        cxi = xi + wi / 2
        if x - 0.15 * w <= cxi <= x + 1.15 * w and yi >= y - 1.8 * h and yi + hi <= y + 1.2 * h:
            comp |= (lab == i).astype(np.uint8)
            nx0, ny0 = min(x, xi), min(y, yi)
            nx1, ny1 = max(x + w, xi + wi), max(y + h, yi + hi)
            x, y, w, h = nx0, ny0, nx1 - nx0, ny1 - ny0
    mask = np.zeros(big.shape[:2], np.uint8)
    sub = raw * comp
    sub = cv2.dilate(sub, np.ones((7, 7), np.uint8), iterations=2)
    mask[y0:y1, x0:x1] = sub * 255
    return mask, (x0 + x, y0 + y, w, h)


def paste_logo(big_img, logo, left, top, width, ink_rgb, opacity=0.94, shade_from=None):
    h = int(round(width / LOGO_ASPECT))
    lg = logo.resize((int(round(width)), h), Image.LANCZOS)
    alpha = np.asarray(lg.getchannel("A")).astype(np.float32) / 255.0 * opacity
    alpha = cv2.GaussianBlur(alpha, (0, 0), 0.6)
    H, W = big_img.shape[:2]
    l, t = int(round(left)), int(round(top))
    r, b = min(W, l + lg.width), min(H, t + h)
    alpha = alpha[: b - t, : r - l]
    region = big_img[t:b, l:r].astype(np.float32)
    ink = np.empty_like(region)
    ink[...] = ink_rgb
    if shade_from is not None:
        Lr = lum(region)
        Ls = cv2.GaussianBlur(Lr, (0, 0), 6)
        shade = np.clip(Ls / max(np.median(Ls), 1.0), 0.8, 1.12)[..., None]
        ink = np.clip(ink * shade, 0, 255)
    out = region * (1 - alpha[..., None]) + ink * alpha[..., None]
    big_img[t:b, l:r] = out.astype(np.uint8)


def process(gender, cfg, report):
    src = Image.open(os.path.join(SRC, cfg["file"])).convert("RGB")
    big_pil = src.resize((src.width * K, src.height * K), Image.LANCZOS)
    big = np.asarray(big_pil).copy()
    dbg = big.copy() if DEBUG else None
    xs, ys = cfg["xs"], cfg["ys"]

    # ---- chest prints ---------------------------------------------------
    for r, coll in enumerate(COLLECTIONS):
        for c, color in enumerate(COLORS):
            cx0, cx1 = xs[c] * K, xs[c + 1] * K
            cy0, cy1 = ys[r] * K, ys[r + 1] * K
            cw, ch = cx1 - cx0, cy1 - cy0
            kind = "grind" if (gender == "men" and coll == "grind") else "text"
            (fx0, fy0, fx1, fy1), (ex, ey) = WIN[(gender, kind)]
            box = (int(cx0 + fx0 * cw), int(cy0 + fy0 * ch), int(cx0 + fx1 * cw), int(cy0 + fy1 * ch))
            expect = (cx0 + ex * cw, cy0 + ey * ch)
            dark = color != "off-white"
            mask, bb = find_print(big, box, expect, dark)
            key = f"{gender}-{coll}-{color}"
            if mask is None:
                report[key] = "no print found"
                continue
            big = cv2.inpaint(big, mask, 7, cv2.INPAINT_TELEA)
            bx, by, bw, bh = bb
            if kind == "grind":
                width = bw * 1.0
                hh = width / LOGO_ASPECT
                top = by + bh / 2 - hh / 2
            else:
                width = bw * 1.06
                hh = width / LOGO_ASPECT
                top = by + bh / 2 - MONK_BLOCK_CENTER * hh
            left = bx + bw / 2 - width / 2
            ink = (238, 238, 234) if dark else (30, 29, 28)
            paste_logo(big, LOGO_W, left, top, width, ink, shade_from=True)
            report[key] = [int(v / K) for v in bb]
            if dbg is not None:
                cv2.rectangle(dbg, box[:2], box[2:], (255, 60, 0), 3)
                cv2.rectangle(dbg, (bx, by), (bx + bw, by + bh), (0, 255, 0), 3)

    # ---- header logo ----------------------------------------------------
    hx0, hy0, hx1, hy1 = [v * K for v in cfg["header"]]
    reg = big[hy0:hy1, hx0:hx1]
    L = lum(reg)
    hm = ((L > 120) & (np.abs(reg[..., 0].astype(int) - reg[..., 2].astype(int)) < 60)).astype(np.uint8)
    hm = cv2.dilate(hm, np.ones((9, 9), np.uint8), iterations=2)
    mask = np.zeros(big.shape[:2], np.uint8)
    mask[hy0:hy1, hx0:hx1] = hm * 255
    big = cv2.inpaint(big, mask, 11, cv2.INPAINT_TELEA)
    target_h = (hy1 - hy0) * 0.92
    width = target_h * LOGO_ASPECT
    left = (hx0 + hx1) / 2 - width / 2
    # soft drop shadow for legibility over the sky
    sh = Image.new("L", (big.shape[1], big.shape[0]), 0)
    lg = LOGO_W.resize((int(width), int(width / LOGO_ASPECT)), Image.LANCZOS)
    sh.paste(lg.getchannel("A"), (int(left), int(hy0 + 4)))
    sh = np.asarray(sh.filter(ImageFilter.GaussianBlur(10))).astype(np.float32) / 255 * 0.55
    big = (big.astype(np.float32) * (1 - sh[..., None])).astype(np.uint8)
    paste_logo(big, LOGO_W, left, hy0, width, (250, 250, 248), opacity=1.0)

    # ---- exports ----------------------------------------------------------
    full = Image.fromarray(big)
    full.resize((src.width * 2, src.height * 2), Image.LANCZOS).save(
        os.path.join(OUT_FINAL, f"monk-brothers-{gender}s-collection-final.jpg"), quality=92)
    full.resize((1800, 1800), Image.LANCZOS).save(os.path.join(OUT_SHEET, f"{gender}.webp"), quality=84)

    products = []
    for r, coll in enumerate(COLLECTIONS):
        for c, color in enumerate(COLORS):
            x0, x1 = (xs[c] + 2) * K, (xs[c + 1] - 2) * K
            y0 = (ys[r] + 2) * K
            y1 = int((ys[r] + (ys[r + 1] - ys[r]) * cfg["crop_h"]) * K)
            cell = full.crop((x0, y0, x1, y1))
            cell = cell.resize((780, int(780 * cell.height / cell.width)), Image.LANCZOS)
            cell = cell.filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))
            name = f"{gender}-{coll}-{color}.webp"
            cell.save(os.path.join(OUT_PROD, name), quality=82, method=6)
            products.append(name)
    if dbg is not None:
        Image.fromarray(dbg).resize((1600, 1600)).save(os.path.join(DEBUG, f"debug-{gender}.png"))
    return products


report = {}
for g, cfg in SHEETS.items():
    process(g, cfg, report)
print(json.dumps(report, indent=0))
