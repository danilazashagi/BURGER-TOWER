"""Burger Town modelling kit (game space, metres). Built on empire_geo.Part (2 materials: town, town_glow).

- `frame(p, x, z, yaw, y)`: context manager; geometry added inside is authored in a local frame (facades, signs).
- `tiled(...)`: floor rect split on the world tile grid, every quad maps the whole tiling patch (2 tris per patch).
- `LITE`: when True the helpers skip small parts (frames, mullions, sills, rails); used for `d<n>_static_lite`.
"""
import math
import random
from contextlib import contextmanager

from mathutils import Matrix, Vector

from . import empire_geo as G
from .empire_geo import Part, lin, mix, rot  # noqa: F401  (re-exported)

TAU = math.pi * 2
LITE = False
TEX = None          # town_tex.TownTex
TILE_M = {}

# palette (sRGB)
RED, RED_D, YEL, ORA, WHITE, CREAM = '#e8342a', '#b8231c', '#ffc928', '#ff8a2a', '#fff8ee', '#ffe9c7'
TEAL, TEAL_D, CHERRY = '#19b3a6', '#0f7f86', '#e23b4a'
STEEL, STEEL_D, DARK, INK = '#9aabbf', '#5b6c80', '#33333b', '#1f2430'
GRASS, GRASS_D, LEAF = '#79d354', '#4fae3c', '#5cbf3e'
ASPH, CURB = '#5a5f6b', '#e9e4da'
GOLD, BRASS, WOOD, WOOD_D = '#f2b632', '#d4a640', '#9a6238', '#5e3720'
CHROME = '#dfe5ec'
NAVY, CYAN, MAGENTA = '#18233d', '#52f2ff', '#ff4fd2'


def shade(c, k):
    c = lin(c)
    return (c[0] * k, c[1] * k, c[2] * k, 1.0)


# ---------------------------------------------------------------------- frames
@contextmanager
def frame(p, x=0.0, z=0.0, yaw=0.0, y=0.0):
    old = p.xf
    M = Matrix.Translation((x, y, z)) @ rot(yaw).to_4x4()
    p.xf = M if old is None else old @ M
    try:
        yield p
    finally:
        p.xf = old


def beam(p, a, b, r, color, seg=4, **kw):
    a, b = Vector(a), Vector(b)
    d = b - a
    if d.length < 1e-6:
        return []
    R = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix()
    return p.cyl(0, 0, 0, r, d.length, color, seg=seg, pos=tuple(a), R=R, **kw)


def bar(p, a, b, w, h, color, **kw):
    """Rectangular bar from a to b, cross-section w x h."""
    return _bar(p, Vector(a), Vector(b), w, h, color, **kw)


def _bar(p, a, b, w, h, color, **kw):
    d = b - a
    L = d.length
    hw, hh = w / 2, h / 2
    V = [(-hw, -hh, 0), (hw, -hh, 0), (hw, hh, 0), (-hw, hh, 0), (-hw, -hh, L), (hw, -hh, L), (hw, hh, L), (-hw, hh, L)]
    F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)]
    R = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix()
    return p.add(V, F, color, pos=tuple(a), R=R, **kw)


# ---------------------------------------------------------------------- floors
def tiled(p, x0, z0, x1, z1, y, tile, color, var=0.06, seed=0, rot90=False, ao=False, cell_m=None):
    """Horizontal rect on the tile grid. Each quad maps (part of) the patch; per-quad colour jitter `var`."""
    T = cell_m or TILE_M[tile]
    u0, v0, u1, v1 = TEX.uv(tile)
    rng = random.Random(seed * 7919 + int(x0 * 13) + int(z0 * 7))
    xs = _cuts(x0, x1, T)
    zs = _cuts(z0, z1, T)
    for xa, xb in zip(xs, xs[1:]):
        for za, zb in zip(zs, zs[1:]):
            k = 1.0 + rng.uniform(-var, var)
            c = shade(color, k)
            V = [(xa, y, zb), (xb, y, zb), (xb, y, za), (xa, y, za)]

            def uvf(fi, ci, v, xa=xa, za=za):
                fx = (v[0] - math.floor(xa / T + 1e-6) * T) / T
                fz = (v[2] - math.floor(za / T + 1e-6) * T) / T
                if rot90:
                    fx, fz = fz, fx
                return (u0 + (u1 - u0) * fx, v1 - (v1 - v0) * fz)
            p.add(V, [(0, 1, 2, 3)], c, uv=uvf, ao=ao)


def _cuts(a, b, T):
    out = [a]
    k = math.floor(a / T + 1e-6) + 1
    while k * T < b - 1e-4:
        out.append(k * T)
        k += 1
    out.append(b)
    return out


def tiled_wall(p, x0, x1, y0, y1, z, tile, color, var=0.05, seed=0, ao=True, T=None):
    """Vertical rect facing +z (in the current frame), x0..x1 / y0..y1, mapped on the tile grid."""
    T = T or TILE_M[tile]
    u0, v0, u1, v1 = TEX.uv(tile)
    rng = random.Random(seed)
    xs = _cuts(x0, x1, T)
    ys = _cuts(y0, y1, T)
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            c = shade(color, 1.0 + rng.uniform(-var, var))
            V = [(xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)]

            def uvf(fi, ci, v, xa=xa, ya=ya):
                fx = (v[0] - math.floor(xa / T + 1e-6) * T) / T
                fy = (v[1] - math.floor(ya / T + 1e-6) * T) / T
                return (u0 + (u1 - u0) * fx, v0 + (v1 - v0) * fy)
            p.add(V, [(0, 1, 2, 3)], c, uv=uvf, ao=ao)


def tiled_box(p, x, y, z, w, h, d, tile, color, top=None, T=None, seed=0):
    """Box whose 4 sides are tiled walls (brick buildings); top flat colour `top` (or skip if None)."""
    with frame(p, x, z, 0, y):
        for yaw, ww, dd in ((0, w, d), (180, w, d), (90, d, w), (-90, d, w)):
            with frame(p, 0, 0, yaw):
                tiled_wall(p, -ww / 2, ww / 2, 0, h, dd / 2, tile, color, T=T, seed=seed + yaw)
        if top:
            p.quad(0, h, 0, w, d, top)


# ---------------------------------------------------------------------- architecture
def window(p, x, y, z, w, h, kind='glass', frame_c=WHITE, mull=(1, 1), sill=True, depth=0.12, lintel=None,
           shutters=None, glow=None):
    """Window on a wall plane z (facing +z in the current frame): recessed pane + frame + mullions + sill."""
    region = {'glass': 'glass', 'lit': 'win_lit', 'home': 'win_home', 'shop': 'shop_int', 'curtain': 'curtain'}[kind]
    mat = 1 if (glow if glow is not None else kind in ('lit', 'shop', 'home')) else 0
    p.plane_uv(x, y, z - depth * 0.6, w, h, region, mat=mat)
    if LITE:
        return
    t = 0.08
    # reveal (inner jamb) so the recess reads
    jc = shade(frame_c, 0.78)
    for sx in (-1, 1):
        p.box(x + sx * (w / 2 + t / 2), y, z - depth * 0.6, t, h, depth * 0.6, jc)
    p.box(x, y + h, z - depth * 0.6, w + 2 * t, t, depth * 0.6, jc)
    # outer frame
    for sx in (-1, 1):
        p.box(x + sx * (w / 2 + t / 2), y - t, z, t + 0.04, h + 2 * t, 0.05, frame_c)
    p.box(x, y + h, z, w + 2 * t + 0.04, t, 0.05, frame_c)
    nx, ny = mull
    for i in range(1, nx):
        p.box(x - w / 2 + w * i / nx, y, z - depth * 0.55, 0.05, h, 0.04, frame_c)
    for j in range(1, ny):
        p.box(x, y + h * j / ny - 0.025, z - depth * 0.55, w, 0.05, 0.04, frame_c)
    if sill:
        p.box(x, y - 0.1, z + 0.06, w + 0.3, 0.07, 0.18, frame_c, bevel=0.015, seg=1)
    if lintel:
        p.box(x, y + h + t, z + 0.03, w + 0.36, 0.14, 0.1, lintel, bevel=0.015, seg=1)
    if shutters:
        for sx in (-1, 1):
            p.box(x + sx * (w / 2 + 0.3), y, z + 0.03, w * 0.42, h, 0.04, shutters)
            for k in range(4):
                p.box(x + sx * (w / 2 + 0.3), y + h * (k + 0.5) / 4, z + 0.06, w * 0.36, 0.03, 0.02,
                      shade(shutters, 0.75))


def door(p, x, y, z, w=1.1, h=2.2, color=RED, glass=True, frame_c=WHITE, double=False, step=True):
    p.box(x, y, z - 0.06, w, h, 0.06, color)
    if glass:
        n = 2 if double else 1
        for i in range(n):
            cx = x - w / 2 + w * (i + 0.5) / n
            p.plane_uv(cx, y + 0.15, z - 0.02, w / n - 0.22, h - 0.4, 'glass')
            if not LITE:
                p.box(cx + (0.12 if i == 0 else -0.12) * (1 if n == 2 else 0) + (w / n * 0.3 if n == 1 else 0),
                      y + h * 0.45, z + 0.02, 0.04, 0.35, 0.06, CHROME, cell='chrome')
    if LITE:
        return
    for sx in (-1, 1):
        p.box(x + sx * (w / 2 + 0.05), y, z, 0.1, h + 0.1, 0.08, frame_c)
    p.box(x, y + h, z, w + 0.2, 0.1, 0.08, frame_c)
    if step:
        p.box(x, y - 0.0, z + 0.25, w + 0.5, 0.1, 0.5, shade(frame_c, 0.85), bevel=0.02, seg=1)


def awning(p, x, y, z, w, d, c1, c2, n=None, drop=0.5, valance=True, frame_c=None):
    """Striped canopy: back edge at (y, z - d/2), sloping down to the front (+z) edge."""
    n = n or max(3, round(w / 0.45))
    pitch = math.degrees(math.atan2(drop, d))
    L = math.hypot(d, drop)
    sw = w / n
    for i in range(n):
        lx = -w / 2 + (i + 0.5) * sw
        c = c1 if i % 2 == 0 else c2
        V = [(-sw / 2, 0, 0), (sw / 2, 0, 0), (sw / 2, 0.05, 0), (-sw / 2, 0.05, 0),
             (-sw / 2, 0, L), (sw / 2, 0, L), (sw / 2, 0.05, L), (-sw / 2, 0.05, L)]
        F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)]
        p.add(V, F, c, pos=(x + lx, y, z - d / 2), R=rot(0, pitch), cell='satin')
        if valance and not LITE:
            V = [(-sw / 2, 0, 0), (sw / 2, 0, 0), (sw / 2, 0.3, 0), (-sw / 2, 0.3, 0), (0, -0.1, 0)]
            p.add(V, [(0, 1, 2, 3), (0, 4, 1)], c, pos=(x + lx, y - drop - 0.3, z + d / 2), cell='satin')
            p.add(V, [(3, 2, 1, 0), (1, 4, 0)], shade(c, 0.75), pos=(x + lx, y - drop - 0.3, z + d / 2 - 0.01),
                  cell='satin')
    if frame_c and not LITE:
        for sx in (-1, 1):
            beam(p, (x + sx * w / 2, y, z - d / 2), (x + sx * w / 2, y - drop, z + d / 2), 0.025, frame_c,
                 cell='metal')


def sign_box(p, x, y, z, w, h, region, frame_c=WHITE, depth=0.16, mat=0, bulbs=0, yaw=0.0):
    """Lightbox sign (bottom at y) with frame; front faces +z in the current frame (after yaw)."""
    with frame(p, x, z, yaw):
        p.box(0, y - 0.06, 0, w + 0.14, h + 0.12, depth, frame_c, bevel=0.03, seg=1)
        p.sign(0, y, depth / 2 + 0.005, w, h, region, depth=0.02, back=frame_c, mat=mat)
        if bulbs and not LITE:
            for i in range(bulbs):
                t = (i + 0.5) / bulbs
                for yy in (y - 0.03, y + h + 0.03):
                    p.sphere(-w / 2 + t * w, yy, depth / 2 + 0.04, 0.045, '#ffffff', seg=6, rings=3, cell='g_bulb',
                             mat=1, ao=False)


def string_lights(p, a, b, sag, n=8, bulb='g_bulb', wire_c='#2a2a30'):
    pts = []
    for i in range(7):
        t = i / 6
        pts.append(Vector(a).lerp(Vector(b), t) - Vector((0, sag * 4 * t * (1 - t), 0)))
    if not LITE:
        for u, v in zip(pts, pts[1:]):
            beam(p, u, v, 0.012, wire_c, seg=3, ao=False)
    for i in range(n):
        t = (i + 0.5) / n
        q = Vector(a).lerp(Vector(b), t) - Vector((0, sag * 4 * t * (1 - t) + 0.06, 0))
        p.sphere(q.x, q.y, q.z, 0.07, '#ffffff', seg=6, rings=3, cell=bulb, mat=1, ao=False)


def umbrella(p, x, z, h, R, c1, c2, n=8, y=0.0, finial=GOLD):
    p.cyl(x, y, z, 0.035, h + R * 0.3, '#f4f4f4', seg=6)
    V = [(0, h + R * 0.32, 0)]
    for i in range(n):
        a = TAU * i / n
        V.append((R * math.cos(a), h, -R * math.sin(a)))
    F, C = [], []
    for i in range(n):
        j = (i + 1) % n
        F.append((0, 1 + i, 1 + j))
        C.append(c1 if i % 2 == 0 else c2)
        F.append((0, 1 + j, 1 + i))
        C.append(shade(c1 if i % 2 == 0 else c2, 0.7))
    p.add(V, F, C, pos=(x, y, z), cell='satin')
    if not LITE:
        for i in range(n):
            a = TAU * (i + 0.5) / n
            p.box(R * 0.92 * math.cos(a) + x, y + h - 0.12, -R * 0.92 * math.sin(a) + z, 0.3, 0.12, 0.03,
                  c1 if i % 2 else c2, R=rot(math.degrees(a) + 90), pos=(R * 0.92 * math.cos(a) + x, y + h - 0.14,
                                                                          -R * 0.92 * math.sin(a) + z))
        p.sphere(x, y + h + R * 0.34, z, 0.06, finial, seg=6, rings=3, cell='metal')


def table(p, x, z, top=WHITE, leg=DARK, chairs=2, chair=RED, umb=None, r=0.4, y=0.0):
    p.cyl(x, y + 0.72, z, r, 0.05, top, seg=12, cell='satin')
    p.cyl(x, y, z, 0.04, 0.72, leg, seg=6, cell='metal')
    p.cyl(x, y, z, 0.2, 0.03, leg, seg=8, cell='metal')
    for i in range(chairs):
        a = TAU * i / chairs + 0.4
        cx, cz = x + 0.62 * math.cos(a), z - 0.62 * math.sin(a)
        yaw = math.degrees(a) + 90
        with frame(p, cx, cz, yaw, y):
            p.box(0, 0.42, 0, 0.42, 0.05, 0.4, chair, cell='satin')
            if not LITE:
                for sx in (-1, 1):
                    for sz in (-1, 1):
                        p.box(sx * 0.17, 0, sz * 0.16, 0.035, 0.42, 0.035, leg, cell='metal')
            p.box(0, 0.47, 0.18, 0.42, 0.42, 0.05, chair, cell='satin')
    if umb:
        umbrella(p, x, z, 2.1, 1.1, umb[0], umb[1], y=y)


def planter(p, x, z, w=0.7, d=0.7, color=WOOD, leaf=GRASS_D, y=0.0, h=0.45, flowers=None):
    p.box(x, y, z, w, h, d, color, bevel=0.03, seg=1)
    p.box(x, y + h - 0.02, z, w - 0.1, 0.04, d - 0.1, '#5d4330')
    n = max(1, round(w / 0.45))
    for i in range(n):
        bx = x - w / 2 + w * (i + 0.5) / n
        p.sphere(bx, y + h + 0.12, z, min(w / n, d) * 0.55, leaf, seg=7, rings=4, sy=0.8, cell='leaf')
        if flowers and not LITE:
            p.sphere(bx + 0.06, y + h + 0.3, z + 0.05, 0.08, flowers[i % len(flowers)], seg=5, rings=3, cell='satin')


def cornice(p, x0, x1, y, z, color, depth=0.3, h=0.3):
    p.box((x0 + x1) / 2, y, z + depth / 2 - 0.05, x1 - x0 + depth, h, depth, color, bevel=0.03, seg=1)
    if not LITE:
        p.box((x0 + x1) / 2, y - 0.1, z + depth / 2 - 0.12, x1 - x0 + depth - 0.1, 0.1, depth - 0.14,
              shade(color, 0.85))


def hvac(p, x, y, z, s=1.0):
    p.box(x, y, z, 1.2 * s, 0.8 * s, 0.9 * s, '#c9d0d8', bevel=0.04, seg=1, cell='metal')
    if not LITE:
        p.cyl(x + 0.25 * s, y + 0.8 * s, z, 0.28 * s, 0.05, '#8b96a3', seg=12, cell='metal')
        for k in range(4):
            p.box(x - 0.6 * s - 0.01, y + 0.15 * s + k * 0.15 * s, z, 0.02, 0.06, 0.8 * s, '#8b96a3')


# ---------------------------------------------------------------------- background buildings
class Style:
    def __init__(self, wall, trim=WHITE, roof='flat', roof_c='#cf5a3f', base=None, shop=None, sign=None,
                 brick=False, shutters=None, glass_kind='home', floor_h=3.0, neon=None, wall_cell='matte',
                 band=None, roof_extra=None, pilasters=False, mull=(2, 2)):
        self.__dict__.update(locals())
        del self.__dict__['self']


def townhouse(p, x, z, w, d, h, st, seed=0, back=False):
    """Background building, front face at z + d/2 facing +z (use frame() for other headings).

    Ground floor: shop front (shop window, door, awning, sign) when st.shop; upper floors: framed windows.
    Roof: 'flat' (parapet + HVAC), 'gable' (tiled roof + chimney), 'garden' (planters), 'terrace' (deck + umbrella).
    """
    rng = random.Random(seed)
    fz = z + d / 2
    base = st.base or shade(st.wall, 0.72)
    # body
    if st.brick and not LITE:
        tiled_box(p, x, 0, z, w, h, d, 'brick', st.wall, T=2.0, seed=seed)
        p.box(x, h - 0.01, z, w, 0.02, d, shade(st.wall, 0.8))
    else:
        p.box(x, 0, z, w, h, d, st.wall, cell=st.wall_cell, bevel=0.04 if not LITE else 0.0, seg=1)
    p.box(x, 0, z, w + 0.1, 0.5, d + 0.1, base, bevel=0.03 if not LITE else 0.0, seg=1)  # plinth
    if st.pilasters and not LITE:
        for sx in (-1, 1):
            p.box(x + sx * (w / 2 - 0.15), 0, fz + 0.04, 0.36, h - 0.2, 0.12, st.trim)
    floors = max(1, int(h / st.floor_h))
    y0 = 0.0
    if st.shop:
        c1, c2 = st.shop
        sw = w - 1.6
        p.box(x, 0.5, fz + 0.02, w - 0.4, 2.6, 0.06, shade(st.wall, 0.55))
        window(p, x - 0.55, 0.65, fz + 0.06, sw - 1.3, 2.0, 'shop' if rng.random() < 0.6 else 'lit',
               frame_c=c1 if c1 != st.wall else st.trim, mull=(3, 1), sill=False, depth=0.14)
        door(p, x + w / 2 - 1.05, 0.5, fz + 0.06, 1.0, 2.25, c1, frame_c=st.trim, step=False)
        awning(p, x - 0.3, 3.35, fz + 0.75, w - 0.6, 1.3, c1, c2, drop=0.5)
        if st.sign:
            p.sign(x - 0.3, 3.55, fz + 0.1, min(w - 1.2, 3.2), min(w - 1.2, 3.2) / 4, st.sign, depth=0.08,
                   back=st.trim, mat=1 if st.sign.startswith('neon') else 0)
        y0 = st.floor_h + 0.5
        floors -= 1
    else:
        y0 = 0.9
    if st.band and not LITE:
        p.box(x, y0 - 0.25, fz + 0.04, w + 0.06, 0.16, 0.1, st.band)
    cols = max(1, int((w - 0.6) / 2.1))
    for f in range(floors):
        yy = y0 + f * st.floor_h + 0.35
        if yy + 1.6 > h - 0.3:
            break
        for c in range(cols):
            wx = x - (w - 0.6) / 2 + (w - 0.6) * (c + 0.5) / cols
            kind = st.glass_kind if rng.random() < 0.7 else ('lit' if st.glass_kind == 'home' else 'glass')
            window(p, wx, yy, fz + 0.01, 1.15, 1.55, kind, frame_c=st.trim, mull=st.mull, lintel=st.trim,
                   shutters=st.shutters if st.shutters and c % 2 == 0 else None)
    if st.neon and not LITE:
        p.box(x, h - 0.45, fz + 0.06, w + 0.02, 0.08, 0.06, '#ffffff', cell=st.neon, mat=1, ao=False)
    # roof
    if st.roof == 'gable':
        gable_roof(p, x, z, w, d, h, d * 0.38, 0.35, st.roof_c, st.wall)
        if not LITE:
            p.box(x + w * 0.28, h, z - d * 0.1, 0.6, d * 0.38 + 0.5, 0.6, shade(st.wall, 0.85), bevel=0.03, seg=1)
            p.box(x + w * 0.28, h + d * 0.38 + 0.5, z - d * 0.1, 0.72, 0.12, 0.72, st.trim)
    else:
        p.box(x, h, z, w + 0.2, 0.35, d + 0.2, st.trim, bevel=0.03 if not LITE else 0.0, seg=1)  # parapet cap
        p.box(x, h + 0.05, z, w - 0.3, 0.32, d - 0.3, '#cfc8bb')
        if st.roof == 'flat' and not LITE:
            hvac(p, x + rng.uniform(-w / 4, w / 4), h + 0.37, z - d * 0.15, 0.9)
            if w > 6:
                p.cyl(x - w / 3, h + 0.37, z + d * 0.1, 0.45, 1.3, WOOD, seg=10)
                p.cyl(x - w / 3, h + 1.67, z + d * 0.1, 0.5, 0.35, '#8a5a3a', seg=10, r2=0.05)
        elif st.roof == 'garden':
            for i in range(3):
                planter(p, x - w / 3 + i * w / 3, z + rng.uniform(-0.5, 0.5), 1.0, 1.0, '#e9e1d3', LEAF,
                        y=h + 0.37, h=0.4, flowers=['#ff5a8a', '#ffd23f'] if i % 2 == 0 else None)
        elif st.roof == 'terrace':
            tiled(p, x - w / 2 + 0.3, z - d / 2 + 0.3, x + w / 2 - 0.3, z + d / 2 - 0.3, h + 0.38, 'planks', WOOD)
            if not LITE:
                table(p, x - w * 0.15, z, umb=((st.shop or (RED, WHITE))[0], WHITE), y=h + 0.38)
                for sx in (-1, 1):
                    p.box(x + sx * (w / 2 - 0.2), h + 0.35, z, 0.06, 1.0, d - 0.4, st.trim)
        if st.roof_extra and not LITE:
            st.roof_extra(p, x, h + 0.37, z)
    return fz


def gable_roof(p, x, z, w, d, h, rise, oh, color, wall, T=2.0):
    """Gable roof (ridge along x) on a w x d body of height h: tiled slopes + flat gable ends + ridge cap."""
    u0, v0, u1, v1 = TEX.uv('roof')
    hw = w / 2 + oh
    ez = d / 2 + oh
    drop = rise * oh / (d / 2)  # keep the slope through the overhang
    L = math.hypot(ez, rise + drop)
    for sgn in (1, -1):
        xs = _cuts(-hw, hw, T)
        ss = _cuts(0, L, T)
        for xa, xb in zip(xs, xs[1:]):
            for sa, sb in zip(ss, ss[1:]):
                def P(xx, s_):
                    t = s_ / L
                    return (x + xx, h - drop + (rise + drop) * t, z + sgn * ez * (1 - t))
                V = [P(xa, sa), P(xb, sa), P(xb, sb), P(xa, sb)]
                if sgn < 0:
                    V = [V[1], V[0], V[3], V[2]]

                def uvf(fi, ci, v, xa=xa, sa=sa):
                    # recover (x, s) from the vertex
                    s_ = (1 - abs(v[2] - z) / ez) * L
                    fx = (v[0] - x - math.floor((xa) / T + 1e-6) * T) / T
                    fs = (s_ - math.floor(sa / T + 1e-6) * T) / T
                    return (u0 + (u1 - u0) * min(1, max(0, fx)), v1 - (v1 - v0) * min(1, max(0, fs)))
                p.add(V, [(0, 1, 2, 3)], shade(color, 1.0 if sgn > 0 else 0.86), uv=uvf, ao=False)
    for sx in (-1, 1):  # gable ends (wall colour), flush with the body
        V = [(x + sx * w / 2, h, z - d / 2), (x + sx * w / 2, h, z + d / 2), (x + sx * w / 2, h + rise, z)]
        p.add(V, [(2, 1, 0) if sx > 0 else (0, 1, 2)], wall, ao=False)
    p.box(x, h + rise - 0.06, z, w + 2 * oh + 0.1, 0.16, 0.24, shade(color, 0.7), bevel=0.03 if not LITE else 0,
          seg=1)


def tiled_wall_flat(p, x0, x1, y0, y1, color):
    """Roof skin helper: a plane in the current frame's xz (y up) mapped with the roof patch."""
    u0, v0, u1, v1 = TEX.uv('roof')
    T = 2.0
    xs = _cuts(x0, x1, T)
    zs = _cuts(y0, y1, T)
    for xa, xb in zip(xs, xs[1:]):
        for za, zb in zip(zs, zs[1:]):
            V = [(xa, 0.0, -za), (xb, 0.0, -za), (xb, 0.0, -zb), (xa, 0.0, -zb)]

            def uvf(fi, ci, v, xa=xa, za=za):
                fx = (v[0] - math.floor(xa / T + 1e-6) * T) / T
                fz = (-v[2] - math.floor(za / T + 1e-6) * T) / T
                return (u0 + (u1 - u0) * fx, v1 - (v1 - v0) * fz)
            p.add(V, [(0, 1, 2, 3)], color, uv=uvf, ao=False)
