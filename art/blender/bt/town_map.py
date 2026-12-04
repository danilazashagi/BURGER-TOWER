"""Burger Town districts (d1..d5) + outer scenery (d0) and gameplay markers.

Layout (world, metres; +z south toward the camera): see docs/ART_DIRECTION.md "Town models".
Each chunk = d<n>_ground (+ d<n>_water) + d<n>_static / d<n>_static_lite (same builder run with LITE on) +
d<n>_fence (n >= 2) + d<n>_props (instance placements in extras).
"""
import math
import random

from . import town_kit as K
from .town_kit import (BRASS, CHERRY, CHROME, CYAN, DARK, GOLD, GRASS, GRASS_D, INK, LEAF, NAVY, ORA, RED, STEEL,
                       TEAL, WHITE, WOOD, YEL, Part, Style, beam, frame, rot, shade, tiled, tiled_wall)

TOP = 0.12           # block / sidewalk top
WATER_Y = -0.75
MAIN_Z = 20.0        # Main Street centre line
AVE_X = 20.0         # avenues at x = +-20
ROAD_HW = 3.5        # half road width
SIDE_W = 2.5         # sidewalk width
CANAL = (-26.0, -20.0)

PLOTS = {  # id: (cx, cz, w, d, pad (x, z), district)
    'stand': (-9.0, -5.0, 8.0, 8.0, (-9.0, 2.6), 1),
    'truck': (9.0, -5.0, 10.0, 8.0, (9.0, 2.6), 1),
    'fastFood': (32.0, -5.0, 12.0, 12.0, (32.0, 4.6), 2),
    'driveThru': (49.0, -4.0, 14.0, 16.0, (46.5, 7.6), 2),
    'premiumHouse': (0.0, -41.0, 14.0, 14.0, (0.0, -30.6), 3),
    'factory': (-38.0, -4.0, 20.0, 18.0, (-38.0, 8.6), 4),
    'franchise': (40.0, -41.0, 16.0, 16.0, (40.0, -29.6), 5),
}
DISTRICTS = {1: (-20, -20, 20, 20), 2: (20, -20, 60, 20), 3: (-20, -60, 20, -20), 4: (-60, -20, -20, 20),
             5: (20, -60, 60, -20)}
OPENS = {1: 5, 2: 21, 3: 41, 4: 61, 5: 81}

PAL = {
    1: dict(side='#efe4cf', curb='#f6f1e8', plaza='#f3d8b0', lamp='prop_lamp', bench='prop_bench', tree='prop_tree_round'),
    2: dict(side='#ffffff', curb='#f6f1e8', plaza='#d9f2ef', lamp='prop_lamp_diner', bench='prop_bench',
            tree='prop_tree_palm'),
    3: dict(side='#dcc9a8', curb='#efe6d6', plaza='#cdb48e', lamp='prop_lamp_brass', bench='prop_bench_dark',
            tree='prop_tree_plane'),
    4: dict(side='#b7bcc2', curb='#d9dde2', plaza='#9aa0a8', lamp='prop_lamp_dock', bench='prop_bench_dark',
            tree='prop_tree_round'),
    5: dict(side='#eef2f7', curb='#ffffff', plaza='#dfe6f0', lamp='prop_lamp_future', bench='prop_bench',
            tree='prop_tree_round'),
    0: dict(side='#e7dccb', curb='#f6f1e8', plaza='#e7dccb', lamp='prop_lamp', bench='prop_bench', tree='prop_tree_round'),
}


class Chunk:
    def __init__(self, n):
        self.n = n
        self.ground = Part(f'd{n}_ground')
        self.water = None
        self.fence = None
        self.arch = None       # d1 welcome arch (own node, fadable)
        self.arch_cols = []
        self.inst = {}
        self.colliders = []
        self.segs = []         # (pivot (x, z), yaw, kind)
        self.sign = None
        self.record = True     # False on the lite pass

    def w(self):
        if self.water is None:
            self.water = Part(f'd{self.n}_water')
        return self.water

    def f(self):
        if self.fence is None:
            self.fence = Part(f'd{self.n}_fence')
        return self.fence

    def put(self, name, x, z, yaw=0.0, s=1.0, y=TOP):
        if self.record:
            self.inst.setdefault(name, []).extend([round(x, 3), round(y, 3), round(z, 3), round(yaw, 1), round(s, 3)])

    def col(self, x0, z0, x1, z1):
        if self.record:
            self.colliders.append([round(min(x0, x1), 2), round(min(z0, z1), 2), round(max(x0, x1), 2),
                                   round(max(z0, z1), 2)])


# ====================================================================== ground primitives
def grass(c, x0, z0, x1, z1, color=GRASS, cell=None, y=-0.02):
    tiled(c.ground, x0, z0, x1, z1, y, 'grass', color, var=0.08, seed=int(x0 + z0), cell_m=cell)


def asphalt(c, x0, z0, x1, z1):
    tiled(c.ground, x0, z0, x1, z1, 0.0, 'asphalt', '#62677a', var=0.04, seed=int(x0 * 3 + z0))


def slab(c, x0, z0, x1, z1, tile, color, curb=None, curb_w=0.3, sides='nsew', y=TOP, var=0.05):
    """Raised block surface with bevelled curbs on the given sides (n = -z edge, s = +z, w = -x, e = +x)."""
    g = c.ground
    tiled(g, x0, z0, x1, z1, y, tile, color, var=var, seed=int(x0 * 7 + z1))
    cc = curb or '#ece7dd'
    bev = 0.03
    if 's' in sides:
        g.box((x0 + x1) / 2, -0.05, z1 - curb_w / 2, x1 - x0, y + 0.055, curb_w, cc, bevel=bev, seg=1)
    if 'n' in sides:
        g.box((x0 + x1) / 2, -0.05, z0 + curb_w / 2, x1 - x0, y + 0.055, curb_w, cc, bevel=bev, seg=1)
    if 'w' in sides:
        g.box(x0 + curb_w / 2, -0.05, (z0 + z1) / 2, curb_w, y + 0.055, z1 - z0, cc, bevel=bev, seg=1)
    if 'e' in sides:
        g.box(x1 - curb_w / 2, -0.05, (z0 + z1) / 2, curb_w, y + 0.055, z1 - z0, cc, bevel=bev, seg=1)


def dashes(c, a, b, color='#ffffff', w=0.15, dash=2.0, gap=2.0, y=0.006, skip=()):
    """Dashed line from a (x, z) to b along an axis; skip = [(lo, hi)] intervals along the axis."""
    (ax, az), (bx, bz) = a, b
    L = math.hypot(bx - ax, bz - az)
    ux, uz = (bx - ax) / L, (bz - az) / L
    t = 0.0
    while t < L - 0.1:
        t1 = min(L, t + dash)
        ca = (ax + ux * t, az + uz * t)
        cb = (ax + ux * t1, az + uz * t1)
        mid = ax + ux * (t + t1) / 2 if abs(ux) > 0.5 else az + uz * (t + t1) / 2
        if not any(lo <= mid <= hi for lo, hi in skip):
            c.ground.ribbon([ca, cb], w, y, color, ao=False)
        t += dash + gap


def zebra(c, x, z, axis, length=7.0, width=3.0, n=None):
    """Crosswalk centred at (x, z). axis = direction the walkers cross ('z' = across a road running along x)."""
    n = n or int(length / 0.9)
    for k in range(n):
        t = -length / 2 + (k + 0.5) * length / n
        if axis == 'z':
            c.ground.quad(x, 0.007, z + t, width, 0.5, '#ffffff', ao=False)
        else:
            c.ground.quad(x + t, 0.007, z, 0.5, width, '#ffffff', ao=False)


def quay_wall(p, x0, x1, z, facing, color='#cdb894', top=TOP, cap='#efe6d6'):
    """Canal wall along x at z, facing +z (facing=1) or -z (facing=-1), from the water up to the block top."""
    with frame(p, (x0 + x1) / 2, z, 0 if facing > 0 else 180):
        tiled_wall(p, -(x1 - x0) / 2, (x1 - x0) / 2, WATER_Y - 0.4, top, 0.0, 'brick', color, T=2.0)
        p.box(0, top - 0.02, -0.15, x1 - x0, 0.16, 0.55, cap, bevel=0.03 if not K.LITE else 0, seg=1)


def railing(p, a, b, color='#2f4f43', h=1.0, step=2.0, top_c=None):
    (ax, az), (bx, bz) = a, b
    L = math.hypot(bx - ax, bz - az)
    n = max(1, round(L / step))
    if K.LITE:
        K.bar(p, (ax, TOP + h - 0.04, az), (bx, TOP + h - 0.04, bz), 0.08, 0.08, top_c or color)
        return
    for i in range(n + 1):
        t = i / n
        x, z = ax + (bx - ax) * t, az + (bz - az) * t
        p.cyl(x, TOP, z, 0.05, h, color, seg=6, cell='satin')
        p.sphere(x, TOP + h + 0.02, z, 0.07, color, seg=6, rings=3)
    K.bar(p, (ax, TOP + h - 0.04, az), (bx, TOP + h - 0.04, bz), 0.08, 0.08, top_c or color, cell='satin')
    K.bar(p, (ax, TOP + h * 0.45, az), (bx, TOP + h * 0.45, bz), 0.04, 0.04, color, cell='satin')


# ====================================================================== barriers (fence chunk)
def barrier_line(c, a, b, outward, every=4):
    """Construction barriers along a->b; outward = unit (x, z) pointing away from the town (fold direction)."""
    (ax, az), (bx, bz) = a, b
    L = math.hypot(bx - ax, bz - az)
    n = max(1, int(L / 2.0))
    ux, uz = (bx - ax) / L, (bz - az) / L
    yaw = math.degrees(math.atan2(-uz, ux))  # local +x along the segment
    # local +z must point outward (away from the town): a positive fold about local +x tips the top outward
    lz = (math.sin(math.radians(yaw)), math.cos(math.radians(yaw)))
    if lz[0] * outward[0] + lz[1] * outward[1] < 0:
        yaw += 180
    off = (L - n * 2.0) / 2
    for i in range(n):
        t = off + (i + 0.5) * 2.0
        x, z = ax + ux * t, az + uz * t
        kind = 'prop_barrier_banner' if i % every == every // 2 else 'prop_barrier'
        c.segs.append(((round(x, 3), round(z, 3)), round(yaw % 360, 2), kind))


def district_board(c, x, z, key, yaw=0.0):
    p = c.f()
    with frame(p, x, z, yaw, TOP):
        for s in (-1, 1):
            p.box(s * 3.1, 0, 0, 0.32, 3.9, 0.32, '#30343a', bevel=0.04, seg=1)
            p.box(s * 3.1, 0, 0, 0.7, 0.12, 0.7, '#5b6c80', bevel=0.03, seg=1)
        p.box(0, 1.55, 0, 6.9, 2.6, 0.24, WHITE, bevel=0.08, seg=2, cell='gloss')
        p.sign(0, 1.7, 0.13, 6.5, 2.24, f'board_{key}', depth=0.03, back=WHITE)
        for s in (-1, 1):
            p.sphere(s * 3.1, 4.0, 0, 0.16, '#ffffff', seg=8, rings=4, cell='g_orange', mat=1, ao=False)
        for s in (-1, 1):  # cones at the feet
            K_cone(p, s * 4.2, 0.6)
    c.sign = ((x, z), yaw)


def K_cone(p, x, z):
    p.box(x, 0, z, 0.5, 0.05, 0.5, '#30343a', bevel=0.02, seg=1)
    p.lathe([(0.2, 0.05), (0.04, 0.75), (0, 0.76)], x, 0, z, ORA, seg=10, cell='satin')
    p.lathe([(0.152, 0.3), (0.107, 0.46)], x, 0, z, '#ffffff', seg=10, caps=False)


def build_fence_geometry(c, props):
    """Merge the barrier segments into the fence part (copies of the barrier prop meshes)."""
    p = c.f()
    for (x, z), yaw, kind in c.segs:
        src = props[kind]
        _copy_mesh(p, src, x, TOP, z, yaw)


def _copy_mesh(p, obj, x, y, z, yaw):
    """Append obj's mesh (with colours and uvs) to part p at a transform (game space)."""
    import bmesh
    from mathutils import Matrix
    me = obj.data
    bm = p.bm
    M = Matrix.Translation((x, -z, y)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
    tmp = bmesh.new()
    tmp.from_mesh(me)
    bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
    lc = tmp.loops.layers.float_color.get('Color') or tmp.loops.layers.color.get('Color')
    luv = tmp.loops.layers.uv.get('UVMap')
    vmap = {}
    for v in tmp.verts:
        vmap[v] = bm.verts.new(v.co)
    for f in tmp.faces:
        try:
            nf = bm.faces.new([vmap[v] for v in f.verts])
        except ValueError:
            continue
        nf.material_index = f.material_index
        nf[p.noao] = 1
        for la, lb in zip(f.loops, nf.loops):
            if lc is not None:
                lb[p.lc] = la[lc]
            if luv is not None:
                lb[p.luv].uv = la[luv].uv
    tmp.free()


# ====================================================================== shared street layout
def streets_for(c, x0, z0, x1, z1):
    """Roads, lane marks and crosswalks inside a chunk rect (chunk-owned halves of the shared roads)."""
    roads = []
    # Main Street z 16.5..23.5 for |x| <= 95
    roads.append((-95, MAIN_Z - ROAD_HW, 95, MAIN_Z + ROAD_HW))
    for ax in (-AVE_X, AVE_X):
        roads.append((ax - ROAD_HW, -95, ax + ROAD_HW, 95))
    for i, (rx0, rz0, rx1, rz1) in enumerate(roads):
        ix0, iz0, ix1, iz1 = max(x0, rx0), max(z0, rz0), min(x1, rx1), min(z1, rz1)
        if ix1 - ix0 > 0.01 and iz1 - iz0 > 0.01:
            # avenues skip the canal span (bridges are separate) and the Main Street crossing (Main Street owns it,
            # so no coplanar double asphalt)
            holes = [] if i == 0 else [(CANAL[0], CANAL[1]), (MAIN_Z - ROAD_HW, MAIN_Z + ROAD_HW)]
            for (a, b) in _split(iz0, iz1, holes):
                if b - a > 0.01:
                    asphalt(c, ix0, a, ix1, b)
    inter = [(-AVE_X, MAIN_Z), (AVE_X, MAIN_Z)]
    # Main Street centre line (yellow double dashed) and edge lines
    if z0 < MAIN_Z <= z1:
        skip = [(ax - ROAD_HW - 3.5, ax + ROAD_HW + 3.5) for ax, _ in inter] + [(-3.0, 3.0)]
        for dz in (-0.12, 0.12):
            dashes(c, (max(x0, -95), MAIN_Z + dz), (min(x1, 95), MAIN_Z + dz), YEL, w=0.1, dash=3.0, gap=2.0,
                   skip=skip)
    for edge in (MAIN_Z - ROAD_HW + 0.35, MAIN_Z + ROAD_HW - 0.35):
        if z0 <= edge <= z1:
            segs = _split(max(x0, -95), min(x1, 95), [(ax - ROAD_HW, ax + ROAD_HW) for ax, _ in inter])
            for a, b in segs:
                c.ground.ribbon([(a, edge), (b, edge)], 0.12, 0.005, '#f4f4f4', ao=False)
    for ax in (-AVE_X, AVE_X):
        if x0 < ax <= x1:
            skip = [(MAIN_Z - ROAD_HW - 3.5, MAIN_Z + ROAD_HW + 3.5), (CANAL[0] - 0.5, CANAL[1] + 3.5)]
            dashes(c, (ax, max(z0, -95)), (ax, min(z1, 95)), '#ffffff', w=0.15, dash=2.0, gap=2.5, skip=skip)
    for (cx, cz, axis, L, W) in CROSSWALKS:
        if x0 < cx <= x1 and z0 < cz <= z1:
            zebra(c, cx, cz, axis, L, W)
    # stop lines at the Main Street intersections
    for ax, az in inter:
        for (sx, sz, w, d) in ((ax - ROAD_HW - 4.3, az + 1.75, 0.3, 3.3), (ax + ROAD_HW + 4.3, az - 1.75, 0.3, 3.3),
                               (ax + 1.75, az - ROAD_HW - 4.3, 3.3, 0.3), (ax - 1.75, az + ROAD_HW + 4.3, 3.3, 0.3)):
            if x0 < sx <= x1 and z0 < sz <= z1:
                c.ground.quad(sx, 0.006, sz, w, d, '#ffffff', ao=False)


def _split(a, b, holes):
    out = [(a, b)]
    for lo, hi in holes:
        nxt = []
        for s, e in out:
            if hi <= s or lo >= e:
                nxt.append((s, e))
            else:
                if lo > s:
                    nxt.append((s, lo))
                if hi < e:
                    nxt.append((hi, e))
        out = nxt
    return out


# (x, z, axis, length across the road, width)
CROSSWALKS = [(0.0, MAIN_Z, 'z', 7.0, 3.2), (-AVE_X - 6.5, MAIN_Z, 'z', 7.0, 3.0), (AVE_X + 6.5, MAIN_Z, 'z', 7.0, 3.0),
              (-AVE_X + 6.5, MAIN_Z, 'z', 7.0, 3.0), (AVE_X - 6.5, MAIN_Z, 'z', 7.0, 3.0),
              (-AVE_X, MAIN_Z - ROAD_HW - 3.0, 'x', 7.0, 3.0), (AVE_X, MAIN_Z - ROAD_HW - 3.0, 'x', 7.0, 3.0),
              (-AVE_X, CANAL[1] + 2.4, 'x', 7.0, 2.6), (AVE_X, CANAL[1] + 2.4, 'x', 7.0, 2.6)]


def canal(c, p, x0, x1):
    z0, z1 = CANAL
    if c.record:
        tiled(c.w(), x0, z0, x1, z1, WATER_Y, 'water', '#ffffff', var=0.0)
    quay_wall(p, x0, x1, z0, 1)
    quay_wall(p, x0, x1, z1, -1)
    c.col(x0, z0 + 0.2, x1, z1 - 0.2)


def footbridge(p):
    """Arched timber footbridge at x = 0 from the Old Town quay (z -20) to Riverside (z -26)."""
    z0, z1 = CANAL[0] - 0.6, CANAL[1] + 0.6
    n = 10 if not K.LITE else 4
    W = 3.2
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        za, zb = z0 + (z1 - z0) * t0, z0 + (z1 - z0) * t1
        ya, yb = TOP + 0.9 * math.sin(math.pi * t0), TOP + 0.9 * math.sin(math.pi * t1)
        _deck(p, za, zb, ya, yb, W)
        for s in (-1, 1):
            if not K.LITE:
                p.cyl(s * (W / 2 - 0.08), ya - 0.05, za, 0.06, 1.05, WHITE, seg=6, cell='gloss')
            K.bar(p, (s * (W / 2 - 0.08), ya + 1.0, za), (s * (W / 2 - 0.08), yb + 1.0, zb), 0.1, 0.08, WHITE,
                  cell='gloss')
    for s in (-1, 1):  # arch stringers under the deck
        K.bar(p, (s * (W / 2 - 0.15), WATER_Y + 0.2, z0), (s * (W / 2 - 0.15), TOP + 0.6, (z0 + z1) / 2), 0.2, 0.3,
              '#8a5a35')
        K.bar(p, (s * (W / 2 - 0.15), TOP + 0.6, (z0 + z1) / 2), (s * (W / 2 - 0.15), WATER_Y + 0.2, z1), 0.2, 0.3,
              '#8a5a35')


def _deck(p, za, zb, ya, yb, W):
    K.bar(p, (0, ya - 0.06, za), (0, yb - 0.06, zb), W, 0.12, '#c98b4a', cell='matte')


# ====================================================================== district dressings
def ped_rows(c, pts, name, yaw):
    for x, z in pts:
        c.put(name, x, z, yaw)


def old_town(c, p, first):
    """D1: cream brick, red awnings, fountain plaza, cone street lamps."""
    pal = PAL[1]
    if first:
        streets_for(c, -20, -20, 20, 20)
        # block: sidewalks (pave) ring + plaza (cobble) + lane by the townhouses
        slab(c, -16.5, -20, 16.5, 16.5, 'pave', pal['side'], sides='swe')
        tiled(c.ground, -13.8, -11.4, 13.8, 13.6, TOP + 0.004, 'cobble', '#f2dcc0', var=0.05, seed=11)
        for (x0, z0, x1, z1) in ((-13.8, 13.6, 13.8, 13.9), (-13.8, -11.7, 13.8, -11.4), (-14.1, -11.7, -13.8, 13.9),
                                 (13.8, -11.7, 14.1, 13.9)):
            c.ground.quad((x0 + x1) / 2, TOP + 0.006, (z0 + z1) / 2, x1 - x0, z1 - z0, '#d9c3a3', ao=False)
        # paved circle around the fountain
        _disc_tiles(c, 0.0, -4.5, 4.6, '#e9d6bb')
    # ---- townhouses along the canal (fronts face the plaza)
    st = [Style('#f6e6c4', roof='gable', roof_c='#d9573f', shop=(RED, WHITE), sign='shop_bakery', shutters='#2f8f6a'),
          Style('#f3c9a2', roof='flat', shop=('#2f8f6a', WHITE), sign='shop_flowers', band=WHITE),
          Style('#fbeee0', roof='gable', roof_c='#c94f3a', shop=(RED, '#ffd23f'), sign='shop_cafe', shutters=RED),
          Style('#f1d2a6', roof='terrace', shop=('#1f3d5a', WHITE), sign='shop_books', band=WHITE),
          Style('#f6e0c8', roof='gable', roof_c='#d9573f', shop=('#ffc928', RED), sign='shop_toys', shutters='#2f6fc0')]
    st = [st[0], st[1], st[2], st[4]]
    xs = [(-12.95, 6.3, 9.2), (-6.0, 7.5, 7.4), (6.0, 7.5, 9.8), (12.95, 6.3, 7.6)]
    zc = -16.0
    for i, ((x, w, h), s) in enumerate(zip(xs, st)):
        with frame(p, 0, 0, 0, TOP):
            K.townhouse(p, x, zc, w - 0.15, 7.6, h, s, seed=10 + i)
        c.col(x - w / 2, zc - 3.8, x + w / 2, zc + 3.8 + 1.2)
    # passage to the footbridge: arch with lanterns between the houses
    with frame(p, 0, -15.0, 0, TOP):
        for s_ in (-1, 1):
            p.box(s_ * 2.0, 0, 0, 0.4, 3.6, 0.4, '#f6e6c4', bevel=0.04 if not K.LITE else 0, seg=1)
            p.sphere(s_ * 2.0, 3.75, 0, 0.18, '#ffffff', seg=8, rings=4, cell='g_warm', mat=1, ao=False)
        p.box(0, 3.0, 0, 4.4, 0.5, 0.45, RED, bevel=0.04 if not K.LITE else 0, seg=1)
    c.col(-2.2, -15.2, -1.8, -14.8)
    c.col(1.8, -15.2, 2.2, -14.8)
    # ---- fountain
    fountain(c, p, 0.0, -4.5)
    # ---- props: lamps, trees, benches, beds, bins
    if first:
        for x in (-15.6, 15.6):
            for z in (-8.0, 2.0, 12.0):
                c.put(pal['lamp'], x, z, -90 if x < 0 else 90)
        for x in (-7.5, 7.5):
            c.put(pal['lamp'], x, 15.6, 0)
        for x, z in D1_TREES:
            c.put(pal['tree'], x, z, (x * 37) % 360, 0.95 + (abs(x) % 3) * 0.05)
        for a in range(6):
            ang = a * 60 + 30
            r = 4.0
            if 60 < ang < 120:
                continue
            x, z = 0 + r * math.cos(math.radians(ang)), -4.5 - r * math.sin(math.radians(ang))
            c.put(pal['bench'], x, z, ang - 90)
        for x in (-4.6, 4.6):
            c.put('prop_flowerbed', x, 4.8, 90)
            c.put('prop_flowerbed', x, 9.8, 90)
        for x in (-12.5, -6.0, 6.0, 12.5):
            c.put('prop_flowerbed', x, 11.2, 0)
        c.put('prop_bin', -2.4, 12.6)
        c.put('prop_bin', 2.4, 12.6)
        c.put('prop_bench', -8.8, 12.6, 0)
        c.put('prop_bench', 8.8, 12.6, 0)
    # tree pits (ground) under the street trees
    if first:
        for x, z in D1_TREES:
            c.ground.box(x, TOP - 0.06, z, 1.4, 0.075, 1.4, '#b9ad98', ao=False)
            c.ground.quad(x, TOP + 0.017, z, 1.1, 1.1, '#5d4330', ao=False)
    # welcome arch over the plaza entrance from Main Street: own node `d1_arch` (the runtime fades it when it
    # occludes the player), built once and shown with either static LOD
    if not first:
        return
    p = c.arch = Part('d1_arch')
    with frame(p, 0, 13.9, 0, TOP):
        for s in (-1, 1):
            p.box(s * 2.6, 0, 0, 0.36, 4.3, 0.36, RED, bevel=0.05 if not K.LITE else 0, seg=1, cell='satin')
            p.sphere(s * 2.6, 4.45, 0, 0.22, GOLD, seg=8, rings=4, cell='metal')
        p.box(0, 3.4, 0, 5.6, 1.15, 0.3, RED, bevel=0.06 if not K.LITE else 0, seg=1, cell='satin')
        p.sign(0, 3.42, 0.16, 5.2, 1.1, 'welcome', depth=0.02, back=RED)
        p.sign(0, 3.42, -0.16, 5.2, 1.1, 'welcome', depth=0.02, back=RED, yaw=180)
    c.arch_cols += [[-2.8, 13.7, -2.4, 14.1], [2.4, 13.7, 2.8, 14.1]]


D1_TREES = ((-15.6, -3.0), (15.6, -3.0), (-15.6, 7.0), (15.6, 7.0), (-11.5, 15.6), (11.5, 15.6), (-3.8, 15.6),
            (3.8, 15.6))


def _disc_tiles(c, x, z, r, color, n=24):
    V = [(x, TOP + 0.009, z)]
    for i in range(n):
        a = math.tau * i / n
        V.append((x + r * math.cos(a), TOP + 0.009, z - r * math.sin(a)))
    F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    c.ground.add(V, F, color, ao=False)
    K_ring(c.ground, x, z, r, r + 0.25, TOP + 0.01, '#d9c3a3')


def K_ring(p, x, z, r0, r1, y, color, seg=32):
    V, F = [], []
    for i in range(seg):
        a = math.tau * i / seg
        V += [(x + r0 * math.cos(a), y, z - r0 * math.sin(a)), (x + r1 * math.cos(a), y, z - r1 * math.sin(a))]
    for i in range(seg):
        j = (i + 1) % seg
        F.append((2 * i, 2 * i + 1, 2 * j + 1, 2 * j))
    return p.add(V, F, color, ao=False)


def fountain(c, p, x, z):
    seg = 32 if not K.LITE else 16
    p.lathe([(2.6, 0), (2.6, 0.55), (2.35, 0.62), (2.3, 0.3), (0, 0.3)], x, TOP, z, ['#efe6d6', '#ffffff',
                                                                                     '#e6dcc8', '#e6dcc8'],
            seg=seg, caps=False, cell='satin')
    tiled_disc(c.w() if c.record else None, x, z, 2.32, TOP + 0.45)
    p.lathe([(0.5, 0), (0.42, 1.2), (1.2, 1.4), (1.25, 1.55), (0.3, 1.6), (0.25, 2.3), (0.6, 2.45), (0.62, 2.55),
             (0.15, 2.6), (0.12, 3.0), (0, 3.05)], x, TOP + 0.3, z, '#f6f1e8', seg=seg // 2 + 4, caps=False,
            cell='satin')
    p.cyl(x, TOP + 1.82, z, 1.1, 0.04, '#7fe0ea', seg=seg // 2, cell='gloss')
    if not K.LITE:
        for a in range(8):
            aa = a * math.pi / 4
            p.sphere(x + math.cos(aa) * 1.45, TOP + 1.1, z - math.sin(aa) * 1.45, 0.14, '#bff3f8', seg=6, rings=4,
                     sy=2.6, cell='gloss')
        p.sphere(x, TOP + 3.45, z, 0.22, '#bff3f8', seg=8, rings=4, sy=1.8, cell='gloss')
        G_burger_top(p, x, TOP + 3.0, z)
    c.col(x - 2.6, z - 2.6, x + 2.6, z + 2.6)


def G_burger_top(p, x, y, z):
    from . import empire_geo as G
    G.burger(p, x, y + 0.05, z, 0.5, seg=12)


def tiled_disc(w, x, z, r, y, n=24):
    if w is None:
        return
    import math as _m
    u0, v0, u1, v1 = K.TEX.uv('water')
    V = [(x, y, z)]
    for i in range(n):
        a = _m.tau * i / n
        V.append((x + r * _m.cos(a), y, z - r * _m.sin(a)))
    F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]

    def uvf(fi, ci, v):
        return (u0 + (u1 - u0) * ((v[0] - x) / (2 * r) + 0.5), v0 + (v1 - v0) * ((v[2] - z) / (2 * r) + 0.5))
    w.add(V, F, '#ffffff', uv=uvf, ao=False)


def diner_blvd(c, p, first):
    pal = PAL[2]
    if first:
        streets_for(c, 20, -20, 60, 20)
        slab(c, 23.5, -20, 58.5, 16.5, 'checker', '#ffffff', sides='swe', var=0.0)
        tiled(c.ground, 26.0, -12.2, 56.0, 14.0, TOP + 0.004, 'pave', pal['plaza'], var=0.05, seed=21)
        grass(c, 58.5, -20, 60, 20, '#79d354', y=-0.02)
    st = [Style('#2fb5b0', trim='#f4f7fa', roof='flat', shop=(CHERRY, WHITE), sign='neon_diner', neon='g_cyan',
                wall_cell='satin', band='#f4f7fa'),
          Style('#e23b4a', trim='#f4f7fa', roof='terrace', shop=('#2fb5b0', WHITE), sign='neon_shakes', neon='g_pink',
                wall_cell='satin'),
          Style('#fff4e0', trim='#e23b4a', roof='flat', shop=(CHERRY, WHITE), sign='shop_jukebox', band='#2fb5b0'),
          Style('#58c7d6', trim='#f4f7fa', roof='flat', shop=('#1b1430', '#ff7ab8'), sign='shop_records',
                neon='g_pink', wall_cell='satin'),
          Style('#ffd6e0', trim='#e23b4a', roof='terrace', shop=('#ff7ab8', WHITE), sign='shop_icecream')]
    xs = [(27.5, 7.0, 7.0), (34.9, 7.6, 8.6), (42.4, 7.2, 6.6), (49.8, 7.4, 9.0), (56.0, 4.8, 7.2)]
    zc = -16.0
    for i, ((x, w, h), s) in enumerate(zip(xs, st)):
        with frame(p, 0, 0, 0, TOP):
            K.townhouse(p, x, zc, w - 0.15, 7.6, h, s, seed=30 + i)
        c.col(x - w / 2, zc - 3.8, x + w / 2, zc + 5.0)
    # roof giants: milkshake on the terrace building, burger on the first
    shake(p, 34.9, TOP + 8.6 + 0.4, -17.0)
    if first:
        for x in (24.4, 57.6):
            for z in (-8.0, 2.0, 12.0):
                c.put(pal['lamp'], x, z, -90 if x < 30 else 90)
        for x in (31.0, 49.0):
            c.put(pal['lamp'], x, 15.6, 0)
        for x, z in ((24.4, -3.0), (24.4, 7.0), (57.6, -3.0), (57.6, 7.0), (27.0, 15.6), (35.5, 15.6), (44.5, 15.6),
                     (53.5, 15.6)):
            c.put(pal['tree'], x, z, (x * 53) % 360, 0.9 + (x % 3) * 0.05)
            c.ground.box(x, TOP - 0.06, z, 1.4, 0.075, 1.4, '#ffffff', ao=False)
            c.ground.quad(x, TOP + 0.017, z, 1.1, 1.1, '#5d4330', ao=False)
        for x in (28.5, 51.0):
            c.put('prop_bench', x, 13.3, 0)
        c.put('prop_bin', 30.6, 13.3)
        c.put('prop_bin', 49.0, 13.3, 0)
        for x in (33.5, 46.5):
            c.put('prop_flowerbed', x, 13.3, 0)
    # neon arch over the boulevard entrance
    with frame(p, 40.0, 14.3, 0, TOP):
        for s in (-1, 1):
            p.cyl(s * 3.2, 0, 0, 0.16, 4.4, CHROME, seg=10, cell='chrome')
            p.sphere(s * 3.2, 4.5, 0, 0.26, '#ffffff', seg=10, rings=5, cell='g_pink' if s < 0 else 'g_cyan', mat=1,
                     ao=False)
        p.box(0, 3.3, 0, 6.6, 1.0, 0.25, '#1b1430', bevel=0.05 if not K.LITE else 0, seg=1)
        p.sign(0, 3.34, 0.13, 6.2, 0.92, 'neon_open24', depth=0.02, mat=1, back='#1b1430')
        p.sign(0, 3.34, -0.13, 6.2, 0.92, 'neon_open24', depth=0.02, mat=1, back='#1b1430', yaw=180)
    c.col(36.6, 14.1, 37.0, 14.5)
    c.col(43.0, 14.1, 43.4, 14.5)


def shake(p, x, y, z):
    p.cyl(x, y, z, 1.2, 0.35, CHERRY, seg=16, cell='gloss')
    p.lathe([(0.75, 0), (1.0, 2.4), (1.1, 2.5), (0, 2.5)], x, y + 0.35, z, ['#fff4e0', '#ff8fc2', '#ff8fc2'],
            seg=16, caps=False, cell='gloss')
    p.sphere(x, y + 3.05, z, 0.95, '#ffffff', seg=14, rings=7, sy=0.6, cell='satin')
    p.sphere(x, y + 3.65, z, 0.26, CHERRY, seg=10, rings=5, cell='gloss')
    beam(p, (x + 0.35, y + 2.6, z), (x + 0.8, y + 4.4, z + 0.1), 0.1, '#2fb5b0', seg=8, cell='gloss')


def riverside(c, p, first):
    pal = PAL[3]
    if first:
        streets_for(c, -20, -60, 20, -20)
        slab(c, -16.5, -60, 16.5, CANAL[0], 'cobble', '#dcc9a8', sides='nwe')
        tiled(c.ground, -14.0, -50.5, 14.0, -29.0, TOP + 0.004, 'herring', '#e0c9a6', var=0.05, seed=31)
    canal(c, p, -16.5, 16.5)
    # bridges: x = -20 west half belongs to d0, east half here; x = 20 west half here
    bridge_half(c, p, -AVE_X, -AVE_X + ROAD_HW, side=1, first=first)
    bridge_half(c, p, AVE_X - ROAD_HW, AVE_X, side=-1, first=first)
    footbridge(p)
    c.col(-1.7, CANAL[0] - 0.6, -1.5, CANAL[1] + 0.6)
    c.col(1.5, CANAL[0] - 0.6, 1.7, CANAL[1] + 0.6)
    railing(p, (-16.2, CANAL[0] - 0.3), (-1.9, CANAL[0] - 0.3), '#1f2a2a', top_c=BRASS)
    railing(p, (1.9, CANAL[0] - 0.3), (16.2, CANAL[0] - 0.3), '#1f2a2a', top_c=BRASS)
    railing(p, (-2.4, CANAL[1] + 0.3), (-1.9, CANAL[1] + 0.3), '#2f4f43')
    railing(p, (1.9, CANAL[1] + 0.3), (2.4, CANAL[1] + 0.3), '#2f4f43')
    # boats
    boat(p, -9.0, -23.0, 0, '#2e6b4a', '#f4e8c8')
    boat(p, 9.5, -23.2, 180, '#ffffff', '#2f7fd8')
    st = [Style('#c76a4c', trim='#f4e8c8', roof='gable', roof_c='#3a3f4a', shop=('#2e6b4a', '#f4e8c8'),
                sign='shop_bistro', brick=True, shutters='#2e6b4a'),
          Style('#9c4632', trim='#f4e8c8', roof='flat', shop=('#5a1e2a', '#f6cf63'), sign='shop_winebar', brick=True,
                band='#f4e8c8', pilasters=True),
          Style('#e6dccb', trim='#1f2a44', roof='garden', shop=('#1f2a44', '#e6b445'), sign='shop_gallery',
                pilasters=True),
          Style('#b5533c', trim='#f4e8c8', roof='gable', roof_c='#2f3540', shop=('#1f3d33', '#f4e8c8'),
                sign='shop_hotel', brick=True, shutters='#1f3d33')]
    xs = [(-12.4, 7.6, 10.4), (-4.2, 8.2, 11.6), (4.0, 7.8, 9.6), (12.4, 8.0, 12.2)]
    zc = -55.6
    for i, ((x, w, h), s) in enumerate(zip(xs, st)):
        with frame(p, 0, 0, 0, TOP):
            K.townhouse(p, x, zc, w - 0.15, 7.6, h, s, seed=50 + i)
        c.col(x - w / 2, zc - 3.8, x + w / 2, zc + 5.0)
    if first:
        for x in (-12.5, -6.0, 6.0, 12.5):
            c.put(pal['lamp'], x, -26.9, 0)
        for x, z in ((-11.0, -44.0), (11.0, -44.0), (-11.0, -34.5), (11.0, -34.5), (-15.6, -48.0), (15.6, -48.0)):
            c.put(pal['tree'], x, z, (x * 31) % 360, 1.0)
            c.ground.box(x, TOP - 0.06, z, 1.5, 0.075, 1.5, '#b9ad98', ao=False)
            c.ground.quad(x, TOP + 0.017, z, 1.2, 1.2, '#5d4330', ao=False)
        for x in (-9.25, 9.25):
            c.put(pal['bench'], x, -26.9, 0)
            c.put('prop_flowerbed', x * 0.85, -49.3, 0)
        for x in (-15.6, 15.6):
            for z in (-38.0, -54.0):
                c.put(pal['lamp'], x, z, -90 if x < 0 else 90)
        c.put('prop_bin', -3.6, -26.9)
        c.put('prop_bin', 3.6, -26.9)


def bridge_half(c, p, x0, x1, side, first):
    """Avenue deck over the canal (road half x0..x1) plus the sidewalk + parapet on its outer side.
    side = +1: parapet on the east of x1; -1: parapet on the west of x0."""
    z0, z1 = CANAL
    if first:
        tiled(c.ground, x0, z0, x1, z1, 0.0, 'asphalt', '#62677a', seed=5)
    if side > 0:
        sx0, sx1 = x1, x1 + 1.8
    else:
        sx0, sx1 = x0 - 1.8, x0
    if first:
        slab(c, sx0, z0, sx1, z1, 'pave', '#e7dccb', sides='w' if side > 0 else 'e')
    bx = sx1 - 0.25 if side > 0 else sx0 + 0.25
    p.box(bx, TOP, (z0 + z1) / 2, 0.45, 0.8, z1 - z0 + 0.4, '#e6d5b8', bevel=0.05 if not K.LITE else 0, seg=1)
    p.box(bx, TOP + 0.8, (z0 + z1) / 2, 0.6, 0.12, z1 - z0 + 0.6, '#f4ead8', bevel=0.03 if not K.LITE else 0, seg=1)
    xa, xb = min(x0, sx0), max(x1, sx1)
    for zz, f in ((z0, -1), (z1, 1)):
        p.box((xa + xb) / 2, WATER_Y - 0.4, zz - f * 0.25, xb - xa, TOP - WATER_Y + 0.3, 0.5, '#d9c6a4')
    c.col(bx - 0.3, z0, bx + 0.3, z1)


def boat(p, x, z, yaw, col, cabin):
    with frame(p, x, z, yaw, WATER_Y - 0.15):
        V = [(-0.8, 0, -2.0), (0.8, 0, -2.0), (0.8, 0, 1.6), (0, 0, 2.6), (-0.8, 0, 1.6),
             (-1.0, 0.75, -2.1), (1.0, 0.75, -2.1), (1.0, 0.75, 1.7), (0, 0.85, 3.0), (-1.0, 0.75, 1.7)]
        F = [(0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 9, 8), (4, 0, 5, 9), (9, 8, 7, 6, 5), (0, 4, 3, 2, 1)]
        p.add(V, F, [shade(col, 0.9), col, col, col, col, '#c9894e', col], cell='gloss')
        p.box(0, 0.75, -0.6, 1.3, 0.9, 1.6, cabin, bevel=0.1 if not K.LITE else 0, seg=1, cell='gloss')
        p.box(0, 1.25, -0.6, 1.32, 0.32, 1.3, '#a9dcff', cell='gloss')
        if not K.LITE:
            p.torus(0, 0.6, -2.12, 0.25, 0.07, '#ffffff', seg=10, seg2=4, R=rot(0, 90))


def docks(c, p, first):
    pal = PAL[4]
    if first:
        streets_for(c, -60, -20, -20, 20)
        slab(c, -51.5, -20, -23.5, 16.5, 'plate', '#c9ced6', sides='swe', var=0.03)
        tiled(c.ground, -49.0, -13.5, -26.0, 14.0, TOP + 0.004, 'asphalt', '#b7bcc4', var=0.06, seed=41)
        for z in (-13.0, 13.6):
            c.ground.quad(-37.5, TOP + 0.008, z, 23.0, 0.25, YEL, ao=False)
        # harbour basin x -60..-51.5 (water in this chunk)
        tiled(c.w(), -60.0, -20.0, -51.5, 16.5, WATER_Y, 'water', '#ffffff', var=0.0)
        grass(c, -60.0, 16.5, -51.5, 20.0, '#79d354')
    quay_wall(p, -60.0, -51.5, 16.5, -1, '#9aa1aa', cap='#d9dde2')
    with frame(p, -51.5, -1.75, -90):
        tiled_wall(p, -18.25, 18.25, WATER_Y - 0.4, TOP, 0.0, 'brick', '#9aa1aa', T=2.0)
        p.box(0, TOP - 0.02, -0.2, 36.5, 0.16, 0.5, '#ffc62e', bevel=0.03 if not K.LITE else 0, seg=1)
    c.col(-60, -20, -51.7, 16.5)
    # bollards on the quay
    if not K.LITE:
        for k in range(8):
            z = -16 + k * 4.4
            p.lathe([(0.2, 0), (0.16, 0.35), (0.24, 0.45), (0.0, 0.5)], -51.0, TOP, z, '#30343a', seg=10)
    # warehouses along the canal
    st = [Style('#5f8fbf', trim='#ffc62e', roof='flat', sign='shop_dock7', shop=('#ffc62e', '#30343a'), mull=(3, 2)),
          Style('#c9ced6', trim='#2f6fc0', roof='flat', sign='shop_cargo', shop=('#2f6fc0', WHITE), mull=(3, 2)),
          Style('#e2a03a', trim='#30343a', roof='flat', mull=(3, 2))]
    xs = [(-46.5, 9.6, 7.5), (-36.5, 9.8, 8.4), (-27.2, 8.2, 6.8)]
    zc = -16.6
    for i, ((x, w, h), s) in enumerate(zip(xs, st)):
        with frame(p, 0, 0, 0, TOP):
            K.townhouse(p, x, zc, w - 0.2, 6.5, h, s, seed=70 + i)
        c.col(x - w / 2, zc - 3.25, x + w / 2, zc + 3.25 + 0.3)
    # container stacks by the harbour
    cols = ['#e8473a', '#2f7fd8', '#ff8a1a', '#2fb5b0', '#ffc21a', '#6b5bd6']
    rnd = random.Random(3)
    for i in range(5):
        z = -11.0 + i * 2.7
        for lvl in range(1 + (i * 7) % 3):
            container(p, -49.8, TOP + lvl * 2.6, z, 90, cols[(i + lvl * 2) % 6])
    c.col(-51.2, -12.5, -48.4, 1.0)
    gantry(p, -55.5, 0.0)
    c.col(-51.4, -4.2, -50.6, 4.2)
    boat(p, -55.8, -12.0, 180, '#2f7fd8', '#ffffff')
    boat(p, -56.2, 10.0, 0, '#ffc21a', '#ffffff')
    if first:
        for z in (-8.0, 2.0, 12.0):
            c.put(pal['lamp'], -24.4, z, 90)
        for x in (-46.0, -37.0, -28.0):
            c.put(pal['lamp'], x, 15.6, 0)
        for x in (-43.0, -33.0):
            c.put('prop_bin', x, 15.6)
        for x, z in ((-24.4, -3.0), (-24.4, 7.0)):
            c.put('prop_tree_round', x, z, 30, 0.9)
            c.ground.box(x, TOP - 0.06, z, 1.4, 0.075, 1.4, '#d9dde2', ao=False)
            c.ground.quad(x, TOP + 0.017, z, 1.1, 1.1, '#5d4330', ao=False)
        for x in (-50.0, -49.0):
            c.put('prop_cone', x, 14.5, 0)


def container(p, x, y, z, yaw, col):
    with frame(p, x, z, yaw, y):
        p.box(0, 0, 0, 6.0, 2.5, 2.4, col, bevel=0.04 if not K.LITE else 0, seg=1, cell='satin')
        if not K.LITE:
            for k in range(9):
                for s in (-1, 1):
                    p.box(-2.6 + k * 0.65, 0.12, s * 1.21, 0.18, 2.26, 0.04, shade(col, 0.82), cell='satin')
            for s in (-1, 1):
                p.box(s * 3.01, 0.1, 0, 0.04, 2.3, 2.2, shade(col, 0.75))


def gantry(p, x, z):
    col = '#ffc21a'
    span, h = 8.0, 13.0
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box(x + sx * span / 2, TOP if sx > 0 else WATER_Y, z + sz * 3.0, 0.5, h - (TOP if sx > 0 else WATER_Y),
                  0.5, col, cell='satin')
        K.bar(p, (x + sx * span / 2, h * 0.5, z - 3.0), (x + sx * span / 2, h * 0.5, z + 3.0), 0.4, 0.4, col,
              cell='satin')
    for sz in (-1, 1):
        p.box(x, h, z + sz * 3.0, span + 1.4, 1.0, 0.8, col, bevel=0.05 if not K.LITE else 0, seg=1, cell='satin')
    p.box(x - 1.0, h + 1.0, z, 3.0, 2.0, 3.0, WHITE, bevel=0.1 if not K.LITE else 0, seg=1, cell='gloss')
    p.box(x - 1.0, h + 1.5, z + 1.52, 2.2, 0.9, 0.05, '#a9dcff', cell='gloss')
    p.sign(x - 1.0, h + 1.2, z - 1.52, 2.4, 0.7, 'factory_sign', depth=0.02, yaw=180)
    if not K.LITE:
        p.cyl(x - 1.0, 4.0, z, 0.04, h - 4.0, '#30343a', seg=4)
        p.box(x - 1.0, 3.5, z, 1.4, 0.5, 1.0, '#30343a', bevel=0.05, seg=1)
        for k in range(6):
            yy = 1.5 + k * 1.8
            K.bar(p, (x + span / 2, yy, z - 3.0), (x + span / 2, yy + 1.8, z + 3.0), 0.12, 0.12, col)


def skyline(c, p, first):
    pal = PAL[5]
    if first:
        streets_for(c, 20, -60, 60, -20)
        slab(c, 23.5, -60, 58.5, CANAL[0], 'bigtile', '#eef2f7', sides='nwe', var=0.03)
        tiled(c.ground, 26.0, -50.5, 56.0, -29.0, TOP + 0.004, 'bigtile', pal['plaza'], var=0.03, seed=51)
        # glowing grid lines in the plaza
        for k in range(7):
            x = 26.0 + k * 5.0
            c.ground.quad(x, TOP + 0.008, -39.75, 0.08, 21.5, '#ffffff', ao=False, cell='g_cyan', mat=1)
        grass(c, 58.5, -60, 60, -20, '#79d354')
    canal(c, p, 23.5, 60.0)
    bridge_half(c, p, AVE_X, AVE_X + ROAD_HW, side=1, first=first)
    railing(p, (23.8, CANAL[0] - 0.3), (59.8, CANAL[0] - 0.3), '#f4f6fa', top_c=CYAN)
    boat(p, 47.0, -23.0, 180, '#e8473a', '#ffffff')
    for i, (x, z, w, d, h) in enumerate([(27.5, -55.0, 7.0, 8.0, 20.0), (36.5, -55.5, 8.5, 7.5, 28.0),
                                         (46.5, -55.0, 8.0, 8.0, 17.0), (55.0, -48.0, 6.5, 12.0, 24.0),
                                         (55.0, -33.0, 6.5, 8.0, 13.0)]):
        tower(p, x, z, w, d, h, neon='g_cyan' if i % 2 else 'g_pink', seed=i)
        c.col(x - w / 2, z - d / 2, x + w / 2, z + d / 2)
    monorail(p)
    if first:
        for x in (26.0, 33.0, 47.0, 54.0):
            c.put(pal['lamp'], x, -26.9, 0)
        for z in (-36.0, -46.0):
            c.put(pal['lamp'], 24.4, z, -90)
        for x, z in ((24.4, -31.0), (24.4, -41.0), (24.4, -54.0)):
            c.put('prop_tree_round', x, z, (x * 17) % 360, 0.85)
            c.ground.box(x, TOP - 0.05, z, 1.5, 0.07, 1.5, WHITE, ao=False)
            c.ground.quad(x, TOP + 0.017, z, 1.2, 1.2, '#2f4a3a', ao=False)
        for x in (30.0, 50.0):
            c.put('prop_bench', x, -26.9, 0)


def tower(p, x, z, w, d, h, neon='g_cyan', seed=0):
    body, band = '#f4f6fa', NAVY
    p.box(x, TOP, z, w, 1.4, d, band, bevel=0.06 if not K.LITE else 0, seg=1, cell='gloss')
    # curtain-wall faces (front and sides) using the curtain region, one pane block per 3 m x 3 m
    inner_w, inner_d = w - 0.5, d - 0.5
    for yaw, ww, off in ((0, inner_w, inner_d / 2), (90, inner_d, inner_w / 2), (-90, inner_d, inner_w / 2),
                         (180, inner_w, inner_d / 2)):
        with frame(p, x, z, yaw, TOP + 1.4):
            _curtain(p, -ww / 2, ww / 2, 0, h - 2.4, off)
    p.box(x, TOP + 1.4, z, inner_w - 0.05, h - 2.4, inner_d - 0.05, '#2a4a7a')
    if not K.LITE:
        n = int((h - 2.4) / 3.0)
        for k in range(1, n + 1):
            p.box(x, TOP + 1.4 + k * 3.0 - 0.12, z, w, 0.24, d, body, cell='gloss')
        for sx in (-1, 1):
            for sz in (-1, 1):
                p.box(x + sx * (w / 2 - 0.2), TOP + 1.4, z + sz * (d / 2 - 0.2), 0.42, h - 2.2, 0.42, body,
                      cell='gloss')
    p.box(x, TOP + h - 1.0, z, w + 0.3, 1.0, d + 0.3, band, bevel=0.06 if not K.LITE else 0, seg=1, cell='gloss')
    p.box(x, TOP + h - 0.6, z + d / 2 + 0.16, w + 0.2, 0.14, 0.04, '#ffffff', cell=neon, mat=1, ao=False)
    p.box(x - w / 2 - 0.16, TOP + h - 0.6, z, 0.04, 0.14, d + 0.2, '#ffffff', cell=neon, mat=1, ao=False)
    p.box(x + w / 2 + 0.16, TOP + h - 0.6, z, 0.04, 0.14, d + 0.2, '#ffffff', cell=neon, mat=1, ao=False)
    if not K.LITE:
        K.hvac(p, x - w * 0.2, TOP + h, z, 1.0)
        p.cyl(x + w * 0.25, TOP + h, z + d * 0.1, 0.06, 3.0, '#d8dde4', seg=6, cell='metal')
        p.sphere(x + w * 0.25, TOP + h + 3.0, z + d * 0.1, 0.12, '#ffffff', seg=6, rings=3, cell='g_red', mat=1,
                 ao=False)
        if seed % 2 == 0:
            p.box(x, TOP + 2.0, z + d / 2 + 0.6, w * 0.6, 0.2, 1.4, body, cell='gloss')  # entrance canopy
            p.sign(x, TOP + 2.3, z + d / 2 + 0.05, w * 0.5, w * 0.5 / 4, 'shop_tech' if seed else 'shop_hotel',
                   depth=0.04)


def _curtain(p, x0, x1, y0, y1, z):
    u0, v0, u1, v1 = K.TEX.uv('curtain')
    TW, TH = 3.0, 6.0   # the region shows 4 x 8 panes -> 3 m wide, 6 m tall
    xs = K._cuts(x0, x1, TW)
    ys = K._cuts(y0, y1, TH)
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            V = [(xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)]

            def uvf(fi, ci, v, xa=xa, ya=ya):
                fx = (v[0] - math.floor(xa / TW + 1e-6) * TW) / TW
                fy = (v[1] - math.floor(ya / TH + 1e-6) * TH) / TH
                return (u0 + (u1 - u0) * fx, v0 + (v1 - v0) * fy)
            p.add(V, [(0, 1, 2, 3)], '#ffffff', uv=uvf, cell='gloss', ao=False)


def monorail(p):
    z = -50.2
    for x in range(26, 60, 8):
        p.box(x, TOP, z, 0.9, 7.0, 0.9, '#f4f6fa', bevel=0.12 if not K.LITE else 0, seg=1, cell='gloss')
        p.box(x, TOP + 6.6, z, 2.2, 0.5, 1.2, '#f4f6fa', bevel=0.08 if not K.LITE else 0, seg=1, cell='gloss')
    p.box(41.0, TOP + 7.1, z, 38.0, 0.8, 1.2, '#f4f6fa', bevel=0.12 if not K.LITE else 0, seg=1, cell='gloss')
    p.box(41.0, TOP + 7.3, z + 0.62, 38.0, 0.12, 0.04, '#ffffff', cell='g_cyan', mat=1, ao=False)
    for k in range(3):
        xx = 30.0 + k * 3.6
        p.box(xx, TOP + 7.9, z, 3.4, 1.7, 1.5, '#f4f6fa', bevel=0.35 if not K.LITE else 0, seg=2, cell='gloss')
        p.box(xx, TOP + 8.6, z + 0.76, 2.8, 0.6, 0.04, '#a9dcff', cell='gloss')
        p.box(xx, TOP + 8.1, z + 0.76, 3.0, 0.1, 0.04, '#ffffff', cell='g_cyan', mat=1, ao=False)


# ====================================================================== outer scenery (d0)
def outer(c, p, first):
    rnd = random.Random(11)
    if first:
        # meadow ring with coarse cells outside the town, finer near it
        grass(c, -110, 23.5, 110, 70, '#84cf5e', cell=8.0)            # south
        grass(c, -110, -110, 110, -60, '#7cc85a', cell=8.0)           # north
        grass(c, -110, -60, -60, 23.5, '#7cc85a', cell=8.0)           # west
        grass(c, 60, -60, 110, 23.5, '#7cc85a', cell=8.0)             # east
        grass(c, -60, -60, -20, CANAL[0], '#86cf5f', cell=4.0)        # NW hills tile (north of canal)
        streets_for(c, -110, -110, -60, 110)
        streets_for(c, 60, -110, 110, 110)
        streets_for(c, -60, 20, 60, 110)
        streets_for(c, -60, -110, 60, -60)
        streets_for(c, -60, -60, -20, -20)
        # south sidewalk of Main Street + its north sidewalk outside the town
        slab(c, -95, MAIN_Z + ROAD_HW, 95, MAIN_Z + ROAD_HW + SIDE_W, 'pave', '#e7dccb', sides='n')
        for (x0, x1) in ((-95, -60), (60, 95)):
            slab(c, x0, MAIN_Z - ROAD_HW - SIDE_W, x1, MAIN_Z - ROAD_HW, 'pave', '#e7dccb', sides='s')
        # NW tile canal water
        tiled(c.w(), -60.0, CANAL[0], -20.0 - ROAD_HW - 1.8, CANAL[1], WATER_Y, 'water', '#ffffff', var=0.0)
        # canal continues under the avenue x = -20 west half
    quay_wall(p, -60.0, -20.0 - ROAD_HW - 1.8, CANAL[0], 1)
    quay_wall(p, -51.5, -20.0 - ROAD_HW - 1.8, CANAL[1], -1, '#9aa1aa', cap='#d9dde2')
    c.col(-60.0, CANAL[0], -25.3, CANAL[1])
    bridge_half(c, p, -AVE_X - ROAD_HW, -AVE_X, side=-1, first=first)
    # hills in the NW tile
    for i in range(6):
        x, z = rnd.uniform(-55, -30), rnd.uniform(-56, -32)
        r = rnd.uniform(6, 9)
        p.sphere(x, -r * 0.62, z, r, '#86cf5f', seg=14 if not K.LITE else 8, rings=7 if not K.LITE else 4,
                 sy=0.95, cell='leaf')
        c.col(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7)
    # south park strip: hedges, lamps, benches, trees
    if first:
        rnd2 = random.Random(5)
        for i in range(19):
            x = -90 + i * 10.0
            c.put('prop_tree_round' if i % 3 else 'prop_tree_pine', x + rnd2.uniform(-1, 1), 30.0 + rnd2.uniform(-1, 1),
                  rnd2.uniform(0, 360), rnd2.uniform(0.9, 1.15), y=0.0)
            if i % 2:
                c.put('prop_lamp', x + 5.0, 25.5, 180)
            else:
                c.put('prop_bench', x + 5.0, 25.5, 180)
            c.put('prop_hedge', x + 2.0, 27.2, 0, 1.0, y=0.0)
            c.put('prop_hedge', x + 4.0, 27.2, 0, 1.0, y=0.0)
        for i in range(70):  # far forest ring
            side = rnd.random()
            if side < 0.35:
                x, z = rnd.uniform(-100, 100), rnd.uniform(-100, -64)
            elif side < 0.55:
                x, z = rnd.uniform(64, 100), rnd.uniform(-60, 18)
            elif side < 0.75:
                x, z = rnd.uniform(-100, -64), rnd.uniform(-60, 18)
            else:
                x, z = rnd.uniform(-100, 100), rnd.uniform(34, 70)
            if any(abs(x - ax) < 6 for ax in (-AVE_X, AVE_X)):
                continue
            c.put('prop_tree_pine' if rnd.random() < 0.5 else 'prop_tree_round', x, z, rnd.uniform(0, 360),
                  rnd.uniform(0.9, 1.5), y=0.0)
        for i in range(22):
            x, z = rnd.uniform(-58, -24), rnd.uniform(-58, -30)
            c.put('prop_tree_pine', x, z, rnd.uniform(0, 360), rnd.uniform(0.8, 1.3), y=0.3)
    # a few small houses south of the park (silhouette only)
    for i, x in enumerate((-70.0, -48.0, 46.0, 72.0)):
        st = Style(['#fbeee0', '#f3c9a2', '#d9f2ef', '#f6e6c4'][i], roof='gable',
                   roof_c=['#cf5a3f', '#2f8f6a', '#e23b4a', '#cf5a3f'][i], glass_kind='home')
        K.townhouse(p, x, 40.0, 8.0, 7.0, 5.6, st, seed=90 + i)


# ====================================================================== fences of locked districts
FENCES = {
    2: dict(lines=[((23.9, -19.6), (23.9, 16.2), (-1, 0)), ((24.2, 16.2), (58.3, 16.2), (0, 1))],
            board=(30.0, 12.4, 0.0, 'd2')),
    3: dict(lines=[((-16.2, CANAL[0] - 0.55), (16.2, CANAL[0] - 0.55), (0, 1)),
                   ((-16.2, -59.6), (-16.2, CANAL[0] - 0.9), (-1, 0)), ((16.2, -59.6), (16.2, CANAL[0] - 0.9), (1, 0))],
            board=(-6.0, -29.2, 0.0, 'd3')),
    4: dict(lines=[((-23.9, -19.6), (-23.9, 16.2), (1, 0)), ((-51.2, 16.2), (-24.2, 16.2), (0, 1))],
            board=(-31.0, 12.4, 0.0, 'd4')),
    5: dict(lines=[((24.2, CANAL[0] - 0.55), (58.3, CANAL[0] - 0.55), (0, 1)),
                   ((23.9, -59.6), (23.9, CANAL[0] - 0.9), (-1, 0))],
            board=(32.0, -29.2, 0.0, 'd5')),
}

BUILDERS = {0: outer, 1: old_town, 2: diner_blvd, 3: riverside, 4: docks, 5: skyline}


def build_district(n, props, empty, linked, tris):
    c = Chunk(n)
    static = Part(f'd{n}_static')
    lite = Part(f'd{n}_static_lite')
    K.LITE = False
    BUILDERS[n](c, static, True)
    c.record = False
    K.LITE = True
    BUILDERS[n](c, lite, False)
    K.LITE = False
    if n in FENCES:
        F = FENCES[n]
        for a, b, out in F['lines']:
            barrier_line(c, a, b, out)
        x, z, yaw, key = F['board']
        district_board(c, x, z, key, yaw)
        build_fence_geometry(c, props)
    rep = {}
    objs = {}
    for part in (c.ground, c.water, static, lite, c.fence, c.arch):
        if part is None:
            continue
        o = part.finish(ao_height=0.5, ao_min=0.7)
        objs[part.name] = o
        rep[part.name.split('_', 1)[1]] = tris(o)
    objs[f'd{n}_static']['colliders'] = c.colliders
    objs[f'd{n}_static']['district'] = n
    if c.arch is not None:
        objs[c.arch.name]['colliders'] = c.arch_cols
        objs[c.arch.name]['district'] = n
        objs[c.arch.name]['fadeOnOcclude'] = True
    objs[f'd{n}_ground']['district'] = n
    objs[f'd{n}_ground']['rect'] = list(DISTRICTS.get(n, (-110, -110, 110, 110)))
    if n in FENCES:
        fo = objs[f'd{n}_fence']
        for k, ((x, z), yaw, kind) in enumerate(c.segs):
            e = empty(f'd{n}_fence_seg_{k:02d}', fo, (x, TOP, z), yaw, {'kind': kind})
        (sx, sz), syaw = c.sign
        empty(f'd{n}_fence_sign', fo, (sx, TOP, sz), syaw)
        fo['opensAtLevel'] = OPENS[n]
    pe = empty(f'd{n}_props', None, (0, 0, 0), 0, {'instances': c.inst})
    rep['instances'] = {k: len(v) // 5 for k, v in c.inst.items()}
    return rep


# ====================================================================== markers
def markers(empty):
    root = empty('markers')
    for bid, (cx, cz, w, d, (px, pz), dn) in PLOTS.items():
        empty(f'pad_{bid}', root, (px, TOP, pz), 0, {'business': bid, 'district': dn})
    empty('play_stop', root, (0.0, TOP, 7.2), 0)
    empty('spawn_default', root, (0.0, TOP, 10.2), 180)
    for n, F in FENCES.items():
        x, z, yaw, key = F['board']
        empty(f'district_{n}_gate', root, (x, TOP, z), yaw, {'opensAtLevel': OPENS[n], 'rect': list(DISTRICTS[n])})
    for k, (x, z, axis, L, W) in enumerate(CROSSWALKS):
        empty(f'crosswalk_{k}', root, (x, 0.0, z), 0, {'axis': axis, 'len': L, 'w': W})
    for name, data in car_paths().items():
        empty(f'car_path_{name}', root, (0, 0, 0), 0, data)
    for name, data in walk_paths().items():
        empty(f'walk_path_{name}', root, (0, 0, 0), 0, data)
    for name, data in BIZ_PATHS.items():
        empty(name, root, (0, 0, 0), 0, data)
    for name, (pos, yaw, extra) in BIZ_MARKERS.items():
        empty(name, root, pos, yaw, extra)
    blocks = [[-16.5, -20, 16.5, 16.5], [23.5, -20, 58.5, 16.5], [-16.5, -60, 16.5, -26], [-51.5, -20, -23.5, 16.5],
              [23.5, -60, 58.5, -26], [-95, 23.5, 95, 26], [-95, 14, -60, 16.5], [60, 14, 95, 16.5]]
    root['blocks'] = blocks
    root['blockTop'] = TOP
    root['water'] = [[-60, -26, 60, -20], [-60, -20, -51.5, 16.5]]
    root['bridges'] = [[-25.3, -26, -14.7, -20], [14.7, -26, 25.3, -20], [-1.6, -26.6, 1.6, -19.4]]


BIZ_PATHS = {}     # filled by town_biz.assemble (world coordinates)
BIZ_MARKERS = {}


def _path(pts, y=0.0, loop=False, speed=6.0, district=0, stops=()):
    flat = []
    for x, z in pts:
        flat += [round(x, 2), y, round(z, 2)]
    return {'points': flat, 'loop': loop, 'speed': speed, 'district': district, 'stops': list(stops)}


def car_paths():
    L = MAIN_Z + 1.75
    R = MAIN_Z - 1.75
    cw_main = [-AVE_X - 6.5, -AVE_X + 6.5, 0.0, AVE_X - 6.5, AVE_X + 6.5]
    e_pts, e_stops = [(-95.0, L)], []
    for x in cw_main:
        e_stops.append(len(e_pts))
        e_pts.append((x - 3.0, L))
    e_pts.append((95.0, L))
    w_pts, w_stops = [(95.0, R)], []
    for x in reversed(cw_main):
        w_stops.append(len(w_pts))
        w_pts.append((x + 3.0, R))
    w_pts.append((-95.0, R))
    out = {'main_e': _path(e_pts, speed=7.0, stops=e_stops), 'main_w': _path(w_pts, speed=7.0, stops=w_stops)}
    for ax, tag in ((-AVE_X, 'w'), (AVE_X, 'e')):
        nb, sb = ax + 1.75, ax - 1.75
        cwz = [MAIN_Z - ROAD_HW - 3.0, CANAL[1] + 2.4]
        n_pts = [(nb, 95.0), (nb, MAIN_Z + ROAD_HW + 4.5), (nb, cwz[0] + 3.0), (nb, cwz[1] + 3.0), (nb, -95.0)]
        s_pts = [(sb, -95.0), (sb, cwz[1] - 3.0), (sb, cwz[0] - 3.0), (sb, MAIN_Z - ROAD_HW - 4.5), (sb, 95.0)]
        out[f'ave_{tag}_n'] = _path(n_pts, speed=6.0, stops=[1, 2, 3])
        out[f'ave_{tag}_s'] = _path(s_pts, speed=6.0, stops=[1, 2, 3])
    return out


def walk_paths():
    y = TOP
    out = {}
    out['d1_loop'] = _path([(-14.5, 14.5), (14.5, 14.5), (14.5, -10.4), (-14.5, -10.4)], y, True, 1.3, 1)
    out['d1_plaza'] = _path([(-3.6, 12.4), (-3.6, 1.0), (3.6, 1.0), (3.6, 12.4)], y, True, 1.2, 1)
    out['d1_bridge'] = _path([(0.0, 12.0), (0.0, -1.2), (3.3, -4.5), (0.0, -8.0), (0.0, -19.4), (0.0, -26.6),
                              (0.0, -28.0)], y, False, 1.2, 3)
    out['main_s'] = _path([(-95.0, 24.3), (95.0, 24.3)], y, False, 1.3, 0)
    out['d2_loop'] = _path([(25.5, 14.5), (56.5, 14.5), (56.5, 10.8), (25.5, 10.8)], y, True, 1.3, 2)
    out['d3_promenade'] = _path([(-14.5, -28.0), (14.5, -28.0), (14.5, -50.3), (-14.5, -50.3)], y, True, 1.2, 3)
    out['d4_loop'] = _path([(-25.5, 14.5), (-50.3, 14.5), (-50.3, 6.2), (-25.5, 6.2)], y, True, 1.3, 4)
    out['d5_promenade'] = _path([(57.0, -28.0), (25.5, -28.0), (25.5, -58.5)], y, False, 1.3, 5)
    return out
