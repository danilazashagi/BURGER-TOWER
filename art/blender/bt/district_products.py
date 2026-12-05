"""Food Empire Rush products (products.glb): the boxed items carried, stocked, sold and shown at the run finish.

Game space, metres. Each product: origin = bottom centre, front (print) toward +z, footprint ~0.42-0.48 m, height
0.3-0.45 m, <= 600 tris, one shared material pair (`products`, `products_glow`). They are drawn instanced and also
scaled ~2.5x at the run finish, so the shapes are clean, bevelled and printed (ProdTex atlas), not noisy.
"""
import math
import random

from . import empire_geo as G
from .empire_geo import Part, rot
from .town_kit import beam

TAU = math.pi * 2
RED, RED_D, YEL, WHITE = '#e8342a', '#b8231c', '#ffc928', '#fffaf2'


def frustum(p, w0, d0, w1, d1, y0, y1, color, uvs=None, top=True, bottom=True, bevel=0.0, seg=1, cell='satin',
            pos=(0, 0, 0)):
    """Tapered box (w0 x d0 at y0 -> w1 x d1 at y1). uvs: optional region for the 4 sides (wrapped per face)."""
    V = [(-w0 / 2, y0, -d0 / 2), (w0 / 2, y0, -d0 / 2), (w1 / 2, y1, -d1 / 2), (-w1 / 2, y1, -d1 / 2),
         (-w0 / 2, y0, d0 / 2), (w0 / 2, y0, d0 / 2), (w1 / 2, y1, d1 / 2), (-w1 / 2, y1, d1 / 2)]
    F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3)]
    if top:
        F.append((7, 6, 2, 3))
    if bottom:
        F.append((0, 1, 5, 4))
    uvf = None
    if uvs:
        u0, v0, u1, v1 = G.TEX.uv(uvs)
        corner = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        c = G.TEX.center(cell)

        def uvf(fi, ci, v):
            return corner[ci] if fi < 4 else c
    return p.add(V, F, color, uv=uvf, bevel=bevel, seg=seg, cell=cell, pos=pos)


def wrap(p, rings, seg, region, color='#ffffff', cell='satin', pos=(0, 0, 0), u_rep=1.0):
    """Lathe side with the atlas region wrapped around it: rings = [(r, y)] bottom -> top (uses the whole v range)."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    V, F, UV = [], [], []
    for (r, y) in rings:
        for i in range(seg + 1):
            a = TAU * i / seg + math.pi / 2  # seam at the back
            V.append((r * math.cos(a), y, r * math.sin(a)))
    n = seg + 1
    ys = [y for _, y in rings]
    for k in range(len(rings) - 1):
        for i in range(seg):
            F.append((k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i))
    uvmap = {}
    for k in range(len(rings)):
        tv = (ys[k] - ys[0]) / (ys[-1] - ys[0])
        for i in range(n):
            tu = (i / seg * u_rep) % 1.0 if i < seg else 1.0
            uvmap[k * n + i] = (u0 + (u1 - u0) * (1 - tu), v0 + (v1 - v0) * tv)

    def uvf(fi, ci, v):
        return uvmap[F[fi][ci]]
    faces = p.add(V, F, color, uv=uvf, cell=cell, pos=pos)
    import bmesh
    bmesh.ops.recalc_face_normals(p.bm, faces=faces)
    return faces


def top_quad(p, w, d, y, region, pos=(0, 0, 0), R=None):
    u0, v0, u1, v1 = G.TEX.uv(region)
    V = [(-w / 2, 0, d / 2), (w / 2, 0, d / 2), (w / 2, 0, -d / 2), (-w / 2, 0, -d / 2)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    x, yy, z = pos
    return p.add(V, [(0, 1, 2, 3)], '#ffffff', uv=lambda fi, ci, v: uvs[ci], pos=(x, yy + y, z), R=R, ao=False)


# ---------------------------------------------------------------------- items
def burger_box():
    """Closed clamshell: red tray with a yellow wave band, seam lip, domed lid with the Bun Bros logo."""
    p = Part('prod_burger')
    frustum(p, 0.40, 0.40, 0.46, 0.46, 0.0, 0.15, '#ffffff', uvs='pb_band', bevel=0.012, seg=1, cell='satin')
    frustum(p, 0.475, 0.475, 0.475, 0.475, 0.145, 0.165, RED_D, bevel=0.008, seg=1, cell='satin')
    frustum(p, 0.47, 0.47, 0.37, 0.37, 0.165, 0.30, RED, bevel=0.03, seg=2, cell='satin')
    top_quad(p, 0.33, 0.33, 0.3015, 'pb_lid')
    # locking tab + vents
    p.box(0, 0.11, 0.236, 0.12, 0.07, 0.025, YEL, bevel=0.008, seg=1, cell='satin')
    for sx in (-1, 1):
        p.box(sx * 0.12, 0.27, 0.2, 0.06, 0.012, 0.02, RED_D, cell='satin', R=rot(0, -40), pos=(sx * 0.12, 0.262,
                                                                                               0.196))
    return p, 0.30


def fries_box():
    """Golden Crunch carton (curved-top front/back, printed front) packed with fries."""
    p = Part('prod_fries')
    wb, db, wt, dt, H = 0.30, 0.19, 0.42, 0.27, 0.27
    u0, v0, u1, v1 = G.TEX.uv('pf_front')
    cs = G.TEX.center('satin')

    def panel(sign, dip, h, color, printed):
        # 5-vertex face: bottom L/R, top R, top middle (dipped), top L; front faces +z when sign > 0
        z0, z1 = sign * db / 2, sign * dt / 2
        V = [(-wb / 2, 0, z0), (wb / 2, 0, z0), (wt / 2, h, z1), (0, h - dip, z1), (-wt / 2, h, z1)]
        f = (0, 1, 2, 3, 4) if sign > 0 else (1, 0, 4, 3, 2)

        def uvf(fi, ci, v):
            if not printed:
                return cs
            tx = (v[0] + wt / 2) / wt
            ty = v[1] / h
            return (u0 + (u1 - u0) * tx, v0 + (v1 - v0) * ty)
        return p.add(V, [f], color, uv=uvf, cell='satin')
    panel(1, 0.045, H, '#ffffff', True)
    panel(-1, 0.03, H + 0.03, RED, False)
    for sx in (-1, 1):  # sides
        V = [(sx * wb / 2, 0, db / 2), (sx * wb / 2, 0, -db / 2), (sx * wt / 2, H + 0.03, -dt / 2),
             (sx * wt / 2, H, dt / 2)]
        p.add(V, [(0, 1, 2, 3) if sx > 0 else (3, 2, 1, 0)], RED, cell='satin')
    p.add([(-wb / 2, 0, -db / 2), (wb / 2, 0, -db / 2), (wb / 2, 0, db / 2), (-wb / 2, 0, db / 2)], [(0, 1, 2, 3)],
          RED_D, cell='satin')
    # inner walls (seen from above)
    k = 0.92
    V = [(-wt / 2 * k, H * 0.55, dt / 2 * k), (wt / 2 * k, H * 0.55, dt / 2 * k), (wt / 2 * k, H * 0.55, -dt / 2 * k),
         (-wt / 2 * k, H * 0.55, -dt / 2 * k)]
    p.add(V, [(0, 1, 2, 3)], '#f6b52a', cell='satin', ao=False)   # fries bed
    for sz in (-1, 1):
        p.add([(-wt / 2, H, sz * dt / 2), (wt / 2, H, sz * dt / 2), (wt / 2 * k, H * 0.55, sz * dt / 2 * k),
               (-wt / 2 * k, H * 0.55, sz * dt / 2 * k)], [(0, 1, 2, 3) if sz > 0 else (3, 2, 1, 0)], '#c4281e',
              cell='satin', ao=False)
    rng = random.Random(7)
    cols = ['#ffd34a', '#f6b52a', '#ffe07a', '#ffcf3f']
    n = 0
    for row, zz in enumerate((-0.07, 0.0, 0.07)):
        for i in range(6 - (row == 1)):
            x = -0.15 + (i + 0.5 * (row == 1)) * 0.06 + rng.uniform(-0.012, 0.012)
            L = rng.uniform(0.17, 0.25) + (0.03 if row == 0 else 0)
            p.box(0, 0, 0, 0.038, L, 0.038, cols[n % 4], pos=(x, H * 0.55 - 0.03, zz + rng.uniform(-0.01, 0.01)),
                  R=rot(rng.uniform(0, 90), rng.uniform(-14, 14), rng.uniform(-12, 12)), cell='satin', top=True)
            n += 1
    return p, 0.39


def lemonade_cup():
    """Tapered wrapped cup, domed clear lid, striped straw, lemon slice on the rim."""
    p = Part('prod_lemonade')
    seg = 14
    wrap(p, [(0.145, 0.0), (0.16, 0.06), (0.195, 0.29)], seg, 'pl_cup', cell='satin')
    p.cyl(0, 0, 0, 0.145, 0.002, '#e6e1d6', seg=seg, caps=True)
    p.lathe([(0.2, 0.285), (0.212, 0.3), (0.205, 0.318), (0.17, 0.338), (0.09, 0.362), (0, 0.366)], 0, 0, 0,
            '#fff09e', seg=seg, caps=False, cell='gloss')
    p.cyl(0, 0.3, 0, 0.19, 0.04, '#ffe566', seg=seg, caps=False, cell='gloss')   # lemonade seen through the lid
    pts = [(0.035, 0.33, 0.0), (0.045, 0.39, -0.004), (0.055, 0.45, -0.008), (0.1, 0.5, -0.01)]
    for k, (a, b) in enumerate(zip(pts, pts[1:])):
        beam(p, a, b, 0.018, '#ff4d5e' if k % 2 else '#ffffff', seg=6, cell='gloss')
    # lemon slice on the rim (front-left), facing the camera
    c = (-0.12, 0.3, 0.1)
    R = rot(-35, 70, 0)
    p.cyl(0, -0.012, 0, 0.09, 0.024, '#ffd21e', seg=12, pos=c, R=R, cell='gloss')
    p.cyl(0, 0.0125, 0, 0.078, 0.003, '#fff3a6', seg=12, pos=c, R=R, cell='gloss', ao=False)
    for k in range(6):
        a = TAU * k / 6
        V = [(0, 0.016, 0), (0.07 * math.cos(a + 0.12), 0.016, -0.07 * math.sin(a + 0.12)),
             (0.07 * math.cos(a + TAU / 6 - 0.12), 0.016, -0.07 * math.sin(a + TAU / 6 - 0.12))]
        p.add(V, [(0, 1, 2)], '#ffe23a', pos=c, R=R, cell='gloss', ao=False)
    return p, 0.37


def donut_box():
    """Pink open box with a glazed sprinkle donut tilted toward the viewer."""
    from . import plaza_kit as PK
    p = Part('prod_donut')
    W, D = 0.48, 0.46
    p.box(0, 0, 0, W - 0.048, 0.025, D - 0.048, '#ffd3e8', bevel=0.008, seg=1, cell='satin')   # inside the walls
    u0, v0, u1, v1 = G.TEX.uv('pd_tray')
    for (x, z, w, d, h, printed) in ((0, D / 2 - 0.012, W, 0.024, 0.075, True), (0, -D / 2 + 0.012, W, 0.024, 0.16,
                                                                                    False),
                                     (W / 2 - 0.012, 0, 0.024, D - 0.05, 0.11, False),   # side walls sit between
                                     (-W / 2 + 0.012, 0, 0.024, D - 0.05, 0.11, False)):  # front/back (no coplanar)
        if printed:
            p.box(x, 0, z, w, h, d, '#ff79b4', cell='satin')
            V = [(-w / 2 + 0.03, 0.01, 0), (w / 2 - 0.03, 0.01, 0), (w / 2 - 0.03, h - 0.01, 0),
                 (-w / 2 + 0.03, h - 0.01, 0)]
            uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
            p.add(V, [(0, 1, 2, 3)], '#ffffff', uv=lambda fi, ci, v: uvs[ci], pos=(x, 0, z + d / 2 + 0.0006), ao=False)
        else:
            p.box(x, 0, z, w, h, d, '#ff79b4', cell='satin')
    # donut: centre raised, tilted 22 deg toward +z
    R = rot(0, 22)
    c = (0, 0.135, -0.02)
    p.torus(0, 0, 0, 0.15, 0.072, '#e9a24e', seg=14, seg2=7, pos=c, R=R, cell='satin')
    from mathutils import Vector
    up = R @ Vector((0, 0.03, 0))
    p.torus(0, 0, 0, 0.15, 0.066, '#ff6fae', seg=14, seg2=6, pos=(c[0] + up.x, c[1] + up.y, c[2] + up.z), R=R,
            cell='gloss', scale=(1.02, 0.62, 1.02))
    pts = []
    for k in range(10):
        a = TAU * k / 10 + 0.25 * (k % 3)
        rr = 0.15 + 0.035 * math.sin(k * 2.3)
        q = R @ Vector((rr * math.cos(a), 0.075, -rr * math.sin(a)))
        pts.append((c[0] + q.x, c[1] + q.y, c[2] + q.z))
    rng = random.Random(3)
    sc = ('#ffe14a', '#5fd3ff', '#ffffff', '#7be05a', '#ff5a3c')
    for k, q in enumerate(pts):
        p.box(0, 0, 0, 0.022, 0.016, 0.06, sc[k % 5], pos=q, R=R @ rot(rng.uniform(0, 180)), ao=False, cell='gloss')
    return p, 0.30


ITEMS = (burger_box, fries_box, lemonade_cup, donut_box)
