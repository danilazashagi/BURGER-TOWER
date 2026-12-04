"""Burger Town instanced props (root nodes at the origin, feet/wheels on y = 0, facing +z).

Each builder returns a finished object; `META[name]` collects glTF extras (radius, sway/limb pivots)."""
import math
import random

from mathutils import Vector

from . import empire_geo as G
from . import town_kit as K
from .town_kit import (BRASS, CHROME, CYAN, DARK, GOLD, GRASS_D, INK, LEAF, NAVY, ORA, RED, STEEL, TEAL, WHITE, WOOD,
                       WOOD_D, YEL, Part, beam, frame, rot, shade)

TAU = math.pi * 2
META = {}


def _done(p, **meta):
    META[p.name] = meta
    return p.finish(ao_height=0.45, ao_min=0.72)


# ====================================================================== vegetation
def blob(p, x, y, z, r, color, seed, seg=9, rings=6, sy=0.85, jitter=0.12):
    """Lumpy leaf ball: lathe sphere with deterministic radial jitter (stylized canopy)."""
    rng = random.Random(seed)
    faces = p.sphere(x, y, z, r, color, seg=seg, rings=rings, sy=sy, cell='leaf')
    vs = {v for f in faces for v in f.verts}
    c = Vector((x, -z, y))
    for v in vs:
        d = v.co - c
        k = 1.0 + rng.uniform(-jitter, jitter)
        v.co = c + d * k
    return faces


def tree_round(name='prop_tree_round', s=1.0, cols=('#4caf38', '#5cbf3e', '#6ccf48', '#3f9f34'), seed=1):
    p = Part(name)
    th = 2.0 * s
    p.cyl(0, 0, 0, 0.17 * s, th, '#8a5a3a', seg=7, r2=0.11 * s)
    for a in (40, 160, 280):  # root flare
        r = math.radians(a)
        p.box(0.12 * math.cos(r) * s, 0, -0.12 * math.sin(r) * s, 0.12 * s, 0.25 * s, 0.3 * s, '#7a4a2c',
              R=rot(a), pos=(0.12 * math.cos(r) * s, 0, -0.12 * math.sin(r) * s))
    beam(p, (0, th * 0.7, 0), (0.5 * s, th + 0.3 * s, 0.1 * s), 0.07 * s, '#8a5a3a', seg=5)
    rng = random.Random(seed)
    R = 1.25 * s
    cy = th + R * 0.55
    blob(p, 0, cy, 0, R, cols[0], seed)
    for i in range(5):
        a = TAU * i / 5 + rng.uniform(0, 0.6)
        rr = R * rng.uniform(0.55, 0.7)
        blob(p, math.cos(a) * rr, cy + R * rng.uniform(-0.2, 0.3), -math.sin(a) * rr, R * rng.uniform(0.55, 0.68),
             cols[(i + 1) % len(cols)], seed + i + 1, seg=8, rings=5)
    blob(p, 0.1 * s, cy + R * 0.6, 0.05, R * 0.6, G.mix(cols[0], '#fff6a0', 0.25), seed + 9, seg=8, rings=5)
    return _done(p, radius=0.35 * s, swayFrom=round(th * 0.8, 2), height=round(cy + R * 1.2, 2))


def tree_plane(name='prop_tree_plane'):
    """Riverside plane tree: taller mottled trunk, wide flat crown."""
    p = Part(name)
    th = 3.0
    p.cyl(0, 0, 0, 0.2, th, '#b8a68a', seg=8, r2=0.14)
    for k in range(4):
        p.cyl(0, 0.4 + k * 0.7, 0, 0.205 - k * 0.015, 0.25, '#d9ccb4', seg=8, r2=0.2 - k * 0.015)
    for a in (30, 150, 270):
        r = math.radians(a)
        beam(p, (0, th * 0.75, 0), (1.0 * math.cos(r), th + 0.6, -1.0 * math.sin(r)), 0.08, '#b8a68a', seg=5)
    cols = ['#7cc84a', '#8fd457', '#6ab83f', '#5aa838']
    rng = random.Random(4)
    cy = th + 1.3
    blob(p, 0, cy, 0, 1.6, cols[0], 4, sy=0.6, seg=10)
    for i in range(6):
        a = TAU * i / 6 + rng.uniform(0, 0.5)
        blob(p, math.cos(a) * 1.3, cy + rng.uniform(-0.2, 0.35), -math.sin(a) * 1.3, rng.uniform(0.85, 1.05),
             cols[(i + 1) % 4], 10 + i, sy=0.7, seg=8, rings=5)
    blob(p, 0, cy + 0.7, 0, 1.0, G.mix(cols[1], '#fff6a0', 0.2), 30, sy=0.7, seg=8, rings=5)
    return _done(p, radius=0.4, swayFrom=round(th * 0.85, 2), height=round(cy + 1.6, 2))


def tree_pine(name='prop_tree_pine'):
    p = Part(name)
    p.cyl(0, 0, 0, 0.16, 1.0, '#7a4a2c', seg=7)
    cols = ['#2f8f45', '#3a9e4f', '#27803d']
    for i, (r, hh, yy) in enumerate([(1.45, 2.0, 0.7), (1.12, 1.8, 1.75), (0.78, 1.6, 2.8)]):
        prof = [(r, 0), (r * 0.94, 0.18), (r * 0.55, hh * 0.55), (0.0, hh)]
        p.lathe(prof, 0, yy, 0, [cols[i % 3], cols[(i + 1) % 3], cols[i % 3]], seg=10, cell='leaf', phase=i * 0.3)
        p.lathe([(r * 0.95, 0.0), (r * 0.6, -0.12), (0, -0.14)], 0, yy + 0.02, 0, shade(cols[i % 3], 0.6), seg=10,
                caps=False, cell='leaf')
    return _done(p, radius=0.3, swayFrom=1.2, height=4.4)


def tree_palm(name='prop_tree_palm'):
    p = Part(name)
    h = 5.0
    lean = 0.35
    n = 8
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        x0, x1 = lean * t0 * t0, lean * t1 * t1
        beam(p, (x0, t0 * h, 0), (x1, t1 * h + 0.02, 0), (0.21 - 0.06 * t0), '#b0835a' if i % 2 else '#9c7049',
             seg=7)
        p.torus(x1, t1 * h - 0.05, 0, 0.2 - 0.06 * t1, 0.035, '#8a6040', seg=8, seg2=3)
    tx, ty = lean, h
    p.sphere(tx, ty, 0, 0.3, '#6e4a2a', seg=7, rings=4)
    for k in range(3):  # coconuts
        a = TAU * k / 3
        p.sphere(tx + 0.22 * math.cos(a), ty - 0.2, -0.22 * math.sin(a), 0.14, '#5a3a20', seg=6, rings=4)
    for k in range(9):
        a = TAU * k / 9 + 0.2 * math.sin(k * 3)
        L = 2.7
        V, F = [], []
        m = 6
        for j in range(m + 1):
            t = j / m
            w = 0.5 * math.sin(math.pi * min(1.0, t * 1.08)) + 0.04
            d = L * t
            droop = -1.7 * t * t + 0.6 * t
            cx, cz = math.cos(a) * d, -math.sin(a) * d
            px, pz = math.sin(a) * w, math.cos(a) * w
            V += [(cx + px, droop - 0.1, cz + pz), (cx, droop + 0.1, cz), (cx - px, droop - 0.1, cz - pz)]
        for j in range(m):
            b = 3 * j
            F += [(b, b + 1, b + 4, b + 3), (b + 1, b + 2, b + 5, b + 4)]
        col = '#3faf4a' if k % 2 else '#53c457'
        fs = p.add(V, F, col, pos=(tx, ty, 0), cell='leaf')
        for f in fs:
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        # underside
        fs = p.add(V, [tuple(reversed(f)) for f in F], shade(col, 0.6), pos=(tx, ty - 0.01, 0), cell='leaf')
    return _done(p, radius=0.3, swayFrom=2.0, height=5.6)


def hedge(name='prop_hedge'):
    p = Part(name)
    p.box(0, 0, 0, 2.0, 0.2, 0.8, '#8a6a4a', bevel=0.03, seg=1)
    p.box(0, 0.15, 0, 1.96, 0.75, 0.76, '#3f9f3a', bevel=0.22, seg=2, cell='leaf')
    rng = random.Random(3)
    for i in range(5):
        blob(p, -0.8 + i * 0.4, 0.85 + rng.uniform(-0.04, 0.04), rng.uniform(-0.1, 0.1), 0.3, '#4caf44', 50 + i,
             seg=7, rings=4, sy=0.6)
    return _done(p, radius=1.0, swayFrom=0.6, height=1.1)


def flowerbed(name='prop_flowerbed'):
    p = Part(name)
    p.box(0, 0, 0, 2.4, 0.38, 1.0, '#ded2bc', bevel=0.06, seg=1)
    p.box(0, 0.36, 0, 2.2, 0.04, 0.8, '#5d4330')
    rng = random.Random(8)
    fl = ['#ff5a6a', '#ffd23f', '#ffffff', '#ff8fc2', '#a66cff', '#ff8a2a']
    for i in range(6):
        for j in range(2):
            x = -0.9 + i * 0.36 + rng.uniform(-0.04, 0.04)
            z = -0.18 + j * 0.36 + rng.uniform(-0.04, 0.04)
            blob(p, x, 0.48, z, 0.2, GRASS_D, 70 + i * 2 + j, seg=6, rings=4, sy=0.7)
            c = fl[(i + j * 3) % len(fl)]
            for k in range(3):
                a = TAU * k / 3 + i
                p.sphere(x + 0.09 * math.cos(a), 0.66, z - 0.09 * math.sin(a), 0.07, c, seg=5, rings=3, cell='satin')
            p.sphere(x, 0.68, z, 0.04, '#ffe680', seg=4, rings=2)
    return _done(p, radius=1.2, height=0.75)


# ====================================================================== street furniture
def lamp(name='prop_lamp', style='classic'):
    p = Part(name)
    if style == 'classic':  # dark green cast iron, cone shade, warm globe
        c = '#2f4f43'
        p.lathe([(0.24, 0), (0.24, 0.2), (0.15, 0.32), (0.09, 0.55), (0.075, 3.7), (0.1, 3.78), (0, 3.8)], 0, 0, 0,
                c, seg=10, caps=False, cell='satin')
        p.torus(0, 0.9, 0, 0.09, 0.03, c, seg=10, seg2=4)
        beam(p, (0, 3.6, 0), (0, 3.9, 0.55), 0.04, c, seg=5)
        p.lathe([(0.0, 4.15), (0.08, 4.12), (0.42, 3.86), (0.4, 3.82), (0.0, 3.82)], 0, 0, 0.62, c, seg=12,
                caps=False, cell='satin')
        p.sphere(0, 3.7, 0.62, 0.19, '#ffffff', seg=10, rings=6, sy=0.85, cell='g_warm', mat=1, ao=False)
        p.sphere(0, 4.17, 0.62, 0.07, BRASS, seg=6, rings=3, cell='metal')
        glow = (0.0, 3.7, 0.62)
    elif style == 'diner':  # chrome post, two neon globes
        p.lathe([(0.22, 0), (0.22, 0.15), (0.08, 0.28), (0.065, 4.0), (0, 4.0)], 0, 0, 0, CHROME, seg=10,
                caps=False, cell='chrome')
        for s in (-1, 1):
            beam(p, (0, 3.9, 0), (s * 0.7, 3.9, 0), 0.04, CHROME, seg=5, cell='chrome')
            p.sphere(s * 0.7, 3.62, 0, 0.26, '#ffffff', seg=10, rings=6, cell='g_cyan' if s < 0 else 'g_pink',
                     mat=1, ao=False)
            p.cyl(s * 0.7, 3.84, 0, 0.1, 0.08, CHROME, seg=8, cell='chrome')
        glow = (0.0, 3.62, 0.0)
    elif style == 'brass':  # lantern on a black post
        p.lathe([(0.22, 0), (0.22, 0.22), (0.08, 0.38), (0.065, 3.3), (0.11, 3.36), (0, 3.37)], 0, 0, 0,
                '#1f2a2a', seg=10, caps=False, cell='satin')
        p.lathe([(0.0, 3.36), (0.22, 3.4), (0.26, 3.46), (0.2, 3.95), (0.3, 3.98), (0.0, 4.25)], 0, 0, 0, BRASS,
                seg=8, caps=False, cell='metal')
        p.cyl(0, 3.47, 0, 0.17, 0.44, '#ffffff', seg=8, cell='g_warm', mat=1, ao=False)
        glow = (0.0, 3.7, 0.0)
    elif style == 'dock':
        p.cyl(0, 0, 0, 0.13, 4.2, '#e2b830', seg=8, cell='satin')
        p.box(0, 0, 0, 0.36, 0.5, 0.36, '#30343a', bevel=0.03, seg=1)
        beam(p, (0, 4.05, 0), (0, 4.05, 0.9), 0.06, '#e2b830', seg=5)
        p.box(0, 3.95, 0.95, 0.36, 0.22, 0.7, '#30343a', bevel=0.04, seg=1)
        p.box(0, 3.92, 0.95, 0.28, 0.04, 0.55, '#ffffff', cell='g_bulb', mat=1, ao=False)
        glow = (0.0, 3.9, 0.95)
    else:  # future: white blade, cyan strip, floating ring
        p.box(0, 0, 0, 0.3, 4.2, 0.3, '#f4f6fa', bevel=0.08, seg=2, cell='gloss')
        p.box(0, 0.6, 0.155, 0.06, 3.3, 0.02, '#ffffff', cell='g_cyan', mat=1, ao=False)
        p.torus(0, 4.45, 0, 0.42, 0.06, '#ffffff', seg=20, seg2=4, cell='g_cyan', mat=1, ao=False)
        p.cyl(0, 4.2, 0, 0.08, 0.25, '#f4f6fa', seg=8, cell='gloss')
        glow = (0.0, 4.45, 0.0)
    return _done(p, radius=0.3, glow=list(glow))


def bench(name='prop_bench', wood='#c9894e', metal='#2f4f43'):
    p = Part(name)
    for sx in (-0.75, 0.75):
        with frame(p, sx, 0):
            p.box(0, 0, 0.12, 0.08, 0.45, 0.08, metal, cell='satin')
            p.box(0, 0, -0.18, 0.08, 0.9, 0.08, metal, cell='satin')
            p.box(0, 0.4, -0.03, 0.08, 0.06, 0.5, metal, cell='satin')
            p.box(0, 0.62, 0.05, 0.07, 0.05, 0.38, metal, cell='satin')
    for k in range(3):
        p.box(0, 0.45, 0.12 - k * 0.15, 1.8, 0.05, 0.12, wood, bevel=0.015, seg=1)
    for k in range(2):
        with frame(p, 0, -0.22, 0, 0.62 + k * 0.17):
            p.box(0, 0, 0, 1.8, 0.12, 0.05, wood, bevel=0.015, seg=1, R=rot(0, -10), pos=(0, 0, 0))
    return _done(p, radius=0.6, height=0.95)


def bin_(name='prop_bin', color='#2f8f6a'):
    p = Part(name)
    p.lathe([(0.24, 0), (0.27, 0.06), (0.27, 0.85), (0.29, 0.88), (0.29, 0.95), (0.0, 0.97)], 0, 0, 0,
            [color, color, color, DARK, DARK], seg=12, cell='satin')
    for k in range(3):
        p.torus(0, 0.25 + k * 0.25, 0, 0.275, 0.015, shade(color, 0.7), seg=12, seg2=3)
    p.box(0, 0.4, 0.27, 0.2, 0.2, 0.02, '#ffffff')
    return _done(p, radius=0.3, height=1.0)


def cone(name='prop_cone'):
    p = Part(name)
    p.box(0, 0, 0, 0.5, 0.05, 0.5, '#30343a', bevel=0.02, seg=1)
    p.lathe([(0.2, 0.05), (0.04, 0.75), (0, 0.76)], 0, 0, 0, ORA, seg=10, cell='satin')
    p.lathe([(0.15, 0.3), (0.105, 0.46)], 0, 0, 0, '#ffffff', seg=10, caps=False, cell='satin')
    p.lathe([(0.152, 0.3), (0.107, 0.46)], 0, 0, 0, '#ffffff', seg=10, caps=False)
    return _done(p, radius=0.25, height=0.76)


# ====================================================================== vehicles
def car(name, body, roof=None, kind='hatch', stripe=None, taxi=False):
    """Toy car ~4.2 m, nose +z, wheels on y = 0."""
    p = Part(name)
    L = {'hatch': 3.9, 'sedan': 4.4, 'van': 4.8}[kind]
    W = 1.85
    gl = '#a9dcff'
    # chassis + body
    p.box(0, 0.32, 0, W, 0.62, L, body, bevel=0.14, seg=2, cell='gloss')
    p.box(0, 0.25, 0, W - 0.12, 0.16, L + 0.1, '#30343a', bevel=0.05, seg=1)
    if kind == 'van':
        p.box(0, 0.9, -0.35, W - 0.06, 1.15, L - 1.3, roof or body, bevel=0.16, seg=2, cell='gloss')
        p.box(0, 1.0, L / 2 - 0.95, W - 0.22, 0.55, 0.06, gl, cell='gloss', R=rot(0, -25),
              pos=(0, 1.0, L / 2 - 0.98))
        for s in (-1, 1):
            p.box(s * (W / 2 - 0.02), 1.15, -0.3, 0.04, 0.45, L - 2.2, gl, cell='gloss')
    else:
        cl = 2.0 if kind == 'hatch' else 2.1
        cz = -0.25 if kind == 'hatch' else -0.1
        V = [(-0.82, 0, -cl / 2), (0.82, 0, -cl / 2), (0.82, 0, cl / 2), (-0.82, 0, cl / 2),
             (-0.7, 0.58, -cl / 2 + (0.15 if kind == 'hatch' else 0.45)), (0.7, 0.58, -cl / 2 + (0.15 if kind == 'hatch' else 0.45)),
             (0.7, 0.58, cl / 2 - 0.55), (-0.7, 0.58, cl / 2 - 0.55)]
        F = [(4, 5, 1, 0), (6, 7, 3, 2), (5, 6, 2, 1), (7, 4, 0, 3), (7, 6, 5, 4)]
        cols = [gl, gl, gl, gl, roof or body]
        p.add(V, F, cols, pos=(0, 0.93, cz), cell='gloss', bevel=0.05, seg=1)
        # pillars over the glass
        for s in (-1, 1):
            beam(p, (s * 0.8, 0.95, cz + cl / 2 - 0.02), (s * 0.7, 1.5, cz + cl / 2 - 0.55), 0.045, roof or body,
                 seg=4, cell='gloss')
            p.box(s * 0.82, 0.95, cz, 0.04, 0.5, 0.08, roof or body, cell='gloss')
    # wheels
    for s in (-1, 1):
        for zz in (-L / 2 + 0.85, L / 2 - 0.85):
            p.cyl(0, 0, 0, 0.36, 0.3, '#26262c', seg=12, pos=(s * (W / 2 - 0.12), 0.36, zz), R=rot(0, 0, 90))
            p.cyl(0, 0, 0, 0.2, 0.31, '#d8dde4', seg=8, cell='chrome', pos=(s * (W / 2 - 0.11), 0.36, zz),
                  R=rot(0, 0, 90))
            p.box(s * (W / 2 - 0.05), 0.55, zz, 0.12, 0.12, 0.95, shade(body, 0.75), bevel=0.04, seg=1)  # arch
        # lights
        p.box(s * 0.6, 0.62, L / 2 + 0.005, 0.36, 0.18, 0.04, '#ffffff', cell='g_bulb', mat=1, ao=False)
        p.box(s * 0.65, 0.66, -L / 2 - 0.005, 0.3, 0.14, 0.04, '#ffffff', cell='g_red', mat=1, ao=False)
        p.box(s * (W / 2 + 0.06), 1.0, L / 2 - 1.3 if kind != 'van' else L / 2 - 1.0, 0.12, 0.1, 0.18,
              roof or body, cell='gloss')  # mirror
    p.box(0, 0.25, L / 2 + 0.06, W - 0.1, 0.2, 0.14, CHROME, cell='chrome', bevel=0.04, seg=1)
    p.box(0, 0.25, -L / 2 - 0.06, W - 0.1, 0.2, 0.14, CHROME, cell='chrome', bevel=0.04, seg=1)
    p.box(0, 0.45, L / 2 + 0.01, 0.7, 0.16, 0.03, '#30343a')  # grille
    if stripe:
        for s in (-1, 1):
            p.box(s * (W / 2 + 0.005), 0.6, 0, 0.02, 0.12, L - 0.6, stripe)
    if taxi:
        p.box(0, 1.51, -0.1, 0.7, 0.2, 0.3, '#ffffff', bevel=0.04, seg=1)
        p.box(0, 1.53, 0.055, 0.6, 0.14, 0.01, '#ffffff', cell='g_gold', mat=1, ao=False)
        for s in (-1, 1):
            for k in range(6):
                p.box(s * (W / 2 + 0.01), 0.72, -1.5 + k * 0.5, 0.02, 0.1, 0.25, '#1c1c22' if k % 2 else '#ffffff')
    return _done(p, radius=round(L / 2, 2), length=L, width=W)


def truck(name='prop_car_truck'):
    """Branded box delivery truck ~6.2 m."""
    p = Part(name)
    W = 2.1
    p.box(0, 0.4, 2.05, W, 1.55, 1.7, RED, bevel=0.16, seg=2, cell='gloss')
    p.box(0, 1.35, 2.92, W - 0.3, 0.55, 0.06, '#a9dcff', cell='gloss', R=rot(0, -12), pos=(0, 1.35, 2.88))
    for s in (-1, 1):
        p.box(s * (W / 2 + 0.005), 1.3, 2.2, 0.02, 0.5, 0.8, '#a9dcff', cell='gloss')
    p.box(0, 0.45, -0.85, W + 0.1, 2.35, 4.0, '#ffffff', bevel=0.08, seg=1, cell='satin')
    p.box(0, 0.3, 0.3, W - 0.3, 0.2, 6.0, '#30343a')
    for s in (-1, 1):
        p.sign(s * (W / 2 + 0.06), 0.95, -0.85, 3.4, 0.85, 'blimp', depth=0.02, yaw=s * 90)
        for zz in (-2.1, -1.2, 2.15):
            p.cyl(0, 0, 0, 0.42, 0.34, '#26262c', seg=12, pos=(s * (W / 2 - 0.15), 0.42, zz), R=rot(0, 0, 90))
            p.cyl(0, 0, 0, 0.22, 0.35, '#d8dde4', seg=8, cell='chrome', pos=(s * (W / 2 - 0.14), 0.42, zz),
                  R=rot(0, 0, 90))
        p.box(s * 0.7, 0.7, 2.91, 0.36, 0.2, 0.04, '#ffffff', cell='g_bulb', mat=1, ao=False)
        p.box(s * 0.8, 0.6, -2.86, 0.24, 0.3, 0.04, '#ffffff', cell='g_red', mat=1, ao=False)
    p.box(0, 0.3, 2.95, W - 0.1, 0.25, 0.16, CHROME, cell='chrome')
    p.box(0, 1.95, 2.05, W - 0.4, 0.15, 1.0, YEL, bevel=0.04, seg=1)
    p.sign(0, 0.75, -2.86, 1.2, 1.2, 'badge', depth=0.02, yaw=180)
    return _done(p, radius=3.1, length=6.2, width=W)


def cars():
    return [car('prop_car_red', '#ff4136', '#ffffff', 'hatch'),
            car('prop_car_blue', '#2f8ff0', None, 'sedan', stripe='#ffffff'),
            car('prop_car_yellow', '#ffc928', None, 'sedan', taxi=True),
            car('prop_car_green', '#35c46a', '#fff4d6', 'hatch'),
            car('prop_car_van', '#ffffff', ORA, 'van', stripe=ORA),
            truck()]


# ====================================================================== people
SKIN = ['#ffd2b0', '#e8a77c', '#b9744a', '#7a4a2c']
HAIR = ['#3b2418', '#f2c14e', '#8a3b1c', '#1e1e24', '#c9c9c9']
HIP, SHOULDER_Y, SHOULDER_X = 0.64, 1.04, 0.27


def person(name, shirt, pants, skin, hair, style='short', hat=None, extra=None, shoes='#2a2a30'):
    """Rigid chibi pedestrian, 1.7 m, facing +z. Legs (y < HIP) and arms (|x| > SHOULDER_X) are separate parts so a
    vertex shader can swing them about their pivots."""
    p = Part(name)
    for s in (-1, 1):
        x = s * 0.11
        p.lathe([(0.085, 0.1), (0.09, 0.4), (0.1, HIP - 0.02), (0.0, HIP)], x, 0, 0, [pants, pants, pants], seg=7)
        p.box(x, 0, 0.04, 0.17, 0.12, 0.3, shoes, bevel=0.04, seg=1)  # shoe
    # torso + skirt of the shirt
    p.lathe([(0, 0.58), (0.2, 0.6), (0.24, 0.72), (0.25, 0.88), (0.23, 1.0), (0.16, 1.08), (0.08, 1.12), (0, 1.12)],
            0, 0, 0, shirt, seg=10, cell='satin')
    p.cyl(0, 0.56, 0, 0.215, 0.14, pants, seg=10)  # belt line / shorts top
    for s in (-1, 1):
        sx = s * (SHOULDER_X + 0.02)
        p.sphere(sx, SHOULDER_Y, 0, 0.085, shirt, seg=7, rings=4, cell='satin')
        p.cyl(0, 0, 0, 0.065, 0.42, shirt if style != 'tee' else skin, seg=6, caps=False,
              pos=(sx + s * 0.02, SHOULDER_Y, 0), R=rot(0, 0, s * 172))
        p.sphere(sx + s * 0.08, SHOULDER_Y - 0.48, 0.01, 0.085, skin, seg=7, rings=4)  # mitten hand
    # head
    p.cyl(0, 1.08, 0, 0.07, 0.1, skin, seg=7)
    hy = 1.42
    p.sphere(0, hy, 0, 0.3, skin, seg=12, rings=7, sy=0.95)
    for s in (-1, 1):
        p.sphere(s * 0.11, hy + 0.02, 0.265, 0.045, '#1c1c22', seg=6, rings=3, ao=False)
        p.sphere(s * 0.11 + 0.015, hy + 0.04, 0.3, 0.014, '#ffffff', seg=4, rings=2, ao=False)
        p.sphere(s * 0.17, hy - 0.07, 0.24, 0.045, '#ff9a8a', seg=5, rings=2, sy=0.5, ao=False)  # blush
        p.sphere(s * 0.29, hy, 0, 0.06, skin, seg=5, rings=3)  # ears
    p.box(0, hy - 0.13, 0.27, 0.12, 0.025, 0.02, '#8a3b2c')  # smile
    if hair:
        if style in ('short', 'tee'):
            prof = [(0.31 * math.sin(math.radians(a)), 0.31 * 0.95 * math.cos(math.radians(a))) for a in (105, 80, 50, 20)]
            p.lathe(prof + [(0, 0.3)], 0, hy, -0.03, hair, seg=12, caps=False)
            p.box(0, hy + 0.17, 0.18, 0.4, 0.1, 0.16, hair, bevel=0.04, seg=1, R=rot(0, -20), pos=(0, hy + 0.17, 0.18))
        elif style == 'long':
            p.sphere(0, hy + 0.04, -0.04, 0.33, hair, seg=12, rings=6, sy=0.98)
            p.box(0, hy - 0.42, -0.12, 0.5, 0.5, 0.25, hair, bevel=0.1, seg=1)
            p.box(0, hy + 0.18, 0.2, 0.44, 0.12, 0.16, hair, bevel=0.05, seg=1)
        elif style == 'bun':
            prof = [(0.31 * math.sin(math.radians(a)), 0.31 * 0.95 * math.cos(math.radians(a))) for a in (100, 70, 40)]
            p.lathe(prof + [(0, 0.3)], 0, hy, -0.03, hair, seg=12, caps=False)
            p.sphere(0, hy + 0.32, -0.08, 0.13, hair, seg=8, rings=5)
    if hat == 'chef':
        p.cyl(0, hy + 0.2, 0, 0.27, 0.16, '#ffffff', seg=12)
        p.sphere(0, hy + 0.46, 0, 0.32, '#ffffff', seg=12, rings=6, sy=0.55)
    elif hat == 'cap':
        p.sphere(0, hy + 0.08, 0, 0.315, RED, seg=12, rings=5, sy=0.75)
        p.box(0, hy + 0.12, 0.3, 0.36, 0.04, 0.24, RED, bevel=0.02, seg=1)
        p.sign(0, hy + 0.2, 0.29, 0.14, 0.14, 'badge', depth=0.01, pitch=-25)
    elif hat == 'hard':
        p.sphere(0, hy + 0.1, 0, 0.33, '#ffc62e', seg=12, rings=6, sy=0.75, cell='gloss')
        p.cyl(0, hy + 0.1, 0.02, 0.4, 0.03, '#ffc62e', seg=12, cell='gloss')
    elif hat == 'top':
        p.cyl(0, hy + 0.22, 0, 0.36, 0.03, INK, seg=12)
        p.cyl(0, hy + 0.22, 0, 0.24, 0.36, INK, seg=12)
        p.cyl(0, hy + 0.27, 0, 0.245, 0.06, '#b8231c', seg=12)
    elif hat == 'beanie':
        p.sphere(0, hy + 0.1, 0, 0.32, hat_c(extra), seg=12, rings=5, sy=0.8)
        p.sphere(0, hy + 0.4, 0, 0.08, '#ffffff', seg=6, rings=3)
    if extra == 'apron':
        p.box(0, 0.62, 0.22, 0.38, 0.5, 0.04, '#ffffff')
        p.box(0, 0.85, 0.245, 0.2, 0.08, 0.01, RED)
    elif extra == 'vest':
        p.box(0, 0.68, 0.0, 0.52, 0.4, 0.5, '#ff7a1a', bevel=0.06, seg=1)
        p.box(0, 0.78, 0.255, 0.5, 0.06, 0.01, '#e8f0f8', cell='g_white', mat=1, ao=False)
    elif extra == 'suit':
        p.box(0, 0.96, 0.23, 0.12, 0.1, 0.03, BRASS, cell='metal')
        p.box(0, 0.62, 0.22, 0.04, 0.45, 0.03, '#ffffff')
    elif extra == 'bag':
        p.box(-0.3, 0.55, 0.0, 0.14, 0.3, 0.32, '#c98b4a', bevel=0.03, seg=1)
    elif extra == 'glasses':
        for s in (-1, 1):
            p.torus(0, 0, 0, 0.07, 0.012, '#1c1c22', seg=10, seg2=3, pos=(s * 0.11, hy + 0.02, 0.285),
                    R=rot(0, 90))
    return _done(p, radius=0.32, hipY=HIP, shoulderY=SHOULDER_Y, shoulderX=SHOULDER_X, height=1.75)


def hat_c(extra):
    return '#2f8ff0'


def people():
    return [
        person('prop_ped_a', '#e8342a', '#2d3e6b', SKIN[0], HAIR[0], 'short'),
        person('prop_ped_b', '#2f8ff0', '#3a3a44', SKIN[1], HAIR[1], 'long', extra='bag'),
        person('prop_ped_c', '#3cc46a', '#5a4632', SKIN[2], HAIR[2], 'tee', extra='glasses'),
        person('prop_ped_d', '#ffb21e', '#2f3a55', SKIN[3], HAIR[3], 'bun'),
        person('prop_ped_e', '#b35ce6', '#2a2a34', SKIN[0], HAIR[4], 'short', hat='beanie'),
        person('prop_ped_f', '#ff7ab8', '#ffffff', SKIN[1], HAIR[2], 'long'),
        person('prop_staff_chef', '#ffffff', '#3a3a44', SKIN[1], HAIR[0], hat='chef', extra='apron'),
        person('prop_staff_cashier', RED, '#2a2a34', SKIN[0], HAIR[1], hat='cap', extra='apron'),
        person('prop_staff_doorman', '#1f3d33', '#1c1c22', SKIN[2], None, hat='top', extra='suit'),
        person('prop_staff_worker', '#2f6fc0', '#2a3550', SKIN[1], None, hat='hard', extra='vest'),
    ]


# ====================================================================== brand / gameplay props
def burger_giant(name='prop_burger_giant'):
    p = Part(name)
    G.burger(p, 0, 0, 0, 2.0, seg=18)
    return _done(p, radius=1.1, height=1.75)


def airship(name='prop_airship'):
    p = Part(name)
    prof = [(0, -3.6), (0.7, -3.3), (1.25, -2.4), (1.5, -1.0), (1.5, 0.8), (1.3, 2.2), (0.85, 3.2), (0, 3.6)]
    p.lathe(prof, 0, 0, 0, ['#ffffff'] * 7, seg=16, cell='satin', R=rot(0, 90))
    for k, c in enumerate((RED, YEL)):
        p.torus(0, 0, 0, 1.52 - k * 0.0, 0.05, c, seg=20, seg2=4, R=rot(0, 90), pos=(0, 0, 1.2 - k * 2.4))
    for a in (0, 90, 180, 270):
        with frame(p, 0, -3.0, 0):
            p.box(0, 0, 0, 0.08, 1.2, 1.1, RED, R=rot(0, 0, a), pos=(0, 0, 0))
    p.box(0, -1.8, 0.2, 0.9, 0.55, 1.8, '#ffffff', bevel=0.12, seg=2)
    p.box(0, -1.65, 0.2, 0.92, 0.22, 1.5, '#a9dcff', cell='gloss')
    for s in (-1, 1):
        p.sign(s * 1.52, -0.45, 0.0, 3.6, 0.9, 'blimp', depth=0.02, yaw=s * 90)
    return _done(p, radius=3.6)


def scaffold(name='prop_scaffold'):
    """4 x 4 m tube scaffold, 4.5 m high, with plank decks and a brand banner. Scale x/z to a plot."""
    p = Part(name)
    S, Hh = 4.0, 4.5
    tube = '#c8cdd4'
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(sx * S / 2, 0, sz * S / 2, 0.05, Hh, tube, seg=6, cell='metal')
            p.box(sx * S / 2, 0, sz * S / 2, 0.22, 0.04, 0.22, '#5b6c80')
    for yy in (1.5, 3.0, 4.4):
        for (a, b) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            beam(p, (a[0] * S / 2, yy, a[1] * S / 2), (b[0] * S / 2, yy, b[1] * S / 2), 0.04, tube, seg=5,
                 cell='metal')
    for yy in (1.5, 3.0):
        for k in range(5):
            p.box(-S / 2 + 0.4 + k * 0.8, yy + 0.04, S / 2 - 0.4, 0.75, 0.06, 0.7, '#d9a25a' if k % 2 else '#c98b4a',
                  bevel=0.01, seg=1)
    for (a, b) in (((-1, 1), (1, 1)), ((1, -1), (-1, -1))):
        beam(p, (a[0] * S / 2, 0.1, a[1] * S / 2), (b[0] * S / 2, 1.5, b[1] * S / 2), 0.03, tube, seg=4, cell='metal')
        beam(p, (a[0] * S / 2, 1.5, a[1] * S / 2), (b[0] * S / 2, 3.0, b[1] * S / 2), 0.03, tube, seg=4,
             cell='metal')
    p.sign(0, 3.05, S / 2 + 0.06, 3.2, 1.2, 'banner', depth=0.02)
    return _done(p, radius=2.8, footprint=[S, S], height=Hh)


def pad(name='prop_pad'):
    """Price pad base 3.2 x 3.2, top y 0.13; dark ring track r 1.0..1.35 (the runtime draws the fill ring)."""
    p = Part(name)
    p.box(0, 0, 0, 3.2, 0.1, 3.2, '#ffffff', bevel=0.3, seg=3, cell='gloss')
    p.box(0, 0, 0, 2.86, 0.12, 2.86, RED, bevel=0.26, seg=3, cell='gloss')
    ring(p, 0.95, 1.4, 0.121, '#7a1810', seg=48)
    ring(p, 1.4, 1.43, 0.122, '#ffffff', seg=48)
    p.cyl(0, 0.0, 0, 0.82, 0.13, '#ffffff', seg=40, cell='gloss')
    p.add([(-0.55, 0, 0.55), (0.55, 0, 0.55), (0.55, 0, -0.55), (-0.55, 0, -0.55)], [(0, 1, 2, 3)], '#ffffff',
          uv=_uvq('badge'), pos=(0, 0.132, 0), ao=False)
    for a in range(4):  # corner chevrons pointing in
        r = math.radians(45 + a * 90)
        with frame(p, 1.2 * math.cos(r), -1.2 * math.sin(r), math.degrees(r) - 90, 0.121):
            p.add([(-0.18, 0, 0.0), (0.0, 0, -0.16), (0.18, 0, 0.0), (0.0, 0, -0.06)], [(0, 3, 2, 1)], YEL,
                  ao=False)
    return _done(p, radius=1.6, ring=[1.0, 1.35], top=0.13)


def _uvq(region):
    u0, v0, u1, v1 = K.TEX.uv(region)
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    return lambda fi, ci, v: uvs[ci]


def ring(p, r0, r1, y, color, seg=32, a0=0.0, a1=TAU, **kw):
    V, F = [], []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        V += [(r0 * math.cos(a), y, -r0 * math.sin(a)), (r1 * math.cos(a), y, -r1 * math.sin(a))]
    for i in range(seg):
        F.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    fs = p.add(V, F, color, ao=False, **kw)
    for f in fs:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    return fs


def playstop(name='prop_playstop'):
    p = Part(name)
    p.cyl(0, 0, 0, 1.55, 0.06, '#ffffff', seg=40, cell='gloss')
    p.cyl(0, 0, 0, 1.38, 0.09, '#2fb35a', seg=40, cell='gloss')
    ring(p, 1.0, 1.08, 0.091, '#ffffff', seg=40)
    tri = [(-0.45, 0.092, -0.6), (-0.45, 0.092, 0.6), (0.65, 0.092, 0.0)]
    p.add(tri, [(0, 1, 2)], '#ffffff', ao=False)
    # post with a PLAY sign (behind the disc, north side)
    p.cyl(1.25, 0, -1.25, 0.06, 2.4, '#ffffff', seg=8, cell='gloss')
    p.sign(1.25, 2.0, -1.2, 1.3, 0.57, 'play', depth=0.08, back='#ffffff', pitch=-10)
    return _done(p, radius=1.55)


def barrier(name, banner=False):
    """2.0 m construction barrier segment. Pivot = base-line centre; local +x along the segment."""
    p = Part(name)
    L = 1.96
    for sx in (-1, 1):
        x = sx * (L / 2 - 0.12)
        p.box(x, 0, 0, 0.14, 0.06, 0.7, '#30343a', bevel=0.02, seg=1)
        p.box(x, 0, 0, 0.1, 1.15, 0.1, '#f4f6fa', cell='gloss')
    if banner:
        p.sign(0, 0.28, 0.0, L - 0.04, 0.74, 'banner', depth=0.06, back=RED, both=True)
    else:
        k = 5
        for j in range(k):
            sx = -L / 2 + L * (j + 0.5) / k
            for ry in (0.42, 0.88):
                p.box(sx, ry, 0, L / k + 0.002, 0.2, 0.08, RED if j % 2 == 0 else '#ffffff', cell='gloss')
    p.sphere(-(L / 2 - 0.12), 1.2, 0, 0.07, '#ffffff', seg=6, rings=3, cell='g_orange', mat=1, ao=False)
    return _done(p, radius=1.0, length=2.0)


def all_props():
    out = [tree_round(), tree_plane(), tree_pine(), tree_palm(), hedge(), flowerbed(),
           lamp('prop_lamp', 'classic'), lamp('prop_lamp_diner', 'diner'), lamp('prop_lamp_brass', 'brass'),
           lamp('prop_lamp_dock', 'dock'), lamp('prop_lamp_future', 'future'),
           bench(), bench('prop_bench_dark', '#7a4a2c', '#1f2a2a'), bin_(), cone(),
           burger_giant(), airship(), scaffold(), pad(), playstop(), barrier('prop_barrier'),
           barrier('prop_barrier_banner', banner=True)]
    out += cars()
    out += people()
    return out
