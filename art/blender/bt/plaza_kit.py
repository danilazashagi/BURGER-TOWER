"""Burger Plaza kit: rounded plates/bands, coins and the giant product icons (game space, metres).

Built on empire_geo.Part (2 material slots: lit atlas x vertex colour, glow). Icons are bottom-centred at (x, y, z),
about 1 m tall at s = 1, front toward +z; `R` / `pos` variants rotate about their own centre.
"""
import math
import random

import bmesh
from mathutils import Vector

from . import empire_geo as G
from . import town_kit as K
from .empire_geo import rot
from .town_kit import beam

TAU = math.pi * 2
WHITE, CREAM, DARK, CHROME = '#fffaf0', '#fff1dc', '#33333b', '#dfe5ec'
RED, YEL, CHOC = '#ef3b2d', '#ffc928', '#7a4128'
LO = False


class low:
    """`with low():` small repeated icons: half the segments, fewer details (sprinkles, salt, drips, steam)."""
    def __enter__(self):
        global LO
        self.old, LO = LO, True

    def __exit__(self, *a):
        global LO
        LO = self.old


def S(n, lo_min=5):
    return max(lo_min, (n + 1) // 2) if LO else n


def fix(p, faces):
    if faces:
        bmesh.ops.recalc_face_normals(p.bm, faces=faces)
    return faces


# ---------------------------------------------------------------------- rounded shapes
def rr(w, d, r, seg=6):
    """Closed rounded-rect loop (no repeated end point), CCW seen from above in game space."""
    r = max(1e-3, min(r, w / 2 - 1e-3, d / 2 - 1e-3))
    hw, hd = w / 2 - r, d / 2 - r
    pts = []
    for cx, cz, a0 in ((hw, -hd, -90), (hw, hd, 0), (-hw, hd, 90), (-hw, -hd, 180)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return pts


def rr_slab(p, cx, cz, w, d, r, y0, h, color, top=None, seg=6, bevel=0.0, cell='matte', **kw):
    """Rounded-rect slab from y0 to y0 + h (top colour `top`)."""
    pts = rr(w, d, r, seg)
    n = len(pts)
    V = [(cx + x, y0, cz + z) for x, z in pts] + [(cx + x, y0 + h, cz + z) for x, z in pts]
    F, C = [], []
    for i in range(n):
        j = (i + 1) % n
        F.append((i, j, n + j, n + i))
        C.append(color)
    F.append(tuple(n + i for i in range(n)))
    C.append(top or color)
    faces = fix(p, p.add(V, F, C, cell=cell, **kw))
    if bevel > 0 and faces:
        top_f = faces[-1]
        bmesh.ops.bevel(p.bm, geom=list(top_f.edges), offset=bevel, offset_type='OFFSET', segments=2, profile=0.5,
                        affect='EDGES', clamp_overlap=True)
    return faces


def ring_band(p, cx, cz, w, d, r, width, y0, h, color, top=None, seg=6, cell='satin', **kw):
    """Raised rounded-rect frame: outer loop (w, d, r), inner loop inset by `width`."""
    o = rr(w, d, r, seg)
    i_ = rr(w - 2 * width, d - 2 * width, max(0.02, r - width), seg)
    n = len(o)
    V = [(cx + x, y0, cz + z) for x, z in o] + [(cx + x, y0 + h, cz + z) for x, z in o] + \
        [(cx + x, y0, cz + z) for x, z in i_] + [(cx + x, y0 + h, cz + z) for x, z in i_]
    F, C = [], []
    for k in range(n):
        j = (k + 1) % n
        F += [(k, j, n + j, n + k), (n + k, n + j, 3 * n + j, 3 * n + k), (3 * n + k, 3 * n + j, 2 * n + j, 2 * n + k)]
        C += [color, top or color, color]
    return fix(p, p.add(V, F, C, cell=cell, **kw))


def capsule(p, a, b, r, color, seg=10, rings=3, **kw):
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    prof = []
    for k in range(rings + 1):
        t = math.pi / 2 * k / rings
        prof.append((r * math.sin(t), -r * math.cos(t)))
    for k in range(rings + 1):
        t = math.pi / 2 * k / rings
        prof.append((r * math.cos(t), L + r * math.sin(t)))
    prof[0] = (0, prof[0][1])
    prof[-1] = (0, prof[-1][1])
    R = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix()
    return p.lathe(prof, 0, 0, 0, color, seg=seg, caps=False, pos=tuple(a), R=R, **kw)


def tube(p, pts, r, color, seg=8, **kw):
    """Smooth-ish tube along a polyline (spheres at the joints)."""
    for a, b in zip(pts, pts[1:]):
        beam(p, a, b, r, color, seg=seg, **kw)
    if not LO and len(pts) < 20:
        for q in pts[1:-1]:
            p.sphere(q[0], q[1], q[2], r, color, seg=seg, rings=3, **kw)


def coin(p, x, y, z, r=0.175, yaw=0.0, tilt=0.0):
    """Gold coin standing on edge (faces +-z), centred at (x, y, z)."""
    R = rot(yaw, 90 - tilt)
    gold, gold_d = '#ffc21e', '#e8920c'
    p.cyl(0, -r * 0.14, 0, r, r * 0.28, gold_d, seg=20, pos=(x, y, z), R=R, cell='metal')
    for sgn in (1, -1):
        Rr = R if sgn > 0 else R @ rot(0, 180)
        p.cyl(0, r * 0.14, 0, r * 0.8, r * 0.04, gold, seg=20, pos=(x, y, z), R=Rr, cell='gloss')
        n = 5
        V = []
        for i in range(2 * n):
            rr_ = (0.5 if i % 2 == 0 else 0.22) * r
            an = math.pi / 2 + math.pi * i / n
            V.append((rr_ * math.cos(an), 0, -rr_ * math.sin(an)))
        V = [(vx, r * 0.18, vz) for vx, _, vz in V] + [(vx, r * 0.24, vz) for vx, _, vz in V]
        F = [tuple(range(2 * n, 4 * n))] + [(i, (i + 1) % (2 * n), 2 * n + (i + 1) % (2 * n), 2 * n + i)
                                             for i in range(2 * n)]
        fix(p, p.add(V, F, '#fff0b0', pos=(x, y, z), R=Rr, cell='gloss'))


def sprinkles(p, pts, cols=('#ffe14a', '#5fd3ff', '#ffffff', '#7be05a', '#ff5a3c'), s=1.0, seed=1):
    rng = random.Random(seed)
    for k, q in enumerate(pts):
        p.box(0, 0, 0, 0.03 * s, 0.03 * s, 0.1 * s, cols[k % len(cols)], pos=tuple(q),
              R=rot(rng.uniform(0, 180), rng.uniform(-30, 30)), ao=False)


# ====================================================================== product icons
def burger(p, x, y, z, s=1.0):
    G.burger(p, x, y, z, s, seg=S(16))


def can(p, x, y, z, s=1.0, col='#e8342a', band=WHITE):
    p.lathe([(0, 0), (0.27 * s, 0), (0.3 * s, 0.06 * s), (0.3 * s, 0.94 * s), (0.25 * s, 1.0 * s), (0, 1.0 * s)], x, y,
            z, ['#dfe5ec', '#dfe5ec', col, '#dfe5ec', '#dfe5ec'], seg=S(18), cell='gloss')
    p.lathe([(0.305 * s, 0.38 * s), (0.305 * s, 0.62 * s)], x, y, z, band, seg=S(18), caps=False, cell='gloss')
    p.lathe([(0.306 * s, 0.47 * s), (0.306 * s, 0.53 * s)], x, y, z, col, seg=S(18), caps=False, cell='gloss')
    beam(p, (x + 0.05 * s, y + 1.0 * s, z), (x + 0.16 * s, y + 1.42 * s, z - 0.05 * s), 0.045 * s, WHITE, seg=S(6))
    beam(p, (x + 0.16 * s, y + 1.42 * s, z - 0.05 * s), (x + 0.3 * s, y + 1.5 * s, z - 0.05 * s), 0.045 * s, '#ff5a7a',
         seg=S(6))


def hotdog(p, x, y, z, s=1.0, R=None):
    R = R or rot()
    pos = Vector((x, y, z))
    for sz in (-1, 1):
        capsule(p, pos + R @ Vector((-0.55 * s, 0.17 * s, sz * 0.13 * s)),
                pos + R @ Vector((0.55 * s, 0.17 * s, sz * 0.13 * s)), 0.17 * s, '#f0b25a', seg=S(10), cell='satin')
    capsule(p, pos + R @ Vector((-0.74 * s, 0.28 * s, 0)), pos + R @ Vector((0.74 * s, 0.28 * s, 0)), 0.115 * s,
            '#c8462c', seg=S(10), cell='gloss')
    pts = [pos + R @ Vector(((-0.6 + 1.2 * i / 14) * s, 0.395 * s, 0.07 * s * math.sin(i / 14 * TAU * 3)))
           for i in range(15)]
    for a, b in zip(pts, pts[1:]):
        beam(p, a, b, 0.032 * s, '#ffd21e', seg=S(5), cell='gloss')


def popcorn(p, x, y, z, s=1.0):
    """Striped bucket with popcorn heaped on top."""
    n = 12
    for i in range(n):
        a0, a1 = TAU * i / n, TAU * (i + 1) / n
        r0, r1 = 0.3 * s, 0.42 * s
        V = [(r0 * math.cos(a0), 0, -r0 * math.sin(a0)), (r0 * math.cos(a1), 0, -r0 * math.sin(a1)),
             (r1 * math.cos(a1), 0.85 * s, -r1 * math.sin(a1)), (r1 * math.cos(a0), 0.85 * s, -r1 * math.sin(a0))]
        fix(p, p.add(V, [(0, 1, 2, 3)], RED if i % 2 == 0 else WHITE, pos=(x, y, z), cell='satin'))
    p.cyl(x, y, z, 0.3 * s, 0.02, RED, seg=S(12))
    p.torus(x, y + 0.85 * s, z, 0.42 * s, 0.035 * s, '#ffd23f', seg=S(16), seg2=S(4, 3), cell='gloss')
    rng = random.Random(7)
    for k in range(10 if LO else 18):
        a = rng.uniform(0, TAU)
        rad = rng.uniform(0, 0.36) * s
        hh = (0.9 + 0.22 * (1 - rad / (0.4 * s)) + rng.uniform(0, 0.1)) * s
        p.sphere(x + rad * math.cos(a), y + hh, z - rad * math.sin(a), rng.uniform(0.075, 0.105) * s,
                 '#fff6d6' if k % 4 else '#ffe28a', seg=S(7), rings=S(4, 3), cell='satin')
    p.sign(x, y + 0.28 * s, z + 0.39 * s, 0.32 * s, 0.3 * s, 'badge', depth=0.01, pitch=-8)


def cone(p, x, y, z, s=1.0, scoops=('#ff9cc8', '#8ee6c0'), cherry=True, swirl=False):
    p.lathe([(0, 0), (0.06 * s, 0.03 * s), (0.3 * s, 0.75 * s), (0.34 * s, 0.82 * s), (0, 0.82 * s)], x, y, z,
            ['#e8b060', '#e8b060', '#d99a48', '#d99a48'], seg=S(14), cell='matte')
    for k in range(0 if LO else 3):
        r = 0.12 * s + 0.066 * s * k
        p.torus(x, y + (0.2 + 0.2 * k) * s, z, r + 0.005 * s, 0.014 * s, '#c98a3c', seg=S(12), seg2=S(3, 3))
    yy = 0.82
    for i, c in enumerate(scoops):
        r = (0.36 - 0.05 * i) * s
        p.sphere(x, y + (yy + 0.2 - 0.02 * i) * s, z, r, c, seg=S(12), rings=S(7, 3), sy=0.92, cell='gloss')
        p.torus(x, y + (yy + 0.03) * s, z, r * 0.88, 0.07 * s, c, seg=S(12), seg2=S(4, 3), cell='gloss')
        yy += 0.44 - 0.05 * i
    if cherry:
        p.sphere(x, y + (yy + 0.02) * s, z, 0.08 * s, '#e8283a', seg=S(8), rings=S(5, 3), cell='gloss')
        beam(p, (x, y + (yy + 0.08) * s, z), (x + 0.07 * s, y + (yy + 0.24) * s, z), 0.012 * s, '#5a8a2a')
    return yy


def cup(p, x, y, z, s=1.0, steam=True, sleeve=CHOC, body=WHITE, lid='#7a4128', handle=True):
    p.lathe([(0, 0), (0.27 * s, 0), (0.36 * s, 0.75 * s), (0.38 * s, 0.8 * s), (0.34 * s, 0.8 * s), (0, 0.76 * s)],
            x, y, z, [body, body, body, '#6b3a22', '#5a3020'], seg=S(18), cell='gloss')
    p.lathe([(0.31 * s, 0.24 * s), (0.345 * s, 0.58 * s)], x, y, z, sleeve, seg=S(18), caps=False, cell='matte')
    if handle:
        p.torus(0, 0, 0, 0.16 * s, 0.045 * s, body, seg=S(12), seg2=S(5, 3), pos=(x + 0.37 * s, y + 0.45 * s, z),
                R=rot(0, 90), cell='gloss')
    if lid:
        p.lathe([(0.39 * s, 0.78 * s), (0.4 * s, 0.86 * s), (0.26 * s, 0.95 * s), (0, 0.97 * s)], x, y, z, lid,
                seg=S(18), cell='satin')
    if steam and not LO:
        for (dx, dy, r) in ((0.0, 1.12, 0.13), (0.12, 1.36, 0.11), (-0.04, 1.58, 0.09)):
            p.sphere(x + dx * s, y + dy * s, z, r * s, WHITE, seg=S(8), rings=S(5, 3), cell='satin', ao=False)


def shake(p, x, y, z, s=1.0, col='#ff9cc8'):
    """Tall glass with a pink shake, whipped cream, cherry and a striped straw."""
    p.lathe([(0, 0), (0.22 * s, 0), (0.22 * s, 0.05 * s), (0.08 * s, 0.12 * s), (0.07 * s, 0.25 * s),
             (0.26 * s, 0.33 * s), (0.36 * s, 0.95 * s), (0.34 * s, 0.96 * s), (0, 0.96 * s)], x, y, z,
            [CHROME, CHROME, CHROME, CHROME, col, col, col, col], seg=S(18), cell='gloss')
    p.torus(x, y + 0.98 * s, z, 0.27 * s, 0.1 * s, WHITE, seg=S(16), seg2=S(6, 3), cell='satin')
    p.torus(x, y + 1.1 * s, z, 0.17 * s, 0.09 * s, WHITE, seg=S(14), seg2=S(6, 3), cell='satin')
    p.sphere(x, y + 1.2 * s, z, 0.12 * s, WHITE, seg=S(10), rings=S(6, 3), cell='satin')
    p.sphere(x, y + 1.36 * s, z, 0.08 * s, '#e8283a', seg=S(8), rings=S(5, 3), cell='gloss')
    a, b = Vector((x - 0.05 * s, y + 0.9 * s, z)), Vector((x + 0.2 * s, y + 1.62 * s, z - 0.06 * s))
    for k in range(6):
        u, v = a.lerp(b, k / 6), a.lerp(b, (k + 1) / 6)
        beam(p, u, v, 0.04 * s, RED if k % 2 else WHITE, seg=S(6))


def donut(p, x, y, z, s=1.0, icing='#ff79b4', R=None):
    """Donut standing on edge facing +z (R default) or lying (R = rot())."""
    R = R if R is not None else rot(0, 90)
    pos = Vector((x, y, z))
    if LO:
        p.torus(0, 0, 0, 0.42 * s, 0.2 * s, '#e8a050', seg=10, seg2=5, pos=tuple(pos), R=R, cell='satin')
        p.torus(0, 0, 0, 0.42 * s, 0.17 * s, icing, seg=10, seg2=4, pos=tuple(pos + R @ Vector((0, 0.08 * s, 0))),
                R=R, cell='gloss', scale=(1, 0.6, 1))
        return
    p.torus(0, 0, 0, 0.42 * s, 0.2 * s, '#e8a050', seg=22, seg2=9, pos=tuple(pos), R=R, cell='satin')
    p.torus(0, 0, 0, 0.42 * s, 0.17 * s, icing, seg=22, seg2=9, pos=tuple(pos + R @ Vector((0, 0.075 * s, 0))), R=R,
            cell='gloss', scale=(1, 0.72, 1))
    pts = []
    for k in range(22):
        a = TAU * k / 22 + 0.2 * (k % 3)
        rr_ = (0.42 + 0.1 * math.sin(k * 2.1)) * s
        pts.append(pos + R @ Vector((rr_ * math.cos(a), 0.2 * s, -rr_ * math.sin(a))))
    sprinkles(p, pts, s=s)


def cotton(p, x, y, z, s=1.0, cols=('#ffa8d8', '#ffc4e6', '#d9b8ff')):
    p.lathe([(0, 0), (0.05 * s, 0), (0.16 * s, 0.6 * s), (0, 0.6 * s)], x, y, z, '#fff3d6', seg=S(12), cell='satin')
    p.lathe([(0.1 * s, 0.25 * s), (0.135 * s, 0.4 * s)], x, y, z, '#5fc8ff', seg=S(12), caps=False)
    rng = random.Random(3)
    nb = 4 if LO else 6
    for k in range(nb):
        a = TAU * k / nb
        r = 0.2 * s
        p.sphere(x + r * math.cos(a) * rng.uniform(0.8, 1.2), y + (0.95 + rng.uniform(-0.12, 0.16)) * s,
                 z - r * math.sin(a), rng.uniform(0.2, 0.27) * s, cols[k % 3], seg=S(9), rings=S(5, 3), cell='matte')
    p.sphere(x, y + 1.06 * s, z, 0.3 * s, cols[0], seg=S(12), rings=S(7, 3), cell='matte')
    p.sphere(x, y + 1.3 * s, z, 0.2 * s, cols[1], seg=S(10), rings=S(6, 3), cell='matte')


def orange_half(p, x, y, z, s=1.0, R=None, fruit='#ff9a1f', flesh='#ffb43a'):
    """Half orange, cut face toward +z (R rotates about its centre); bottom at y."""
    R = R or rot()
    c = Vector((x, y + 0.5 * s, z))
    Rf = R @ rot(0, 90)
    prof = [(0.5 * s * math.sin(math.pi / 2 * k / 6), -0.5 * s * math.cos(math.pi / 2 * k / 6)) for k in range(7)]
    prof[0] = (0, prof[0][1])
    p.lathe(prof, 0, 0, 0, fruit, seg=S(22), caps=False, pos=tuple(c), R=Rf, cell='satin')
    p.cyl(0, -0.001, 0, 0.5 * s, 0.03 * s, '#fff3d0', seg=S(22), pos=tuple(c), R=Rf, cell='satin')
    p.cyl(0, 0.0, 0, 0.44 * s, 0.035 * s, flesh, seg=S(22), pos=tuple(c), R=Rf, cell='gloss')
    for k in range(10):
        a = TAU * k / 10
        V = [(0.0, 0, 0.0), (0.4 * s * math.cos(a + 0.05), 0, -0.4 * s * math.sin(a + 0.05)),
             (0.4 * s * math.cos(a + TAU / 10 - 0.05), 0, -0.4 * s * math.sin(a + TAU / 10 - 0.05))]
        fix(p, p.add([(v[0], 0.04 * s, v[2]) for v in V], [(0, 1, 2)], '#ffd060', pos=tuple(c), R=Rf, cell='gloss',
                     ao=False))
        beam(p, c + Rf @ Vector((0, 0.04 * s, 0)), c + Rf @ Vector((0.44 * s * math.cos(a), 0.04 * s,
                                                                    -0.44 * s * math.sin(a))),
             0.012 * s, '#fff3d0', seg=S(3), ao=False)


def pretzel(p, x, y, z, s=1.0, col='#c9742e', salt=True):
    """Classic pretzel knot standing upright, facing +z; bottom at y (belly, two top lobes, twisted crossing,
    tails folded onto the belly)."""
    C = [(-0.3, 0.14, 0.0), (-0.1, 0.42, 0.05), (0.08, 0.6, 0.09), (0.3, 0.86, 0.03), (0.56, 0.86, 0.0),
         (0.7, 0.6, 0.0), (0.62, 0.3, 0.0), (0.36, 0.08, 0.0), (0.0, 0.02, 0.0), (-0.36, 0.08, 0.0), (-0.62, 0.3, 0.0),
         (-0.7, 0.6, 0.0), (-0.56, 0.86, 0.0), (-0.3, 0.86, 0.03), (-0.08, 0.6, -0.09), (0.1, 0.42, -0.05),
         (0.3, 0.14, 0.0)]
    C = [Vector(c) for c in C]
    sub = 1 if LO else 2
    pts = []
    for i in range(len(C) - 1):
        p0, p1, p2, p3 = C[max(i - 1, 0)], C[i], C[i + 1], C[min(i + 2, len(C) - 1)]
        for j in range(sub):
            t = j / sub
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
                       (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
            pts.append(q)
    pts.append(C[-1])
    pts = [Vector((x + q.x * s, y + (q.y + 0.11) * s, z + q.z * s)) for q in pts]
    tube(p, pts, 0.11 * s, col, seg=S(8), cell='gloss')
    if salt and not LO:
        rng = random.Random(5)
        for q in pts[::4]:
            p.box(0, 0, 0, 0.04 * s, 0.03 * s, 0.04 * s, WHITE, pos=(q.x + rng.uniform(-0.05, 0.05) * s,
                                                                    q.y + 0.09 * s, q.z + 0.07 * s),
                  R=rot(rng.uniform(0, 90)), ao=False)


def fries(p, x, y, z, s=1.0, box=RED):
    """Fries box (tapered, badge) with golden sticks."""
    V = [(-0.3, 0, -0.18), (0.3, 0, -0.18), (0.42, 0.75, -0.24), (-0.42, 0.75, -0.24),
         (-0.3, 0, 0.18), (0.3, 0, 0.18), (0.42, 0.62, 0.24), (-0.42, 0.62, 0.24)]
    V = [(a * s, b * s, c * s) for a, b, c in V]
    F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (0, 1, 5, 4)]
    fix(p, p.add(V, F, box, pos=(x, y, z), cell='gloss'))
    p.sign(x, y + 0.14 * s, z + 0.2 * s, 0.34 * s, 0.34 * s, 'badge', depth=0.01, pitch=-9)
    rng = random.Random(11)
    for k in range(17):
        fx = rng.uniform(-0.32, 0.32)
        fz = rng.uniform(-0.17, 0.15)
        hh = rng.uniform(0.95, 1.22)
        p.box(0, 0, 0, 0.09 * s, hh * s, 0.09 * s, '#ffcf3f' if k % 3 else '#f5b52a', pos=(x + fx * s, y + 0.1 * s,
                                                                                       z + fz * s),
              R=rot(rng.uniform(0, 90), rng.uniform(-9, 9), rng.uniform(-9, 9)), cell='satin')


def smoothie(p, x, y, z, s=1.0, col='#ff6f9e', fruit=True):
    """Clear dome cup with a layered smoothie, straw and a fruit slice."""
    p.lathe([(0, 0), (0.25 * s, 0), (0.34 * s, 0.78 * s), (0.36 * s, 0.8 * s), (0, 0.8 * s)], x, y, z,
            [col, col, '#ffffff', '#ffffff'], seg=S(18), cell='gloss')
    p.lathe([(0.29 * s, 0.32 * s), (0.315 * s, 0.48 * s)], x, y, z, '#ffd23f', seg=S(18), caps=False, cell='gloss')
    p.lathe([(0.36 * s, 0.8 * s), (0.36 * s, 0.86 * s), (0.3 * s, 1.03 * s), (0.18 * s, 1.12 * s),
             (0.0, 1.15 * s)], x, y, z, '#e9f7ff', seg=S(18), cell='gloss')
    beam(p, (x + 0.05 * s, y + 0.6 * s, z), (x + 0.12 * s, y + 1.55 * s, z), 0.05 * s, '#3fb6ff', seg=S(8))
    if fruit:
        p.cyl(0, 0, 0, 0.17 * s, 0.05 * s, '#7bd650', seg=S(14), pos=(x - 0.3 * s, y + 0.86 * s, z + 0.12 * s),
              R=rot(0, 80, 25), cell='gloss')
        p.cyl(0, 0, 0, 0.14 * s, 0.055 * s, '#d9ffb0', seg=S(14), pos=(x - 0.3 * s, y + 0.86 * s, z + 0.12 * s),
              R=rot(0, 80, 25), cell='gloss')


def churro(p, x, y, z, s=1.0):
    """Spiral churro (flat coil standing upright, facing +z) dusted with sugar; bottom at y."""
    pts = []
    for i in range(46):
        t = i / 45
        a = t * TAU * 2.2
        r = (0.08 + 0.44 * t)
        pts.append(Vector((x + r * math.sin(a) * s, y + (0.58 + r * math.cos(a)) * s, z + 0.05 * s * math.sin(a * 2))))
    tube(p, pts, 0.1 * s, '#d98a3a', seg=S(6), cell='satin')
    rng = random.Random(4)
    for q in pts[::2]:
        for _ in range(2):
            p.box(0, 0, 0, 0.035 * s, 0.035 * s, 0.035 * s, '#fff6e6',
                  pos=(q.x + rng.uniform(-0.07, 0.07) * s, q.y + rng.uniform(-0.07, 0.07) * s, q.z + 0.09 * s),
                  R=rot(rng.uniform(0, 90)), ao=False)


def bubbletea(p, x, y, z, s=1.0, tea='#e8c49a'):
    p.lathe([(0, 0), (0.27 * s, 0), (0.34 * s, 0.9 * s), (0, 0.9 * s)], x, y, z, [tea, tea, tea], seg=S(18),
            cell='gloss')
    rng = random.Random(9)
    for k in range(5 if LO else 14):
        a = rng.uniform(0, TAU)
        r = rng.uniform(0.1, 0.24) * s
        p.sphere(x + (0.24 * s + 0.005) * math.cos(a), y + rng.uniform(0.08, 0.3) * s, z - (0.24 * s) * math.sin(a),
                 0.06 * s, '#3a2018', seg=S(6), rings=S(4, 3), cell='gloss')
    p.lathe([(0.35 * s, 0.9 * s), (0.36 * s, 0.95 * s), (0.25 * s, 1.08 * s), (0, 1.1 * s)], x, y, z, '#f4fbff',
            seg=S(18), cell='gloss')
    beam(p, (x + 0.02 * s, y + 0.4 * s, z), (x + 0.14 * s, y + 1.6 * s, z - 0.02 * s), 0.07 * s, '#ff5fa8', seg=S(8),
         cell='gloss')
    p.lathe([(0.3 * s, 0.5 * s), (0.31 * s, 0.62 * s)], x, y, z, '#3dffc0', seg=S(18), caps=False, cell='gloss')


def robot_head(p, x, y, z, s=1.0, body='#ffffff', accent='#52f2ff'):
    p.box(x, y + 0.05 * s, z, 0.9 * s, 0.75 * s, 0.75 * s, body, bevel=0.14 * s, seg=S(2), cell='gloss')
    p.sign(x, y + 0.17 * s, z + 0.38 * s, 0.7 * s, 0.48 * s, 'robot_face', depth=0.02, mat=1)
    for sx in (-1, 1):
        p.cyl(0, 0, 0, 0.12 * s, 0.1 * s, accent, seg=S(12), pos=(x + sx * 0.45 * s, y + 0.42 * s, z),
              R=rot(0, 0, sx * 90), cell='gloss')
    p.cyl(x, y + 0.8 * s, z, 0.025 * s, 0.25 * s, CHROME, seg=S(6), cell='chrome')
    p.sphere(x, y + 1.08 * s, z, 0.07 * s, '#ff4fd2', seg=S(8), rings=S(4, 3), cell='g_pink', mat=1, ao=False)


def froyo(p, x, y, z, s=1.0, col='#ffd0e6', cup_c='#ffffff'):
    p.lathe([(0, 0), (0.24 * s, 0), (0.34 * s, 0.42 * s), (0.36 * s, 0.45 * s), (0, 0.45 * s)], x, y, z,
            [cup_c, '#ff5fa8', '#ff5fa8', '#ff5fa8'], seg=S(18), cell='gloss')
    for k, (r, yy) in enumerate(((0.33, 0.5), (0.26, 0.66), (0.18, 0.8), (0.1, 0.92))):
        p.torus(x, y + yy * s, z, r * s * 0.78, r * s * 0.36, col, seg=S(14), seg2=S(5, 3), cell='satin')
    p.sphere(x, y + 1.0 * s, z, 0.07 * s, col, seg=S(8), rings=S(5, 3), cell='satin')
    rng = random.Random(2)
    pts = []
    for k in range(18):
        a = rng.uniform(0, TAU)
        yy = rng.uniform(0.55, 0.85)
        r = (0.38 - 0.35 * (yy - 0.5)) * s
        pts.append((x + r * math.cos(a), y + yy * s, z - r * math.sin(a)))
    if not LO:
        sprinkles(p, pts, s=s, seed=3)
    p.sphere(x + 0.12 * s, y + 0.97 * s, z + 0.08 * s, 0.07 * s, '#e8283a', seg=S(8), rings=S(4, 3), cell='gloss')


def waffle_slab(p, x, y, z, w, h, col='#f0b04a', R=None):
    p.box(x, y, z, w, h, w, col, bevel=h * 0.25, seg=S(1), cell='satin', R=R, pos=(x, y, z))
    n = 4
    for i in range(1, n):
        o = -w / 2 + w * i / n
        p.box(0, 0, 0, w * 0.96, h * 0.25, 0.05 * w, '#d8913a', pos=(x, y + h, z + o) if R is None else (x, y + h, z + o))
        p.box(0, 0, 0, 0.05 * w, h * 0.25, w * 0.96, '#d8913a', pos=(x + o, y + h, z))


def waffles(p, x, y, z, s=1.0):
    for k in range(3):
        waffle_slab(p, x + (0.04 if k % 2 else -0.04) * s, y + k * 0.2 * s, z, 0.9 * s, 0.16 * s)
    p.box(x, y + 0.6 * s, z, 0.24 * s, 0.1 * s, 0.2 * s, '#fff2a0', bevel=0.03 * s, seg=S(1), cell='gloss')
    for k in range(0 if LO else 5):  # syrup drips
        a = k * 1.3
        dx, dz = 0.35 * math.cos(a) * s, 0.35 * math.sin(a) * s
        capsule(p, (x + dx, y + 0.45 * s, z + dz), (x + dx, y + 0.62 * s, z + dz), 0.045 * s, '#b8661e', seg=S(6),
                rings=S(2, 3), cell='gloss')
    p.cyl(x, y + 0.61 * s, z, 0.33 * s, 0.025 * s, '#b8661e', seg=S(16), cell='gloss')
    p.sphere(x + 0.15 * s, y + 0.75 * s, z + 0.1 * s, 0.1 * s, '#e8283a', seg=S(8), rings=S(5, 3), cell='gloss')
    for k in range(3):
        p.sphere(x - 0.2 * s + k * 0.12 * s, y + 0.69 * s, z - 0.15 * s, 0.06 * s, '#5a6fe8', seg=S(6), rings=S(4, 3),
                 cell='gloss')


def candy_apple(p, x, y, z, s=1.0, col='#e01a32'):
    prof = [(0, 0.05), (0.2, 0.0), (0.42, 0.12), (0.5, 0.38), (0.46, 0.66), (0.3, 0.82), (0.12, 0.8), (0, 0.72)]
    p.lathe([(r * s, yy * s) for r, yy in prof], x, y + 0.08 * s, z, col, seg=S(18), cell='gloss')
    p.torus(x, y + 0.1 * s, z, 0.36 * s, 0.09 * s, col, seg=S(14), seg2=S(4, 3), cell='gloss', scale=(1, 0.5, 1))
    for k in range(0 if LO else 4):  # drips
        a = TAU * k / 4 + 0.3
        capsule(p, (x + 0.47 * s * math.cos(a), y + 0.3 * s, z - 0.47 * s * math.sin(a)),
                (x + 0.47 * s * math.cos(a), y + 0.45 * s, z - 0.47 * s * math.sin(a)), 0.05 * s, col, seg=S(6),
                rings=S(2, 3), cell='gloss')
    p.cyl(x, y + 0.78 * s, z, 0.04 * s, 0.6 * s, '#e8c890', seg=S(8))
    p.sphere(x + 0.18 * s, y + 0.62 * s, z + 0.36 * s, 0.07 * s, '#ffffff', seg=S(6), rings=S(3, 3), ao=False)
    p.box(0, 0, 0, 0.32 * s, 0.03 * s, 0.14 * s, '#58c23a', pos=(x + 0.14 * s, y + 0.82 * s, z),
          R=rot(20, 0, 25), cell='satin')


def lemon(p, x, y, z, s=1.0, R=None):
    R = R or rot()
    c = Vector((x, y + 0.42 * s, z))
    prof = [(0, -0.72), (0.08, -0.66), (0.3, -0.5), (0.42, -0.2), (0.44, 0.1), (0.36, 0.4), (0.18, 0.62), (0.07, 0.7),
            (0, 0.74)]
    p.lathe([(r * s, yy * s) for r, yy in prof], 0, 0, 0, '#ffe14a', seg=S(18), pos=tuple(c), R=R @ rot(0, 0, 90),
            cell='satin')
    p.box(0, 0, 0, 0.36 * s, 0.03 * s, 0.17 * s, '#4fbf3e', pos=tuple(c + R @ Vector((0.1 * s, 0.4 * s, 0))),
          R=R @ rot(30, 0, 20), cell='satin')
