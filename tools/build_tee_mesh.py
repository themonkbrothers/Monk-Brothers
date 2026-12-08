"""Builds the 3D tee garment: site/public/model/tee.bin.

The tee is modelled to the product photos' own cut (measured from the atlases built by
build_tee3d.py, in the same frame: 2.6 model units across one photo): a boxy body with drop
shoulders, short sleeves hanging at the photo's angle, a ribbed crew collar, and an open hem
and open cuffs with a little fabric thickness. Soft drape folds are part of the surface, and
ambient occlusion (armpits, collar, folds, inside the shirt) is baked into the vertices.

    python build_tee_mesh.py

Output: tee.bin (gzip) and tee-raw.bin (the same bytes, not compressed). Layout, little endian:
u32 json_len, json (counts, position bounds, shader constants; padded to 4), then positions
(uint16 x3 per vertex, quantized to the bounds, each component delta-coded from the previous
vertex), int8 normals (4/vertex), uint8 extra (4/vertex: ambient occlusion, light inside the
shirt, part, 0), padding to 4, and indices (uint16, or uint32 past 65535 vertices; delta-coded).
part: 0 body, 1 hem/cuff rim, 2 collar.
"""
import gzip
import json
import os
import struct

import numpy as np
from scipy import sparse
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "site", "public", "model", "tee.bin")  # gzip
OUT_RAW = os.path.join(HERE, "..", "site", "public", "model", "tee-raw.bin")  # for browsers without DecompressionStream

# ---- the cut (model units, +z = front) -------------------------------------------------
HEM_Y = -1.218
W_TOP, W_HEM = 0.624, 0.668  # body half width under the arms, at the hem
D_CHEST, D_HEM, D_SHOULDER = 0.335, 0.32, 0.26  # body half depth
A = np.array([0.511, 0.683, 0.0])  # sleeve root centre (right sleeve; mirrored for the left)
C = np.array([0.885, 0.045, 0.0])  # cuff centre
RA, RC = 0.34, 0.18
AX = (C - A) / np.linalg.norm(C - A)
SLEEVE_Z = 0.93  # sleeves a touch flatter front to back
# neck, measured on the product photos (front view): the collar's seam on the body is an ellipse
# (plan view) of half-width 0.345, down to y 0.92 at the front; the rib folds over at half-width
# 0.255, at y 1.0 at the front and 1.225 at the back. The front photo's neck sits 0.03 left of centre.
NECK = dict(rx=0.345, rz=0.25, zc=-0.02, fold_rx=0.255, fold_rz=0.2, fold_zc=-0.025, shift=-0.03)


def neck_x(x, z):
    """x relative to the neck's centre line (skewed: the front photo's collar is off centre)."""
    return x - NECK["shift"] * sstep(-0.1, 0.18, z)
THICK = 0.013  # fabric thickness shown at the hem and cuffs
H = 0.0165  # meshing grid step


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def softplus(t, k):
    return k * np.logaddexp(0.0, t / k)


# ---- smooth gradient noise (Perlin) for the drape ------------------------------------------
_rng = np.random.RandomState(7)
_PERM = np.concatenate([_rng.permutation(256)] * 2)
_G = np.array([[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1],
               [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]], float)


def perlin(x, y, z, seed=0):
    x = x + seed * 17.13
    y = y + seed * 5.71
    xi, yi, zi = np.floor(x).astype(int), np.floor(y).astype(int), np.floor(z).astype(int)
    xf, yf, zf = x - xi, y - yi, z - zi
    xi, yi, zi = xi & 255, yi & 255, zi & 255
    fade = lambda t: t * t * t * (t * (t * 6 - 15) + 10)
    u, v, w = fade(xf), fade(yf), fade(zf)

    def grad(ix, iy, iz, dx, dy, dz):
        h = _PERM[_PERM[_PERM[ix] + iy] + iz] % 12
        g = _G[h]
        return g[..., 0] * dx + g[..., 1] * dy + g[..., 2] * dz

    n = 0.0
    out = None
    for cx in (0, 1):
        for cy in (0, 1):
            for cz in (0, 1):
                wgt = (u if cx else 1 - u) * (v if cy else 1 - v) * (w if cz else 1 - w)
                val = grad((xi + cx) & 255, (yi + cy) & 255, (zi + cz) & 255, xf - cx, yf - cy, zf - cz) * wgt
                out = val if out is None else out + val
    return out


# ---- the solid shirt -------------------------------------------------------------------------
def torso(x, y, z):
    W = W_TOP + (W_HEM - W_TOP) * sstep(-0.45, -0.9, y)
    # front: fuller at the chest, then hangs straight; back: shoulder blades, a slight flare at the hem
    Df = 0.305 + 0.035 * np.exp(-(((y - 0.42) / 0.5) ** 2)) + 0.012 * sstep(-0.7, -1.2, y)
    Db = 0.285 + 0.03 * np.exp(-(((y - 0.62) / 0.33) ** 2)) + 0.02 * sstep(-0.6, -1.2, y)
    top = sstep(0.75, 1.2, y)
    Df = Df + (0.25 - Df) * top
    Db = Db + (0.25 - Db) * top
    D = np.where(z > 0, Df, Db)
    p = 2.45  # a rounded box
    ax, az = np.abs(x) / W + 1e-9, np.abs(z) / D + 1e-9
    q = ax ** p + az ** p
    R = q ** (1 / p)
    gx = q ** (1 / p - 1) * ax ** (p - 1) / W
    gz = q ** (1 / p - 1) * az ** (p - 1) / D
    f = (R - 1) / np.sqrt(gx * gx + gz * gz)
    # sloping shoulders, arched front to back
    # the front neckline drops below the shoulder points; the back of the neck only a little
    nx = neck_x(x, z)
    drop = 0.26 * np.exp(-((nx / 0.27) ** 2)) * sstep(0.0, 0.24, z) + 0.012 * np.exp(-((nx / 0.25) ** 2)) * sstep(0.0, -0.25, z)
    ytop = 1.222 - 0.6 * softplus(np.abs(x) - 0.30, 0.05) - 0.9 * z * z - drop
    return smax(f, y - ytop, 0.12)


def round_cone(px, py, pz, a, b, r1, r2):
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pax, pay, paz = px - a[0], py - a[1], pz - a[2]
    yv = pax * ba[0] + pay * ba[1] + paz * ba[2]
    zv = yv - l2
    qx, qy, qz = pax * l2 - ba[0] * yv, pay * l2 - ba[1] * yv, paz * l2 - ba[2] * yv
    x2 = qx * qx + qy * qy + qz * qz
    y2 = yv * yv * l2
    z2 = zv * zv * l2
    k = np.sign(rr) * rr * rr * x2
    d3 = (np.sqrt(np.maximum(x2 * a2 * il2, 0)) + yv * rr) * il2 - r1
    d1 = np.sqrt(x2 + z2) * il2 - r2
    d2 = np.sqrt(x2 + y2) * il2 - r1
    return np.where(np.sign(zv) * a2 * z2 > k, d1, np.where(np.sign(yv) * a2 * y2 < k, d2, d3))


C_EXT = C + AX * 0.14  # the sleeve runs on past the cuff; the cuff plane opens it


def sleeve(x, y, z):
    return round_cone(np.abs(x), y, z / SLEEVE_Z, A, C_EXT, RA, RC - 0.006) * SLEEVE_Z


def base_field(x, y, z):
    return smin(torso(x, y, z), sleeve(x, y, z), 0.075)


def ridges(v, centres, w):
    return sum(np.exp(-(((v - c) / w) ** 2)) for c in centres)


def folds(x, y, z):
    """Outward displacement of the surface: the drape of a heavy cotton tee on a form."""
    ax = np.abs(x)
    s = np.where(x < 0, -1.0, 1.0)
    body = sstep(1.0, 0.78, y)  # shoulders and collar stay smooth
    below = sstep(0.45, -1.05, y)  # drape grows toward the hem
    # long vertical folds hanging from the chest and the shoulder blades; they meander a little
    mx = x * 3.4 + 0.45 * perlin(y * 1.1, z * 2.0, x * 0.5, 11)
    drape = perlin(mx, y * 0.42, z * 2.6, 1)
    drape = np.sign(drape) * np.abs(drape) ** 0.8  # rounder crests
    disp = drape * (0.005 + 0.026 * below)
    cf = sstep(0.04, 0.2, ax)  # terms built on |x| fade out at the centre line, so it stays smooth
    # the sides: an oversized body gathers a deeper fold under each arm
    side = np.exp(-(((ax - 0.6) / 0.09) ** 2)) * sstep(-0.05, -0.5, y)
    disp += cf * side * (0.018 * perlin(y * 1.6, z * 4.0, s, 12) - 0.006)
    # folds running from the armpits down toward the middle, front and back
    P = np.array([0.6, 0.0])
    d = np.array([-0.55, -0.835])
    rx, ry = ax - P[0], y - P[1]
    along = rx * d[0] + ry * d[1]
    across = rx * -d[1] + ry * d[0] + 0.03 * perlin(along * 3, z * 3, s, 13)
    pit = sstep(-0.02, 0.06, along) * sstep(0.62, 0.15, along) * sstep(0.2, 0.32, np.abs(z))
    disp += cf * pit * (0.015 * ridges(across, (-0.09, 0.0, 0.1), 0.028) - 0.009) * (0.7 + 0.6 * perlin(along * 4, z * 5, s * 3, 14))
    # sleeves: compression rings near the armpit underside, a soft crease along the top
    t = (ax - A[0]) * AX[0] + (y - A[1]) * AX[1]
    off = (ax - A[0]) * -AX[1] + (y - A[1]) * AX[0]  # + is the outer/upper side of the sleeve
    insl = sstep(0.56, 0.66, ax) * sstep(-0.12, 0.05, y)
    rings = np.cos(2 * np.pi * (t + 0.02 * perlin(off * 6, z * 6, s, 15)) / 0.075)
    under = sstep(0.05, -0.12, off)
    disp += insl * (under * sstep(0.12, 0.2, t) * sstep(0.45, 0.32, t) * rings * 0.009)
    disp += insl * perlin(t * 6.0, off * 9.0, z * 6.0, 16) * 0.008
    # a slow, uneven swell so nothing looks machine-perfect
    low = perlin(x * 1.4, y * 1.2, z * 1.4, 4) * 0.01
    return disp * body + low


def field(x, y, z):
    return base_field(x, y, z) - folds(x, y, z)


def grad(P, eps=0.0035):
    g = np.zeros_like(P)
    for i in range(3):
        d = np.zeros(3)
        d[i] = eps
        g[:, i] = (field(*(P + d).T) - field(*(P - d).T)) / (2 * eps)
    return g


def project(P, steps=3):
    for _ in range(steps):
        f = field(*P.T)
        g = grad(P)
        g2 = np.maximum((g * g).sum(1), 1e-8)
        step = (f / g2)[:, None] * g
        n = np.linalg.norm(step, axis=1, keepdims=True)
        step *= np.minimum(1.0, H / np.maximum(n, 1e-12))
        P = P - step
    return P


# ---- surface nets ------------------------------------------------------------------------------
def surface_nets():
    xs = np.arange(-1.22, 1.22 + H, H)
    ys = np.arange(-1.45, 1.32 + H, H)
    zs = np.arange(-0.5, 0.5 + H, H)
    X, Y, Z = np.meshgrid(xs, ys, zs, indexing="ij")
    F = base_field(X, Y, Z)
    near = np.abs(F) < 0.08
    F[near] -= folds(X[near], Y[near], Z[near])
    inside = F < 0
    nx, ny, nz = F.shape
    corners = [(i, j, k) for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    sl = lambda i, j, k: (slice(i, nx - 1 + i), slice(j, ny - 1 + j), slice(k, nz - 1 + k))
    cnt = sum(inside[sl(*c)].astype(np.int8) for c in corners)
    cellmask = (cnt > 0) & (cnt < 8)
    cells = np.argwhere(cellmask)
    cid = np.full(cellmask.shape, -1, np.int64)
    cid[tuple(cells.T)] = np.arange(len(cells))
    # vertex = mean of the edge crossings in its cell
    acc = np.zeros((len(cells), 3))
    num = np.zeros(len(cells))
    org = np.array([xs[0], ys[0], zs[0]])
    for a in corners:
        for b in corners:
            if sum(abs(a[i] - b[i]) for i in range(3)) != 1 or a > b:
                continue
            fa = F[cells[:, 0] + a[0], cells[:, 1] + a[1], cells[:, 2] + a[2]]
            fb = F[cells[:, 0] + b[0], cells[:, 1] + b[1], cells[:, 2] + b[2]]
            m = (fa < 0) != (fb < 0)
            t = fa[m] / (fa[m] - fb[m])
            pa = cells[m] + np.array(a)
            pb = cells[m] + np.array(b)
            acc[m] += pa + (pb - pa) * t[:, None]
            num[m] += 1
    P = org + acc / num[:, None] * H
    # quads across every grid edge with a sign change
    quads = []
    for axis in range(3):
        o = [0, 0, 0]
        o[axis] = 1
        a = inside[: nx - o[0], : ny - o[1], : nz - o[2]]
        b = inside[o[0]:, o[1]:, o[2]:]
        e = np.argwhere(a != b)
        u, v = [d for d in range(3) if d != axis]
        keep = (e[:, u] > 0) & (e[:, v] > 0) & (e[:, u] < cellmask.shape[u]) & (e[:, v] < cellmask.shape[v]) & (e[:, axis] < cellmask.shape[axis])
        e = e[keep]
        inner = a[tuple(e.T)]
        def cell(du, dv):
            c = e.copy()
            c[:, u] -= du
            c[:, v] -= dv
            return cid[tuple(c.T)]
        q = np.stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)], 1)
        flip = inner if axis != 1 else ~inner
        q[flip] = q[flip][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    Q = Q[(Q >= 0).all(1)]
    # split each quad along its shorter diagonal
    d02 = np.linalg.norm(P[Q[:, 0]] - P[Q[:, 2]], axis=1)
    d13 = np.linalg.norm(P[Q[:, 1]] - P[Q[:, 3]], axis=1)
    t1 = np.where((d02 <= d13)[:, None], Q[:, [0, 1, 2]], Q[:, [0, 1, 3]])
    t2 = np.where((d02 <= d13)[:, None], Q[:, [0, 2, 3]], Q[:, [1, 2, 3]])
    T = np.concatenate([t1, t2])
    # make the winding face outward (the solid's normals point out of it)
    cen = P[T].mean(1)
    nrm = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    if (nrm * grad(cen)).sum() < 0:
        T = T[:, ::-1]
    return P, T


def relax(P, T, iters=3):
    n = len(P)
    rows = np.concatenate([T[:, 0], T[:, 1], T[:, 2], T[:, 1], T[:, 2], T[:, 0]])
    cols = np.concatenate([T[:, 1], T[:, 2], T[:, 0], T[:, 0], T[:, 1], T[:, 2]])
    Adj = sparse.csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(n, n))
    Adj.data[:] = 1.0
    deg = np.asarray(Adj.sum(1)).ravel()
    for _ in range(iters):
        avg = Adj @ P / deg[:, None]
        P = project(P + (avg - P) * 0.5, 2)
    return P


# ---- openings ---------------------------------------------------------------------------------
def clip_value(P):
    x, y, z = P.T
    hem = HEM_Y + 0.009 * perlin(x * 2.2, z * 2.2, 0.5, 21) - y
    ax = np.abs(x)
    q = np.stack([ax - C[0], y - C[1], z - C[2]], 1)
    along = q[:, 0] * AX[0] + q[:, 1] * AX[1]
    radial = np.linalg.norm(q - along[:, None] * np.array([AX[0], AX[1], 0]), axis=1)
    cuff = np.minimum(along, RC * 1.3 - radial)
    nk = NECK
    ell = (1 - ((neck_x(x, z) / nk["rx"]) ** 2 + ((z - nk["zc"]) / nk["rz"]) ** 2)) * nk["rx"]
    neck = np.minimum(ell, y - 0.85)
    return np.maximum(np.maximum(hem, cuff), neck)


def clip(P, T):
    c = clip_value(P)
    keep = c < 0
    k = keep[T].sum(1)
    out = [T[k == 3]]
    newP = list(P)
    edge = {}

    def cut(a, b):
        key = (min(a, b), max(a, b))
        if key not in edge:
            t = c[a] / (c[a] - c[b])
            newP.append(P[a] + (P[b] - P[a]) * t)
            edge[key] = len(newP) - 1
        return edge[key]

    extra = []
    for tri in T[(k == 1) | (k == 2)]:
        kin = keep[tri]
        # rotate so the odd vertex comes first
        odd = int(np.flatnonzero(kin if kin.sum() == 1 else ~kin)[0])
        a, b, cc = tri[odd], tri[(odd + 1) % 3], tri[(odd + 2) % 3]
        ab, ac = cut(a, b), cut(a, cc)
        if kin.sum() == 1:
            extra.append([a, ab, ac])
        else:
            extra.append([ab, b, cc])
            extra.append([ab, cc, ac])
    T2 = np.concatenate([out[0], np.array(extra, np.int64)]) if extra else out[0]
    P2 = np.array(newP)
    # drop unused vertices
    used = np.unique(T2)
    remap = np.full(len(P2), -1)
    remap[used] = np.arange(len(used))
    return P2[used], remap[T2]


def boundary_loops(T):
    from collections import defaultdict
    cnt = defaultdict(int)
    for t in T:
        for i in range(3):
            a, b = t[i], t[(i + 1) % 3]
            cnt[(min(a, b), max(a, b))] += 1
    nxt = {}
    for t in T:
        for i in range(3):
            a, b = int(t[i]), int(t[(i + 1) % 3])
            if cnt[(min(a, b), max(a, b))] == 1:
                nxt[a] = b
    loops, seen = [], set()
    for s in list(nxt):
        if s in seen:
            continue
        loop, v = [], s
        while v not in seen and v in nxt:
            seen.add(v)
            loop.append(v)
            v = nxt[v]
        if len(loop) > 8:
            loops.append(loop)
    return loops


def vertex_normals(P, T):
    n = np.zeros_like(P)
    fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for i in range(3):
        np.add.at(n, T[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def ao_field(P, N):
    """Occlusion from the solid itself: how much of the space along the normal is filled."""
    occ = np.zeros(len(P))
    tot = 0.0
    for d, w in ((0.025, 1.0), (0.05, 0.8), (0.1, 0.6), (0.18, 0.4), (0.3, 0.25)):
        f = field(*(P + N * d).T)
        occ += w * np.clip((d - f) / d, 0, 1)
        tot += w
    return np.clip(1 - 1.15 * occ / tot, 0.2, 1.0)


def cavity(P, T, N):
    """Fold valleys catch less light: darken where the surface is concave (smoothed Laplacian)."""
    n = len(P)
    rows = np.concatenate([T[:, 0], T[:, 1], T[:, 2], T[:, 1], T[:, 2], T[:, 0]])
    cols = np.concatenate([T[:, 1], T[:, 2], T[:, 0], T[:, 0], T[:, 1], T[:, 2]])
    Adj = sparse.csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(n, n))
    Adj.data[:] = 1.0
    deg = np.asarray(Adj.sum(1)).ravel()
    Q = P.copy()
    for _ in range(6):  # a wider neighbourhood: folds, not grid noise
        Q = Adj @ Q / deg[:, None]
    k = ((Q - P) * N).sum(1)  # > 0 in a valley
    return np.clip(1.0 - k / 0.006 * 0.35, 0.55, 1.0)


def main():
    P, T = surface_nets()
    print("surface nets", len(P), "verts", len(T), "tris")
    P = relax(P, T)
    P, T = clip(P, T)
    print("clipped", len(P), "verts", len(T), "tris")
    loops = boundary_loops(T)
    print("openings", [len(l) for l in loops])
    N = grad(P)
    N /= np.linalg.norm(N, axis=1, keepdims=True)
    ao = ao_field(P, N) * cavity(P, T, N)
    # light that reaches inside the shirt: falls off with the distance to the nearest opening
    lp = np.concatenate([P[l] for l in loops])
    dist, _ = cKDTree(lp).query(P)
    inner = 0.22 + 0.6 * np.exp(-dist / 0.32)
    part = np.zeros(len(P))

    verts, norms, aos, inns, parts, tris = [P], [N], [ao], [inner], [part], [T]
    base = len(P)

    def add(vp, vn, va, vi, vt, ft):
        nonlocal base
        verts.append(vp), norms.append(vn), aos.append(va), inns.append(vi), parts.append(vt), tris.append(ft + base)
        base += len(vp)

    neck_loop = None
    for loop in loops:
        L = P[loop]
        cy = L[:, 1].mean()
        if cy > 0.9:
            neck_loop = loop
            continue
        # rim: the fabric's cut edge, turned slightly inward (hem and cuffs)
        n = N[loop]
        Lin = L - n * THICK
        m = len(loop)
        i = np.arange(m)
        j = (i + 1) % m
        F = np.stack([np.stack([i, j, j + m], 1), np.stack([i, j + m, i + m], 1)], 1).reshape(-1, 3)
        # boundary edges run along the body's winding: the rim continues it outward
        vp = np.concatenate([L, Lin])
        rn = vertex_normals(vp, F)
        out = L.mean(0) - P[loop].mean(0)
        add(vp, rn, np.concatenate([ao[loop], ao[loop] * 0.8]), np.concatenate([inner[loop], inner[loop]]),
            np.full(2 * m, 1.0), F[:, ::-1] if False else F)

    # ribbed crew collar: from its seam on the body, up to where the rib folds over, then down inside
    L = P[neck_loop]
    seg = np.linalg.norm(np.roll(L, -1, 0) - L, axis=1)
    s_ = np.concatenate([[0], np.cumsum(seg)])
    M = 640
    st = np.linspace(0, s_[-1], M, endpoint=False)
    Lc = np.concatenate([L, L[:1]])
    O = np.stack([np.interp(st, s_, Lc[:, k]) for k in range(3)], 1)
    nk = NECK
    phi = np.arctan2(neck_x(O[:, 0], O[:, 2]), O[:, 2] - nk["zc"])  # 0 = centre front
    fz = nk["fold_zc"] + nk["fold_rz"] * np.cos(phi)
    fx = nk["fold_rx"] * np.sin(phi) + nk["shift"] * sstep(-0.1, 0.18, fz)
    fy = 1.225 - 0.225 * np.maximum(np.cos(phi), 0) ** 2.2
    F_ = np.stack([fx, fy, fz], 1)
    for _ in range(3):
        F_ = (np.roll(F_, 1, 0) + 2 * F_ + np.roll(F_, -1, 0)) / 4
    u = F_ - O
    Lb = np.linalg.norm(u, axis=1, keepdims=True)
    u /= Lb
    tan = np.roll(O, -1, 0) - np.roll(O, 1, 0)
    nb = np.cross(tan, u)
    nb /= np.linalg.norm(nb, axis=1, keepdims=True)
    radial = O - np.array([0.0, 0.0, nk["zc"]])
    radial[:, 1] = 0
    if (nb * radial).sum() < 0:
        nb = -nb
    # profile along the band: (fraction of the band from the seam, offset along nb, extra offset along u)
    TH = 0.017
    prof = [(0.0, 0.0, 0.0), (0.2, 0.004, 0.0), (0.5, 0.006, 0.0), (0.8, 0.005, 0.0), (1.0, 0.0, 0.0),
            (1.0, -0.006, 0.005), (1.0, -TH + 0.003, 0.004), (1.0, -TH, 0.0), (0.65, -TH, 0.0), (0.3, -TH + 0.002, 0.0)]
    ribs = 0.5 + 0.5 * np.cos(2 * np.pi * st / 0.0105)
    cp = []
    for k, (f, off, ex) in enumerate(prof):
        bump = 0.0009 * ribs * (1.0 if 1 <= k <= 3 else 0.0)
        cp.append(O + u * (Lb * f + ex) + nb * (off + bump)[:, None])
    CP = np.concatenate(cp)
    K = len(prof)
    Fc = []
    for k in range(K - 1):
        i = np.arange(M) + k * M
        j = (np.arange(M) + 1) % M + k * M
        Fc.append(np.stack([i, j, j + M], 1))
        Fc.append(np.stack([i, j + M, i + M], 1))
    Fc = np.concatenate(Fc)
    cn = vertex_normals(CP, Fc)
    if (cn[2 * M:3 * M] * nb).sum() < 0:  # the outer face must face away from the neck
        Fc = Fc[:, ::-1]
        cn = -cn
    cao = np.concatenate([np.full(M, v) for v in (0.8, 0.92, 0.97, 0.97, 0.95, 0.9, 0.75, 0.6, 0.5, 0.45)])
    add(CP, cn, cao, np.full(len(CP), 0.5), np.full(len(CP), 2.0), Fc)

    V = np.concatenate(verts)
    Nn = np.concatenate(norms)
    Ao = np.concatenate(aos)
    In = np.concatenate(inns)
    Pt = np.concatenate(parts)
    I = np.concatenate(tris).astype(np.int64)
    print("final", len(V), "verts", len(I), "tris")

    n = len(V)
    lo, hi = V.min(0), V.max(0)
    meta = {
        "vertices": int(n),
        "indices": int(I.size),
        "lo": [float(v) for v in lo],
        "hi": [float(v) for v in hi],
        "hemY": HEM_Y,
        "cuff": [float(C[0]), float(C[1]), float(AX[0]), float(AX[1])],
        "neck": NECK,
    }
    js = json.dumps(meta).encode()
    js += b" " * (-len(js) % 4)
    # positions quantized to 16 bits of the bounding box; positions and indices delta-coded,
    # which gzip packs far better (neighbouring vertices and triangles are close in the arrays)
    q = np.round((V - lo) / (hi - lo) * 65535).astype(np.int64)
    dq = np.diff(q, axis=0, prepend=np.zeros((1, 3), np.int64)) & 0xFFFF
    wide = n >= 65536
    di = np.diff(I.ravel(), prepend=0)
    di = (di & 0xFFFFFFFF).astype("<u4") if wide else (di & 0xFFFF).astype("<u2")
    body = [
        struct.pack("<I", len(js)),
        js,
        dq.astype("<u2").tobytes(),
        np.concatenate([np.clip(np.round(Nn * 127), -127, 127), np.zeros((n, 1))], 1).astype(np.int8).tobytes(),
        np.stack([Ao * 255, In * 255, Pt, np.zeros(n)], 1).round().clip(0, 255).astype(np.uint8).tobytes(),
    ]
    used = sum(len(x) for x in body)
    body.append(bytes(1) * (-used % 4))  # indices start 4-aligned
    body.append(di.tobytes())
    blob = b"".join(body)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as fh:
        fh.write(gzip.compress(blob, 9, mtime=0))
    with open(OUT_RAW, "wb") as fh:
        fh.write(blob)
    print("wrote", OUT, os.path.getsize(OUT) // 1024, "KB gzip,", len(blob) // 1024, "KB raw")


if __name__ == "__main__":
    main()
