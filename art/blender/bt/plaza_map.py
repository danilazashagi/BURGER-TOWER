"""Burger Plaza map -> plaza.glb nodes: per zone ground / wall / gate segments / lock board / decor, water, markers.

Uses plaza_layout for every coordinate. Each node is a Part in world space unless noted (gate segments and the lock
board are authored around their own pivot, placed by the node transform).
"""
import math
import random

from . import empire_geo as G
from . import plaza_kit as PK
from . import plaza_layout as PL
from . import town_kit as K
from .empire_geo import Part, rot
from .town_props import blob

WATER_Y = -0.55
BLOCK = 2.5


class Ctx:
    def __init__(self):
        self.colliders = {'static': []}

    def col(self, x0, z0, x1, z1, tag='static'):
        self.colliders.setdefault(tag, []).append([round(min(x0, x1), 2), round(min(z0, z1), 2),
                                                   round(max(x0, x1), 2), round(max(z0, z1), 2)])


# ---------------------------------------------------------------------- pieces
def wall_block(p, cx, cz, length, along_x, C, h=PL.WALL_H, t=PL.WALL_T, shade=0):
    """One chunky toy block (rounded chamfer) + cream cap, centred at (cx, cz)."""
    w, d = (length, t) if along_x else (t, length)
    col = C['wall'] if shade % 2 == 0 else C['wall_d']
    p.box(cx, -0.4, cz, w - 0.08, h + 0.4, d, col, bevel=0.12, seg=1, cell='satin')
    cw, cd = (w + 0.02, d + 0.16) if along_x else (w + 0.16, d + 0.02)
    p.box(cx, h, cz, cw, 0.16, cd, C['cap'], bevel=0.06, seg=1, cell='satin')


def wall_run(p, ctx, ax, az, bx, bz, C, seed=0):
    L = math.dist((ax, az), (bx, bz))
    n = max(1, round(L / BLOCK))
    along_x = abs(bx - ax) > abs(bz - az)
    for i in range(n):
        t = (i + 0.5) / n
        wall_block(p, ax + (bx - ax) * t, az + (bz - az) * t, L / n, along_x, C, shade=i + seed)
    hw = PL.WALL_T / 2
    if along_x:
        ctx.col(ax, az - hw, bx, bz + hw)
    else:
        ctx.col(ax - hw, az, bx + hw, bz)


def pillar(p, ctx, x, z, C, h=1.25, glow=False):
    p.box(x, -0.4, z, 1.4, h + 0.4, 1.4, C['wall_d'], bevel=0.16, seg=2, cell='satin')
    p.box(x, h, z, 1.62, 0.2, 1.62, C['cap'], bevel=0.07, seg=1, cell='satin')
    if glow:
        p.sphere(x, h + 0.2 + 0.36, z, 0.36, '#ffffff', seg=14, rings=8, cell='g_cyan', mat=1, ao=False)
    else:
        p.sphere(x, h + 0.2 + 0.36, z, 0.36, C['ball'], seg=14, rings=8, cell='gloss')
    ctx.col(x - 0.75, z - 0.75, x + 0.75, z + 0.75)


def bars(p, half, C, along_x=True):
    """Gate bars across an opening (local, centred at the origin, base y 0)."""
    n = max(5, round(2 * half / 0.85))
    for i in range(n + 1):
        u = -half + 0.75 + i * (2 * half - 1.5) / n
        x, z = (u, 0) if along_x else (0, u)
        p.cyl(x, 0, z, 0.08, 1.2, C['wall_d'], seg=8, cell='metal')
        p.sphere(x, 1.26, z, 0.13, C['cap'], seg=8, rings=4, cell='gloss')
    for y in (0.3, 0.95):
        if along_x:
            p.box(0, y, 0, 2 * half - 1.4, 0.14, 0.16, C['wall_d'], bevel=0.04, seg=1, cell='satin')
        else:
            p.box(0, y, 0, 0.16, 0.14, 2 * half - 1.4, C['wall_d'], bevel=0.04, seg=1, cell='satin')


def lockboard(n, along_x):
    """Board on two posts + a big padlock (local: origin on the floor at the gate centre, facing +z)."""
    C = PL.ZONES[n]['col']
    p = Part(f'zone{n}_lockboard')
    W = 6.4 if along_x else 4.8
    H = W * 0.5
    for sx in (-1, 1):
        p.box(sx * (W / 2 - 0.25), 0, -0.25, 0.26, 2.3 + 0.1, 0.26, '#5d6270', bevel=0.05, seg=1, cell='satin')
        p.box(sx * (W / 2 - 0.25), 0, -0.25, 0.5, 0.18, 0.5, '#5d6270', bevel=0.05, seg=1)
    p.box(0, 2.2, -0.28, W + 0.28, H + 0.28, 0.18, C['wall_d'], bevel=0.08, seg=2, cell='satin')
    p.sign(0, 2.34, -0.17, W, H, f'board_z{n}', depth=0.04, back=C['wall_d'])
    # padlock on top
    ly = 2.2 + H + 0.28
    p.box(0, ly - 0.05, -0.25, 1.5, 1.2, 0.6, '#ffc928', bevel=0.2, seg=3, cell='gloss')
    p.torus(0, 0, 0, 0.48, 0.13, '#d5dbe4', seg=20, seg2=7, pos=(0, ly + 1.15, -0.25), R=rot(0, 90), cell='chrome')
    p.cyl(0, 0, 0, 0.17, 0.06, '#7a5a10', seg=12, pos=(0, ly + 0.55, 0.06), R=rot(0, 90))
    p.box(0, ly + 0.2, 0.06, 0.1, 0.3, 0.06, '#7a5a10')
    return p.finish(ao_height=0.5, ao_min=0.75), H


def lot_plate(p, cx, cz, w, d, C, r):
    PK.rr_slab(p, cx, cz, w, d, r, 0.0, PL.LOT_Y, C['rim'], top=C['lot'], seg=6, bevel=0.05, cell='satin')
    PK.rr_slab(p, cx, cz, w - 0.9, d - 0.9, max(0.3, r - 0.45), 0.0, PL.LOT_Y + 0.006, C['field'], seg=6,
               cell='matte', ao=False)


def garden_plate(p, cx, cz, w, d, C, r):
    PK.rr_slab(p, cx, cz, w, d, r, 0.0, PL.LOT_Y, C['rim'], top=C['lot'], seg=6, bevel=0.05, cell='satin')
    i = 0.55
    K.tiled(p, cx - w / 2 + i, cz - d / 2 + i, cx + w / 2 - i, cz + d / 2 - i, PL.LOT_Y + 0.006, 'grass', '#8fdc5e',
            var=0.05, seed=int(cx + cz))


def walkway(p, x0, z0, x1, z1, C, y=0.02, edges=()):
    """Light walkway tiles; `edges` = [(x0, z0, x1, z1)] border strips (drawn only where no other walkway is)."""
    K.tiled(p, x0, z0, x1, z1, y, 'bigtile', C['walk'], var=0.025, seed=int(x0 * 3 + z0))
    for (a0, b0, a1, b1) in edges:
        p.quad((a0 + a1) / 2, 0.034, (b0 + b1) / 2, a1 - a0, b1 - b0, C['edge'], ao=False)


def walk_edges(cx, cz):
    """Border strips of the spine / cross / promenade, cut where walkways meet."""
    e = 0.22
    s, inx, inz = PL.SPINE, PL.INNER[0], PL.INNER[1]
    c0, c1 = PL.CROSS
    p0 = PL.PROM[0]
    out = []
    for sx in (-1, 1):   # spine sides between the walkways
        x = cx + sx * (s - e / 2)
        for za, zb in ((-PL.HZ, c0), (c1, p0)):
            out.append((x - e / 2, cz + za, x + e / 2, cz + zb))
        for zz in (c0, c1, p0):   # cross / promenade long edges, outside the spine
            z = cz + zz + (e / 2 if zz in (c0, p0) else -e / 2)
            xa, xb = (cx - inx, cx - s) if sx < 0 else (cx + s, cx + inx)
            out.append((xa, z - e / 2, xb, z + e / 2))
    return out


def planter(p, ctx, x, z, r=0.62, pot='#ffffff', leaf='#5cc43e'):
    p.lathe([(0, 0), (r * 0.78, 0), (r, 0.52), (r * 1.06, 0.58), (r * 0.92, 0.6), (0, 0.6)], x, 0, z,
            pot, seg=12, cell='satin')
    blob(p, x, 0.6 + r * 0.5, z, r * 0.95, leaf, seed=int(x * 7 + z * 3), seg=9, rings=6)
    blob(p, x + r * 0.22, 0.6 + r * 1.0, z + 0.08, r * 0.55, '#7bd650', seed=int(x * 5 + 1), seg=7, rings=4)
    ctx.col(x - r, z - r, x + r, z + r)


def tree(p, ctx, x, z, s=1.0, seed=0):
    p.cyl(x, 0.16, z, 0.13 * s, 1.5 * s, '#8a5a32', seg=8, cell='matte')
    blob(p, x, 0.16 + 2.0 * s, z, 1.05 * s, '#4caf38', seed=seed, seg=10, rings=6)
    blob(p, x + 0.35 * s, 0.16 + 2.55 * s, z + 0.2 * s, 0.7 * s, '#6ccf48', seed=seed + 1, seg=8, rings=5)
    ctx.col(x - 0.4, z - 0.4, x + 0.4, z + 0.4)


def bench(p, ctx, x, z, yaw, wood='#d9954e', metal='#3a3f4a'):
    with K.frame(p, x, z, yaw, PL.LOT_Y):
        for sx in (-0.7, 0.7):
            p.box(sx, 0, 0, 0.08, 0.42, 0.5, metal, cell='metal')
        for k in range(3):
            p.box(0, 0.42, -0.16 + k * 0.16, 1.7, 0.05, 0.13, wood, bevel=0.015, seg=1, cell='satin')
        p.box(0, 0.6, -0.27, 1.7, 0.3, 0.06, wood, bevel=0.015, seg=1, cell='satin')
    ctx.col(x - 0.9, z - 0.9, x + 0.9, z + 0.9)


def fountain(p, ctx, x, z, C):
    y = PL.LOT_Y
    p.cyl(x, y, z, 2.4, 0.55, C['wall'], seg=20, cell='satin')
    p.torus(x, y + 0.55, z, 2.3, 0.16, C['cap'], seg=20, seg2=4, cell='satin')
    p.cyl(x, y + 0.4, z, 2.12, 0.05, '#5fd3f0', seg=20, cell='gloss')
    p.cyl(x, y + 0.4, z, 0.35, 1.3, C['wall_d'], seg=12, r2=0.25, cell='satin')
    p.lathe([(0, 0), (1.0, 0.2), (1.05, 0.34), (0.95, 0.36), (0, 0.24)], x, y + 1.7, z, C['cap'], seg=18,
            cell='satin')
    p.cyl(x, y + 1.93, z, 0.88, 0.04, '#7fe2f5', seg=18, cell='gloss')
    p.cyl(x, y + 1.95, z, 0.12, 0.6, '#bff4ff', seg=8, cell='gloss')
    p.sphere(x, y + 2.62, z, 0.2, '#d9faff', seg=10, rings=6, cell='gloss')
    for k in range(6):  # arcs of water
        a = TAU * k / 6 + 0.26
        pts = []
        for i in range(6):
            t = i / 5
            r = 0.95 + 0.95 * t
            pts.append((x + r * math.cos(a), y + 1.95 - 1.5 * t * t + 0.25 * t, z - r * math.sin(a)))
        for u, v in zip(pts, pts[1:]):
            K.beam(p, u, v, 0.05, '#bff4ff', seg=4, cell='gloss', ao=False)
    ctx.col(x - 2.45, z - 2.45, x + 2.45, z + 2.45)


TAU = math.pi * 2


# ---------------------------------------------------------------------- zone build
def openings(n):
    """{side: (centre along the side (world), half)} for every opening in zone n's walls."""
    Z = PL.ZONES[n]
    cx, cz = Z['c']
    out = {}
    if n == 1:
        out['S'] = (cx, PL.SPINE + 0.65)
    if Z['enter'] in 'WE':
        out[Z['enter']] = (cz + sum(PL.CROSS) / 2, PL.BRIDGE_W / 2 + 0.65)
    elif n != 2:
        out['S'] = (cx, PL.SPINE + 0.65)
    for m, src in PL.FROM.items():
        if src != n or m == 2:
            continue
        e = PL.ZONES[m]['enter']
        side = {'S': 'N', 'W': 'E', 'E': 'W'}[e]
        out[side] = (cz + sum(PL.CROSS) / 2, PL.BRIDGE_W / 2 + 0.65) if side in 'WE' else (cx, PL.SPINE + 0.65)
    return out


def build_zone(n, ctx, empty, add_obj, rep):
    Z = PL.ZONES[n]
    C = Z['col']
    cx, cz = Z['c']
    HX, HZ = PL.HX, PL.HZ
    # ------------------------------------------------------------ ground
    g = Part(f'zone{n}_ground')
    ext = {'N': 0, 'S': 1.3 if n == 2 else 0}
    PK.rr_slab(g, cx, cz + ext['S'] / 2, 2 * HX + 2.4, 2 * HZ + 2.4 + ext['S'], 1.6, WATER_Y - 0.65,
               0.6 - (0.002 if n == 2 else 0), C['side'], seg=5, cell='satin')
    K.tiled(g, cx - HX, cz - HZ, cx + HX, cz + HZ, 0.006, Z['tile'], C['floor'], var=0.035, seed=n)
    # side strip between the walls and the slab edge (outside the walls): plain floor colour band
    PK.ring_band(g, cx, cz + ext['S'] / 2, 2 * HX + 1.5, 2 * HZ + 1.5 + ext['S'], 1.0, 0.9, -0.06, 0.06,
                 C['floor'], seg=5, cell='matte', ao=False)
    inx, inz = PL.INNER
    walkway(g, cx - PL.SPINE, cz - HZ, cx + PL.SPINE, cz + HZ, C)
    walkway(g, cx - inx, cz + PL.CROSS[0], cx - PL.SPINE, cz + PL.CROSS[1], C)
    walkway(g, cx + PL.SPINE, cz + PL.CROSS[0], cx + inx, cz + PL.CROSS[1], C)
    walkway(g, cx - inx, cz + PL.PROM[0], cx - PL.SPINE, cz + inz, C)
    walkway(g, cx + PL.SPINE, cz + PL.PROM[0], cx + inx, cz + inz, C, edges=walk_edges(cx, cz))
    for slot, (lx, lz) in PL.SLOTS_BIG.items():
        (lot_plate if Z['big'][slot] else garden_plate)(g, cx + lx, cz + lz, PL.BIG, PL.BIG, C, 1.1)
    for slot, (lx, lz) in PL.SLOTS_MINI.items():
        (lot_plate if Z['mini'][slot] else garden_plate)(g, cx + lx, cz + lz, PL.MINI, PL.MINI, C, 0.8)
    if n in PL.FROM and n != 2:   # bridge deck (belongs to the zone it leads to)
        b = PL.bridges()[n]
        bw = (b['x1'] - b['x0'], b['z1'] - b['z0'])
        bc = ((b['x0'] + b['x1']) / 2, (b['z0'] + b['z1']) / 2)
        PK.rr_slab(g, bc[0], bc[1], bw[0] + (1.4 if bw[0] < bw[1] else 2.0), bw[1] + (2.0 if bw[0] < bw[1] else 1.4),
                   0.3, -0.75, 0.75, '#d9b88a', seg=3, cell='satin')
        K.tiled(g, b['x0'], b['z0'], b['x1'], b['z1'], 0.008, 'planks', '#f0cf9e', var=0.05,
                seed=n, rot90=bw[0] > bw[1])
    if n == 1:
        P = PL.PIER
        pw, pd = P['x1'] - P['x0'], P['z1'] - P['z0']
        PK.rr_slab(g, 0, (P['z0'] + P['z1']) / 2 + 0.2, pw + 1.2, pd + 0.8, 1.0, WATER_Y - 0.45, 0.45, C['side'],
                   seg=5, cell='satin')
        K.tiled(g, P['x0'] - 0.6, P['z0'], P['x1'] + 0.6, P['z1'] + 0.55, 0.0, 'bigtile', C['walk'],
                var=0.025, seed=3)
        px, pz = PL.PLAY_STOP
        PK.rr_slab(g, px, pz, 4.4, 3.2, 0.7, 0.0, 0.07, '#1f9a45', top='#34c25a', seg=6, bevel=0.025, cell='gloss')
        PK.ring_band(g, px, pz, 3.9, 2.7, 0.5, 0.1, 0.07, 0.012, '#ffffff', seg=6, cell='gloss', ao=False)
        g.add([(-0.35, 0, -0.45), (-0.35, 0, 0.45), (0.45, 0, 0.0)], [(0, 1, 2)], '#ffffff',
              pos=(px - 1.15, 0.085, pz), cell='satin', ao=False)
        u0, v0, u1, v1 = G.TEX.uv('play')
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        g.add([(-0.95, 0, 0.42), (0.95, 0, 0.42), (0.95, 0, -0.42), (-0.95, 0, -0.42)], [(0, 1, 2, 3)], '#ffffff',
              uv=lambda fi, ci, v: uvs[ci], pos=(px + 0.45, 0.083, pz), ao=False)
    go = g.finish(ao_height=0.6, ao_min=0.8)
    add_obj(go)
    rep[go.name] = G.tris(go)

    # ------------------------------------------------------------ walls (static)
    w = Part(f'zone{n}_wall')
    op = openings(n)
    sides = {'S': ((cx - HX, cz + HZ), (cx + HX, cz + HZ)), 'N': ((cx - HX, cz - HZ), (cx + HX, cz - HZ)),
             'W': ((cx - HX, cz - HZ), (cx - HX, cz + HZ)), 'E': ((cx + HX, cz - HZ), (cx + HX, cz + HZ))}
    gl = n == 5
    for side, (a, b) in sides.items():
        if n == 1 and side == 'N':
            continue          # shared with zone 2: its gate segments
        if n == 2 and side == 'S':
            continue
        if side in op:
            c, h = op[side]
            if side in 'SN':
                wall_run(w, ctx, a[0] + 0.7, a[1], c - h - 0.7, a[1], C, seed=1)
                wall_run(w, ctx, c + h + 0.7, a[1], b[0] - 0.7, a[1], C)
                pillar(w, ctx, c - h, a[1], C, 1.6, glow=gl)
                pillar(w, ctx, c + h, a[1], C, 1.6, glow=gl)
            else:
                wall_run(w, ctx, a[0], a[1] + 0.7, a[0], c - h - 0.7, C, seed=1)
                wall_run(w, ctx, a[0], c + h + 0.7, a[0], b[1] - 0.7, C)
                pillar(w, ctx, a[0], c - h, C, 1.6, glow=gl)
                pillar(w, ctx, a[0], c + h, C, 1.6, glow=gl)
        else:
            if side in 'SN':
                wall_run(w, ctx, a[0] + 0.7, a[1], b[0] - 0.7, a[1], C, seed=2)
            else:
                wall_run(w, ctx, a[0], a[1] + 0.7, a[0], b[1] - 0.7, C, seed=2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            if n == 2 and sz > 0:
                continue      # zone 1 owns those corners
            pillar(w, ctx, cx + sx * HX, cz + sz * HZ, C, glow=gl)
    if n == 2:   # zone-2 gate posts on the shared wall stay after it sinks
        for sx in (-1, 1):
            pillar(w, ctx, cx + sx * (PL.SPINE + 0.65), cz + HZ, C, 1.6)
    if n in PL.FROM and n != 2:  # bridge railings
        b = PL.bridges()[n]
        along_x = (b['x1'] - b['x0']) > (b['z1'] - b['z0'])
        for s in (0, 1):
            if along_x:
                z = b['z0'] - 0.25 if s == 0 else b['z1'] + 0.25
                pts = [(b['x0'] + 0.8 + i * (b['x1'] - b['x0'] - 1.6) / 3, z) for i in range(4)]
                ctx.col(b['x0'], z - 0.2, b['x1'], z + 0.2)
            else:
                x = b['x0'] - 0.25 if s == 0 else b['x1'] + 0.25
                pts = [(x, b['z0'] + 0.8 + i * (b['z1'] - b['z0'] - 1.6) / 3) for i in range(4)]
                ctx.col(x - 0.2, b['z0'], x + 0.2, b['z1'])
            for (x, z) in pts:
                w.box(x, 0, z, 0.32, 1.0, 0.32, C['wall_d'], bevel=0.06, seg=1, cell='satin')
                w.sphere(x, 1.12, z, 0.18, C['cap'], seg=8, rings=5, cell='gloss')
            for u, v in zip(pts, pts[1:]):
                K.bar(w, (u[0], 0.85, u[1]), (v[0], 0.85, v[1]), 0.12, 0.12, C['cap'], cell='satin')
    if n == 1:  # pier bollards + rails
        P = PL.PIER
        for sx in (-1, 1):
            x = sx * (P['x1'] + 0.35)
            pts = [(x, P['z0'] + 1.0 + i * (P['z1'] - P['z0'] - 1.4) / 3) for i in range(4)]
            for (px, pz) in pts:
                w.box(px, 0, pz, 0.34, 0.95, 0.34, C['wall_d'], bevel=0.06, seg=1, cell='satin')
                w.sphere(px, 1.07, pz, 0.18, C['ball'], seg=8, rings=5, cell='gloss')
            for u, v in zip(pts, pts[1:]):
                K.bar(w, (u[0], 0.8, u[1]), (v[0], 0.8, v[1]), 0.12, 0.12, C['cap'], cell='satin')
            ctx.col(x - 0.25, P['z0'], x + 0.25, P['z1'])
        ctx.col(P['x0'], P['z1'] + 0.2, P['x1'], P['z1'] + 0.8)
    wo = w.finish(ao_height=0.45, ao_min=0.78)
    add_obj(wo)
    rep[wo.name] = G.tris(wo)

    # ------------------------------------------------------------ gate segments + lock board
    if n in PL.FROM:
        gx, gz, axis, half = PL.gate_of(n)
        segs = []
        if n == 2:
            k = 0
            for (a0, a1) in ((cx - HX + 0.7, cx - half - 0.7), (cx + half + 0.7, cx + HX - 0.7)):
                m = max(1, round((a1 - a0) / BLOCK))
                for i in range(m):
                    x = a0 + (a1 - a0) * (i + 0.5) / m
                    s = Part(f'zone{n}_gate_seg_{k}')
                    wall_block(s, 0, 0, (a1 - a0) / m, True, C, shade=i)
                    segs.append((s, (x, gz)))
                    ctx.col(x - (a1 - a0) / m / 2, gz - 0.65, x + (a1 - a0) / m / 2, gz + 0.65, f'gate{n}')
                    k += 1
                if a0 < cx:
                    s = Part(f'zone{n}_gate_seg_{k}')
                    bars(s, half, C, True)
                    segs.append((s, (gx, gz)))
                    ctx.col(gx - half, gz - 0.3, gx + half, gz + 0.3, f'gate{n}')
                    k += 1
        else:
            s = Part(f'zone{n}_gate_seg_0')
            bars(s, half, C, axis == 'x')
            segs.append((s, (gx, gz)))
            if axis == 'x':
                ctx.col(gx - half, gz - 0.3, gx + half, gz + 0.3, f'gate{n}')
            else:
                ctx.col(gx - 0.3, gz - half, gx + 0.3, gz + half, f'gate{n}')
        rep[f'zone{n}_gate_segs'] = 0
        for s, (x, z) in segs:
            o = s.finish(ao_height=0.4, ao_min=0.8)
            o.location = (x, -z, 0)
            add_obj(o)
            rep[f'zone{n}_gate_segs'] += G.tris(o)
        lb, H = lockboard(n, axis == 'x')
        bz = gz + (0.55 if axis == 'x' else 0.0)
        bx = gx if axis == 'x' else gx + (2.75 if PL.ZONES[n]['enter'] == 'W' else -2.75)
        lb.location = (bx, -bz, 0)
        lb['gate'] = n
        add_obj(lb)
        rep[lb.name] = G.tris(lb)
        empty(f'zone{n}_gate', loc=(gx, 0, gz), extras={'axis': axis, 'half': half, 'tagY': round(2.2 + H / 2, 2)})

    # ------------------------------------------------------------ decor
    d = Part(f'zone{n}_decor')
    few_planters = sum(1 for v in list(Z['big'].values()) if v is None) >= 2
    pl = [(-23.0, 18.7), (23.0, 18.7), (-23.0, -19.0), (23.0, -19.0)]
    if not few_planters:
        pl += [(-4.3, -7.8), (4.3, -7.8), (-4.3, 12.0), (4.3, 12.0)]
    for (lx, lz) in pl:
        planter(d, ctx, cx + lx, cz + lz)
    for (gn, kind, slot, x, z) in PL.gardens():
        if gn != n:
            continue
        if kind == 'big':
            fountain(d, ctx, x, z, C)
            tree(d, ctx, x - 4.2, z - 4.0, 1.0, seed=int(x + z))
            tree(d, ctx, x + 4.2, z - 4.0, 0.9, seed=int(x - z))
            bench(d, ctx, x - 3.9, z + 3.6, 0)
            bench(d, ctx, x + 3.9, z + 3.6, 0)
        else:
            tree(d, ctx, x + 0.4, z - 0.7, 0.85, seed=int(x * 3 + z))
            bench(d, ctx, x - 0.2, z + 1.3, 0)
    do = d.finish(ao_height=0.5, ao_min=0.75)
    add_obj(do)
    rep[do.name] = G.tris(do)


def water(add_obj):
    p = Part('water')
    p.add([(-220, 0, 140), (220, 0, 140), (220, 0, -280), (-220, 0, -280)], [(0, 1, 2, 3)], '#3fc9df',
          pos=(0, WATER_Y, 0), cell='gloss', ao=False)
    o = p.finish(ao_height=0.1, ao_min=1.0)
    add_obj(o)
    return o


def markers(empty, ctx):
    root_x = {}
    empty('spawn', loc=(PL.SPAWN[0], 0, PL.SPAWN[1]), yaw=180)
    empty('play_stop', loc=(PL.PLAY_STOP[0], 0, PL.PLAY_STOP[1]), extras={'r': 1.6})
    for bid, L in PL.lots().items():
        empty(f'lot_{bid}', loc=(L['x'], PL.LOT_Y, L['z']), extras={'w': L['w'], 'd': L['d'], 'kind': L['kind'],
                                                                     'zone': L['zone']})
        for k in range(3):
            qx, qz = PL.queue_of(L['kind'], k)
            empty(f'queue_{bid}_{k}', loc=(L['x'] + qx, PL.LOT_Y, L['z'] + qz), yaw=180)
    for bid, P in PL.pads().items():
        empty(f'pad_{bid}', loc=(P['x'], 0.03, P['z']), extras={'w': P['w'], 'd': P['d']})
    for n in PL.ZONES:
        empty(f'zone{n}_bounds', extras=PL.zone_bounds(n))
        empty(f'zone{n}_camera', extras=PL.zone_camera(n))
    for n, b in PL.bridges().items():
        empty(f'bridge_{n}', extras=dict(b, zone=n))
    empty('pier', extras=PL.PIER)
    return root_x


# ---------------------------------------------------------------------- props
def pad_prop(name, w, d):
    """Buy pad: white plate + groove track + lips (lit) and corner brackets (glow). Tint both at runtime.
    Fill track loop for the runtime: rounded rect (w - 0.3) x (d - 0.3), r 0.27, y 0.1."""
    p = Part(name)
    r = 0.42
    PK.rr_slab(p, 0, 0, w, d, r, 0.0, 0.06, '#e8e3da', top='#fbf9f5', seg=8, bevel=0.02, cell='satin')
    PK.ring_band(p, 0, 0, w - 0.12, d - 0.12, r - 0.06, 0.07, 0.06, 0.035, '#ffffff', seg=8, cell='gloss')
    PK.ring_band(p, 0, 0, w - 0.3 + 0.18, d - 0.3 + 0.18, r - 0.15 + 0.09, 0.18, 0.06, 0.008, '#d9d4cb', seg=8,
                 cell='matte', ao=False)
    hw, hd = w / 2 + 0.2, d / 2 + 0.2
    arm, t = min(0.8, w * 0.22), 0.18
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = sx * hw, sz * hd
            p.box(x - sx * (arm / 2 - t / 2), 0, z, arm, 0.09, t, '#ffffff', bevel=0.04, seg=1, cell='g_white',
                  mat=1, ao=False)
            p.box(x, 0, z - sz * (arm / 2 - t / 2), t, 0.09, arm - t, '#ffffff', bevel=0.04, seg=1,
                  cell='g_white', mat=1, ao=False)
    o = p.finish(ao_height=0.05, ao_min=1.0)
    o['w'], o['d'], o['track'] = w, d, [round(w - 0.3, 3), round(d - 0.3, 3), 0.27, 0.1]
    return o


def coin_prop():
    p = Part('prop_coin')
    PK.coin(p, 0, 0, 0, 0.175)
    o = p.finish(ao_height=0.01, ao_min=1.0)
    o['r'] = 0.175
    return o


def planter_prop():
    p = Part('prop_planter')
    planter(p, Ctx(), 0, 0)
    o = p.finish(ao_height=0.5, ao_min=0.75)
    o['r'] = 0.62
    return o
