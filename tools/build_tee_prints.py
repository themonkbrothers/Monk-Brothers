"""Print atlases for the 3D tee, from the product-photo cut-outs (build_tee3d.py).

The 3D tee is a modelled garment with its own fabric and light, so only the prints come from
the photos. For each design: the photo's own lighting is divided out (so the fabric around a
print matches the plain fabric colour exactly), the print areas are found, and the atlas keeps
the photo there (alpha = print area, soft-edged). The plain fabric colour of every design goes
to fabric.json.

    python build_tee_prints.py
    MB_DEBUG_DIR=<dir> python build_tee_prints.py   also writes a contact sheet

Writes site/public/img/tee3d/{key}.webp (2048x1024), {key}-sm.webp (1200x600), fabric.json.
"""
import glob
import json
import os

import cv2
import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "tools", "cache", "tee3d")
OUT = os.path.join(ROOT, "site", "public", "img", "tee3d")
DEBUG = os.environ.get("MB_DEBUG_DIR")
SIDE = 1024
SIGMA = 34  # px: lighting broader than this is divided out
TOP = int((0.5 - 0.93 / 2.6) * SIDE)  # rows above model y = 0.93: collar and neck label, never print


def ell(k):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * k + 1, 2 * k + 1))


def lab(rgb):
    return cv2.cvtColor(rgb.astype(np.float32) / 255.0, cv2.COLOR_RGB2LAB)


def dist(labimg, ref):
    d = labimg - ref
    return np.sqrt(0.6 * d[..., 0] ** 2 + d[..., 1] ** 2 + d[..., 2] ** 2)


def local_fabric(rgb, w, fabric, sigma):
    """Fabric colour around every pixel, from the pixels that are fabric (weight w)."""
    num = cv2.GaussianBlur(rgb * w[..., None], (0, 0), sigma)
    den = cv2.GaussianBlur(w, (0, 0), sigma)
    eps = 0.04
    return (num + fabric * eps) / (den[..., None] + eps)


def streakish(own, u, slant=0.8, thin=0.05):
    """A long, thin, near-vertical shape: a fold highlight or shadow, not print."""
    py, px = np.nonzero(own)
    if len(px) < 3:
        return False
    ev, vec = np.linalg.eigh(np.cov(np.stack([px, py]).astype(np.float64)))
    length = 4 * np.sqrt(max(ev[1], 1e-9))
    thick = len(px) / max(length, 1)
    return abs(vec[1, 1]) > slant and thick * u < thin and length * u > 0.12


def clean(m, inner, min_area, rgb, front):
    """Keep the print; drop the photo's fold highlights and shadows.

    Folds show up as long thin streaks (mostly near the sides) or as blobs at the hem. Prints sit
    on the chest (front: the logo, plus the orange tab on the sleeve) and on the back panel."""
    u = 2.6 / SIDE
    hsv = cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2HSV)
    orange = (hsv[..., 0] > 3) & (hsv[..., 0] < 22) & (hsv[..., 1] > 150) & (hsv[..., 2] > 120)
    # judge whole motifs, not fragments: letters, plate ridges and specks group with their neighbours
    grouped = cv2.dilate(m.astype(np.uint8), ell(7))
    n, lbl, stats, _ = cv2.connectedComponentsWithStats(grouped, 8)
    keep = np.zeros(n, bool)
    for i in range(1, n):
        x, y, w, h, _ = stats[i]
        own = (lbl[y:y + h, x:x + w] == i) & m[y:y + h, x:x + w]
        area = int(own.sum())
        if area < min_area:
            continue
        if orange[y:y + h, x:x + w][own].mean() > 0.35:  # the woven tab on the sleeve
            keep[i] = True
            continue
        cx = (x + w / 2) * u - 1.3
        top = 1.3 - y * u
        sparse = area < 0.12 * w * h and max(w, h) * u < 0.25
        hem = top < -0.8 and abs(cx) > 0.15
        if front and top < 0.2:  # nothing printed on the front below the chest
            continue
        if streakish(own, u) or sparse or hem or abs(cx) > 0.6:
            continue
        keep[i] = True
    out = keep[lbl] & m & inner
    # fold streaks at the sides that touch a print are still folds
    n, lbl, stats, _ = cv2.connectedComponentsWithStats(out.astype(np.uint8), 8)
    for i in range(1, n):
        x, y, w, h, _ = stats[i]
        own = lbl[y:y + h, x:x + w] == i
        if abs((x + w / 2) * u - 1.3) > 0.4 and streakish(own, u, 0.55, 0.065):
            out[y:y + h, x:x + w][own] = False
    out[int((0.5 + 1.12 / 2.6) * SIDE):] = False  # the hem band
    return out


def half(rgb, alpha, fabric, fab_lab, front):
    sil = alpha > 128
    inner = cv2.erode(sil.astype(np.uint8), ell(9)).astype(bool)
    inner[:TOP] = False
    rgbf = rgb.astype(np.float32)
    # 1. strong prints only, to estimate the photo's lighting from the plain fabric
    m0 = (dist(lab(rgb), fab_lab) > 26) & inner
    m0 = cv2.dilate(m0.astype(np.uint8), ell(4)).astype(bool)
    w = (inner & ~m0).astype(np.float32)
    flat = rgbf * (fabric / np.clip(local_fabric(rgbf, w, fabric, 22), 8, 255))
    # 2. on the flattened photo, faint prints show too
    d1 = dist(lab(np.clip(flat, 0, 255)), fab_lab)
    m1 = clean((d1 > 9) & inner, inner, 60, flat, front)
    w = (inner & ~cv2.dilate(m1.astype(np.uint8), ell(4)).astype(bool)).astype(np.float32)
    flat = rgbf * (fabric / np.clip(local_fabric(rgbf, w, fabric, 18), 8, 255))
    flat = np.clip(flat, 0, 255)
    d2 = dist(lab(flat), fab_lab)
    core = clean((d2 > 10) & inner, inner, 60, flat, front)
    # faint parts of a print (dark grey on black): grow the print into weaker pixels next to it
    weak = (d2 > 5) & inner & cv2.dilate(core.astype(np.uint8), ell(22)).astype(bool)
    n, lbl = cv2.connectedComponents(weak.astype(np.uint8), connectivity=8)
    hit = np.zeros(n, bool)
    hit[np.unique(lbl[core & weak])] = True
    hit[0] = False
    core = core | (hit[lbl] & ~cv2.dilate((~core & (d2 > 10)).astype(np.uint8), ell(1)).astype(bool))
    if not front:  # toward the sides only strong print counts: faint lines there are folds
        xs = np.abs((np.arange(SIDE) + 0.5) * 2.6 / SIDE - 1.3)
        core &= ~((xs[None, :] > 0.52) & (d2 < 15))
    # 3. the whole photo with its broad lighting divided out (the 3D light replaces it). Its fine
    #    shading stays: folds, seams, the collar and its label, stitching. Prints and the inside of
    #    the neck are left out of the lighting estimate, so they keep their own tone.
    ys = 1.3 - (np.arange(SIDE) + 0.5) * 2.6 / SIDE
    xs = (np.arange(SIDE) + 0.5) * 2.6 / SIDE - 1.3
    neckzone = (ys[:, None] > 0.95) & (np.abs(xs[None, :] + 0.03) < 0.36)
    body = cv2.erode(sil.astype(np.uint8), ell(4)).astype(bool)
    w = (body & ~cv2.dilate(core.astype(np.uint8), ell(4)).astype(bool) & ~neckzone).astype(np.float32)
    full = np.clip(rgbf * (fabric / np.clip(local_fabric(rgbf, w, fabric, SIGMA), 6, 255)), 0, 255)
    # alpha: how far the photo can be trusted (it fades out at its own edge)
    edge = cv2.distanceTransform(sil.astype(np.uint8), cv2.DIST_L2, 5)
    a = np.clip((edge - 3) / 7, 0, 1)
    out = full * a[..., None] + fabric * (1 - a[..., None])
    return out, a


def build(path):
    im = np.asarray(Image.open(path).convert("RGBA"))
    rgb, alpha = im[..., :3], im[..., 3]
    front, back = (slice(None), slice(0, SIDE)), (slice(None), slice(SIDE, 2 * SIDE))
    # plain fabric colour: the front is mostly plain, so its median (prints left out) is the fabric
    sil = cv2.erode((alpha[front] > 128).astype(np.uint8), ell(16)).astype(bool)
    sil[:TOP] = False
    px = rgb[front][sil].astype(np.float32)
    med = np.median(px, 0)
    near = np.sqrt(((px - med) ** 2).sum(1)) < 40
    fabric = np.median(px[near], 0)
    fab_lab = lab(fabric[None, None, :])[0, 0]
    out = np.zeros((SIDE, 2 * SIDE, 4), np.float32)
    for sl, is_front in ((front, True), (back, False)):
        c, a = half(rgb[sl], alpha[sl], fabric, fab_lab, is_front)
        out[sl][..., :3] = c
        out[sl][..., 3] = a * 255
    return np.clip(out + 0.5, 0, 255).astype(np.uint8), [int(round(v)) for v in fabric]


def main():
    os.makedirs(OUT, exist_ok=True)
    fabrics, tiles = {}, []
    for path in sorted(glob.glob(os.path.join(SRC, "*.webp"))):
        key = os.path.splitext(os.path.basename(path))[0]
        atlas, fabric = build(path)
        fabrics[key] = fabric
        im = Image.fromarray(atlas, "RGBA")
        im.save(os.path.join(OUT, key + ".webp"), quality=90, alpha_quality=85, method=6, exact=True)
        im.resize((1200, 600), Image.LANCZOS).save(os.path.join(OUT, key + "-sm.webp"), quality=88, alpha_quality=85, method=6, exact=True)
        print("wrote", key, fabric)
        if DEBUG:
            bg = Image.new("RGBA", im.size, tuple(fabric) + (255,))
            bg.alpha_composite(im)
            a = Image.fromarray(atlas[..., 3]).convert("RGB")
            t = Image.new("RGB", (512, 512))
            t.paste(bg.convert("RGB").resize((512, 256), Image.LANCZOS), (0, 0))
            t.paste(a.resize((512, 256), Image.LANCZOS), (0, 256))
            tiles.append(t)
    with open(os.path.join(OUT, "fabric.json"), "w") as fh:
        json.dump(fabrics, fh, indent=0)
    if DEBUG:
        sheet = Image.new("RGB", (512 * 4, 512 * 4))
        for i, t in enumerate(tiles):
            sheet.paste(t, ((i % 4) * 512, (i // 4) * 512))
        sheet.save(os.path.join(DEBUG, "prints-contact.png"))


if __name__ == "__main__":
    main()
