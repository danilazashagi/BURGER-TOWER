"""Burger Town businesses: 7 ids x stages at character scale (1 u = 1 m, people 1.7 m).

Empire stage contract, upgraded: `B.p(k)` geometry appears at stage k and stays; `B.p(k, until=m)` only for k..m.
`B.put()` places shared prop meshes (staff, spinning burger, airship, parked cars) as linked instances. The build turns
this into full-replacement stage nodes `<id>_s1..sN` sharing mesh data, plus `<id>_plot` (always) and `<id>_lot`
(stage 0 only). Local space: plot centre, y = 0 on the plot surface, front (pad / camera side) = +z.
"""
import math

from mathutils import Vector

from . import empire_geo as G
from . import town_kit as K
from . import town_map as TM
from .town_kit import (BRASS, CHERRY, CHROME, CYAN, DARK, GOLD, GRASS_D, INK, LEAF, NAVY, ORA, RED, RED_D, STEEL,
                       TEAL, TEAL_D, WHITE, WOOD, WOOD_D, YEL, Part, beam, frame, rot, shade, tiled, tiled_wall)

TAU = math.pi * 2
SLAB = 0.035  # plot surface above the district floor


class Biz:
    def __init__(self, bid, stages):
        self.id = bid
        self.n = stages
        cx, cz, w, d, pad, dn = TM.PLOTS[bid]
        self.cx, self.cz, self.w, self.d, self.district = cx, cz, w, d, dn
        self.parts = {}
        self.inst = []
        self.plot = Part(f'{bid}_plot')
        self.lot = Part(f'{bid}_lot')
        self.queue = []       # (x, z, yaw, fromStage) local
        self.cols = []        # (k, until, rect)
        self.paths = {}       # name -> (pts local, loop, fromStage)

    def p(self, k, until=None):
        key = (k, until or self.n)
        if key not in self.parts:
            self.parts[key] = Part(f'{self.id}_m{k}' + (f'to{until}' if until else ''))
        return self.parts[key]

    def put(self, k, mesh, x, z, yaw=0.0, y=0.0, s=1.0, until=None, tag=None):
        self.inst.append((k, until or self.n, mesh, (x, y, z), yaw, s, tag))

    def col(self, k, x0, z0, x1, z1, until=None):
        self.cols.append((k, until or self.n, [round(min(x0, x1), 2), round(min(z0, z1), 2), round(max(x0, x1), 2),
                                               round(max(z0, z1), 2)]))

    def q(self, pts, target, from_stage=1):
        """Queue spots (front first); each faces the spot ahead, the first faces target."""
        prev = target
        for (x, z) in pts:
            self.queue.append((x, z, math.degrees(math.atan2(prev[0] - x, prev[1] - z)), from_stage))
            prev = (x, z)


# ====================================================================== shared plot pieces
def plot_base(B, tile='pave', color='#efe4cf', curb='#e9e4da', grass_back=0.0):
    p = B.plot
    hw, hd = B.w / 2, B.d / 2
    tiled(p, -hw + 0.2, -hd + 0.2 + grass_back, hw - 0.2, hd - 0.2, SLAB, tile, color, var=0.05, seed=len(B.id))
    if grass_back:
        tiled(p, -hw + 0.2, -hd + 0.2, hw - 0.2, -hd + 0.2 + grass_back, SLAB, 'grass', '#7fd05a', var=0.06)
    for (x, z, w, d) in ((0, hd - 0.1, B.w, 0.2), (0, -hd + 0.1, B.w, 0.2), (-hw + 0.1, 0, 0.2, B.d - 0.4),
                         (hw - 0.1, 0, 0.2, B.d - 0.4)):
        p.box(x, -0.02, z, w, 0.12, d, curb, bevel=0.03, seg=1)


def lot(B):
    """Stage 0 dressing: fenced dirt lot, COMING SOON board, cones, sand pile."""
    p = B.lot
    hw, hd = B.w / 2 - 0.5, B.d / 2 - 0.5
    p.quad(0, SLAB + 0.012, 0, 2 * hw, 2 * hd, '#b98552', ao=False)
    for i in range(5):
        x = -hw * 0.6 + i * hw * 0.3
        p.sphere(x, SLAB, -hd * 0.4 + (i % 2) * 0.8, 0.35 + 0.1 * (i % 3), '#c99a60', seg=8, rings=4, sy=0.45)
    post, rail = '#e8d4b0', '#d8bf94'
    pts = [(-hw, hd), (-hw, -hd), (hw, -hd), (hw, hd)]
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        n = max(1, round(L / 1.6))
        for i in range(n + 1):
            t = i / n
            p.box(a[0] + (b[0] - a[0]) * t, 0, a[1] + (b[1] - a[1]) * t, 0.1, 1.0, 0.1, post)
        for yy in (0.4, 0.85):
            K.bar(p, (a[0], yy, a[1]), (b[0], yy, b[1]), 0.06, 0.08, rail)
    for sx in (-1, 1):  # front fence pieces leave a gap in the middle
        K.bar(p, (sx * hw, 0.85, hd), (sx * 1.6, 0.85, hd), 0.06, 0.08, rail)
        K.bar(p, (sx * hw, 0.4, hd), (sx * 1.6, 0.4, hd), 0.06, 0.08, rail)
        p.box(sx * 1.6, 0, hd, 0.12, 1.1, 0.12, post)
    with frame(p, -hw * 0.45, hd - 1.0, 12):
        for sx in (-1, 1):
            p.box(sx * 1.2, 0, 0, 0.12, 2.0, 0.12, WOOD)
        p.sign(0, 1.0, 0.07, 2.8, 1.17, 'coming', depth=0.08, back=WHITE)
    for x in (hw * 0.5, hw * 0.7):
        TM.K_cone(p, x, hd - 0.6)


def staff(B, k, kind, x, z, yaw=0.0, until=None, y=0.0):
    B.put(k, f'prop_staff_{kind}', x, z, yaw, y=y, until=until, tag='staff')


def roof_burger(B, k, x, z, y, s=1.0):
    B.put(k, 'prop_burger_giant', x, z, 0, y=y, s=s, tag='spin')


def rope_posts(p, pts, rope=RED, post=BRASS):
    for x, z in pts:
        p.cyl(x, 0, z, 0.18, 0.04, post, seg=10, cell='metal')
        p.cyl(x, 0, z, 0.04, 0.95, post, seg=6, cell='metal')
        p.sphere(x, 0.98, z, 0.07, post, seg=6, rings=3, cell='metal')
    for a, b in zip(pts, pts[1:]):
        mid = ((a[0] + b[0]) / 2, 0.7, (a[1] + b[1]) / 2)
        beam(p, (a[0], 0.88, a[1]), mid, 0.03, rope, seg=4, cell='satin')
        beam(p, mid, (b[0], 0.88, b[1]), 0.03, rope, seg=4, cell='satin')


# ====================================================================== 1. Burger Stand (5)
def stand():
    B = Biz('stand', 5)
    plot_base(B, 'pave', '#f1e2c8')
    pl = B.plot
    for sx in (-1, 1):
        K.planter(pl, sx * 3.2, -3.2, 1.0, 1.0, '#c94f3a', LEAF, y=SLAB, flowers=['#ffd23f', '#ffffff'])
    lot(B)
    cx, cz = 0.0, -1.6
    # ---- s1: street cart (2.4 x 1.0, counter 1.0 m) with parasol, grill and a chef
    p = B.p(1)
    with frame(p, cx, cz, 0, SLAB):
        p.box(0, 0.28, 0, 2.4, 0.72, 1.0, WHITE, bevel=0.06, seg=2, cell='satin')
        p.box(0, 0.28, 0.505, 2.3, 0.2, 0.02, RED)
        p.box(0, 0.9, 0.505, 2.3, 0.06, 0.02, YEL)
        p.box(0, 1.0, 0, 2.56, 0.08, 1.14, YEL, bevel=0.03, seg=1, cell='satin')
        p.box(-0.55, 1.08, -0.12, 0.9, 0.05, 0.6, '#c4c9d0', cell='metal')  # griddle
        for i, dx in enumerate((-0.85, -0.6, -0.35)):
            p.cyl(dx, 1.13, -0.12, 0.12, 0.05, '#7a3e22', seg=10)
        for dx, col in ((0.75, RED), (0.9, YEL)):
            p.cyl(dx, 1.08, 0.3, 0.06, 0.24, col, seg=8, cell='gloss')
            p.cyl(dx, 1.32, 0.3, 0.025, 0.07, col, seg=5)
        p.box(0.35, 1.08, -0.2, 0.46, 0.14, 0.34, '#f3c27a')  # bun tray
        for i in range(3):
            p.sphere(0.22 + i * 0.13, 1.27, -0.2, 0.06, '#e8a040', seg=6, rings=3, sy=0.6)
        for s in (-1, 1):  # wheels
            p.torus(0, 0, 0, 0.3, 0.07, DARK, seg=14, seg2=5, pos=(s * 1.25, 0.35, 0), R=rot(0, 0, 90))
            p.cyl(0, 0, 0, 0.08, 0.12, CHROME, seg=8, pos=(s * 1.22, 0.35, 0), R=rot(0, 0, 90), cell='chrome')
        beam(p, (-1.2, 0.8, -0.36), (-1.75, 0.95, -0.36), 0.03, CHROME, cell='chrome')
        beam(p, (-1.2, 0.8, 0.36), (-1.75, 0.95, 0.36), 0.03, CHROME, cell='chrome')
        beam(p, (-1.75, 0.95, -0.4), (-1.75, 0.95, 0.4), 0.04, DARK)
        p.sign(0.55, 0.36, 0.515, 0.42, 0.42, 'badge', depth=0.015)
    q = B.p(1, until=1)
    K.umbrella(q, cx + 0.9, cz - 0.2, 2.2, 1.2, RED, YEL, n=10, y=SLAB + 1.0)
    staff(B, 1, 'chef', cx - 0.3, cz - 0.9, 0)
    B.col(1, cx - 1.8, cz - 0.6, cx + 1.4, cz + 0.6)
    # ---- s2: booth: posts, back wall, striped awning, BURGERS sign, menu, bin
    p = B.p(2)
    with frame(p, cx, cz, 0, SLAB):
        for sx in (-1.25, 1.25):
            p.box(sx, 1.08, 0.45, 0.09, 1.4, 0.09, RED, cell='satin')
            p.box(sx, 0, -1.55, 0.1, 2.75, 0.1, RED, cell='satin')
        p.box(0, 0, -1.6, 2.6, 2.7, 0.08, WHITE)
        p.box(0, 0, -1.55, 2.56, 0.4, 0.04, RED)
        for i in range(3):  # shelves with bottles
            p.box(-0.7 + i * 0.7, 1.55, -1.48, 0.55, 0.04, 0.16, WOOD)
            for j in range(3):
                p.cyl(-0.85 + i * 0.7 + j * 0.15, 1.59, -1.48, 0.045, 0.2, (RED, YEL, ORA)[(i + j) % 3], seg=6,
                      cell='gloss')
        K.awning(p, 0, 2.62, -0.45, 2.8, 2.3, RED, WHITE, n=9, drop=0.5)
        K.sign_box(p, 0, 2.72, -1.5, 2.2, 0.55, 'stand_sign', frame_c=YEL, depth=0.14)
        p.sign(-1.0, 1.65, -1.54, 0.6, 0.6, 'menu_chalk', depth=0.03, back=WOOD)
    B.put(2, 'prop_bin', cx + 2.2, cz + 1.0)
    B.col(2, cx - 1.4, cz - 1.7, cx + 1.4, cz + 0.6)
    # ---- s3: bar counter + stools, A-frame menu, crates
    p = B.p(3)
    with frame(p, cx, cz, 0, SLAB):
        p.box(0, 0.95, 0.85, 2.6, 0.06, 0.42, WOOD, bevel=0.015, seg=1)
        for s in (-1, 1):
            beam(p, (s * 1.0, 0.75, 0.62), (s * 1.0, 0.95, 0.95), 0.025, WOOD_D)
        for dx in (-0.8, 0.0, 0.8):
            p.cyl(dx, 0, 1.35, 0.035, 0.66, CHROME, seg=6, cell='chrome')
            p.cyl(dx, 0, 1.35, 0.16, 0.03, CHROME, seg=8, cell='chrome')
            p.cyl(dx, 0.66, 1.35, 0.2, 0.09, RED, seg=12, cell='gloss')
        p.box(1.9, 0, -0.6, 0.6, 0.42, 0.5, WOOD, bevel=0.02, seg=1)
        p.box(1.9, 0.42, -0.6, 0.55, 0.36, 0.46, '#c98b4a', bevel=0.02, seg=1)
        p.box(2.0, 0.0, 0.1, 0.5, 0.36, 0.42, '#c98b4a', bevel=0.02, seg=1)
    with frame(p, cx - 2.3, cz + 2.4, 25, SLAB):
        for side in (1, -1):
            with frame(p, 0, side * 0.12, 0 if side > 0 else 180):
                p.sign(0, 0, 0, 0.75, 1.0, 'menu_chalk', depth=0.04, back=WOOD, pitch=-9)
    K.planter(p, cx - 2.2, cz - 0.6, 0.6, 0.6, RED, LEAF, y=SLAB, flowers=['#ffd23f'])
    B.col(3, cx - 1.4, cz + 0.6, cx + 1.4, cz + 1.6)
    # ---- s4: neon OPEN pole + roof burger
    p = B.p(4)
    with frame(p, cx, cz, 0, SLAB):
        p.cyl(0, 3.25, -1.5, 0.2, 0.12, DARK, seg=10)
        p.cyl(0, 3.37, -1.5, 0.05, 0.25, DARK, seg=6)
    roof_burger(B, 4, cx, cz - 1.5, SLAB + 3.62, 0.62)
    with frame(p, cx + 2.6, cz + 1.9, -20, SLAB):
        p.cyl(0, 0, 0, 0.16, 0.12, DARK, seg=8)
        p.cyl(0, 0.12, 0, 0.06, 2.2, DARK, seg=6)
    K.sign_box(p, cx + 2.6, SLAB + 2.3, cz + 1.9, 1.3, 0.5, 'neon_open', frame_c='#2a2236', depth=0.12, mat=1,
               yaw=-20)
    with frame(p, cx, cz, 0, SLAB):
        for i in range(9):
            p.sphere(-1.25 + 2.5 * i / 8, 2.02, 0.5, 0.06, '#ffffff', seg=6, rings=3, cell='g_bulb', mat=1, ao=False)
    # ---- s5: seating with umbrellas, string-light posts, cooler, second staff
    p = B.p(5)
    posts = [(-3.6, -3.6), (3.6, -3.6), (3.6, 3.4), (-3.6, 3.4)]
    for x, z in posts:
        p.cyl(x, SLAB, z, 0.06, 3.2, DARK, seg=6)
        p.sphere(x, SLAB + 3.2, z, 0.09, DARK, seg=6, rings=3)
    for a, b in zip(posts, posts[1:] + posts[:1]):
        K.string_lights(p, (a[0], SLAB + 3.1, a[1]), (b[0], SLAB + 3.1, b[1]), 0.45, n=9)
    for a in posts:
        K.string_lights(p, (a[0], SLAB + 3.1, a[1]), (cx, SLAB + 2.8, cz - 0.5), 0.3, n=5, bulb='g_warm')
    K.table(p, -2.4, 2.2, umb=(RED, WHITE), y=SLAB)
    K.table(p, 2.6, 2.4, chair=YEL, umb=(YEL, RED), y=SLAB)
    p.box(cx - 2.0, SLAB, cz + 0.3, 0.7, 0.6, 0.5, TEAL, bevel=0.04, seg=1, cell='gloss')
    p.box(cx - 2.0, SLAB + 0.6, cz + 0.3, 0.72, 0.08, 0.52, WHITE, bevel=0.02, seg=1)
    staff(B, 5, 'cashier', cx + 0.7, cz - 0.9, 0)
    B.col(5, -3.1, 1.5, -1.7, 2.9)
    B.col(5, 1.9, 1.7, 3.3, 3.1)
    # queue: from the counter front toward the front-right
    B.q([(0.4, cz + 1.1), (0.9, cz + 1.95), (1.5, cz + 2.7), (2.2, cz + 3.35), (3.0, cz + 3.75), (3.8, cz + 4.05)],
        (0.2, cz))
    return B


# ====================================================================== 2. Food Truck (4)
def truck():
    B = Biz('truck', 4)
    plot_base(B, 'asphalt', '#73788a', grass_back=1.6)
    pl = B.plot
    for x in (-3.0, 3.0):
        pl.ribbon([(x, -2.4), (x, 1.6)], 0.12, SLAB + 0.008, '#f4f4f4', ao=False)
    pl.ribbon([(-3.0, -2.4), (3.0, -2.4)], 0.12, SLAB + 0.008, '#f4f4f4', ao=False)
    for x in (-4.0, -2.8, 2.8, 4.0):
        K.planter(pl, x, -3.35, 1.0, 0.7, '#e9e1d3', LEAF, y=SLAB, h=0.4)
    lot(B)
    tx, tz = -0.4, -1.0   # truck centre; runs along x, hatch on its +z side

    def body(p, painted):
        main = TEAL if painted else '#eef1f4'
        cab = TEAL_D if painted else '#cfd6de'
        with frame(p, tx, tz, 0, SLAB):
            p.box(-0.7, 0.62, 0, 4.4, 2.5, 2.3, main, bevel=0.14, seg=2, cell='satin')
            p.box(2.15, 0.62, 0, 1.4, 1.55, 2.2, cab, bevel=0.16, seg=2, cell='satin')
            p.box(2.6, 1.55, 0, 0.5, 0.55, 1.9, '#a9dcff', cell='gloss', R=rot(0, 0, -20), pos=(2.62, 1.6, 0))
            for s in (-1, 1):
                p.box(2.05, 1.5, s * 1.105, 0.75, 0.5, 0.02, '#a9dcff', cell='gloss')
            p.box(0.0, 0.45, 0, 5.9, 0.22, 2.0, DARK)
            p.box(2.88, 0.55, 0, 0.14, 0.3, 2.0, CHROME, cell='chrome')
            p.box(-2.95, 0.55, 0, 0.12, 0.25, 2.0, CHROME, cell='chrome')
            for s in (-1, 1):
                p.box(2.87, 0.95, s * 0.75, 0.04, 0.18, 0.32, '#ffffff', cell='g_bulb', mat=1, ao=False)
                p.box(-2.92, 1.0, s * 0.85, 0.04, 0.22, 0.2, '#ffffff', cell='g_red', mat=1, ao=False)
            for wx in (-2.1, 0.3, 2.0):
                for s in (-1, 1):
                    p.cyl(0, 0, 0, 0.48, 0.34, '#26262c', seg=14, pos=(wx, 0.48, s * 1.0), R=rot(0, 90))
                    p.cyl(0, 0, 0, 0.24, 0.345, '#d8dde4', seg=10, pos=(wx, 0.48, s * 1.0), R=rot(0, 90),
                          cell='chrome')
            if painted:
                for s in (-1, 1):
                    p.box(-0.7, 0.95, s * 1.16, 4.4, 0.18, 0.02, ORA)
                p.box(2.15, 0.95, 1.105, 1.4, 0.14, 0.02, ORA)
                p.box(-0.7, 3.12, 0, 4.45, 0.08, 2.35, ORA, bevel=0.02, seg=1)
            # serving hatch (+z side) with counter, open flap and interior
            p.plane_uv(-0.9, 1.45, 1.12, 2.3, 1.0, 'win_lit', mat=1)
            p.box(-0.9, 1.4, 1.2, 2.5, 0.07, 0.36, '#c4c9d0', cell='metal')
            p.box(0, 0, 0, 2.5, 0.05, 0.75, main, R=rot(0, -35), pos=(-0.9, 2.55, 1.45))
            p.box(0, 0, 0, 2.4, 0.03, 0.66, '#ffffff', cell='g_bulb', mat=1, ao=False, R=rot(0, -35),
                  pos=(-0.9, 2.53, 1.44))
            for dx, col in ((-1.6, RED), (-1.45, YEL)):
                p.cyl(dx, 1.47, 1.25, 0.05, 0.2, col, seg=6, cell='gloss')

    p = B.p(1, until=1)
    body(p, False)
    p = B.p(2)
    body(p, True)
    with frame(p, tx, tz, 0, SLAB):
        p.sign(-0.9, 0.98, 1.17, 2.6, 0.65, 'truck_side', depth=0.012)
        p.sign(-0.7, 1.4, -1.17, 3.0, 0.75, 'truck_side', depth=0.012, yaw=180)
        p.sign(2.15, 0.85, 1.115, 0.5, 0.5, 'badge', depth=0.012)
        p.cyl(-0.7, 3.2, 0, 0.14, 0.18, DARK, seg=6)
    roof_burger(B, 2, tx - 0.7, tz, SLAB + 3.38, 0.6)
    staff(B, 1, 'chef', tx - 0.9, tz + 0.3, 0, y=SLAB + 0.62)
    B.col(1, tx - 3.0, tz - 1.2, tx + 2.95, tz + 1.25)
    # ---- s3: awning over the hatch, tables, A-frame menu
    p = B.p(3)
    K.awning(p, tx - 0.9, SLAB + 3.0, tz + 2.2, 2.9, 1.7, ORA, WHITE, n=8, drop=0.45)
    for s in (-1, 1):
        p.cyl(tx - 0.9 + s * 1.4, SLAB, tz + 3.0, 0.04, 2.55, CHROME, seg=6, cell='chrome')
    K.table(p, -3.6, 2.4, chair=ORA, y=SLAB)
    K.table(p, 3.4, 2.2, chair=TEAL, y=SLAB)
    with frame(p, 1.8, 1.6, -25, SLAB):
        for side in (1, -1):
            with frame(p, 0, side * 0.12, 0 if side > 0 else 180):
                p.sign(0, 0, 0, 0.75, 1.0, 'menu_chalk', depth=0.04, back=WOOD, pitch=-9)
    B.col(3, -4.3, 1.7, -2.9, 3.1)
    B.col(3, 2.7, 1.5, 4.1, 2.9)
    # ---- s4: string lights, neon sign, fries cart with parasol, second cook
    p = B.p(4)
    for x in (-4.6, 4.6):
        p.cyl(x, SLAB, 3.4, 0.06, 3.3, DARK, seg=6)
    K.string_lights(p, (-4.6, SLAB + 3.25, 3.4), (4.6, SLAB + 3.25, 3.4), 0.55, n=12, bulb='g_warm')
    K.string_lights(p, (-4.6, SLAB + 3.25, 3.4), (tx - 2.9, SLAB + 3.0, tz + 1.0), 0.35, n=6)
    K.string_lights(p, (4.6, SLAB + 3.25, 3.4), (tx + 1.5, SLAB + 2.3, tz + 1.0), 0.35, n=6)
    K.sign_box(p, tx - 0.9, SLAB + 3.25, tz + 0.2, 1.6, 0.6, 'neon_open', frame_c='#2a2236', depth=0.12, mat=1)
    fx, fz = 3.6, -1.2
    with frame(p, fx, fz, 0, SLAB):
        p.box(0, 0.3, 0, 1.4, 0.65, 0.8, TEAL, bevel=0.05, seg=1, cell='satin')
        p.box(0, 0.95, 0, 1.5, 0.06, 0.9, ORA, bevel=0.02, seg=1)
        p.box(-0.3, 1.0, -0.05, 0.6, 0.2, 0.45, '#c4c9d0', cell='metal')
        for i in range(7):
            p.box(-0.48 + i * 0.06, 1.1, -0.05 + (i % 2) * 0.06, 0.035, 0.16, 0.035, '#ffd23f', cell='satin')
        p.sign(0.35, 0.34, 0.41, 0.44, 0.44, 'badge', depth=0.015)
        for s_ in (-1, 1):
            p.cyl(0, 0, 0, 0.22, 0.08, DARK, seg=10, pos=(s_ * 0.74, 0.25, 0), R=rot(0, 0, 90))
    K.umbrella(p, fx + 0.5, fz - 0.25, 2.1, 1.05, TEAL, ORA, n=10, y=SLAB)
    staff(B, 4, 'cashier', fx - 0.1, fz - 0.75, 0)
    B.col(4, fx - 0.8, fz - 0.5, fx + 0.8, fz + 0.5)
    B.q([(tx - 0.6, tz + 2.1), (tx - 0.3, tz + 3.0), (tx + 0.2, tz + 3.8), (tx + 0.9, tz + 4.4), (tx + 1.7, tz + 4.7),
         (tx + 2.5, tz + 4.9)], (tx - 0.9, tz + 1.0))
    return B


# ====================================================================== 3. Fast Food (4)
def fast_food():
    B = Biz('fastFood', 4)
    plot_base(B, 'pave', '#f3ece0')
    pl = B.plot
    tiled(pl, 2.6, -5.8, 5.8, 1.2, SLAB + 0.004, 'asphalt', '#73788a', var=0.04)
    for z in (-4.4, -2.0, 0.4):
        pl.ribbon([(2.8, z), (5.6, z)], 0.1, SLAB + 0.01, '#f4f4f4', ao=False)
    for x in (-5.4, 5.4):
        K.planter(pl, x, 5.3, 0.9, 0.9, '#e23b4a', LEAF, y=SLAB, flowers=['#ffffff'])
    lot(B)
    bx, bz, W, D, Hh = -1.0, -2.3, 7.0, 6.0, 4.2
    fz = bz + D / 2
    dx = bx + 1.25  # door
    # ---- s1: diner building
    p = B.p(1)
    with frame(p, 0, 0, 0, SLAB):
        p.box(bx, 0, bz, W, Hh, D, WHITE, bevel=0.06, seg=1, cell='satin')
        p.box(bx, 0, bz, W + 0.1, 0.6, D + 0.1, RED, bevel=0.04, seg=1, cell='satin')
        p.box(bx, Hh, bz, W + 0.3, 0.8, D + 0.3, RED, bevel=0.05, seg=1, cell='satin')
        p.box(bx, Hh + 0.8, bz, W + 0.4, 0.14, D + 0.4, WHITE, bevel=0.03, seg=1)
        p.box(bx, Hh + 0.85, bz, W - 0.2, 0.12, D - 0.2, '#cfc8bb')
        p.sign(bx - 0.5, Hh + 0.07, fz + 0.16, 5.6, 0.66, 'fascia', depth=0.02)
        for wx in (-2.4, -0.6):
            K.window(p, bx + wx, 0.95, fz + 0.02, 1.6, 2.1, 'lit', frame_c=RED, mull=(2, 1), sill=False)
        K.door(p, dx, 0.0, fz + 0.04, 1.5, 2.5, RED, double=True)
        K.awning(p, dx, 3.4, fz + 0.75, 2.2, 1.3, RED, WHITE, n=6, drop=0.35)
        p.box(bx + 2.95, 0.4, fz + 0.06, 0.9, 2.6, 0.04, '#d6dce4')     # menu lightbox
        p.sign(bx + 2.95, 1.2, fz + 0.09, 0.8, 0.8, 'dt_menu', depth=0.02, mat=1)
        for wz in (-1.5, 0.6):
            with frame(p, bx + W / 2 + 0.02, bz + wz, 90):
                K.window(p, 0, 1.0, 0, 1.6, 1.9, 'lit', frame_c=RED, mull=(2, 1), sill=False)
        K.hvac(p, bx - 2.0, Hh + 0.9, bz - 1.0, 1.0)
        K.hvac(p, bx + 1.8, Hh + 0.9, bz - 1.5, 0.8)
        p.cyl(bx + 3.0, Hh + 0.9, bz - 2.0, 0.2, 0.9, CHROME, seg=8, cell='chrome')
    B.put(1, 'prop_bench', bx - 2.4, fz + 1.4, 0, y=SLAB)
    B.put(1, 'prop_bin', bx + 3.6, fz + 1.2, 0, y=SLAB)
    staff(B, 1, 'cashier', bx + 1.0, bz + 1.6, 0, y=SLAB)
    B.col(1, bx - W / 2 - 0.2, bz - D / 2 - 0.2, bx + W / 2 + 0.2, fz + 0.3)
    # ---- s2: pole sign + patio with umbrellas
    p = B.p(2)
    px, pz = 4.6, 3.6
    with frame(p, px, pz, -15, SLAB):
        p.box(0, 0, 0, 0.6, 0.4, 0.6, '#c4c9d0', bevel=0.04, seg=1, cell='metal')
        p.cyl(0, 0.4, 0, 0.16, 4.6, '#d8dde4', seg=10, cell='chrome')
    K.sign_box(p, px, SLAB + 4.7, pz, 1.4, 1.96, 'pole_sign', frame_c=WHITE, depth=0.24, bulbs=7, yaw=-15)
    for (x, z, c1, c2) in ((-4.4, 2.6, RED, WHITE), (-1.6, 3.4, YEL, RED)):
        K.table(p, x, z, chairs=3, chair=c1 if c1 != WHITE else RED, umb=(c1, c2), y=SLAB)
    p.box(-3.0, SLAB, 4.9, 5.0, 0.5, 0.3, WHITE, bevel=0.04, seg=1)  # patio low wall
    for i in range(5):
        p.sphere(-5.0 + i * 1.0, SLAB + 0.65, 4.9, 0.3, LEAF, seg=7, rings=4, sy=0.8, cell='leaf')
    B.col(2, -5.2, 1.9, -0.8, 4.2)
    B.col(2, px - 0.4, pz - 0.4, px + 0.4, pz + 0.4)
    # ---- s3: dining-room annex with lit windows; queue doubles
    p = B.p(3)
    # glass conservatory (dining annex) on the left side of the building, x -5.8..-4.5
    with frame(p, -5.15, -2.0, 0, SLAB):
        p.box(0, 0, 0, 1.3, 0.5, 5.0, RED, bevel=0.03, seg=1)
        p.box(0, 0.5, 0, 1.2, 2.6, 4.9, '#2a3a48')
        p.box(0, 3.1, 0, 1.5, 0.35, 5.2, RED, bevel=0.03, seg=1)
        with frame(p, -0.62, 0, -90):
            for i in range(3):
                K.window(p, -1.6 + i * 1.6, 0.6, 0.0, 1.4, 2.3, 'lit', frame_c=RED, sill=False, depth=0.05)
        K.window(p, 0, 0.6, 2.47, 1.05, 2.3, 'lit', frame_c=RED, sill=False, depth=0.05)
        p.box(0, 3.45, 0, 1.1, 0.08, 4.8, '#a9dcff', cell='gloss')
    for wx in (-2.4, -0.6):  # brighter windows on the main building (customers inside)
        p.sign(bx + wx, SLAB + 1.05, fz + 0.05, 1.55, 1.9, 'win_lit', depth=0.01, mat=1)
    B.col(3, -5.9, -4.6, -4.4, 0.6)
    # ---- s4: roof burger, neon brand sign, mascot statue
    p = B.p(4)
    with frame(p, 0, 0, 0, SLAB):
        p.cyl(bx - 0.4, Hh + 0.95, bz - 0.4, 1.3, 0.35, RED, seg=18, cell='satin')
        p.cyl(bx - 0.4, Hh + 1.3, bz - 0.4, 0.25, 0.5, DARK, seg=8)
        for s in (-1, 1):
            p.box(bx + 1.2 + s * 1.9, Hh + 0.9, bz + 2.2, 0.1, 0.5, 0.1, DARK)
    roof_burger(B, 4, bx - 0.4, bz - 0.4, SLAB + Hh + 1.8, 1.25)
    K.sign_box(p, bx + 1.2, SLAB + Hh + 1.35, bz + 2.2, 4.2, 1.05, 'neon_brand', frame_c='#2a2236', depth=0.14, mat=1)
    mx, mz = 2.2, 4.8
    with frame(p, mx, mz, -20, SLAB):
        p.box(0, 0, 0, 1.2, 0.7, 1.2, RED, bevel=0.06, seg=1, cell='satin')
        p.box(0, 0.7, 0, 1.3, 0.1, 1.3, YEL, bevel=0.03, seg=1)
        G.burger(p, 0, 0.8, 0, 1.25, seg=14)
        hy = 0.8 + 1.25 * 0.68
        for s in (-1, 1):
            p.sphere(s * 0.2, hy, 0.55, 0.14, '#ffffff', seg=10, rings=5, ao=False)
            p.sphere(s * 0.2, hy, 0.66, 0.07, '#1c1c22', seg=8, rings=4, ao=False)
            beam(p, (s * 0.62, 1.25, 0), (s * 0.95, 1.9, 0.1), 0.08, '#ffffff', seg=6)
            p.sphere(s * 0.98, 1.98, 0.1, 0.16, '#ffffff', seg=8, rings=4)
        p.box(0, hy - 0.32, 0.6, 0.3, 0.05, 0.04, '#8a3b2c')
    B.col(4, mx - 0.7, mz - 0.7, mx + 0.7, mz + 0.7)
    B.q([(dx, fz + 1.0), (dx + 0.3, fz + 1.9), (dx + 0.9, fz + 2.6), (dx + 1.7, fz + 3.0), (dx + 2.6, fz + 3.3),
         (dx + 3.4, fz + 3.6)], (dx, fz))
    return B


# ====================================================================== 4. Drive-Thru (4)
def drive_thru():
    B = Biz('driveThru', 4)
    hw, hd = B.w / 2, B.d / 2
    plot_base(B, 'grass', '#86d15f')
    pl = B.plot
    tiled(pl, 1.4, -7.6, 6.6, -2.6, SLAB + 0.004, 'pave', '#f1e7d6')   # staff/walk-up yard east of the booth
    for i in range(7):  # flowers on the island inside the lanes
        a = i / 6
        pl.sphere(-0.9 + a * 1.8, SLAB + 0.12, 7.2 + 0.2 * math.sin(a * 6), 0.2,
                  ('#ff5a8a', '#ffd23f', '#ffffff')[i % 3], seg=6, rings=3, sy=0.7)
    lot(B)
    bx, bz = -2.4, -4.6
    W, D, Hh = 6.4, 4.6, 3.8
    # nested U lanes: enter at the front-right, pass the pickup window westbound, leave at the front-left
    wz = bz + D / 2 + 1.7          # lane 1 centre in front of the window (z -0.6)
    wz2 = wz + 2.7                 # lane 2 (outer queue lane), 2.7 m further out

    def u_lane(xr, z, r, n=4):
        pts = [(xr, hd + 0.1)]
        for i in range(n + 1):        # right corner: north-bound -> west-bound
            a = -math.pi / 2 * i / n
            pts.append((xr - r + r * math.cos(a), z + r + r * math.sin(a)))
        for i in range(n + 1):        # left corner: west-bound -> south-bound
            a = -math.pi / 2 - math.pi / 2 * i / n
            pts.append((-xr + r + r * math.cos(a), z + r + r * math.sin(a)))
        return pts + [(-xr, hd + 0.1)]

    lane1 = u_lane(5.2, wz, 1.5)
    lane2 = u_lane(2.5, wz2, 1.3)

    def lane(p, pts, arrows, y=SLAB + 0.006):
        p.ribbon(pts, 2.6, y, '#5c6170', ao=False)
        for side in (-1, 1):
            edge = []
            for i, (x, z) in enumerate(pts):
                a = pts[max(0, i - 1)]
                b = pts[min(len(pts) - 1, i + 1)]
                tx_, tz_ = b[0] - a[0], b[1] - a[1]
                L = math.hypot(tx_, tz_)
                edge.append((x - tz_ / L * 1.22 * side, z + tx_ / L * 1.22 * side))
            p.ribbon(edge, 0.12, y + 0.004, YEL, ao=False)
        for (x, z), yaw in arrows:
            V = [(-0.2, 0, 0.6), (0.2, 0, 0.6), (0.2, 0, -0.1), (0.45, 0, -0.1), (0, 0, -0.7), (-0.45, 0, -0.1),
                 (-0.2, 0, -0.1)]
            p.add(V, [(6, 2, 1, 0), (6, 5, 4, 3, 2)], '#ffffff', pos=(x, y + 0.006, z), R=rot(yaw), ao=False)

    # ---- s1: booth + lane 1 + lamp
    p = B.p(1)
    lane(p, lane1, [((5.2, 5.6), 0), ((5.2, 2.4), 0), ((1.6, wz), 90), ((-5.2, 3.0), 180), ((-5.2, 6.0), 180)])
    with frame(p, 0, 0, 0, SLAB):
        p.box(bx, 0, bz, W, Hh, D, YEL, bevel=0.06, seg=1, cell='satin')
        p.box(bx, 0, bz, W + 0.1, 0.55, D + 0.1, RED, bevel=0.04, seg=1, cell='satin')
        p.box(bx, Hh, bz, W + 0.4, 0.7, D + 0.4, RED, bevel=0.05, seg=1, cell='satin')
        p.box(bx, Hh + 0.7, bz, W + 0.5, 0.12, D + 0.5, WHITE, bevel=0.03, seg=1)
        fz = bz + D / 2
        K.window(p, bx - 1.2, 1.1, fz + 0.02, 1.9, 1.4, 'lit', frame_c=RED, mull=(2, 1), sill=False)
        p.box(bx - 1.2, 1.0, fz + 0.22, 2.2, 0.08, 0.45, CHROME, cell='chrome')   # pickup shelf
        K.window(p, bx + 1.5, 1.4, fz + 0.02, 1.6, 1.2, 'lit', frame_c=RED, sill=False)
        with frame(p, bx + W / 2 + 0.02, bz, 90):   # walk-up door on the east wall, facing the yard
            K.door(p, 0, 0, 0.02, 1.2, 2.4, RED)
        p.box(bx - 1.8, Hh + 0.82, bz - 0.6, 1.0, 0.6, 0.9, '#c4c9d0', bevel=0.03, seg=1, cell='metal')
    K.sign_box(p, bx + 0.6, SLAB + Hh + 0.85, bz - 0.4, 3.2, 1.07, 'dt_sign', frame_c=RED, depth=0.16)
    B.put(1, 'prop_lamp', 6.2, -7.2, 180, y=SLAB)
    staff(B, 1, 'cashier', bx - 1.2, bz + 1.2, 0, y=SLAB)
    B.col(1, bx - W / 2 - 0.2, bz - D / 2 - 0.2, bx + W / 2 + 0.2, bz + D / 2 + 0.3)
    B.paths['dt_lane1'] = (lane1, False, 1)
    # ---- s2: illuminated menu board + speaker, picnic table, bin
    p = B.p(2)
    mx, mz = 6.6, 1.0
    with frame(p, mx, mz, -90, SLAB):
        for s in (-1, 1):
            p.box(s * 0.75, 0, 0, 0.14, 1.1, 0.14, DARK)
    K.sign_box(p, mx, SLAB + 1.1, mz, 1.7, 1.06, 'dt_menu', frame_c=DARK, depth=0.14, mat=1, yaw=-90)
    with frame(p, 6.3, 3.0, -90, SLAB):
        p.box(0, 0, 0, 0.3, 1.25, 0.3, RED, bevel=0.03, seg=1, cell='satin')
        p.box(0, 1.0, 0.0, 0.36, 0.32, 0.36, DARK, bevel=0.03, seg=1)
    K.table(p, 4.2, -6.3, chairs=3, umb=(YEL, RED), y=SLAB)
    B.put(2, 'prop_bin', 1.8, -7.3, 0, y=SLAB)
    B.col(2, mx - 0.2, mz - 0.9, mx + 0.2, mz + 0.9)
    B.col(2, 3.5, -7.0, 4.9, -5.6)
    # ---- s3: second lane + menu board 2
    p = B.p(3)
    lane(p, lane2, [((2.5, 6.2), 0), ((0.0, wz2), 90), ((-2.5, 6.2), 180)], y=SLAB + 0.002)
    K.sign_box(p, 0.85, SLAB + 1.1, 4.6, 1.3, 0.81, 'dt_menu', frame_c=DARK, depth=0.14, mat=1, yaw=90)
    with frame(p, 0.85, 4.6, 90, SLAB):
        for s in (-1, 1):
            p.box(s * 0.55, 0, 0, 0.14, 1.1, 0.14, DARK)
    B.col(3, 0.65, 3.9, 1.05, 5.3)
    B.paths['dt_lane2'] = (lane2, False, 3)
    # ---- s4: pickup canopy + lights, giant fries, big arrow sign, flags
    p = B.p(4)
    fz = bz + D / 2
    K.awning(p, bx - 1.2, SLAB + 3.3, fz + 1.0, 3.4, 1.8, RED, YEL, n=8, drop=0.4)
    for i in range(10):
        p.sphere(bx - 2.8 + i * 0.36, SLAB + 2.5, fz + 1.9, 0.06, '#ffffff', seg=6, rings=3, cell='g_bulb', mat=1,
                 ao=False)
    fx, fzz, fy = bx + 1.6, bz + 0.2, SLAB + Hh + 0.82
    with frame(p, fx, fzz, 0, fy):
        p.box(0, 0, 0, 1.6, 1.0, 1.1, RED, bevel=0.08, seg=1, cell='satin')
        p.box(0, 1.0, 0, 1.9, 0.75, 1.3, RED, bevel=0.1, seg=1, cell='satin')
        p.sign(0, 0.55, 0.66, 1.0, 1.0, 'badge', depth=0.02)
        for i in range(18):
            u = (i % 6) / 5 - 0.5
            w_ = (i // 6) / 2 - 0.5
            hh = 1.1 + 0.5 * ((i * 7) % 5) / 4
            p.box(0, 0, 0, 0.2, hh, 0.2, '#ffcf3a', cell='satin', pos=(u * 1.5, 1.2, w_ * 0.85),
                  R=rot(i * 23, (i % 3 - 1) * 9, ((i * 5) % 3 - 1) * 10))
    ax_, az_ = -0.1, 6.2
    for s in (-1, 1):
        p.cyl(ax_ + s * 0.8, SLAB, az_, 0.08, 1.6, DARK, seg=8)
    K.sign_box(p, ax_, SLAB + 1.5, az_, 2.0, 0.67, 'dt_sign', frame_c=RED, depth=0.14, bulbs=8)
    arrow = [(-1.0, 0.24), (0.3, 0.24), (0.3, 0.6), (1.1, 0.0), (0.3, -0.6), (0.3, -0.24), (-1.0, -0.24)]
    V = [(x, y, 0) for x, y in arrow] + [(x, y, -0.24) for x, y in arrow]
    n = len(arrow)
    F = [(6, 5, 1, 0), (5, 4, 3, 2, 1)]
    Fb = [(n, n + 1, n + 5, n + 6), (n + 1, n + 2, n + 3, n + 4, n + 5)]
    sides = [((i + 1) % n, n + (i + 1) % n, n + i, i) for i in range(n)]
    p.add(V, F, '#ffffff', cell='g_warm', mat=1, pos=(ax_ + 0.1, SLAB + 2.95, az_ + 0.12), ao=False)
    p.add(V, Fb + sides, RED, pos=(ax_ + 0.1, SLAB + 2.95, az_ + 0.12), ao=False)
    for x, z, reg in ((-6.4, -7.2, 'flag_yellow'), (6.6, -3.0, 'flag_red'), (-6.6, -2.6, 'flag_teal')):
        p.cyl(x, SLAB, z, 0.05, 3.6, '#e9edf2', seg=6, cell='chrome')
        p.sphere(x, SLAB + 3.6, z, 0.08, GOLD, seg=6, rings=3, cell='metal')
        p.sign(x + 0.6, SLAB + 2.6, z, 1.15, 0.78, reg, depth=0.02, both=True)
    B.col(4, ax_ - 1.0, az_ - 0.2, ax_ + 1.0, az_ + 0.2)
    ex = bx + W / 2
    B.q([(ex + 1.0, bz), (ex + 1.9, bz + 0.1), (ex + 2.8, bz + 0.3)], (ex, bz))
    return B


# ====================================================================== 5. Premium Burger House (4)
def premium():
    B = Biz('premiumHouse', 4)
    plot_base(B, 'herring', '#d8c7ad', curb='#b3a898')
    pl = B.plot
    for x in (-6.2, 6.2):
        pl.box(x, SLAB, -3.0, 0.9, 0.9, 6.0, '#3f8f4a', bevel=0.3, seg=2, cell='leaf')
    lot(B)
    bx, bz, W, D, Hh = 0.0, -3.4, 10.0, 6.4, 7.6
    fz = bz + D / 2
    brick = '#b4553a'
    # ---- s1: two-storey brick house, walnut storefront, brass sign
    p = B.p(1)
    with frame(p, 0, 0, 0, SLAB):
        K.tiled_box(p, bx, 0, bz, W, Hh, D, 'brick', brick, T=2.0, seed=5)
        p.box(bx, Hh, bz, W + 0.5, 0.5, D + 0.5, '#f1e4cc', bevel=0.05, seg=1)
        p.box(bx, Hh - 0.25, bz, W + 0.3, 0.25, D + 0.3, '#e2cfae')
        p.box(bx, Hh + 0.5, bz, W - 0.2, 0.1, D - 0.2, '#5a5048')
        p.box(bx, 3.4, fz + 0.06, W + 0.12, 0.3, 0.16, '#f1e4cc')          # floor band
        p.box(bx, 0, fz + 0.06, W - 0.6, 3.3, 0.14, WOOD_D, cell='satin')  # walnut storefront
        for wx in (-3.3, -1.5, 1.5, 3.3):
            K.window(p, bx + wx, 0.7, fz + 0.14, 1.4, 2.1, 'lit', frame_c=GOLD, mull=(1, 2), sill=False, depth=0.08)
        K.door(p, bx, 0.0, fz + 0.15, 1.6, 2.7, '#1d3a2e', frame_c=GOLD, double=True)
        K.sign_box(p, bx, 3.75, fz + 0.12, 5.2, 1.3, 'ph_sign', frame_c=GOLD, depth=0.14)
        for wx in (-3.8, -1.3, 1.3, 3.8):
            K.window(p, bx + wx, 4.4, fz + 0.01, 1.25, 1.95, 'lit' if wx in (-1.3, 3.8) else 'glass',
                     frame_c='#f1e4cc', mull=(2, 2), lintel='#f1e4cc')
        for sx in (-1, 1):  # brass lanterns beside the door
            p.box(bx + sx * 1.25, 2.0, fz + 0.3, 0.26, 0.42, 0.26, BRASS, cell='metal')
            p.box(bx + sx * 1.25, 2.05, fz + 0.3, 0.2, 0.32, 0.27, '#ffffff', cell='g_warm', mat=1, ao=False)
        p.box(bx + 2.8, Hh + 0.6, bz - 1.4, 0.8, 1.6, 0.8, '#9a4632', bevel=0.03, seg=1)
        p.box(bx + 2.8, Hh + 2.2, bz - 1.4, 0.95, 0.12, 0.95, '#f1e4cc')
    staff(B, 1, 'doorman', bx + 1.3, fz + 0.9, 0, y=SLAB)
    B.col(1, bx - W / 2 - 0.2, bz - D / 2 - 0.2, bx + W / 2 + 0.2, fz + 0.4)
    # ---- s2: terrace: deck, white umbrellas, planters
    p = B.p(2)
    tiled(p, -6.2, 0.9, -1.3, 5.6, SLAB + 0.125, 'planks', '#a66a3c', var=0.05)
    tiled(p, 1.3, 0.9, 6.2, 5.6, SLAB + 0.125, 'planks', '#a66a3c', var=0.05)
    for x0, x1 in ((-6.2, -1.3), (1.3, 6.2)):
        p.box((x0 + x1) / 2, SLAB, 3.25, x1 - x0, 0.12, 4.7, '#7a4a2a')
        for (x, z) in ((x0 + 1.3, 2.4), (x1 - 1.3, 4.2)):
            K.table(p, x, z, top=WHITE, chair='#1d3a2e', umb=('#f4ead8', '#f4ead8'), y=SLAB + 0.12)
        for x in (x0 + 0.4, x1 - 0.4):
            K.planter(p, x, 5.3, 0.6, 0.6, '#1d3a2e', LEAF, y=SLAB + 0.12, h=0.6)
    B.col(2, -6.2, 1.6, -1.3, 5.6)
    B.col(2, 1.3, 1.6, 6.2, 5.6)
    # ---- s3: red carpet, brass stanchions, green canopy; taxi waiting
    p = B.p(3)
    p.quad(0, SLAB + 0.02, 3.6, 1.8, 5.6, '#d02a2a', ao=False)
    rope_posts(p, [(-1.15, 1.6), (-1.15, 3.4), (-1.15, 5.6)])
    rope_posts(p, [(1.15, 1.6), (1.15, 3.4), (1.15, 5.6)])
    with frame(p, 0, fz + 1.6, 0, SLAB):
        p.box(0, 3.0, 0, 2.6, 0.2, 3.2, '#1d3a2e', bevel=0.06, seg=1, cell='satin')
        p.box(0, 3.2, 1.55, 2.62, 0.3, 0.1, GOLD, cell='metal')
        for sx in (-1, 1):
            p.cyl(sx * 1.2, 0, 1.5, 0.05, 3.0, BRASS, seg=6, cell='metal')
    B.put(3, 'prop_car_yellow', 4.6, 6.3, 90, y=SLAB)
    # ---- s4: rooftop garden with string lights + gold burger
    p = B.p(4)
    with frame(p, 0, 0, 0, SLAB + Hh + 0.6):
        for x in (-3.6, -1.2, 1.2, 3.6):
            K.planter(p, bx + x, bz + 2.4, 1.6, 0.8, '#7a4a2a', LEAF, flowers=['#ff5a8a', '#ffffff'])
        for sx in (-1, 1):
            p.cyl(bx + sx * 4.6, 0, bz + 2.8, 0.05, 2.4, DARK, seg=6)
            p.cyl(bx + sx * 4.6, 0, bz - 2.8, 0.05, 2.4, DARK, seg=6)
        K.string_lights(p, (bx - 4.6, 2.35, bz + 2.8), (bx + 4.6, 2.35, bz + 2.8), 0.4, n=12, bulb='g_warm')
        K.string_lights(p, (bx - 4.6, 2.35, bz - 2.8), (bx + 4.6, 2.35, bz - 2.8), 0.4, n=12, bulb='g_warm')
        p.cyl(bx - 1.6, 0, bz - 0.6, 1.0, 0.3, GOLD, seg=16, cell='metal')
    B.put(4, 'prop_burger_giant', bx - 1.6, bz - 0.6, 0, y=SLAB + Hh + 0.9, s=1.0, tag='spin')
    B.q([(0.0, fz + 1.4), (0.0, fz + 2.3), (0.0, fz + 3.2), (0.0, fz + 4.1), (0.0, fz + 5.0), (0.0, fz + 5.9)],
        (0.0, fz))
    return B


# ====================================================================== 6. Factory (4)
def factory():
    B = Biz('factory', 4)
    plot_base(B, 'plate', '#c3c9d1', curb='#ffc62e')
    pl = B.plot
    for z in (4.6, 7.8):
        pl.ribbon([(-9.6, z), (9.6, z)], 0.2, SLAB + 0.01, YEL, ao=False)
    lot(B)

    def hall(p, x, z, w, d, h, wall, trim=YEL, teeth=4, roof='#dfe5ec'):
        with frame(p, x, z, 0, SLAB):
            p.box(0, 0, 0, w, h, d, wall, bevel=0.05, seg=1, cell='satin')
            p.box(0, 0, 0, w + 0.1, 0.7, d + 0.1, '#5b6c80', bevel=0.03, seg=1)
            p.box(0, h - 0.4, d / 2 + 0.05, w + 0.06, 0.4, 0.1, trim)
            tw = w / teeth
            for i in range(teeth):  # sawtooth roof
                x0 = -w / 2 + i * tw
                V = [(x0, h, -d / 2), (x0 + tw, h, -d / 2), (x0 + tw, h, d / 2), (x0, h, d / 2),
                     (x0, h + 1.4, -d / 2), (x0, h + 1.4, d / 2)]
                F = [(0, 4, 5, 3), (4, 1, 2, 5), (0, 1, 4), (3, 5, 2)]
                p.add(V, F, [roof, shade(roof, 0.92), wall, wall], cell='metal')
                p.box(x0 + 0.06, h + 0.1, 0, 0.06, 1.2, d - 0.2, '#a9dcff', cell='gloss')
            for i in range(teeth):
                K.window(p, -w / 2 + tw * (i + 0.5), h - 1.9, d / 2 + 0.02, tw * 0.6, 1.0, 'glass', frame_c=trim,
                         mull=(3, 1), sill=False)

    # ---- s1: main hall, roller door, sign, office door, forklift crate stack
    p = B.p(1)
    hx, hz, hw, hd, hh = -2.6, -3.0, 12.0, 9.0, 6.4
    hall(p, hx, hz, hw, hd, hh, '#2f6fc0')
    with frame(p, hx, hz + hd / 2, 0, SLAB):
        p.sign(-2.4, 0.6, 0.06, 4.0, 3.6, 'roller', depth=0.06, back='#30343a')
        p.box(-2.4, 4.25, 0.08, 4.4, 0.22, 0.2, '#30343a')
        p.sign(-2.4, 0.0, 0.1, 4.4, 0.5, 'hazard', depth=0.02)
        K.door(p, 2.0, 0.0, 0.08, 1.2, 2.4, YEL, frame_c='#30343a')
        K.window(p, 4.0, 1.0, 0.03, 1.4, 1.4, 'lit', frame_c=YEL, sill=False)
        K.sign_box(p, 1.6, 4.5, 0.05, 5.6, 1.05, 'factory_sign', frame_c=YEL, depth=0.16)
    for i in range(3):
        p.box(4.6 + i * 0.0, SLAB + i * 0.55, 3.0, 1.4, 0.5, 1.2, '#c98b4a', bevel=0.03, seg=1)
    p.box(4.6, SLAB, 3.0, 1.5, 0.12, 1.3, WOOD_D)
    staff(B, 1, 'worker', 1.2, 2.6, 30, y=SLAB)
    B.col(1, hx - hw / 2 - 0.2, hz - hd / 2 - 0.2, hx + hw / 2 + 0.2, hz + hd / 2 + 0.3)
    B.col(1, 3.8, 2.3, 5.4, 3.7)
    # ---- s2: second hall + conveyor bridge with burgers
    p = B.p(2)
    h2x, h2z = 7.2, -4.4
    hall(p, h2x, h2z, 5.0, 6.6, 5.0, '#e2e6ec', trim='#2f6fc0', teeth=2, roof='#c9d0d8')
    with frame(p, h2x, h2z + 3.3, 0, SLAB):
        p.sign(0, 0.0, 0.06, 2.8, 3.0, 'roller', depth=0.05, back='#30343a')
        p.sign(0, 3.4, 0.06, 1.4, 1.4, 'badge', depth=0.03)
    by = SLAB + 4.0
    p.box(4.15, by, -4.8, 1.3, 1.6, 1.6, '#8b96a3', cell='metal')
    p.box(4.15, by + 1.6, -4.8, 1.5, 0.12, 1.8, YEL)
    p.box(4.15, by + 0.5, -4.0, 1.2, 0.7, 0.02, '#a9dcff', cell='gloss')
    for i in range(3):  # burgers riding the bridge belt, seen through the glass
        G.burger(p, 3.75 + i * 0.4, by + 0.2, -4.3, 0.28, seg=8)
    staff(B, 2, 'worker', 7.6, 0.2, -20, y=SLAB)
    B.col(2, h2x - 2.7, h2z - 3.5, h2x + 2.7, h2z + 3.5)
    # ---- s3: water tower with badge + loading dock + delivery truck
    p = B.p(3)
    tx, tz = -8.4, 4.8
    with frame(p, tx, tz, 0, SLAB):
        for sx in (-1, 1):
            for sz in (-1, 1):
                beam(p, (sx * 0.9, 0, sz * 0.9), (sx * 0.6, 5.0, sz * 0.6), 0.08, '#8b96a3', seg=6, cell='metal')
        beam(p, (-0.9, 1.6, -0.9), (0.9, 3.2, 0.9), 0.04, '#8b96a3', cell='metal')
        beam(p, (0.9, 1.6, -0.9), (-0.9, 3.2, 0.9), 0.04, '#8b96a3', cell='metal')
        p.lathe([(1.35, 5.0), (1.4, 5.3), (1.4, 7.2), (1.3, 7.35), (0.0, 8.3)], 0, 0, 0,
                [RED, RED, RED, RED_D], seg=18, cell='satin')
        p.torus(0, 5.25, 0, 1.45, 0.06, '#8b96a3', seg=18, seg2=4, cell='metal')
        p.sign(0, 5.6, 1.41, 1.5, 1.5, 'badge', depth=0.02)
    B.col(3, tx - 1.0, tz - 1.0, tx + 1.0, tz + 1.0)
    p.box(4.0, SLAB, 1.0, 4.0, 1.1, 1.6, '#8b96a3', bevel=0.04, seg=1, cell='metal')   # loading dock
    p.sign(4.0, SLAB + 0.15, 1.81, 4.0, 0.5, 'hazard', depth=0.02)
    B.put(3, 'prop_car_truck', 4.0, 5.4, 180, y=SLAB)
    staff(B, 3, 'worker', 1.8, 1.4, 0, y=SLAB)
    B.col(3, 2.0, 0.2, 6.0, 1.8)
    B.col(3, 2.9, 2.2, 5.1, 8.6)
    # ---- s4: big rotating roof burger, chimneys with smoke
    p = B.p(4)
    with frame(p, hx, hz, 0, SLAB + hh + 1.4):
        p.cyl(0, 0, 0, 1.6, 0.4, YEL, seg=18, cell='satin')
        p.cyl(0, 0.4, 0, 0.3, 0.6, DARK, seg=8)
    roof_burger(B, 4, hx, hz, SLAB + hh + 2.4, 1.5)
    for (cx_, cz_, ch) in ((-7.4, -6.0, 10.5), (-5.6, -6.4, 9.0)):
        with frame(p, cx_, cz_, 0, SLAB):
            p.cyl(0, 0, 0, 0.55, ch, '#f4f4f4', seg=12, r2=0.42, cell='satin')
            for k in range(3):
                p.cyl(0, ch * (0.3 + 0.25 * k), 0, 0.55 - 0.04 * (1 + 3 * k * 0.3), 0.5, RED, seg=12, cell='satin')
            for k, (dx, dy, r) in enumerate(((0.0, 0.7, 0.7), (0.5, 1.5, 0.9), (1.2, 2.4, 1.1))):
                p.sphere(dx, ch + dy, 0, r, '#ffffff', seg=10, rings=6, sy=0.85, cell='matte', ao=False)
    B.q([(-1.6, 3.4), (-1.6, 4.3), (-1.6, 5.2), (-1.6, 6.1)], (-1.6, 2.0))
    return B


# ====================================================================== 7. Franchise HQ (4)
def franchise():
    B = Biz('franchise', 4)
    plot_base(B, 'bigtile', '#eef2f7', curb='#ffffff')
    pl = B.plot
    for k in range(6):
        pl.quad(-7.0 + k * 2.8, SLAB + 0.008, 0, 0.08, 15.0, '#ffffff', cell='g_cyan', mat=1, ao=False)
    lot(B)
    tx, tz, TW, TD = 0.0, -3.0, 9.0, 8.0

    def tower(p, h, crown=False):
        with frame(p, tx, tz, 0, SLAB):
            p.box(0, 0, 0, TW + 0.4, 1.6, TD + 0.4, NAVY, bevel=0.06, seg=1, cell='gloss')
            for yaw, ww, off in ((0, TW - 0.6, (TD - 0.6) / 2), (90, TD - 0.6, (TW - 0.6) / 2),
                                 (-90, TD - 0.6, (TW - 0.6) / 2)):
                with frame(p, 0, 0, yaw, 1.6):
                    TM._curtain(p, -ww / 2, ww / 2, 0, h - 2.6, off)
            p.box(0, 1.6, -0.1, TW - 0.7, h - 2.6, TD - 0.8, '#2a4a7a')
            n = int((h - 2.6) / 3.0)
            for k in range(1, n + 1):
                p.box(0, 1.6 + k * 3.0 - 0.12, 0, TW, 0.24, TD, '#f4f6fa', cell='gloss')
            for sx in (-1, 1):
                for sz in (-1, 1):
                    p.box(sx * (TW / 2 - 0.2), 1.6, sz * (TD / 2 - 0.2), 0.44, h - 2.4, 0.44, '#f4f6fa', cell='gloss')
            p.box(0, h - 1.0, 0, TW + 0.4, 1.0, TD + 0.4, NAVY, bevel=0.06, seg=1, cell='gloss')
            p.box(0, h - 0.6, TD / 2 + 0.22, TW + 0.3, 0.14, 0.04, '#ffffff', cell='g_cyan', mat=1, ao=False)
            # entrance: canopy + glass doors + HQ sign
            p.box(0, 3.1, TD / 2 + 1.2, 5.2, 0.25, 2.4, '#f4f6fa', bevel=0.05, seg=1, cell='gloss')
            p.box(0, 3.05, TD / 2 + 2.38, 5.2, 0.06, 0.04, '#ffffff', cell='g_cyan', mat=1, ao=False)
            for sx in (-1, 1):
                p.cyl(sx * 2.4, 0, TD / 2 + 2.2, 0.08, 3.1, CHROME, seg=8, cell='chrome')
            K.door(p, 0, 0, TD / 2 + 0.25, 2.4, 2.8, '#2a4a7a', frame_c='#f4f6fa', double=True, step=False)
            K.sign_box(p, 0, h - 3.2, TD / 2 + 0.1, 6.4, 1.4, 'hq_sign', frame_c=NAVY, depth=0.18, mat=1)

    # ---- s1: glass tower (17 m)
    p = B.p(1, until=3)
    tower(p, 17.0)
    K.hvac(p, tx - 2.0, SLAB + 17.0, tz - 1.5, 1.2)
    staff(B, 1, 'doorman', tx + 2.2, tz + TD / 2 + 1.6, 0, y=SLAB)
    B.col(1, tx - TW / 2 - 0.2, tz - TD / 2 - 0.2, tx + TW / 2 + 0.2, tz + TD / 2 + 0.3)
    # ---- s2: globe sculpture with pins + flag row
    p = B.p(2)
    gx, gz = -4.6, 4.6
    with frame(p, gx, gz, 0, SLAB):
        p.cyl(0, 0, 0, 1.1, 0.5, '#f4f6fa', seg=16, cell='gloss')
        p.cyl(0, 0.5, 0, 0.12, 0.6, CHROME, seg=8, cell='chrome')
        u0, v0, u1, v1 = K.TEX.uv('globe')

        def guv(fi, ci, v):
            a = math.atan2(-v[2], v[0])
            return (u0 + (u1 - u0) * ((a / TAU) % 1.0), v0 + (v1 - v0) * (0.5 + math.asin(max(-1, min(1, v[1] / 1.2))) / math.pi))
        prof = [(1.2 * math.sin(math.pi * k / 10), -1.2 * math.cos(math.pi * k / 10)) for k in range(11)]
        prof[0] = (0, prof[0][1])
        prof[-1] = (0, prof[-1][1])
        V, F = [], []
        seg = 20
        for r, yy in prof:
            for i in range(seg + 1):
                a = TAU * i / seg
                V.append((r * math.cos(a), yy, -r * math.sin(a)))
        for k in range(len(prof) - 1):
            for i in range(seg):
                a0 = k * (seg + 1) + i
                F.append((a0, a0 + 1, a0 + seg + 2, a0 + seg + 1))
        p.add(V, F, '#ffffff', uv=lambda fi, ci, v: guv(fi, ci, v), pos=(0, 2.3, 0), cell='satin')
        p.torus(0, 2.3, 0, 1.45, 0.05, GOLD, seg=24, seg2=4, R=rot(0, 70), cell='metal')
        for k in range(7):
            a, b_ = k * 0.9, 0.4 + 0.25 * (k % 3)
            d = (math.cos(a) * math.cos(b_), math.sin(b_), -math.sin(a) * math.cos(b_))
            p.sphere(d[0] * 1.24, 2.3 + d[1] * 1.24, d[2] * 1.24, 0.09, '#ffffff', seg=6, rings=3, cell='g_red', mat=1,
                     ao=False)
    for i, x in enumerate((1.8, 3.6, 5.4, 7.0)):
        p.cyl(x, SLAB, 7.2, 0.05, 4.0, '#e9edf2', seg=6, cell='chrome')
        p.sign(x + 0.55, SLAB + 3.0, 7.2, 1.05, 0.7, ('flag_red', 'flag_yellow', 'flag_teal', 'flag_red')[i],
               depth=0.02, both=True)
    B.col(2, gx - 1.2, gz - 1.2, gx + 1.2, gz + 1.2)
    # ---- s3: airship + kiosk
    B.put(3, 'prop_airship', 3.0, -6.0, -20, y=SLAB + 22.0, tag='bob')
    p = B.p(3)
    with frame(p, 5.6, 2.6, -20, SLAB):
        p.box(0, 0, 0, 2.2, 2.6, 1.6, '#f4f6fa', bevel=0.12, seg=1, cell='gloss')
        p.box(0, 2.6, 0, 2.5, 0.2, 1.9, RED, bevel=0.05, seg=1)
        p.plane_uv(0, 0.9, 0.82, 1.6, 1.1, 'shop_int', mat=1)
        p.sign(0, 2.15, 0.82, 1.8, 0.4, 'shop_tech', depth=0.02)
    B.col(3, 4.4, 1.6, 6.8, 3.6)
    # ---- s4: taller tower (24 m) with crown, spire and fireworks
    p = B.p(4)
    tower(p, 24.0)
    with frame(p, tx, tz, 0, SLAB + 24.0):
        p.box(0, 0, 0, TW - 1.4, 1.6, TD - 1.4, '#f4f6fa', bevel=0.1, seg=1, cell='gloss')
        p.box(0, 0.6, (TD - 1.4) / 2 + 0.02, TW - 1.4, 0.18, 0.03, '#ffffff', cell='g_pink', mat=1, ao=False)
        p.cyl(0, 1.6, 0, 0.35, 1.0, CHROME, seg=10, cell='chrome')
        p.cyl(0, 2.6, 0, 0.12, 4.0, CHROME, seg=8, r2=0.03, cell='chrome')
        p.sphere(0, 6.7, 0, 0.18, '#ffffff', seg=8, rings=4, cell='g_red', mat=1, ao=False)
    for (fx, fy, fz, col) in ((-6.5, 27.0, -2.0, 'g_pink'), (6.0, 29.0, -6.0, 'g_gold'), (-2.5, 31.0, -8.0, 'g_cyan')):
        for k in range(12):
            a = TAU * k / 12
            d = Vector((math.cos(a), math.sin(a) * 0.9, 0.2 * math.sin(3 * a)))
            beam(p, (fx + d.x * 0.35, fy + d.y * 0.35, fz + d.z), (fx + d.x * 1.3, fy + d.y * 1.3, fz + d.z * 2),
                 0.05, '#ffffff', seg=3, cell=col, mat=1, ao=False)
        p.sphere(fx, fy, fz, 0.22, '#ffffff', seg=6, rings=3, cell=col, mat=1, ao=False)
    B.q([(tx + 0.0, tz + TD / 2 + 3.0), (tx + 0.0, tz + TD / 2 + 3.9), (tx + 0.4, tz + TD / 2 + 4.8),
         (tx + 1.0, tz + TD / 2 + 5.6), (tx + 1.8, tz + TD / 2 + 6.2), (tx + 2.6, tz + TD / 2 + 6.7)],
        (tx, tz + TD / 2))
    return B


BUILDERS = [stand, truck, fast_food, drive_thru, premium, factory, franchise]
ID_OF = {'stand': 'stand', 'truck': 'truck', 'fast_food': 'fastFood', 'drive_thru': 'driveThru',
         'premium': 'premiumHouse', 'factory': 'factory', 'franchise': 'franchise'}


# ====================================================================== assembly
def assemble(B, props, empty, linked, tris):
    root = empty(B.id, None, (B.cx, TM.TOP, B.cz), 0)
    root['stageMode'] = 'replace'
    root['stages'] = B.n
    root['district'] = B.district
    plot = B.plot.finish(ao_height=0.4, ao_min=0.75)
    plot.name = f'{B.id}_plot'
    plot.parent = root
    plot['w'], plot['d'] = B.w, B.d
    lt = B.lot.finish(ao_height=0.4, ao_min=0.75)
    lt.name = f'{B.id}_lot'
    lt.parent = root
    parts = {}
    for key, part in sorted(B.parts.items()):
        o = part.finish(ao_height=0.5, ao_min=0.7)
        parts[key] = o.data
        import bpy
        bpy.data.objects.remove(o)
    rep = {'plot': tris(plot), 'lot': tris(lt), 'stages': []}
    for k in range(1, B.n + 1):
        st = empty(f'{B.id}_s{k}', root)
        n = 0
        for (a, b), me in parts.items():
            if a <= k <= b:
                o = linked(f'{B.id}_s{k}_{me.name[len(B.id) + 1:]}', me, st)
                n += _mt(me)
        for j, (a, b, mesh, pos, yaw, s, tag) in enumerate(B.inst):
            if a <= k <= b:
                base = {'spin': 'burger_spin', 'bob': 'airship_bob', 'staff': mesh[5:]}.get(tag, mesh[5:])
                nm = f'{B.id}_s{k}_{base}_{j:02d}'
                linked(nm, props[mesh].data, st, pos, yaw, s)
                n += _mt(props[mesh].data)
        st['colliders'] = [r for (a, b, r) in B.cols if a <= k <= b]
        rep['stages'].append(n + rep['plot'])
    # world-space markers for the town (queue spots, business car paths)
    for i, (x, z, yaw, fs) in enumerate(B.queue):
        TM.BIZ_MARKERS[f'queue_{B.id}_{i}'] = ((B.cx + x, TM.TOP + SLAB, B.cz + z), yaw, {'fromStage': fs,
                                                                                          'business': B.id})
    for name, (pts, loop, fs) in B.paths.items():
        d = TM._path([(B.cx + x, B.cz + z) for x, z in pts], y=TM.TOP + SLAB, loop=loop, speed=3.0,
                     district=B.district)
        d['fromStage'] = fs
        d['business'] = B.id
        TM.BIZ_PATHS[f'car_path_{name}'] = d
    return root, rep


def _mt(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)
