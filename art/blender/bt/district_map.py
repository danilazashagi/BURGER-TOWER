"""District 1 'Burger Street' map nodes: district_ground (+ walls, surround, trees), district_water, run_gate,
warehouse (+ warehouse_stock grid). Coordinates from district_layout (src/config/district1.json).

Camera: fixed yaw looking north (-z) from the south, ~50 deg down. Anything of height h hides the floor up to
h / tan(50) ~ 0.84 h behind it (north), so tall parts stay at the back of their rects and nothing tall stands south of
a pad, a vitrine or the stock grid.
"""
import math
import random

from . import district_layout as L
from . import empire_geo as G
from . import plaza_kit as PK
from . import town_kit as K
from .empire_geo import Part, rot
from .town_props import blob

TAU = math.pi * 2
C = dict(wall='#f2553f', wall_d='#df4532', cap='#ffb08a', ball='#ffc928', floor='#ffdcb8', walk='#fff6ea',
         side='#f3e2c8', grass='#8fdc5e', grass_d='#79c94c', sand='#fff0d8', rim='#f6cfa6', ring='#36c25e')
WATER_Y = -0.6
FLOOR_TOP = 0.012   # highest district floor decal; code decals should sit at y >= 0.02


# ====================================================================== ground + walls + surround
def wall_block(p, cx, cz, length, along_x, shade=0):
    h, t = L.WALL_H, L.WALL_T
    w, d = (length, t) if along_x else (t, length)
    p.box(cx, -0.3, cz, w - 0.06, h + 0.3 - 0.14, d, C['wall'] if shade % 2 == 0 else C['wall_d'], bevel=0.11,
          seg=1, cell='satin')
    cw, cd = (w + 0.02, d + 0.14) if along_x else (w + 0.14, d + 0.02)
    p.box(cx, h - 0.16, cz, cw, 0.16, cd, C['cap'], bevel=0.06, seg=1, cell='satin')


def wall_run(p, ax, az, bx, bz, seed=0, block=2.5):
    n = max(1, round(math.dist((ax, az), (bx, bz)) / block))
    along_x = abs(bx - ax) > abs(bz - az)
    ln = math.dist((ax, az), (bx, bz)) / n
    for i in range(n):
        t = (i + 0.5) / n
        wall_block(p, ax + (bx - ax) * t, az + (bz - az) * t, ln, along_x, shade=i + seed)


def pillar(p, x, z, s=1.0, h=1.0):
    p.box(x, -0.3, z, 1.0 * s, h + 0.3, 1.0 * s, C['wall_d'], bevel=0.13, seg=2, cell='satin')
    p.box(x, h, z, 1.16 * s, 0.16, 1.16 * s, C['cap'], bevel=0.06, seg=1, cell='satin')
    p.sphere(x, h + 0.16 + 0.27 * s, z, 0.27 * s, C['ball'], seg=12, rings=7, cell='gloss')


def tree(p, x, z, s=1.0, seed=0):
    p.cyl(x, -0.03, z, 0.16 * s, 1.6 * s, '#8a5a32', seg=8, r2=0.11 * s, cell='matte')
    blob(p, x, 2.2 * s, z, 1.2 * s, '#4caf38', seed=seed, seg=10, rings=6)
    blob(p, x + 0.45 * s, 2.85 * s, z + 0.25 * s, 0.8 * s, '#6ccf48', seed=seed + 1, seg=8, rings=5)
    blob(p, x - 0.5 * s, 2.6 * s, z - 0.2 * s, 0.7 * s, '#5cbf3e', seed=seed + 2, seg=8, rings=5)


def bush(p, x, z, s=1.0, seed=0):
    blob(p, x, 0.3 * s, z, 0.55 * s, '#5cbf3e', seed=seed, seg=8, rings=5, sy=0.75)
    blob(p, x + 0.45 * s, 0.25 * s, z + 0.1, 0.4 * s, '#6ccf48', seed=seed + 3, seg=7, rings=4, sy=0.75)


def walk(p, x0, z0, x1, z1, y=0.006):
    K.tiled(p, x0, z0, x1, z1, y, 'bigtile', C['walk'], var=0.02, seed=int(x0 * 3 + z0))


def ground(rep):
    g = Part('district_ground')
    x0, z0, x1, z1 = L.BX0, L.BZ0, L.BX1, L.BZ1
    t = L.WALL_T
    ring = 6.5
    ix0, iz0, ix1, iz1 = x0 - t - ring, z0 - t - ring, x1 + t + ring, z1 + t + ring
    icx, icz, iw, idp = (ix0 + ix1) / 2, (iz0 + iz1) / 2, ix1 - ix0, iz1 - iz0
    # island: sand rim + grass top, then the district slab
    PK.rr_slab(g, icx, icz, iw, idp, 3.2, WATER_Y - 0.4, 0.9, C['side'], top=C['sand'], seg=6,
               cell='satin')
    PK.rr_slab(g, icx, icz, iw - 1.4, idp - 1.4, 2.6, -0.2, 0.17, C['grass_d'], top=C['grass'], seg=6, cell='matte',
               ao=False)
    PK.rr_slab(g, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + 2 * t + 0.3, z1 - z0 + 2 * t + 0.3, 0.5, -0.3, 0.29,
               C['rim'], top=C['rim'], seg=4, cell='satin')
    K.tiled(g, x0, z0, x1, z1, 0.0, 'pave', C['floor'], var=0.03, seed=1)
    # walkways: entrance spine to the warehouse pickup, front promenade (customer queues), south promenade
    gx0, gx1 = L.GATE
    walk(g, gx0 + 0.5, -9.9, gx1 - 0.5, z1 + t)
    walk(g, -10.0, -9.45, gx0 + 0.5, -5.9)
    walk(g, gx1 - 0.5, -9.45, 10.0, -5.9)
    walk(g, -12.2, 4.1, gx0 + 0.5, 7.5)
    walk(g, gx1 - 0.5, 4.1, 12.2, 7.5)
    # outer path from the gate to the island edge
    K.tiled(g, gx0, z1 + t, gx1, iz1 - 0.7, -0.015, 'bigtile', C['walk'], var=0.02, seed=9)
    # run pad medallion: a green ring that frames the code-drawn pad
    rx, rz = L.RUN['pos']
    rr = L.RUN['r'] + 0.55
    PK.ring_band(g, rx, rz, 2 * rr, 2 * rr, rr - 0.01, 0.3, 0.008, 0.004, C['ring'], seg=10, cell='satin', ao=False)
    PK.ring_band(g, rx, rz, 2 * rr - 0.6, 2 * rr - 0.6, rr - 0.31, 0.06, 0.008, 0.004, '#ffffff', seg=10,
                 cell='satin', ao=False)
    # walls (outside the bounds: inner face on the bounds edge) with every gap from district1.json:
    # the main south gate gets tall posts and the outer path, extra gaps small posts and a threshold strip
    wz_s, wz_n = z1 + t / 2, z0 - t / 2
    wx_w, wx_e = x0 - t / 2, x1 + t / 2
    gaps = L.wall_gaps()
    lines = {'north': (wz_n, wx_w, wx_e), 'south': (wz_s, wx_w, wx_e), 'west': (wx_w, wz_n, wz_s),
             'east': (wx_e, wz_n, wz_s)}
    for si, (side, (c, a0, a1)) in enumerate(lines.items()):
        horiz = side in ('north', 'south')
        cuts = []
        for (a, b) in gaps[side]:
            main = side == 'south' and (a, b) == (float(gx0), float(gx1))
            ps = 0.9 if main else 0.7
            cuts.append((a - ps, b + ps))
            for e, sgn in ((a, -1), (b, 1)):   # posts just outside the gap
                pc = e + sgn * (ps / 2 + 0.03)
                pillar(g, *((pc, c) if horiz else (c, pc)), 0.9 if main else 0.72, 1.25 if main else 1.0)
            if not main:   # threshold over the wall line + a short outer path
                out = 1.6
                if horiz:
                    zz = (c - t / 2, c + t / 2 + out) if side == 'south' else (c - t / 2 - out, c + t / 2)
                    K.tiled(g, a, zz[0], b, zz[1], -0.015, 'bigtile', C['walk'], var=0.02, seed=int(a * 7))
                else:
                    xx = (c - t / 2 - out, c + t / 2) if side == 'west' else (c - t / 2, c + t / 2 + out)
                    K.tiled(g, xx[0], a, xx[1], b, -0.015, 'bigtile', C['walk'], var=0.02, seed=int(a * 7))
        pos = a0 + 0.45
        for (ca, cb) in cuts + [(a1 - 0.45, a1 - 0.45)]:
            if ca - pos > 0.3:
                wall_run(g, *((pos, c, ca, c) if horiz else (c, pos, c, ca)), seed=si)
            pos = max(pos, cb)
    for (px, pz) in ((wx_w, wz_n), (wx_e, wz_n), (wx_w, wz_s), (wx_e, wz_s)):
        pillar(g, px, pz, 0.95, 0.95)
    # district name plates on the outer (south, camera-facing) wall face
    for sx in (-1, 1):
        g.sign(sx * 8.5, 0.06, wz_s + t / 2 + 0.03, 2.4, 0.51, 'district_name', depth=0.04, back=C['cap'])
    # surround: corner trees + bushes by the gate (outside the walls, minimal)
    for k, (tx, tz, s) in enumerate(((x0 - 3.6, z0 - 3.4, 1.35), (x1 + 3.6, z0 - 3.4, 1.35),
                                     (x0 - 3.4, z1 + 3.4, 1.15), (x1 + 3.4, z1 + 3.4, 1.15),
                                     (x0 - 3.8, (z0 + z1) / 2, 1.05), (x1 + 3.8, (z0 + z1) / 2 - 2, 1.05))):
        tree(g, tx, tz, s, seed=k * 5)
    for k, sx in enumerate((-1, 1)):
        bush(g, sx * 4.8, z1 + t + 1.2, 1.0, seed=40 + k)
        bush(g, sx * 7.6, z1 + t + 1.3, 0.8, seed=50 + k)
    o = g.finish(ao_height=0.5, ao_min=0.78)
    rep['district_ground'] = G.tris(o)
    return o


def water(rep):
    p = Part('district_water')
    p.add([(-130, 0, 110), (130, 0, 110), (130, 0, -130), (-130, 0, -130)], [(0, 1, 2, 3)], '#3fc9df',
          pos=(0, WATER_Y, 0), cell='gloss', ao=False)
    o = p.finish(ao_height=0.1, ao_min=1.0)
    rep['district_water'] = G.tris(o)
    return o


# ====================================================================== RUN gate
def run_gate():
    """Kitchen-door portal framing the run pad: two oven columns + a conveyor-belt header with burgers.
    Local: origin = pad centre on the floor, front (+z) toward the camera. The posts stand outside the pad radius and
    the header (y >= 2.6, 0.7 deep, shifted ZO south of the pad centre) hides no pad floor and, at the 50 deg game
    camera, not the player standing at the spawn 3.2 m north of the pad."""
    p = Part('run_gate')
    r = L.RUN['r']
    X = r + 0.95             # post centre
    H = 2.6                  # header bottom
    ZO = 0.35                # whole gate shifted south (toward the camera)
    for sx in (-1, 1):
        x = sx * X
        p.box(x, 0, 0, 1.0, 0.2, 1.0, '#ffffff', bevel=0.06, seg=1, cell='satin')
        p.box(x, 0.2, 0, 0.7, H - 0.2, 0.7, '#e8342a', bevel=0.09, seg=2, cell='gloss')
        for yy in (0.32, H - 0.3):
            p.box(x, yy, 0, 0.78, 0.12, 0.78, '#dfe5ec', bevel=0.03, seg=1, cell='chrome')
        p.plane_uv(x, 0.75, 0.356, 0.4, 1.2, 'chevrons', mat=1)
        p.cyl(0, 0, 0, 0.2, 0.05, '#dfe5ec', seg=14, pos=(x, 1.85, 0.33), R=rot(0, 90), cell='chrome')
        p.cyl(0, 0, 0, 0.15, 0.06, '#ffffff', seg=14, pos=(x, 1.85, 0.34), R=rot(0, 90), cell='g_amber', mat=1,
              ao=False)
    # header: conveyor module (yellow frame, dark belt, end rollers) + RUN board + marquee bulbs
    W = 2 * X + 0.8
    p.box(0, H, 0, W, 0.62, 0.7, '#ffc928', bevel=0.08, seg=2, cell='satin')
    p.box(0, H + 0.62, 0, W - 0.5, 0.05, 0.5, '#2c3038', cell='matte')
    u0, v0, u1, v1 = G.TEX.uv('belt')
    n = 6
    for i in range(n):   # belt top, one belt region per segment
        xa = -(W - 0.5) / 2 + i * (W - 0.5) / n
        xb = xa + (W - 0.5) / n
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        p.add([(xa, 0, 0.24), (xb, 0, 0.24), (xb, 0, -0.24), (xa, 0, -0.24)], [(0, 1, 2, 3)], '#ffffff',
              uv=lambda fi, ci, v, uvs=uvs: uvs[ci], pos=(0, H + 0.675, 0), ao=False)
    for sx in (-1, 1):
        p.cyl(0, 0, 0, 0.17, 0.66, '#dfe5ec', seg=12, pos=(sx * (W / 2 - 0.2), H + 0.5, -0.33), R=rot(0, 90),
              cell='chrome')
    p.sign(0, H + 0.04, 0.37, 2.0, 0.58, 'sg_run', depth=0.05, back='#ffc928')
    for i in range(11):
        x = -W / 2 + 0.3 + i * (W - 0.6) / 10
        if abs(x) < 1.15:
            continue
        p.sphere(x, H + 0.31, 0.36, 0.075, '#ffffff', seg=6, rings=3, cell='g_bulb', mat=1, ao=False)
    for sx in (-1, 1):   # two small burgers riding the belt
        G.burger(p, sx * 1.55, H + 0.68, 0.0, 0.36, seg=10)
    p.cyl(0, H + 0.68, 0, 0.34, 0.07, '#dfe5ec', seg=18, cell='chrome')   # turntable under the spin icon
    for v in p.bm.verts:   # Part stores game z as -y
        v.co.y -= ZO
    return p.finish(ao_height=0.35, ao_min=0.8), (0, H + 0.75, ZO)


def run_gate_icon():
    p = Part('run_gate_spin_icon')
    G.burger(p, 0, 0, 0, 0.62, seg=16)
    return p.finish(ao_height=0.05, ao_min=1.0)


# ====================================================================== warehouse
def crate(p, x, y, z, w, h, d, col='#d9a066'):
    p.box(x, y, z, w, h, d, col, bevel=0.02, seg=1, cell='satin')
    p.box(x, y + h - 0.004, z, w + 0.006, 0.01, 0.09, '#f0dcb0', cell='satin', ao=False)
    p.sign(x, y + h * 0.22, z + d / 2 + 0.003, min(w, h) * 0.62, min(w, h) * 0.62, 'carton', depth=0.004,
           back=col)


def warehouse():
    """Open-front storage shed. Local: origin = rect centre on the floor, front +z. Returns (part, stock origin,
    stock extras)."""
    W = L.R(L.WH['rect'])
    S = L.R(L.WH['stockArea'])
    hw, hd = W['w'] / 2, W['d'] / 2
    scx, scz = S['cx'] - W['cx'], S['cz'] - W['cz']
    p = Part('warehouse')
    blue, blue_d, grey, ora = '#2a5fae', '#1d4a8c', '#e3e9f1', '#ff8a2a'
    dock = 0.15
    PK.rr_slab(p, 0, 0, 2 * hw, 2 * hd, 0.3, 0.0, dock, '#9aa6b5', top='#c9d1dc', seg=4, cell='satin')
    K.tiled(p, -hw + 0.12, -hd + 0.12, hw - 0.12, hd - 0.12, dock + 0.002, 'tread', '#e6ebf1', var=0.03, seed=5,
            cell_m=2.0)
    u0, v0, u1, v1 = G.TEX.uv('hazard')
    for i in range(14):   # hazard edge strip along the dock front (top face)
        xa = -hw + 0.15 + i * (2 * hw - 0.3) / 14
        xb = xa + (2 * hw - 0.3) / 14
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        p.add([(xa, 0, hd - 0.05), (xb, 0, hd - 0.05), (xb, 0, hd - 0.32), (xa, 0, hd - 0.32)], [(0, 1, 2, 3)],
              '#ffffff', uv=lambda fi, ci, v, uvs=uvs: uvs[ci], pos=(0, dock + 0.004, 0), ao=False)
    # pallets under the stock grid (2 rows x 4)
    pw, pd, ph = S['w'] / 4 - 0.08, S['d'] / 2 - 0.08, 0.12
    for i in range(4):
        for j in range(2):
            x = scx - S['w'] / 2 + (i + 0.5) * S['w'] / 4
            z = scz - S['d'] / 2 + (j + 0.5) * S['d'] / 2
            for k in range(3):   # feet
                p.box(x - pw / 2 + 0.08 + k * (pw - 0.16) / 2, dock, z, 0.14, ph - 0.03, pd, '#b9824a', cell='matte')
            for k in range(5):   # top slats
                p.box(x, dock + ph - 0.03, z - pd / 2 + 0.07 + k * (pd - 0.14) / 4, pw, 0.03, 0.15, '#e2b27a',
                      cell='matte')
    stock_y = dock + ph
    # back wall with roller door, lamps, sign; side walls sloping down to the front
    bz = -hd + 0.25
    p.box(0, 0, bz, 2 * hw, 3.4, 0.5, grey, bevel=0.06, seg=1, cell='satin')
    p.box(0, 0, bz, 2 * hw - 0.04, 0.45, 0.54, blue, bevel=0.04, seg=1, cell='satin')
    p.box(0, 3.25, bz + 0.02, 2 * hw - 0.02, 0.2, 0.5, blue, bevel=0.05, seg=1, cell='satin')
    p.box(0, dock, bz + 0.26, 2.4, 2.45, 0.06, blue_d, cell='satin')
    p.plane_uv(0, dock + 0.05, bz + 0.3, 2.2, 2.3, 'roller')
    for sx in (-1, 1):
        p.box(sx * 1.32, 2.72, bz + 0.3, 0.3, 0.14, 0.18, '#3a3f48', cell='metal')
        p.box(sx * 1.32, 2.66, bz + 0.33, 0.26, 0.06, 0.14, '#ffffff', mat=1, cell='g_warm', ao=False)
    K.sign_box(p, 0, 3.5, bz - 0.05, 4.4, 0.97, 'sg_warehouse', frame_c='#ffffff', depth=0.16)
    for sx in (-1, 1):
        x = sx * (hw - 0.15)
        prof = [(-hd, 0), (-hd, 3.4), (0.9, 1.55), (1.35, 1.0), (1.35, 0)]
        V = [(x - 0.15, y, z) for z, y in prof] + [(x + 0.15, y, z) for z, y in prof]
        F = [(0, 1, 2, 3, 4)[::-1], (5, 6, 7, 8, 9)]
        for i in range(5):
            j = (i + 1) % 5
            F.append((i, j, 5 + j, 5 + i))
        PK.fix(p, p.add(V, F, grey, cell='satin'))
        p.box(x, 0, (-hd + 1.35) / 2, 0.3, 0.45, hd + 1.35, blue, bevel=0.04, seg=1, cell='satin')
    # racks on both sides of the door with plain cartons (decor, never the product stock)
    for sx in (-1, 1):
        rx, rz, rw, rd = sx * 2.35, bz + 0.62, 1.55, 0.7
        for ex in (-1, 1):
            for ez in (-1, 1):
                p.box(rx + ex * (rw / 2 - 0.04), dock, rz + ez * (rd / 2 - 0.04), 0.07, 2.35, 0.07, ora, cell='satin')
        for y in (0.55, 1.35, 2.15):
            p.box(rx, dock + y, rz, rw, 0.05, rd, '#c9ced6', cell='metal')
        rng = random.Random(3 + sx)
        for y in (0.6, 1.4):
            x = rx - rw / 2 + 0.06
            while x < rx + rw / 2 - 0.4:
                w = rng.uniform(0.38, 0.5)
                h = rng.uniform(0.34, 0.6)
                crate(p, x + w / 2, dock + y, rz + 0.02, w, h, rd - 0.18, rng.choice(['#d9a066', '#cf9656',
                                                                                      '#e2ac72']))
                x += w + 0.04
    # back awning (striped, short: stops before the stock grid)
    K.awning(p, 0, 3.15, bz + 0.25 + 0.6, 2 * hw - 0.1, 1.2, blue, '#ffffff', drop=0.35)
    # bollards at the dock corners (inside the rect)
    for sx in (-1, 1):
        x, z = sx * (hw - 0.3), hd - 0.32
        p.cyl(x, dock, z, 0.15, 0.8, '#ffc928', seg=12, cell='gloss')
        for yy in (0.3, 0.6):
            p.cyl(x, dock + yy, z, 0.152, 0.09, '#2b2b2b', seg=12, caps=False, cell='satin')
        p.sphere(x, dock + 0.8, z, 0.15, '#ffc928', seg=12, rings=4, sy=0.5, cell='gloss')
    o = p.finish(ao_height=0.5, ao_min=0.78)
    extras = {'cols': 8, 'rows': 5, 'dx': 0.6, 'dz': 0.56, 'dy': 0.36,
              'order': 'front row (+z) first, left to right, then rows back, then the next layer up'}
    return o, (scx, stock_y, scz), extras
