"""Front/back cut-outs of every men's tee for the realistic 3D tee on the site.

The 3D model is built in the browser from these images, so it is the exact shirt in the
product photos. Each output is one RGBA atlas: left half = front, right half = back
(mirrored, so it reads correctly when the model turns round). Both halves share one
silhouette (alpha), so the front and back surfaces meet at the edge.

    python build_tee3d.py            (needs brand/final/monk-brothers-mens-collection-final.png)
    MB_DEBUG_DIR=<dir> python build_tee3d.py   also writes a contact sheet

Writes tools/cache/tee3d/{collection}-{color}.webp (2048x1024); then run build_tee_prints.py,
which turns them into the print atlases the site loads.
"""
import os

import cv2
import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC = os.path.join(ROOT, "brand", "final", "monk-brothers-mens-collection-final.png")
OUT = os.path.join(ROOT, "tools", "cache", "tee3d")  # photo cut-outs; build_tee_prints.py makes the site files
DEBUG = os.environ.get("MB_DEBUG_DIR")

XS = [147, 423, 698, 975, 1252]  # men's sheet grid (source px), as in build_sheets_hd.py
YS = [160, 394, 629, 863, 1099]
CROP_H = 0.852
COLLECTIONS = ["essential", "wanderer", "grind", "roadster"]
COLORS = ["black", "off-white", "olive", "navy"]
SIDE = 1024  # atlas half size
FILL = 0.94  # share of the half the tee spans (longest side)


def ellipse(k):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))


def fill_holes(m):
    h, w = m.shape
    ff = np.zeros((h + 2, w + 2), np.uint8)
    ff[1:-1, 1:-1] = m.astype(np.uint8) * 255
    cv2.floodFill(ff, np.zeros((h + 4, w + 4), np.uint8), (0, 0), 128)
    return ff[1:-1, 1:-1] != 128


def segment(cell, thr=7.5):
    """Tee pixels vs the near-black studio background (2-7 levels)."""
    # black prints on black tees are as dark as the backdrop, but the tee's outline is lit:
    # a soft threshold plus a wide closing seals the outline, fill_holes does the inside
    # dark tees: shaded fabric sits at 5-15 levels against a 2-6 backdrop, so blur more and cut lower
    L = cv2.GaussianBlur(cell.max(2).astype(np.float32), (0, 0), 4 if thr < 10 else 2)
    m0 = cv2.morphologyEx((L > thr).astype(np.uint8), cv2.MORPH_OPEN, ellipse(5))
    # the outline comes from a fine closing (keeps the gap under each arm open); the wide
    # closing only fills the inside, where dark print areas would otherwise leave holes
    fine = fill_holes(cv2.morphologyEx(m0, cv2.MORPH_CLOSE, ellipse(9)).astype(bool))
    coarse = fill_holes(cv2.morphologyEx(m0, cv2.MORPH_CLOSE, ellipse(31)).astype(bool))
    m = (fine | E0(coarse, 41)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    keep = [i for i in range(1, n) if st[i, 4] > 40000]
    m = fill_holes(np.isin(lab, keep))
    # nothing above the first wide row (collars) belongs to a tee: stray specks, hanger tips
    wide = np.flatnonzero(m.sum(1) > 250)
    m[: max(wide[0] - 3, 0)] = False
    return m


def runs(row):
    e = np.flatnonzero(np.diff(np.r_[0, row.astype(np.int8), 0]))
    return e.reshape(-1, 2)


def centres(m):
    """Body centre lines of the front and back tee, from the hem rows (below the sleeves)."""
    ys = np.flatnonzero(m.any(1))
    top, bot = ys[0], ys[-1]
    got = []
    for y in range(int(top + 0.80 * (bot - top)), int(top + 0.96 * (bot - top)), 3):
        rr = [r for r in runs(m[y]) if r[1] - r[0] > 12]
        if len(rr) < 2:
            continue
        # the widest background gap in the row separates the front tee from the back tee
        gaps = [rr[i + 1][0] - rr[i][1] for i in range(len(rr) - 1)]
        k = int(np.argmax(gaps))
        got.append([(rr[0][0] + rr[k][1]) / 2, (rr[k + 1][0] + rr[-1][1]) / 2])
    return np.median(np.array(got), 0)


def mirror_x(a, cx):
    """a reflected about the vertical line x = cx (same shape); what falls outside is zero."""
    w = a.shape[1]
    src = np.round(2 * cx - np.arange(w)).astype(int)
    ok = (src >= 0) & (src < w)
    out = np.zeros_like(a)
    out[:, ok] = a[:, src[ok]]
    return out


def symmetric(m, cx, keep_left):
    xs = np.arange(m.shape[1])
    side = xs < cx + 1.5 if keep_left else xs > cx - 1.5  # overlap the axis so the halves join
    half = m & side[None, :]
    return half | mirror_x(half, cx)


def drop_hanger(m):
    """The back shots hang on a thin hook above the collar: open it away, keep the rest crisp."""
    opened = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, ellipse(45)).astype(bool)
    near = cv2.dilate(opened.astype(np.uint8), ellipse(9)).astype(bool)
    out = m & near
    n, lab, st, _ = cv2.connectedComponentsWithStats(out.astype(np.uint8))
    big = 1 + np.argmax(st[1:, 4])
    return lab == big


def bleed(rgb, w):
    """Push-pull: carry edge colours outward into w==0 pixels (no dark fringe at the cut)."""
    pyr = [(rgb * w[..., None], w)]
    while min(pyr[-1][1].shape) > 8:
        c, a = pyr[-1]
        s = (c.shape[1] // 2, c.shape[0] // 2)
        pyr.append((cv2.resize(c, s, interpolation=cv2.INTER_AREA), cv2.resize(a, s, interpolation=cv2.INTER_AREA)))
    c, a = pyr[-1]
    filled = c / np.maximum(a, 1e-6)[..., None]
    for c, a in reversed(pyr[:-1]):
        up = cv2.resize(filled, (c.shape[1], c.shape[0]), interpolation=cv2.INTER_LINEAR)
        k = np.clip(a * 3.0, 0, 1)[..., None]
        filled = c / np.maximum(a, 1e-6)[..., None] * k + up * (1 - k)
    return filled


def E0(a, k):
    return cv2.erode(a.astype(np.uint8), ellipse(k)).astype(bool)


def build(cell, dbg=None):
    h, w, _ = cell.shape
    # bright tees throw a glow onto the backdrop: scale the outline threshold with the fabric
    m = segment(cell)
    Lr = cell.max(2)
    m = segment(cell, float(np.clip(0.3 * np.median(Lr[E0(m, 41)]), 6.2, 55)))
    cf, cb = centres(m)
    img = cell.astype(np.float32)
    X = np.arange(w)[None, :]
    E = lambda a, k: cv2.erode(a.astype(np.uint8), ellipse(k)).astype(bool)

    # ---- silhouettes: the front's left half and the back's right half are unoccluded; mirror them.
    # Eroded a little: the loose mask includes the backdrop's glow around each tee.
    sil_b = E(drop_hanger(symmetric(m, cb, keep_left=False)), 7)
    # The front's right sleeve sits under the back tee (on the black tees the two merge into one
    # blob), so its real outline can't be trusted: the whole front outline is the left half mirrored.
    sil_f = E(symmetric(m, cf, keep_left=True), 7)
    sil_f = fill_holes(cv2.morphologyEx(sil_f.astype(np.uint8), cv2.MORPH_OPEN, ellipse(9)).astype(bool))
    # ... and so is its texture outside the chest: the right side seam, armpit and sleeve
    rows = np.flatnonzero(sil_f.any(1))
    hem_row = sil_f[int(rows[0] + 0.8 * (rows[-1] - rows[0]))]
    th = (np.flatnonzero(hem_row)[-1] - np.flatnonzero(hem_row)[0]) / 2
    ramp = np.clip((X - (cf + 0.8 * th)) / (0.16 * th), 0, 1).astype(np.float32)
    zone = np.broadcast_to(ramp > 0, (h, w))

    # colour trust: on light tees only clearly lit pixels (no dark halo); on dark tees everything
    L = cv2.GaussianBlur(cell.max(2).astype(np.float32), (0, 0), 1.5)
    med = float(np.median(L[sil_f]))
    # the mirrored outlines reach past the real one where a shoulder sits lower in the photo:
    # only pixels the segmentation saw as tee may give colour (the bleed fills the rest)
    real = E(m, 7)
    if med < 70:
        lit = L > 0.55 * med
        tf = sil_f & real & (lit | E(sil_f, 25))
        tb = sil_b & real & (lit | E(sil_b, 25))
    else:
        # deep inside the outline everything is tee (prints included); near the edge only lit fabric
        lit = L > 0.4 * med
        tf = sil_f & real & (lit | E(sil_f, 25))
        tb = sil_b & real & (lit | E(sil_b, 25))

    # ---- rebuild the front's right side from its left one (sleeve tab painted out)
    hidden = sil_f & zone
    src = img.copy()
    r, g, b = img[..., 0], img[..., 1], img[..., 2]  # no orange sleeve tab on the rebuilt sleeve
    tab = (r > 120) & (r - b > 70) & (r - g > 25) & (X < cf - 0.45 * (cf - np.flatnonzero(sil_f.any(0))[0]))
    tab = cv2.dilate(tab.astype(np.uint8), ellipse(17))
    if tab.any():
        src = cv2.inpaint(np.clip(src, 0, 255).astype(np.uint8), tab, 11, cv2.INPAINT_TELEA).astype(np.float32)
    mir = mirror_x(src, cf)
    k = np.where(hidden, np.broadcast_to(ramp, (h, w)), 0.0)
    k = np.where(hidden & ~tf, 1.0, k)[..., None]  # never blend backdrop into the rebuilt sleeve
    front = img * (1 - k) + mir * k
    trusted_f = (tf & ~hidden) | (hidden & mirror_x(tf, cf))

    # ---- register the back onto the front's frame (bbox to bbox)
    def bbox(a):
        ys, xs = np.flatnonzero(a.any(1)), np.flatnonzero(a.any(0))
        return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1

    fx0, fy0, fx1, fy1 = bbox(sil_f)
    bx0, by0, bx1, by1 = bbox(sil_b)
    sx, sy = (fx1 - fx0) / (bx1 - bx0), (fy1 - fy0) / (by1 - by0)
    M = np.float32([[sx, 0, fx0 - bx0 * sx], [0, sy, fy0 - by0 * sy]])
    warp = lambda a: cv2.warpAffine(a.astype(np.uint8) * 255, M, (w, h), flags=cv2.INTER_LINEAR) > 127
    # seen from behind, the model's left is the back photo's right: mirror about the frame centre,
    # so front and back line up point for point (and the back half reads correctly in 3D)
    cxm = (fx0 + fx1 - 1) / 2
    back = mirror_x(cv2.warpAffine(img, M, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT), cxm)
    sb_r, trusted_b = mirror_x(warp(sil_b), cxm), mirror_x(warp(tb), cxm)

    # ---- one silhouette for both sides: the front photo's own outline (the hero view is never
    # cut), plus the back collar, which the front shows from the inside. The back photo is
    # fitted into it; any sliver it does not cover is filled with its fabric by the bleed.
    neck = (np.abs(X - cf) < 0.22 * (fx1 - fx0)) & (np.arange(h)[:, None] < fy0 + 0.12 * (fy1 - fy0))
    sil = sil_f | (neck & sb_r)
    sil = fill_holes(cv2.morphologyEx(sil.astype(np.uint8), cv2.MORPH_OPEN, ellipse(9)).astype(bool))
    trusted_f = trusted_f | (neck & sb_r & m)

    # ---- square frame around the front bbox, scaled into SIDE x SIDE
    bw, bh = fx1 - fx0, fy1 - fy0
    s = SIDE * FILL / max(bw, bh)
    cx, cy = (fx0 + fx1) / 2, (fy0 + fy1) / 2
    T = np.float32([[s, 0, SIDE / 2 - cx * s], [0, s, SIDE / 2 - cy * s]])

    if dbg is not None:
        dbg.update(m=m, sil_f=sil_f, sil_b=sil_b, tf=tf, hidden=hidden, trusted_f=trusted_f, sil=sil, front=front, T=T, cf=cf, L=L)

    def put(rgb, trusted):
        col = bleed(rgb, E(trusted, 3).astype(np.float32))
        return cv2.warpAffine(col, T, (SIDE, SIDE), flags=cv2.INTER_AREA, borderMode=cv2.BORDER_REPLICATE)

    a = cv2.warpAffine(sil.astype(np.float32), T, (SIDE, SIDE), flags=cv2.INTER_AREA)
    atlas = np.zeros((SIDE, SIDE * 2, 4), np.float32)
    atlas[:, :SIDE, :3] = put(front, trusted_f)
    atlas[:, SIDE:, :3] = put(back, trusted_b)  # already mirrored: seen from behind
    atlas[:, :SIDE, 3] = atlas[:, SIDE:, 3] = a * 255  # one silhouette, same u for both sides
    return np.clip(atlas + 0.5, 0, 255).astype(np.uint8)


def main():
    os.makedirs(OUT, exist_ok=True)
    full = Image.open(SRC).convert("RGB")
    sc = full.width / 1254
    tiles = []
    for r, coll in enumerate(COLLECTIONS):
        for c, color in enumerate(COLORS):
            # neighbouring tees touch at the cell borders: a 2 px margin keeps their sleeve tips out
            x0, x1 = int((XS[c] + 2) * sc), int((XS[c + 1] - 2) * sc)
            y0 = int((YS[r] + 2) * sc)
            y1 = int((YS[r] + (YS[r + 1] - YS[r]) * CROP_H) * sc)
            atlas = build(np.asarray(full.crop((x0, y0, x1, y1))))
            im = Image.fromarray(atlas, "RGBA")
            name = f"{coll}-{color}"
            im.save(os.path.join(OUT, name + ".webp"), quality=88, alpha_quality=90, method=6, exact=True)
            print("wrote", name)
            if DEBUG:
                bg = Image.new("RGBA", im.size, (128, 128, 128, 255))
                bg.alpha_composite(im)
                tiles.append(bg.convert("RGB").resize((512, 256), Image.LANCZOS))
    if DEBUG:
        sheet = Image.new("RGB", (512 * 4, 256 * 4))
        for i, t in enumerate(tiles):
            sheet.paste(t, ((i % 4) * 512, (i // 4) * 256))
        sheet.save(os.path.join(DEBUG, "tee3d-contact.png"))


if __name__ == "__main__":
    main()
