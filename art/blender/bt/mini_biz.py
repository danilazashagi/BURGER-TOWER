"""Burger Plaza mini businesses (20 x 3 stages) -> mini.glb.

Lot-local game space: origin = lot plate top centre, front (+z) faces the walkway / pad / camera; footprint
<= 4.4 x 4.4 (|x|, |z| <= 2.2). Customer queue spots (front-left: x -1.5..0, z 0.6..2.5) stay clear.
A business is a set of parts, each alive for a stage range; `<id>_s<k>` links the parts of stage k (shared meshes),
the giant product icon is its own `<id>_s<k>_spin_icon` node (origin on its axis) and staff are linked figures.
"""
import math
import random

from mathutils import Vector

from . import empire_geo as G
from . import plaza_kit as PK
from . import town_kit as K
from .empire_geo import Part, rot
from .town_kit import beam, frame

TAU = math.pi * 2
WHITE, CREAM, DARK, CHROME, INK = '#fffaf0', '#fff1dc', '#33333b', '#dfe5ec', '#1f2430'
RED, RED_D, YEL, GOLD = '#ef3b2d', '#b8231c', '#ffc928', '#f2b632'
WOOD, WOOD_D, STEEL = '#c98b4a', '#7a4a26', '#e9edf2'
PINK, MINT, CHOC = '#ff8fbd', '#8ee6c0', '#7a4128'


# ====================================================================== stage container
class Mini:
    def __init__(self, bid):
        self.id = bid
        self.parts = {}
        self.icons = []
        self.staff = []

    def at(self, s0, s1=3):
        key = (s0, s1)
        if key not in self.parts:
            self.parts[key] = Part(f'{self.id}_m{s0}{s1}')
        return self.parts[key]

    def icon(self, s0, s1, fn, x, y, z, *a, **kw):
        p = Part(f'{self.id}_icon{s0}{s1}')
        fn(p, 0, 0, 0, *a, **kw)
        self.icons.append((s0, s1, p, (x, y, z)))

    def person(self, s0, s1, prop, x, z, yaw=0.0):
        self.staff.append((s0, s1, prop, x, z, yaw))


# ====================================================================== shared pieces
def wheels(p, x, z, w, r=0.32):
    for s in (-1, 1):
        p.torus(0, 0, 0, r, 0.075, DARK, seg=14, seg2=5, pos=(x + s * w / 2, r + 0.02, z), R=rot(0, 0, 90),
                cell='satin')
        p.cyl(0, 0, 0, r * 0.35, 0.12, CHROME, seg=8, pos=(x + s * (w / 2 - 0.04), r + 0.02, z), R=rot(0, 0, 90),
              cell='chrome')


def cart(p, x, z, w=2.2, d=1.0, body=RED, band=WHITE, top=WHITE, h=1.0, r=0.33, handle=True, cell='gloss'):
    p.box(x, 0.36, z, w, h - 0.36, d, body, bevel=0.07, seg=2, cell=cell)
    p.box(x, 0.52, z + d / 2 + 0.005, w - 0.16, 0.22, 0.03, band, cell='satin')
    p.box(x, h, z, w + 0.14, 0.07, d + 0.14, top, bevel=0.025, seg=1, cell='satin')
    wheels(p, x, z, w - 0.3, r)
    p.cyl(x - w / 2 + 0.25, 0, z + d / 2 - 0.2, 0.05, 0.38, CHROME, seg=6, cell='chrome')
    if handle:
        beam(p, (x + w / 2, 0.85, z - d / 2 + 0.15), (x + w / 2 + 0.38, 1.05, z - d / 2 + 0.15), 0.035, CHROME,
             seg=6, cell='chrome')
        beam(p, (x + w / 2, 0.85, z + d / 2 - 0.15), (x + w / 2 + 0.38, 1.05, z + d / 2 - 0.15), 0.035, CHROME,
             seg=6, cell='chrome')
        beam(p, (x + w / 2 + 0.38, 1.05, z - d / 2 + 0.1), (x + w / 2 + 0.38, 1.05, z + d / 2 - 0.1), 0.05, DARK,
             seg=6)


def booth(p, x, z, w, h, d, wall, trim, roof=None, counter=WHITE, band=None, cell='satin'):
    """Kiosk open to the front: floor, back + side walls, roof slab with a trim, front counter."""
    p.box(x, 0, z, w, 0.1, d, '#d9d2c6', bevel=0.03, seg=1)
    p.box(x, 0, z - d / 2 + 0.1, w, h, 0.2, wall, bevel=0.04, seg=1, cell=cell)
    for sx in (-1, 1):
        p.box(x + sx * (w / 2 - 0.1), 0, z, 0.2, h, d, wall, bevel=0.04, seg=1, cell=cell)
    p.box(x, h, z, w + 0.3, 0.26, d + 0.3, roof or trim, bevel=0.08, seg=2, cell='satin')
    p.box(x, h - 0.05, z + d / 2 + 0.1, w + 0.34, 0.12, 0.1, trim, cell='satin')
    p.box(x, 0, z + d / 2 - 0.25, w - 0.2, 1.0, 0.5, counter, bevel=0.04, seg=1, cell='satin')
    p.box(x, 1.0, z + d / 2 - 0.22, w - 0.1, 0.07, 0.62, trim, bevel=0.02, seg=1, cell='satin')
    if band:
        p.box(x, 0.12, z + d / 2 + 0.01, w - 0.2, 0.3, 0.04, band)


def canopy(p, x, z, w, d, h, post, roof, c1, c2, drop=0.32, front=True):
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(x + sx * (w / 2 - 0.12), 0, z + sz * (d / 2 - 0.12), 0.07, h, post, seg=8, cell='gloss')
    p.box(x, h, z, w, 0.2, d, roof, bevel=0.07, seg=2, cell='satin')
    if front:
        K.awning(p, x, h + 0.02, z + d / 2 + 0.2, w + 0.1, 0.5, c1, c2, drop=drop)


def scallops(p, x, y, z, w, c1, c2, r=0.2):
    n = max(3, round(w / (2 * r)))
    for i in range(n):
        cx = x - w / 2 + (i + 0.5) * w / n
        p.cyl(0, 0, 0, w / n / 2, 0.05, c1 if i % 2 == 0 else c2, seg=8, pos=(cx, y, z), R=rot(0, 90),
              cell='satin')


def stool(p, x, z, seat=RED, h=0.72):
    p.cyl(x, 0, z, 0.2, 0.04, CHROME, seg=10, cell='chrome')
    p.cyl(x, 0.04, z, 0.04, h - 0.1, CHROME, seg=6, cell='chrome')
    p.cyl(x, h - 0.08, z, 0.22, 0.1, seat, seg=12, cell='gloss')


def pole(p, x, z, h, col=DARK, r=0.06, base=True):
    if base:
        p.cyl(x, 0, z, 0.2, 0.08, col, seg=10)
    p.cyl(x, 0.08, z, r, h - 0.08, col, seg=8, cell='metal')


def sign(p, x, y, z, w, h, region, frame_c=WHITE, depth=0.1, mat=0, yaw=0.0):
    K.sign_box(p, x, y, z, w, h, region, frame_c=frame_c, depth=depth, mat=mat, yaw=yaw)


def lights(p, pts, h, bulb='g_warm'):
    for a, b in zip(pts, pts[1:]):
        K.string_lights(p, (a[0], h, a[1]), (b[0], h, b[1]), 0.25, n=6, bulb=bulb)


def vend(p, x, z, body, yaw=0.0, glow='g_white', seed=0):
    with frame(p, x, z, yaw):
        p.box(0, 0, 0, 1.15, 2.05, 0.8, body, bevel=0.08, seg=2, cell='gloss')
        p.box(-0.12, 0.55, 0.4, 0.72, 1.25, 0.04, '#1b2c44', bevel=0.02, seg=1)
        cols = ['#ef3b2d', '#3a8ff0', '#ffc928', '#2fb04f', '#ff8fbd', '#ff8a2a']
        for r in range(4):
            for c in range(3):
                p.cyl(-0.34 + c * 0.22, 0.62 + r * 0.3, 0.32, 0.07, 0.2, cols[(r * 3 + c + seed) % 6], seg=8,
                      cell='gloss')
        p.plane_uv(-0.12, 0.55, 0.43, 0.7, 1.22, 'glass')
        p.box(0.38, 0.85, 0.41, 0.22, 0.7, 0.03, '#d8dde4', cell='metal')
        for i in range(3):
            p.box(0.38, 1.25 - i * 0.12, 0.43, 0.12, 0.06, 0.02, '#ffffff', mat=1, cell='g_cyan', ao=False)
        p.box(0, 0.18, 0.41, 0.8, 0.22, 0.04, '#222228')
        p.box(0, 1.86, 0.41, 1.05, 0.16, 0.03, '#ffffff', mat=1, cell=glow, ao=False)
        p.box(0, 2.05, 0, 1.2, 0.06, 0.85, WHITE, bevel=0.02, seg=1)


def table(p, x, z, top=WHITE, chair=RED, umb=None):
    x = math.copysign(min(abs(x), 1.3), x)  # chairs stay inside the 4.4 m footprint
    z = math.copysign(min(abs(z), 1.25 if umb else 1.4), z)
    K.table(p, x, z, top=top, chair=chair, umb=umb, r=0.36)


def cloud(p, x, y, z, s, cols=('#ffc4e6', '#ffa8d8', '#ffd6ee'), seed=0):
    rng = random.Random(seed)
    for k in range(5):
        a = TAU * k / 5
        p.sphere(x + math.cos(a) * 0.55 * s, y + rng.uniform(-0.1, 0.15) * s, z - math.sin(a) * 0.3 * s,
                 rng.uniform(0.32, 0.42) * s, cols[k % 3], seg=7, rings=4, cell='matte')
    p.sphere(x, y + 0.22 * s, z, 0.5 * s, cols[0], seg=10, rings=6, cell='matte')


# ====================================================================== builders (z1)
def soda():
    M = Mini('soda')
    vend(M.at(1, 1), 0, -1.3, '#e8342a')
    a = M.at(1, 1)
    a.cyl(1.25, 0, -1.25, 0.3, 0.85, '#2f8f6a', seg=12, cell='satin')
    a.cyl(1.25, 0.85, -1.25, 0.32, 0.06, '#26775a', seg=12, cell='satin')
    b = M.at(2)
    vend(b, -0.62, -1.3, '#e8342a', seed=1)
    vend(b, 0.62, -1.3, '#2f7fe8', seed=3)
    b.cyl(1.75, 0, -0.55, 0.3, 0.85, '#2f8f6a', seg=12, cell='satin')
    b.cyl(1.75, 0.85, -0.55, 0.32, 0.06, '#26775a', seg=12, cell='satin')
    s1 = M.at(1, 1)
    sign(s1, 0, 2.15, -1.3, 1.1, 0.34, 'sign_soda', frame_c=WHITE)
    s2 = M.at(2, 2)
    for sx in (-1.1, 1.1):
        pole(s2, sx, -1.85, 2.45, '#c8ccd4', base=False)
    sign(s2, 0, 2.2, -1.85, 2.1, 0.55, 'sign_soda', frame_c=WHITE)
    M.icon(2, 2, PK.can, 0, 2.86, -1.85, 0.7)
    c = M.at(3)
    vend(c, -1.5, -0.65, '#2fb04f', yaw=28, seed=5)
    for sx in (-1, 1):
        for zz in (-2.15, 0.15):
            if sx < 0 and zz > 0:
                continue
            c.cyl(sx * 2.0, 0, zz, 0.07, 2.75, WHITE, seg=8, cell='gloss')
    c.cyl(-2.0, 0, -0.25, 0.07, 2.75, WHITE, seg=8, cell='gloss')
    c.box(0, 2.75, -1.0, 4.25, 0.2, 2.5, '#e8342a', bevel=0.07, seg=2, cell='satin')
    K.awning(c, 0, 2.77, 0.45, 4.2, 0.55, RED, WHITE, drop=0.3)
    c.box(0, 2.62, 0.21, 4.2, 0.08, 0.05, '#ffffff', mat=1, cell='g_white', ao=False)
    sign(c, -0.95, 3.15, -1.75, 1.7, 0.5, 'sign_soda', frame_c=WHITE)
    M.icon(3, 3, PK.can, 0.95, 2.95, -0.9, 1.45)
    table(c, 1.45, 1.35, chair=RED)
    return M


def hotdog():
    M = Mini('hotdog')
    p = M.at(1)
    cart(p, 0, -1.15, body=STEEL, band=RED, top=YEL, cell='metal')
    p.box(-0.4, 1.07, -1.2, 0.9, 0.05, 0.6, '#9aa3ad', cell='metal')
    for i in range(3):
        PK.capsule(p, (-0.72, 1.16, -1.38 + i * 0.18), (-0.1, 1.16, -1.38 + i * 0.18), 0.05, '#c8462c', seg=6,
                   rings=2, cell='gloss')
    for i, c in enumerate((RED, YEL)):
        p.cyl(0.5 + i * 0.22, 1.07, -0.95, 0.07, 0.28, c, seg=8, cell='gloss')
        p.cyl(0.5 + i * 0.22, 1.35, -0.95, 0.025, 0.1, c, seg=6)
    sign(p, 0, 0.42, -0.62, 1.0, 0.3, 'sign_hotdog', frame_c=YEL, depth=0.05)
    K.umbrella(M.at(1, 2), 0.25, -1.3, 2.25, 1.25, RED, YEL, n=10)
    q = M.at(2)
    for i, (c, cap) in enumerate(((RED, WHITE), (YEL, RED))):
        x = 1.45 + i * 0.48
        q.lathe([(0, 0), (0.2, 0), (0.22, 0.1), (0.2, 0.85), (0.1, 1.0), (0, 1.0)], x, 0, -1.65, c, seg=12,
                cell='gloss')
        q.cyl(x, 1.0, -1.65, 0.05, 0.22, cap, seg=8, r2=0.02, cell='gloss')
    with frame(q, -1.6, -1.45, 20):
        q.sign(0, 0, 0, 0.62, 0.9, 'menu_chalk', depth=0.06, back=WOOD, pitch=-10)
    s2 = M.at(2, 2)
    pole(s2, -1.6, -1.85, 2.3, RED)
    M.icon(2, 2, PK.hotdog, -1.6, 2.3, -1.85, 0.75, R=rot(0, 0))
    c = M.at(3)
    for sx in (-1, 1):
        c.cyl(sx * 1.75, 0, -1.95, 0.08, 2.7, RED, seg=8, cell='gloss')
    c.box(0, 2.7, -1.25, 3.9, 0.18, 1.7, RED, bevel=0.06, seg=2, cell='satin')
    K.awning(c, 0, 2.72, -0.15, 4.0, 0.55, RED, YEL, drop=0.3)
    c.box(0, 2.88, -1.25, 1.3, 0.18, 0.5, YEL, bevel=0.05, seg=1, cell='satin')
    M.icon(3, 3, PK.hotdog, 0, 3.06, -1.25, 1.7, R=rot(0, 0))
    table(c, 1.4, 1.3, top=WHITE, chair=YEL)
    M.person(3, 3, 'prop_staff_chef', -0.1, -1.95)
    return M


def popcorn():
    M = Mini('popcorn')
    p = M.at(1)
    cart(p, 0, -1.1, w=2.0, body=RED, band=YEL, top=GOLD, h=0.95)
    p.box(0, 1.02, -1.1, 1.7, 0.06, 0.85, GOLD, cell='metal')
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box(sx * 0.82, 1.08, -1.1 + sz * 0.39, 0.06, 0.95, 0.06, GOLD, cell='metal')
    p.box(0, 2.03, -1.1, 1.78, 0.12, 0.92, RED, bevel=0.04, seg=1, cell='gloss')
    rng = random.Random(1)
    for k in range(26):
        p.sphere(rng.uniform(-0.7, 0.7), 1.12 + rng.uniform(0, 0.28) * (1 - abs(rng.gauss(0, 0.5))),
                 -1.1 + rng.uniform(-0.3, 0.3), 0.1, '#fff3c9' if k % 4 else '#ffe08a', seg=5, rings=3)
    for (a, b, w) in ((0.42, -0.69, 1.7), (-0.42, -1.51, 1.7)):
        p.plane_uv(0, 1.08, a - 1.1 + 0.0 if False else -1.1 + a, w, 0.92, 'glass', color='#ffffff')
    p.plane_uv(0, 1.08, -0.67, 1.66, 0.92, 'glass')
    sign(p, 0, 2.15, -1.1, 1.2, 0.36, 'sign_popcorn', frame_c=GOLD)
    s1 = M.at(1, 1)
    M.icon(1, 1, PK.popcorn, 0.0, 2.6, -1.1, 0.42)
    q = M.at(2)
    for sx in (-1, 1):
        for sz in (-1, 1):
            q.cyl(sx * 1.35, 0, -1.1 + sz * 0.85, 0.05, 2.7, GOLD, seg=8, cell='metal')
    n = 10
    for i in range(n):
        a0, a1 = TAU * i / n, TAU * (i + 1) / n
        V = [(0, 1.15, 0), (1.95 * math.cos(a0), 0, -1.35 * math.sin(a0)), (1.95 * math.cos(a1), 0,
                                                                            -1.35 * math.sin(a1))]
        PK.fix(q, q.add(V, [(0, 2, 1)], RED if i % 2 else WHITE, pos=(0, 2.7, -1.1), cell='satin'))
        PK.fix(q, q.add(V, [(0, 1, 2)], RED if i % 2 else WHITE, pos=(0, 2.69, -1.1), cell='satin'))
    scallops(q, 0, 2.48, 0.25, 3.0, RED, WHITE, r=0.18)
    M.icon(2, 2, PK.popcorn, 0, 3.85, -1.1, 0.6)
    c = M.at(3)
    M.icon(3, 3, PK.popcorn, 0, 3.82, -1.1, 1.25)
    lights(c, [(-1.35, -0.25), (1.35, -0.25)], 2.6, bulb='g_bulb')
    for x in (1.3, 1.9):
        stool(c, x, 1.0, seat=RED)
    M.person(3, 3, 'prop_staff_vendor', 0.2, -1.95)
    return M


def softserve(p, x, z, body=WHITE, accent=PINK, cone=True):
    p.box(x, 0, z, 1.3, 0.95, 0.85, body, bevel=0.08, seg=2, cell='gloss')
    p.box(x, 0.2, z + 0.43, 1.1, 0.28, 0.03, accent)
    p.box(x, 0.95, z - 0.1, 1.0, 0.85, 0.6, '#f6f6f8', bevel=0.12, seg=2, cell='gloss')
    p.box(x, 1.8, z - 0.1, 1.05, 0.14, 0.65, accent, bevel=0.05, seg=2, cell='gloss')
    for sx, c in ((-0.25, '#ff9cc8'), (0.25, '#8ee6c0')):
        p.cyl(x + sx, 1.2, z + 0.24, 0.08, 0.2, CHROME, seg=8, cell='chrome')
        beam(p, (x + sx, 1.45, z + 0.28), (x + sx, 1.6, z + 0.42), 0.035, c, seg=6)
    if cone:
        with PK.low():
            PK.cone(p, x + 0.5, 0.95, z + 0.22, 0.24, cherry=False)


def icecream():
    M = Mini('icecream')
    softserve(M.at(1), -0.35, -1.2)
    sign(M.at(1), -0.35, 2.02, -1.3, 1.1, 0.32, 'sign_icecream', frame_c=PINK)
    K.umbrella(M.at(1, 2), 1.2, -1.45, 2.25, 1.1, PINK, MINT, n=10)
    q = M.at(2)
    softserve(q, 0.95, -1.35, body=MINT, accent='#ff6fae', cone=False)
    q.box(-1.65, 0, -1.3, 0.7, 0.85, 0.7, MINT, bevel=0.06, seg=2, cell='gloss')
    for i in range(2):
        with PK.low():
            PK.cone(q, -1.8 + i * 0.3, 0.85, -1.3, 0.18, scoops=(('#ff9cc8', '#7a4128')[i],), cherry=False)
    s2 = M.at(2, 2)
    pole(s2, -1.95, -2.0, 2.3, PINK)
    M.icon(2, 2, PK.cone, -1.95, 2.3, -2.0, 0.5, scoops=('#ff9cc8',))
    c = M.at(3)
    for sx in (-1, 1):
        for zz in (-2.1, 0.0):
            if sx < 0 and zz > -1:
                continue
            c.cyl(sx * 2.05, 0, zz, 0.07, 2.6, WHITE, seg=6, cell='gloss')
    c.cyl(-2.05, 0, -0.6, 0.07, 2.6, WHITE, seg=6, cell='gloss')
    c.box(0, 2.6, -1.05, 4.35, 0.24, 2.4, MINT, bevel=0.09, seg=2, cell='satin')
    scallops(c, 0, 2.45, 0.2, 4.3, PINK, WHITE, r=0.27)
    M.icon(3, 3, PK.cone, 0, 2.84, -1.05, 1.15)
    M.person(3, 3, 'prop_staff_cashier', 0.3, -1.95)
    table(c, 1.45, 1.3, chair=PINK)
    return M


# ====================================================================== builders (z2)
def espresso(p, x, y, z):
    p.box(x, y, z, 0.6, 0.45, 0.4, CHROME, bevel=0.04, seg=1, cell='chrome')
    p.box(x, y + 0.45, z, 0.62, 0.06, 0.42, DARK)
    for sx in (-0.15, 0.15):
        p.cyl(x + sx, y + 0.12, z + 0.22, 0.04, 0.12, DARK, seg=6)
    p.cyl(x + 0.15, y, z + 0.22, 0.06, 0.1, WHITE, seg=8)


def coffee():
    M = Mini('coffee')
    p = M.at(1, 2)
    cart(p, 0, -1.15, body=CHOC, band=CREAM, top=CREAM)
    espresso(p, -0.45, 1.07, -1.3)
    for i in range(3):
        with PK.low():
            PK.cup(p, 0.35 + i * 0.22, 1.07, -1.0, 0.22, steam=False, handle=False)
    sign(p, 0, 0.42, -0.6, 1.0, 0.3, 'sign_coffee', frame_c=CREAM, depth=0.05)
    K.umbrella(M.at(1, 1), 0.2, -1.35, 2.25, 1.1, CHOC, CREAM, n=10)
    q = M.at(2, 2)
    for sx in (-1, 1):
        q.cyl(sx * 1.35, 0, -1.85, 0.06, 2.45, CHOC, seg=8)
    q.box(0, 2.45, -1.85, 2.9, 0.12, 0.18, CHOC, bevel=0.03, seg=1)
    K.awning(q, 0, 2.5, -1.2, 2.9, 1.2, CHOC, CREAM, drop=0.4)
    for r_ in range(3):  # cup tower
        for i in range(3 - r_):
            with PK.low():
                PK.cup(q, 1.45 + (i - (2 - r_) / 2) * 0.3, 0.0 + r_ * 0.34, -1.9, 0.34, steam=False, handle=False,
                   lid=None, sleeve=CHOC)
    with frame(q, -1.8, -1.55, 20):
        q.sign(0, 0, 0, 0.6, 0.85, 'menu_chalk', depth=0.06, back=WOOD, pitch=-10)
    for x in (1.2, 1.8):
        stool(q, x, 0.9, seat=CHOC)
    M.icon(2, 2, PK.cup, 0, 2.6, -1.85, 0.55, sleeve=CHOC)
    c = M.at(3)
    booth(c, 0, -1.25, 3.2, 2.3, 1.8, CREAM, CHOC, roof=CHOC, counter=CHOC, band=CREAM)
    espresso(c, -0.7, 1.07, -1.65)
    for i in range(3):
        with PK.low():
            PK.cup(c, 0.4 + i * 0.25, 1.07, -0.55, 0.22, steam=False, handle=False)
    K.awning(c, 0, 2.3, 0.0, 3.4, 0.7, CHOC, CREAM, drop=0.3)
    sign(c, 0, 2.62, -0.45, 1.6, 0.42, 'sign_coffee', frame_c=CREAM)
    M.icon(3, 3, PK.cup, 0, 2.56, -1.45, 1.35, sleeve=CHOC)
    for x in (1.35, 1.9):
        stool(c, x, 0.95, seat=CHOC)
    M.person(3, 3, 'prop_staff_cashier', 0.4, -1.55)
    return M


def shake():
    M = Mini('shake')
    pk, mt = '#ffb3d1', '#9ff0dc'
    a = M.at(1, 1)
    a.box(0, 0, -1.15, 2.4, 1.0, 0.8, WHITE, bevel=0.06, seg=2, cell='gloss')
    a.box(0, 1.0, -1.15, 2.5, 0.07, 0.9, pk, bevel=0.025, seg=1, cell='gloss')
    a.box(0, 0.4, -0.74, 2.3, 0.2, 0.03, mt)
    a.cyl(-0.6, 1.07, -1.25, 0.18, 0.25, CHROME, seg=10, cell='chrome')
    a.cyl(-0.6, 1.32, -1.25, 0.15, 0.38, '#ffd0e4', seg=10, cell='gloss')
    with PK.low():
        PK.shake(a, 0.3, 1.07, -1.05, 0.28)
        PK.shake(a, 0.65, 1.07, -1.15, 0.28, col=mt)
    sign(a, 0, 0.42, -0.74, 1.0, 0.3, 'sign_shake', frame_c=pk, mat=1, depth=0.04)
    K.umbrella(a, 1.2, -1.4, 2.2, 1.0, pk, mt, n=10)
    b = M.at(2)
    booth(b, 0, -1.25, 3.4, 2.35, 1.8, pk, mt, roof=mt, counter=WHITE, band=mt)
    b.box(0, 2.6, -1.25, 3.8, 0.06, 2.1, WHITE, bevel=0.02, seg=1, cell='gloss')
    b.cyl(-0.8, 1.07, -1.55, 0.18, 0.25, CHROME, seg=10, cell='chrome')
    b.cyl(-0.8, 1.32, -1.55, 0.15, 0.38, '#ffd0e4', seg=10, cell='gloss')
    with PK.low():
        PK.shake(b, 0.5, 1.07, -0.55, 0.26)
    sign(b, 0, 1.75, -0.32, 1.6, 0.45, 'sign_shake', frame_c='#2a2236', mat=1, depth=0.08)
    M.icon(2, 2, PK.shake, 0, 2.66, -1.4, 0.75)
    c = M.at(3)
    for i in range(4):
        for j in range(3):
            c.quad(0.75 + i * 0.36, 0.01, 0.55 + j * 0.36, 0.36, 0.36, '#fafafa' if (i + j) % 2 else '#2b2b33',
                   ao=False, cell='gloss')
    for x in (0.95, 1.65):
        stool(c, x, 0.9, seat=pk)
    M.icon(3, 3, PK.shake, 0, 2.66, -1.35, 1.45)
    M.person(3, 3, 'prop_staff_cashier', 0.5, -1.6)
    return M


def donut():
    M = Mini('donut')
    pk, br = '#ff79b4', '#8a4a2a'
    a = M.at(1)
    a.box(-0.2, 0, -1.3, 2.6, 2.4, 1.6, pk, bevel=0.08, seg=2, cell='satin')
    a.box(-0.2, 0.95, -0.49, 1.8, 1.0, 0.06, '#5a2a1a', bevel=0.02, seg=1)
    a.box(-0.2, 0.9, -0.38, 2.0, 0.08, 0.3, WHITE, bevel=0.02, seg=1, cell='satin')
    a.box(-0.2, 2.4, -1.3, 2.8, 0.22, 1.8, br, bevel=0.08, seg=2, cell='satin')
    K.awning(a, -0.2, 2.2, -0.2, 2.6, 0.55, pk, WHITE, drop=0.28)
    for i in range(2):
        with PK.low():
            PK.donut(a, -0.5 + i * 0.6, 1.03, -0.38, 0.18, R=rot(), icing=('#ff79b4', '#7a4128', '#ffe14a')[i])
    sign(a, -0.2, 0.3, -0.48, 1.2, 0.34, 'sign_donut', frame_c=WHITE, depth=0.05)
    M.icon(1, 1, PK.donut, -0.2, 2.62, -1.3, 0.4)
    b = M.at(2)
    b.box(1.65, 0, -1.25, 0.95, 1.9, 0.6, br, bevel=0.05, seg=1, cell='satin')
    for r_ in range(3):
        b.box(1.65, 0.45 + r_ * 0.5, -1.0, 0.85, 0.04, 0.4, WHITE, cell='satin')
        if r_ == 1:
            continue
        for i in range(2):
            with PK.low():
                PK.donut(b, 1.45 + i * 0.4, 0.5 + r_ * 0.5, -0.98, 0.15, R=rot(0, 70),
                     icing=('#ff79b4', '#7a4128', '#ffe14a', '#8ee6c0')[(r_ + i) % 4])
    M.icon(2, 2, PK.donut, -0.2, 3.05, -1.3, 0.75)
    c = M.at(3)
    c.box(-0.2, 2.62, -1.3, 0.3, 0.6, 0.3, WHITE)
    M.icon(3, 3, PK.donut, -0.2, 3.85, -1.3, 1.65)
    c.box(1.45, 0.16 - 0.16, 1.2, 1.3, 0.45, 0.45, WOOD, bevel=0.04, seg=1, cell='satin')
    M.person(3, 3, 'prop_staff_cashier', -0.2, -1.6)
    return M


def cotton():
    M = Mini('cotton')
    sky, pk, li = '#7fd3ff', '#ffa8d8', '#c9a6ff'
    a = M.at(1)
    cart(a, 0, -1.15, body=sky, band=pk, top=WHITE)
    a.lathe([(0, 0), (0.45, 0.02), (0.55, 0.3), (0.5, 0.32), (0, 0.15)], -0.35, 1.07, -1.15, CHROME, seg=12,
            cell='chrome')
    cloud(a, -0.35, 1.45, -1.15, 0.45, seed=1)
    for i in range(2):
        with PK.low():
            PK.cotton(M.at(1, 2), 0.5 + i * 0.32, 1.07, -1.0, 0.4, cols=((pk, '#ffd6ee', pk), (li, '#e6d6ff', li),
                                                               (sky, '#d6f1ff', sky))[i])
    sign(a, 0, 0.42, -0.62, 1.1, 0.3, 'sign_cotton', frame_c=WHITE, depth=0.05)
    b = M.at(2)
    for sx in (-1, 1):
        b.cyl(sx * 1.4, 0, -1.8, 0.07, 2.5, WHITE, seg=8, cell='gloss')
    cloud(b, -0.75, 2.7, -1.55, 1.1, seed=2)
    cloud(b, 0.75, 2.75, -1.55, 1.05, cols=('#e6d6ff', '#d2bcff', '#f1e8ff'), seed=3)
    M.icon(2, 2, PK.cotton, 0, 3.35, -1.55, 0.7)
    c = M.at(3)
    sign(c, 0, 2.2, -1.0, 1.7, 0.5, 'sign_cotton', frame_c=WHITE)
    M.icon(3, 3, PK.cotton, 0, 3.4, -1.6, 1.4)
    for k, col in enumerate(('#ff5a7a', '#ffd23f', '#5fc8ff')):
        a_ = TAU * k / 3 + 0.3
        top = Vector((1.8 + 0.35 * math.cos(a_), 2.3 + 0.25 * math.sin(a_ * 2), 0.3 - 0.3 * math.sin(a_)))
        beam(c, (1.8, 0.95, 0.4), tuple(top), 0.008, '#ffffff', seg=3, ao=False)
        c.sphere(top.x, top.y + 0.26, top.z, 0.29, col, seg=8, rings=5, sy=1.18, cell='gloss')
    c.box(1.8, 0, 0.4, 0.3, 0.95, 0.3, WOOD, bevel=0.04, seg=1)
    M.person(3, 3, 'prop_staff_vendor', 0.1, -1.95)
    return M


# ====================================================================== builders (z3)
def crate(p, x, y, z, w=0.7, d=0.5, h=0.4, fruit=None, seed=0):
    p.box(x, y, z, w, h, d, WOOD, bevel=0.02, seg=1, cell='matte')
    for k in range(3):
        p.box(x, y + 0.06 + k * 0.12, z + d / 2 + 0.005, w - 0.04, 0.06, 0.02, WOOD_D)
    if fruit:
        rng = random.Random(seed)
        nx, nz = int(w / 0.22), int(d / 0.22)
        for i in range(nx):
            for j in range(nz):
                p.sphere(x - w / 2 + w * (i + 0.5) / nx, y + h + 0.03, z - d / 2 + d * (j + 0.5) / nz, 0.1,
                         fruit[(i + j + rng.randint(0, 2)) % len(fruit)], seg=6, rings=4, cell='satin')


def juice():
    M = Mini('juice')
    a = M.at(1)
    for i, x in enumerate((-0.75, 0.0, 0.75)):
        crate(a, x, 0, -0.85, h=0.45, seed=i)
        crate(a, x, 0.45, -0.85, h=0.4, fruit=(('#ffe14a', '#ff9a1f'), ('#7bd650',), ('#ff9a1f',))[i], seed=i + 5)
    a.box(0, 0, -1.55, 2.4, 1.0, 0.7, WOOD, bevel=0.03, seg=1, cell='matte')
    a.box(0, 1.0, -1.55, 2.5, 0.07, 0.8, '#3fae4f', bevel=0.02, seg=1, cell='satin')
    sign(a, 0, 1.55, -1.85, 1.4, 0.4, 'sign_juice', frame_c=WOOD)
    for sx in (-0.75, 0.75):
        a.cyl(sx, 1.07, -1.85, 0.04, 0.5, WOOD_D, seg=6)
    for i in range(2):
        with PK.low():
            PK.smoothie(a, -0.4 + i * 0.4, 1.07, -1.5, 0.28, col=('#ff9a1f', '#ffe14a', '#7bd650')[i], fruit=False)
    b = M.at(2)
    b.box(1.65, 0, -1.4, 0.8, 1.0, 0.8, '#3fae4f', bevel=0.05, seg=1, cell='satin')
    b.box(1.65, 1.0, -1.45, 0.6, 0.5, 0.5, CHROME, bevel=0.06, seg=1, cell='chrome')
    b.lathe([(0, 0), (0.18, 0), (0.24, 0.35), (0, 0.35)], 1.65, 1.5, -1.45, '#ffb43a', seg=10, cell='gloss')
    rng = random.Random(2)
    for lvl, n in ((0, 3), (1, 2), (2, 1)):
        for i in range(n):
            b.sphere(-1.75 + (i - (n - 1) / 2) * 0.28, 0.14 + lvl * 0.24, -1.95, 0.14,
                     rng.choice(('#ff9a1f', '#ffe14a', '#7bd650', '#ff9a1f')), seg=7, rings=4, cell='satin')
    K.umbrella(M.at(2, 2), 1.15, -1.2, 2.3, 1.05, '#3fae4f', '#ff9a1f', n=10)
    M.icon(2, 2, PK.orange_half, 0, 2.05, -1.85, 0.6)
    c = M.at(3)
    pole(c, 0.0, -2.05, 2.3, '#3fae4f', r=0.1)
    c.box(0, 2.15, -2.0, 0.5, 0.25, 0.4, '#3fae4f', bevel=0.05, seg=1)
    M.icon(3, 3, PK.orange_half, 0, 2.3, -1.6, 1.75)
    table(c, 1.45, 1.25, chair='#ff9a1f', umb=None)
    M.person(3, 3, 'prop_staff_vendor', 0.85, -1.95)
    return M


def gelato():
    M = Mini('gelato')
    gr, rd = '#2fae5a', '#e8342a'
    a = M.at(1)
    cart(a, 0, -1.1, w=2.3, body=CREAM, band=gr, top=WHITE, cell='satin')
    a.box(-0.25, 1.07, -1.1, 1.5, 0.1, 0.8, CHROME, cell='metal')
    for i in range(4):
        for j in range(2):
            col = ('#9ee07a', '#ff9cc8', '#fff3c8', '#7a4128')[(i + j) % 4]
            a.cyl(-0.78 + i * 0.35, 1.08, -1.3 + j * 0.38, 0.14, 0.12, col, seg=8, cell='satin')
            a.sphere(-0.78 + i * 0.35, 1.2, -1.3 + j * 0.38, 0.13, col, seg=7, rings=3, sy=0.5, cell='satin')
    a.plane_uv(-0.25, 1.17, -0.7, 1.5, 0.32, 'glass', pitch=-30)
    sign(a, 0, 0.42, -0.57, 1.0, 0.3, 'sign_gelato', frame_c=gr, depth=0.05)
    K.umbrella(M.at(1, 1), 0.6, -1.3, 2.3, 1.2, gr, WHITE, n=10)
    b = M.at(2)
    for sx in (-1, 1):
        b.cyl(sx * 1.4, 0, -1.85, 0.07, 2.55, WHITE, seg=8, cell='gloss')
        b.cyl(sx * 1.4, 0, -0.35, 0.07, 2.55, WHITE, seg=8, cell='gloss')
    b.box(0, 2.55, -1.1, 3.0, 0.16, 1.7, WHITE, bevel=0.05, seg=1, cell='satin')
    scallops(b, 0, 2.38, -0.22, 3.0, gr, WHITE, r=0.2)
    scallops(b, 0, 2.38, -1.98, 3.0, gr, WHITE, r=0.2)
    sign(b, 0, 2.72, -1.1, 1.6, 0.46, 'sign_gelato', frame_c=gr)
    M.icon(2, 2, PK.cone, 1.1, 2.71, -1.6, 0.42, scoops=('#9ee07a',))
    c = M.at(3)
    c.box(0, 3.18, -1.1, 0.7, 0.14, 0.7, rd, bevel=0.04, seg=1, cell='satin')
    M.icon(3, 3, PK.cone, 0, 3.32, -1.1, 1.05, scoops=('#ff9cc8', '#9ee07a'))
    table(c, 1.45, 1.3, top=WHITE, chair=gr)
    M.person(3, 3, 'prop_staff_vendor', 0.3, -1.85)
    return M


def pretzel():
    M = Mini('pretzel')
    gd = '#e0a040'
    a = M.at(1)
    a.box(0, 0, -1.2, 2.4, 1.0, 1.0, WOOD, bevel=0.03, seg=1, cell='matte')
    for k in range(4):
        a.box(0, 0.1 + k * 0.22, -0.69, 2.36, 0.16, 0.03, '#b87a3e' if k % 2 else WOOD_D, cell='matte')
    a.box(0, 1.0, -1.2, 2.55, 0.08, 1.15, '#ffd27a', bevel=0.02, seg=1, cell='satin')
    a.lathe([(0, 0), (0.42, 0), (0.5, 0.18), (0.46, 0.2), (0, 0.05)], 0.45, 1.08, -1.15, '#b87a3e', seg=12)
    for i in range(2):
        with PK.low():
            PK.pretzel(a, 0.35 + i * 0.2, 1.12, -1.2 + i * 0.06, 0.26)
    sign(a, -0.55, 1.08, -1.4, 1.0, 0.3, 'sign_pretzel', frame_c='#ffd27a', depth=0.06)
    b = M.at(2)
    for sx in (-1, 1):
        b.box(sx * 1.2, 0, -1.85, 0.14, 2.4, 0.14, WOOD_D, bevel=0.03, seg=1)
    b.box(0, 2.3, -1.85, 2.6, 0.14, 0.18, WOOD_D, bevel=0.03, seg=1)
    K.awning(b, 0, 2.45, -1.35, 2.7, 1.0, CHOC, '#fff1dc', drop=0.4)
    for i in range(2):
        x = -0.45 + i * 0.9
        b.cyl(x, 1.95, -1.85, 0.015, 0.35, DARK, seg=4)
        with PK.low():
            PK.pretzel(b, x, 1.55, -1.82, 0.3)
    with PK.low():
        M.icon(2, 2, PK.pretzel, 0, 2.62, -1.9, 0.55, col=gd)
    c = M.at(3)
    for sx in (-1, 1):
        pole(c, sx * 1.0, -2.05, 3.0, WOOD_D, r=0.07)
    c.box(0, 2.95, -2.05, 2.3, 0.12, 0.16, WOOD_D)
    M.icon(3, 3, PK.pretzel, 0, 2.95, -2.0, 1.45, col=gd)
    for x in (-1.0, 1.0):
        c.sphere(x, 3.0, -1.85, 0.16, '#ffffff', seg=8, rings=5, cell='g_warm', mat=1, ao=False)
    c.box(1.45, 0, 1.15, 1.3, 0.45, 0.45, WOOD, bevel=0.04, seg=1, cell='satin')
    M.person(3, 3, 'prop_staff_chef', 0.0, -1.85 + 0.15)
    return M


# ====================================================================== builders (z4)
def fries():
    M = Mini('fries')
    a = M.at(1)
    booth(a, 0, -1.25, 2.8, 2.2, 1.7, RED, YEL, roof=YEL, counter=WHITE, band=RED)
    for i in range(4):
        with PK.low():
            PK.fries(a, -0.9 + i * 0.32, 1.07, -0.55, 0.2)
    sign(a, 0, 2.5, -0.4, 1.4, 0.4, 'sign_fries', frame_c=YEL)
    b = M.at(2)
    b.box(1.75, 0, -1.25, 0.8, 0.95, 1.2, STEEL, bevel=0.04, seg=1, cell='metal')
    b.box(1.75, 0.95, -1.25, 0.7, 0.03, 1.0, '#ffcf3f', cell='gloss')
    for zz in (-1.55, -0.95):
        b.box(1.75, 1.0, zz, 0.42, 0.3, 0.36, '#c8ccd4', cell='metal')
        beam(b, (1.75, 1.25, zz + 0.18), (1.75, 1.45, zz + 0.45), 0.025, DARK, seg=4)
    K.awning(b, 0, 2.2, 0.0, 3.0, 0.6, YEL, RED, drop=0.28)
    M.icon(2, 2, PK.fries, 0, 2.47, -1.35, 0.6)
    c = M.at(3)
    M.icon(3, 3, PK.fries, 0, 2.47, -1.35, 1.45)
    table(c, 1.1, 1.1, top=WHITE, chair=RED, umb=(RED, YEL))
    M.person(3, 3, 'prop_staff_cashier', 0.4, -1.55)
    return M


def smoothie():
    M = Mini('smoothie')
    li, pk = '#7bd650', '#ff6f9e'
    a = M.at(1)
    a.box(-0.4, 0, -1.25, 1.4, 1.0, 0.9, WHITE, bevel=0.08, seg=2, cell='gloss')
    a.box(-0.4, 0.3, -0.79, 1.3, 0.3, 0.03, li)
    a.box(-0.4, 1.0, -1.35, 0.9, 1.1, 0.6, WHITE, bevel=0.15, seg=2, cell='gloss')
    a.box(-0.4, 1.35, -1.04, 0.6, 0.5, 0.03, '#1b2c44', bevel=0.02, seg=1)
    a.box(-0.4, 1.75, -1.02, 0.5, 0.06, 0.02, '#ffffff', cell='g_green', mat=1, ao=False)
    a.lathe([(0, 0), (0.16, 0), (0.2, 0.42), (0, 0.42)], -0.4, 2.1, -1.35, pk, seg=12, cell='gloss')
    a.cyl(-0.4, 2.52, -1.35, 0.21, 0.06, DARK, seg=12)
    sign(a, -0.4, 0.42, -0.79, 0.9, 0.26, 'sign_smoothie', frame_c=li, depth=0.04)
    b = M.at(2)
    b.box(1.0, 0, -1.3, 1.9, 0.95, 0.8, li, bevel=0.06, seg=2, cell='gloss')
    for i, col in enumerate((pk, '#ffe14a', li)):
        x = 0.4 + i * 0.6
        b.cyl(x, 0.95, -1.35, 0.24, 0.08, CHROME, seg=12, cell='chrome')
        b.cyl(x, 1.03, -1.35, 0.22, 0.8, col, seg=12, cell='gloss')
        b.cyl(x, 1.83, -1.35, 0.24, 0.1, CHROME, seg=12, cell='chrome')
        beam(b, (x, 1.15, -1.13), (x, 1.15, -0.98), 0.03, CHROME, seg=5, cell='chrome')
    M.icon(2, 2, PK.smoothie, -0.4, 2.6, -1.35, 0.55, col=pk)
    c = M.at(3)
    for sx in (-1, 1):
        for zz in (-2.1, -0.25):
            c.cyl(sx * 2.0, 0, zz, 0.07, 2.65, WHITE, seg=8, cell='gloss')
    c.box(0, 2.65, -1.18, 4.2, 0.2, 2.1, li, bevel=0.07, seg=2, cell='satin')
    scallops(c, 0, 2.5, -0.1, 4.2, li, WHITE, r=0.21)
    M.icon(3, 3, PK.smoothie, 0, 2.85, -1.15, 1.5, col=pk)
    for x in (1.15, 1.8):
        stool(c, x, 1.0, seat=li)
    M.person(3, 3, 'prop_staff_vendor', 0.5, -1.95)
    return M


def churro():
    M = Mini('churro')
    tc, ye, tl = '#e2513a', '#ffd23f', '#19b3a6'
    a = M.at(1)
    cart(a, 0, -1.15, body=tc, band=ye, top=tl)
    for i in range(4):
        a.cyl(-0.6 + i * 0.25, 1.07, -1.0, 0.09, 0.25, WHITE, seg=8, cell='satin')
        for j in range(2):
            beam(a, (-0.6 + i * 0.25 + 0.02 * j, 1.2, -1.0), (-0.6 + i * 0.25 + 0.06 * j, 1.62, -1.03), 0.035,
                 '#d98a3a', seg=6, cell='satin')
    sign(a, 0, 0.42, -0.62, 1.0, 0.3, 'sign_churro', frame_c=ye, depth=0.05)
    b = M.at(2)
    b.cyl(0.55, 1.07, -1.3, 0.22, 0.5, CHROME, seg=12, cell='chrome')
    b.lathe([(0.22, 0), (0.28, 0.1), (0.12, 0.25), (0, 0.27)], 0.55, 1.57, -1.3, tl, seg=12, cell='gloss')
    K.umbrella(M.at(2, 2), 0.1, -1.3, 2.3, 1.1, tc, ye, n=10)
    u0 = M.at(2)
    for sx in (-1, 1):
        u0.cyl(sx * 1.9, 0, -2.0, 0.05, 2.6, WOOD_D, seg=6)
    for k in range(7):
        x0 = -1.9 + k * 3.8 / 7
        x1 = x0 + 3.8 / 7
        u0.add([(0, 0, 0), (x1 - x0, 0, 0), ((x1 - x0) / 2, -0.32, 0)], [(0, 1, 2), (0, 2, 1)],
               ('#ff4d6d', '#ffd23f', '#3ad1ff', '#7be05a', '#ff8a2a', '#b46bff', '#ff4d6d')[k],
               pos=(x0, 2.55 - 0.15 * math.sin(math.pi * (k + 0.5) / 7), -2.0), cell='satin', ao=False)
    M.icon(2, 2, PK.churro, 1.55, 1.07, -1.35, 0.55)
    c = M.at(3)
    pole(c, 1.6, -1.9, 2.5, tc, r=0.08)
    M.icon(3, 3, PK.churro, 1.6, 2.15, -1.9, 1.35)
    lights(c, [(-1.9, -2.0), (-1.9, 0.0)], 2.4)
    M.person(3, 3, 'prop_staff_vendor', -0.1, -1.95)
    return M


# ====================================================================== builders (z5)
def bubbletea():
    M = Mini('bubbletea')
    nv, mt, pk = '#1d1b3a', '#3dffc0', '#ff5fa8'
    a = M.at(1)
    a.box(0, 0, -1.25, 2.8, 2.3, 1.6, WHITE, bevel=0.2, seg=3, cell='gloss')
    a.box(0, 0.95, -0.44, 2.0, 1.0, 0.04, '#141026', bevel=0.02, seg=1)
    a.box(0, 0.9, -0.33, 2.2, 0.08, 0.3, nv, bevel=0.02, seg=1, cell='gloss')
    a.box(0, 2.3, -1.25, 3.0, 0.2, 1.8, nv, bevel=0.08, seg=2, cell='gloss')
    a.box(0, 2.27, -0.33, 2.9, 0.05, 0.03, '#ffffff', cell='g_green', mat=1, ao=False)
    for i in range(3):
        with PK.low():
            PK.bubbletea(a, -0.6 + i * 0.5, 0.98, -0.33, 0.24, tea=('#e8c49a', '#ffb3d1', '#b6f0c8')[i])
    sign(a, 0, 1.97, -0.4, 1.3, 0.3, 'sign_bubbletea', frame_c=nv, mat=1, depth=0.05)
    b = M.at(2)
    for i, (gc, cl) in enumerate((('g_green', mt), ('g_pink', pk), ('g_cyan', '#52f2ff'))):
        x = 1.72
        z = -1.85 + i * 0.5
        b.cyl(x, 0, z, 0.2, 0.15, nv, seg=12, cell='gloss')
        b.cyl(x, 0.15, z, 0.15, 1.8, '#ffffff', seg=12, cell=gc, mat=1, ao=False)
        b.cyl(x, 1.95, z, 0.2, 0.12, nv, seg=12, cell='gloss')
        for k in range(5):
            b.sphere(x + 0.08 * math.cos(k * 2.3), 0.3 + k * 0.32, z + 0.13, 0.05, '#2a1810', seg=6, rings=3,
                     ao=False)
    sign(b, 0, 2.6, -1.25, 1.8, 0.45, 'sign_bubbletea', frame_c=nv, mat=1)
    M.icon(2, 2, PK.bubbletea, 0, 3.1, -1.4, 0.55)
    c = M.at(3)
    M.icon(3, 3, PK.bubbletea, -0.75, 2.5, -1.75, 1.45)
    for x in (0.95, 1.6):
        stool(c, x, 1.0, seat=pk)
    M.person(3, 3, 'prop_staff_cashier', 0.3, -1.55)
    return M


def robot(p, x, z, body=WHITE, accent='#52f2ff', s=1.0, arm=0):
    p.cyl(x, 0, z, 0.32 * s, 0.14 * s, '#2a3350', seg=12)
    PK.capsule(p, (x, 0.45 * s, z), (x, 0.8 * s, z), 0.32 * s, body, seg=12, rings=3, cell='gloss')
    p.torus(x, 0.62 * s, z, 0.33 * s, 0.035 * s, accent, seg=16, seg2=4, cell='g_cyan', mat=1, ao=False)
    PK.robot_head(p, x, 1.18 * s, z, 0.55 * s)
    for sx in (-1, 1):
        beam(p, (x + sx * 0.3 * s, 0.85 * s, z), (x + sx * 0.5 * s, (0.6 + (0.5 if sx == arm else 0)) * s,
                                                     z + 0.15 * s), 0.06 * s, CHROME, seg=6, cell='chrome')


def roboVend():
    M = Mini('roboVend')
    nv, cy = '#18233d', '#52f2ff'
    a = M.at(1)
    a.box(0, 0, -1.4, 1.7, 2.4, 1.0, WHITE, bevel=0.16, seg=3, cell='gloss')
    a.box(0, 0.0, -1.4, 1.8, 0.18, 1.1, nv, bevel=0.05, seg=1)
    a.sign(0, 1.45, -0.88, 1.1, 0.7, 'robot_face', depth=0.03, mat=1)
    a.box(0, 0.55, -0.89, 1.0, 0.55, 0.03, '#141a2a', bevel=0.02, seg=1)
    for sx in (-1, 1):
        a.box(sx * 0.82, 0.3, -0.89, 0.04, 1.9, 0.03, '#ffffff', cell='g_cyan', mat=1, ao=False)
    a.box(0, 2.4, -1.4, 1.5, 0.08, 0.8, nv, cell='gloss')
    sign(a, 0, 2.48, -1.4, 1.4, 0.3, 'sign_roboVend', frame_c=nv, mat=1, depth=0.05)
    b = M.at(2)
    b.cyl(1.4, 0, -1.3, 0.35, 0.9, nv, seg=14, cell='gloss')
    b.sphere(1.4, 0.95, -1.3, 0.2, CHROME, seg=10, rings=6, cell='chrome')
    beam(b, (1.4, 0.95, -1.3), (1.6, 1.85, -1.0), 0.1, '#ffffff', seg=8, cell='gloss')
    b.sphere(1.6, 1.85, -1.0, 0.15, CHROME, seg=10, rings=6, cell='chrome')
    beam(b, (1.6, 1.85, -1.0), (1.3, 1.45, -0.45), 0.08, '#ffffff', seg=8, cell='gloss')
    b.cyl(1.3, 1.3, -0.45, 0.15, 0.12, cy, seg=10, cell='gloss')
    PK.burger(b, 1.3, 1.42, -0.45, 0.32)
    M.icon(2, 2, PK.robot_head, 0, 2.6, -1.4, 0.6)
    c = M.at(3)
    robot(c, 1.6, 0.0, s=0.8, arm=-1)
    robot(c, -1.7, -1.9, s=0.75, arm=1)
    c.cyl(1.0, 0, -2.0, 0.05, 1.3, CHROME, seg=6, cell='chrome')
    c.sign(1.0, 1.3, -2.0, 1.0, 0.75, 'holo_menu', depth=0.02, mat=1, pitch=-8)
    M.icon(3, 3, PK.robot_head, 0, 2.62, -1.4, 1.2)
    return M


def froyo():
    M = Mini('froyo')
    pk = '#ff5fa8'
    a = M.at(1)
    a.box(-0.25, 0, -1.25, 2.6, 2.3, 1.6, WHITE, bevel=0.22, seg=3, cell='gloss')
    a.box(-0.25, 0.95, -0.44, 1.9, 1.0, 0.04, '#3a1c2c', bevel=0.02, seg=1)
    a.box(-0.25, 0.9, -0.34, 2.1, 0.08, 0.3, pk, bevel=0.02, seg=1, cell='gloss')
    a.box(-0.25, 0.25, -0.44, 2.4, 0.22, 0.03, pk)
    for i in range(2):
        with PK.low():
            PK.froyo(a, -0.55 + i * 0.6, 0.98, -0.34, 0.22, col=('#ffd0e6', '#fff3c8', '#c8f0de')[i])
    sign(a, -0.25, 2.05, -0.4, 1.3, 0.34, 'sign_froyo', frame_c=pk, depth=0.05)
    b = M.at(2)
    b.box(1.7, 0, -1.3, 0.8, 2.1, 0.7, WHITE, bevel=0.08, seg=2, cell='gloss')
    cols = ['#ff5fa8', '#ffd23f', '#5fc8ff', '#7be05a', '#b98cff', '#ff8a2a', '#7a4128', '#ffffff']
    for r_ in range(4):
        for i in range(2):
            x, y = 1.53 + i * 0.34, 0.25 + r_ * 0.45
            b.cyl(x, y, -0.88, 0.13, 0.32, '#e9f6ff', seg=8, cell='gloss')
            b.cyl(x, y + 0.02, -0.88, 0.11, 0.22, cols[(r_ * 2 + i) % 8], seg=8, cell='satin')
    M.icon(2, 2, PK.froyo, -0.25, 2.3, -1.3, 0.6)
    c = M.at(3)
    c.cyl(-0.25, 2.3, -1.3, 0.75, 0.08, '#ffffff', seg=18, cell='gloss')
    c.torus(-0.25, 2.4, -1.3, 0.72, 0.05, '#ffffff', seg=18, seg2=3, cell='g_pink', mat=1, ao=False)
    M.icon(3, 3, PK.froyo, -0.25, 2.42, -1.3, 1.55)
    for x in (1.0, 1.65):
        stool(c, x, 1.0, seat=pk)
    M.person(3, 3, 'prop_staff_cashier', 0.0, -1.55)
    return M


# ====================================================================== builders (z6)
def waffle():
    M = Mini('waffle')
    go, br = '#ffc54a', CHOC
    a = M.at(1)
    booth(a, 0, -1.25, 2.9, 2.25, 1.7, CREAM, br, roof=br, counter=go, band=br)
    K.awning(a, 0, 2.25, -0.1, 3.1, 0.6, go, WHITE, drop=0.3)
    sign(a, 0, 2.52, -0.42, 1.5, 0.4, 'sign_waffle', frame_c=br)
    for i in range(3):
        PK.waffle_slab(a, -0.8 + i * 0.4, 1.07, -0.55, 0.32, 0.06)
    b = M.at(2)
    for i, x in enumerate((-0.6, 0.15)):
        b.box(x, 1.07, -1.55, 0.6, 0.18, 0.55, DARK, bevel=0.05, seg=1, cell='satin')
        b.box(x, 1.25, -1.82, 0.6, 0.5, 0.1, DARK, bevel=0.04, seg=1, cell='satin', R=rot(0, -20),
              pos=(x, 1.25, -1.8))
        beam(b, (x + 0.3, 1.18, -1.3), (x + 0.6, 1.2, -1.3), 0.03, CHROME, seg=5, cell='chrome')
    for i, c in enumerate(('#b8661e', '#ff5a7a', '#5a6fe8')):
        b.cyl(0.7 + i * 0.22, 1.07, -1.0, 0.08, 0.32, c, seg=8, cell='gloss')
        b.cyl(0.7 + i * 0.22, 1.39, -1.0, 0.03, 0.1, WHITE, seg=6)
    M.icon(2, 2, PK.waffles, 0, 2.52, -1.4, 0.6)
    c = M.at(3)
    M.icon(3, 3, PK.waffles, 0, 2.52, -1.3, 1.45)
    c.box(1.45, 0, 1.15, 1.3, 0.45, 0.45, WOOD, bevel=0.04, seg=1, cell='satin')
    M.person(3, 3, 'prop_staff_chef', 0.3, -1.6)
    return M


def candyApple():
    M = Mini('candyApple')
    rd = '#d6233a'
    a = M.at(1)
    cart(a, 0, -1.15, body=WHITE, band=rd, top=rd)
    for k in range(6):
        a.box(-1.0 + k * 0.4, 0.4, -0.64, 0.2, 0.55, 0.02, rd, cell='gloss')
    a.box(-0.1, 1.07, -1.15, 1.6, 0.12, 0.7, GOLD, bevel=0.03, seg=1, cell='metal')
    for i in range(3):
        for j in range(1):
            with PK.low():
                PK.candy_apple(a, -0.6 + i * 0.5, 1.2, -1.2 - 0.1 * (i % 2), 0.24,
                           col=(rd, '#ff7a1f', rd, '#7a2bd6')[(i + j) % 4])
    sign(a, 0, 0.36, -0.54, 0.0001 + 0.9, 0.0001 + 0.0, 'sign_candyApple', frame_c=WHITE) if False else None
    sign(a, 0, 1.4, -1.65, 1.3, 0.34, 'sign_candyApple', frame_c=GOLD, depth=0.06)
    b = M.at(2)
    b.cyl(1.55, 0, -1.5, 0.35, 0.4, WHITE, seg=10, cell='satin')
    b.cyl(1.55, 0.4, -1.5, 0.1, 1.3, WOOD_D, seg=8)
    from .town_props import blob
    blob(b, 1.55, 2.05, -1.5, 0.6, '#4caf38', seed=3, seg=9, rings=6)
    for k in range(3):
        a_ = TAU * k / 3 + 0.4
        with PK.low():
            PK.candy_apple(b, 1.55 + 0.52 * math.cos(a_), 1.62 + 0.15 * (k % 2), -1.5 - 0.5 * math.sin(a_), 0.16)
    M.icon(2, 2, PK.candy_apple, -0.1, 1.6, -1.6, 0.5)
    c = M.at(3)
    for sx in (-1, 1):
        for zz in (-2.05, -0.3):
            c.cyl(sx * 1.4, 0, zz, 0.06, 2.6, GOLD, seg=8, cell='metal')
    n = 10
    for i in range(n):
        a0, a1 = TAU * i / n, TAU * (i + 1) / n
        V = [(0, 0.8, 0), (1.9 * math.cos(a0), 0, -1.3 * math.sin(a0)), (1.9 * math.cos(a1), 0, -1.3 * math.sin(a1))]
        PK.fix(c, c.add(V, [(0, 2, 1)], rd if i % 2 else WHITE, pos=(-0.0, 2.6, -1.17), cell='satin'))
        PK.fix(c, c.add(V, [(0, 1, 2)], rd if i % 2 else WHITE, pos=(-0.0, 2.59, -1.17), cell='satin'))
    M.icon(3, 3, PK.candy_apple, 0, 3.38, -1.17, 1.35)
    for k in range(6):
        a_ = TAU * k / 6 + 0.26
        c.sphere(1.9 * math.cos(a_) * 0.98, 2.62, -1.17 - 1.3 * math.sin(a_) * 0.98, 0.08, '#ffffff', seg=5, rings=3,
                 cell='g_bulb', mat=1, ao=False)
    M.person(3, 3, 'prop_staff_vendor', 0.1, -1.95)
    return M


def hull(p, x, z, L=3.4, W=1.4, H=0.75, col='#2f7fe8', inner='#f2d3a8', rim=WHITE):
    out = []
    n = 9
    for i in range(n + 1):
        t = i / n
        xx = -L / 2 + L * t
        w = W / 2 * (1 - max(0, (t - 0.55) / 0.45) ** 2) if t > 0.55 else W / 2 * (0.82 + 0.18 * math.sin(
            math.pi * t / 1.1))
        out.append((xx, max(0.03, w)))
    loop = [(a, b) for a, b in out] + [(a, -b) for a, b in reversed(out)]
    loop = [(x + a, z + b) for a, b in loop]
    p.prism(loop, 0.18, H - 0.18, col, top_color=inner, cell='gloss')
    inset = [(x + (a - x) * 0.9, z + (b - z) * 0.8) for a, b in loop]
    p.prism(inset, H - 0.005, 0.02, WOOD_D, cell='matte')
    rimp = loop
    for u, v in zip(rimp, rimp[1:] + rimp[:1]):
        K.bar(p, (u[0], H, u[1]), (v[0], H, v[1]), 0.1, 0.08, rim, cell='satin')
    for u, v in zip(loop, loop[1:] + loop[:1]):
        K.bar(p, (u[0], 0.45, u[1]), (v[0], 0.45, v[1]), 0.04, 0.08, WHITE, cell='satin')


def lemonade():
    M = Mini('lemonade')
    ye, gr, bl = '#ffe14a', '#2f9a4a', '#2f7fe8'
    a = M.at(1)
    for sx in (-1.1, 1.1):
        a.box(sx, 0, -1.2, 0.5, 0.25, 1.2, WOOD_D, bevel=0.03, seg=1)
    hull(a, 0, -1.2)
    a.box(0, 0.78, -1.2, 1.6, 0.08, 1.0, WOOD, bevel=0.02, seg=1, cell='satin')
    for i in range(2):
        a.lathe([(0, 0), (0.17, 0), (0.19, 0.4), (0.12, 0.48), (0, 0.48)], -0.4 + i * 0.8, 0.86, -1.25, '#fff6b0',
                seg=12, cell='gloss')
        a.cyl(-0.4 + i * 0.8, 1.34, -1.25, 0.09, 0.06, gr, seg=8)
    for i in range(4):
        a.cyl(-0.15 + i * 0.12, 0.86, -0.85, 0.05, 0.14, '#ffe14a', seg=8, cell='gloss')
    sign(a, 0, 0.12, -0.45, 1.3, 0.36, 'sign_lemonade', frame_c=gr, depth=0.06)
    b = M.at(2)
    b.cyl(-1.35, 0.7, -1.2, 0.07, 3.0, WOOD_D, seg=8)
    b.add([(0, 0, 0), (0, 2.1, 0), (2.4, 0.15, 0)], [(0, 1, 2), (0, 2, 1)], [WHITE, WHITE], pos=(-1.28, 1.25, -1.2),
          cell='satin')
    for k in range(3):
        y0 = 0.3 + k * 0.6
        b.add([(0, 0, 0), (0, 0.3, 0), (2.4 * (1 - (y0 + 0.3) / 2.1), 0.3 - 0.0, 0), (2.4 * (1 - y0 / 2.1), 0, 0)],
              [(0, 3, 2, 1), (1, 2, 3, 0)], [ye, ye], pos=(-1.28, 1.25 + y0 * 0.93, -1.19), cell='satin', ao=False)
    b.add([(0, 0, 0), (0.5, -0.15, 0), (0, -0.3, 0)], [(0, 1, 2), (0, 2, 1)], [RED, RED], pos=(-1.35, 3.7, -1.2),
          cell='satin')
    b.torus(1.7, 0.75, -0.55, 0.32, 0.09, '#ff5a3c', seg=16, seg2=6, R=rot(10, 80), pos=(1.72, 0.4, -0.3),
            cell='gloss')
    M.icon(2, 2, PK.lemon, -1.35, 3.7, -1.2, 0.45)
    c = M.at(3)
    pole(c, 1.3, -1.65, 2.35, bl, r=0.08)
    M.icon(3, 3, PK.lemon, 1.3, 2.25, -1.65, 1.35, R=rot(0, 0, 0))
    for (a_, b_) in (((-1.35, 3.2, -1.2), (1.3, 2.4, -1.65)),):
        pts = []
        for i in range(8):
            t = (i + 0.5) / 8
            q = Vector(a_).lerp(Vector(b_), t) - Vector((0, 0.35 * 4 * t * (1 - t), 0))
            c.add([(-0.09, 0, 0), (0.09, 0, 0), (0, -0.22, 0)], [(0, 2, 1), (0, 1, 2)],
                  ('#ff4d6d', '#ffd23f', '#3ad1ff', '#7be05a')[i % 4], pos=tuple(q), cell='satin', ao=False)
    M.person(3, 3, 'prop_staff_vendor', 0.3, -2.0)
    return M


BUILDERS = [soda, hotdog, popcorn, icecream, coffee, shake, donut, cotton, juice, gelato, pretzel, fries, smoothie,
            churro, bubbletea, roboVend, froyo, waffle, candyApple, lemonade]
ORDER = [b.__name__ for b in BUILDERS]


# ====================================================================== staff figures (lite, ~500 tris)
def staff_figure(name, shirt, hat=None, apron=None, skin='#ffd2b0', hair='#3b2418', pants='#2a2a34'):
    p = Part(name)
    for s in (-1, 1):
        p.lathe([(0.08, 0.08), (0.09, 0.6), (0, 0.64)], s * 0.11, 0, 0, pants, seg=6)
        p.box(s * 0.11, 0, 0.04, 0.16, 0.11, 0.28, '#2a2a30', bevel=0.03, seg=1)
    p.lathe([(0, 0.58), (0.21, 0.6), (0.25, 0.8), (0.22, 1.0), (0.12, 1.1), (0, 1.12)], 0, 0, 0, shirt, seg=9,
            cell='satin')
    for s in (-1, 1):
        p.cyl(0, 0, 0, 0.065, 0.42, shirt, seg=6, caps=False, pos=(s * 0.29, 1.04, 0), R=rot(0, 0, s * 172))
        p.sphere(s * 0.37, 0.56, 0.01, 0.08, skin, seg=6, rings=4)
    hy = 1.42
    p.cyl(0, 1.08, 0, 0.07, 0.1, skin, seg=6)
    p.sphere(0, hy, 0, 0.3, skin, seg=11, rings=7, sy=0.95)
    for s in (-1, 1):
        p.sphere(s * 0.11, hy + 0.02, 0.265, 0.045, '#1c1c22', seg=5, rings=3, ao=False)
        p.sphere(s * 0.17, hy - 0.07, 0.24, 0.045, '#ff9a8a', seg=5, rings=2, sy=0.5, ao=False)
    p.box(0, hy - 0.13, 0.27, 0.12, 0.025, 0.02, '#8a3b2c')
    prof = [(0.31 * math.sin(math.radians(a)), 0.31 * 0.95 * math.cos(math.radians(a))) for a in (105, 70, 35)]
    p.lathe(prof + [(0, 0.3)], 0, hy, -0.03, hair, seg=11, caps=False)
    if hat == 'chef':
        p.cyl(0, hy + 0.2, 0, 0.27, 0.16, '#ffffff', seg=11)
        p.sphere(0, hy + 0.46, 0, 0.32, '#ffffff', seg=11, rings=5, sy=0.55)
    elif hat == 'cap':
        p.sphere(0, hy + 0.08, 0, 0.315, RED, seg=11, rings=5, sy=0.75)
        p.box(0, hy + 0.12, 0.3, 0.36, 0.04, 0.24, RED, bevel=0.02, seg=1)
    elif hat == 'paper':
        p.box(0, hy + 0.2, 0, 0.5, 0.2, 0.36, '#ffffff', bevel=0.04, seg=1)
        p.box(0, hy + 0.22, 0.185, 0.46, 0.06, 0.01, '#ff5a7a')
    if apron:
        p.box(0, 0.62, 0.22, 0.38, 0.5, 0.04, apron)
    o = p.finish(ao_height=0.45, ao_min=0.72)
    o['height'] = 1.75
    return o


def staff_props():
    return [staff_figure('prop_staff_vendor', '#ff5a7a', hat='paper', apron='#ffffff', skin='#e8a77c'),
            staff_figure('prop_staff_chef', '#ffffff', hat='chef', apron='#ffffff', hair='#1e1e24'),
            staff_figure('prop_staff_cashier', '#2f8ff0', hat='cap', apron='#ffffff', hair='#f2c14e')]


# ====================================================================== assembly
_BUILT = {}
_STAFF = {}


def build(bid):
    """Build (once) and finish all parts of a business -> dict with meshes."""
    if bid in _BUILT:
        return _BUILT[bid]
    import bpy
    fn = BUILDERS[ORDER.index(bid)]
    M = fn()
    out = {'parts': [], 'icons': [], 'staff': M.staff}
    for (s0, s1), p in M.parts.items():
        o = p.finish(ao_height=0.5, ao_min=0.74)
        out['parts'].append((s0, s1, o.data))
        bpy.data.objects.remove(o)
    for j, (s0, s1, p, pos) in enumerate(M.icons):
        o = p.finish(ao_height=0.01, ao_min=1.0)
        out['icons'].append((s0, s1, o.data, pos))
        bpy.data.objects.remove(o)
    _BUILT[bid] = out
    return out


def staff_mesh(name):
    if not _STAFF:
        for o in staff_props():
            _STAFF[o.name] = o
    return _STAFF[name]


def stage_tris(bid, k):
    B = build(bid)
    t = sum(_tris(me) for s0, s1, me in B['parts'] if s0 <= k <= s1)
    t += sum(_tris(me) for s0, s1, me, _ in B['icons'] if s0 <= k <= s1)
    st = sum(_tris(staff_mesh(pr).data) for s0, s1, pr, *_ in B['staff'] if s0 <= k <= s1)
    return t, st


def _tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def assemble(bid, linked, empty, pos):
    """Nodes: <id> (at pos) -> <id>_s<k> -> parts / spin icon / staff (linked shared meshes)."""
    B = build(bid)
    root = empty(bid, None, pos, 0.0, {'kind': 'mini', 'stages': 3, 'stageMode': 'replace'})
    for k in (1, 2, 3):
        st = empty(f'{bid}_s{k}', root, (0, 0, 0), 0.0, None)
        for s0, s1, me in B['parts']:
            if s0 <= k <= s1:
                linked(f'{bid}_s{k}_m{s0}{s1}', me, st)
        for j, (s0, s1, me, ipos) in enumerate(B['icons']):
            if s0 <= k <= s1:
                linked(f'{bid}_s{k}_spin_icon', me, st, ipos)
        n = 0
        for s0, s1, pr, x, z, yaw in B['staff']:
            if s0 <= k <= s1:
                linked(f'{bid}_s{k}_staff_{n}', staff_mesh(pr).data, st, (x, 0, z), yaw)
                n += 1
    return root


def place_stage(bid, k, pos):
    """Preview helper: link stage k of a business at a world position."""
    import bpy

    def linked(name, data, parent, loc=(0, 0, 0), yaw=0.0):
        o = bpy.data.objects.new(name, data)
        bpy.context.scene.collection.objects.link(o)
        o.location = (pos[0] + loc[0], -(pos[2] + loc[2]), pos[1] + loc[1])
        o.rotation_euler = (0, 0, math.radians(yaw))
        return o
    B = build(bid)
    for s0, s1, me in B['parts']:
        if s0 <= k <= s1:
            linked('_pv', me, None)
    for s0, s1, me, ipos in B['icons']:
        if s0 <= k <= s1:
            linked('_pv', me, None, ipos)
    for s0, s1, pr, x, z, yaw in B['staff']:
        if s0 <= k <= s1:
            o = staff_mesh(pr)
            linked('_pv', o.data, None, (x, 0, z), yaw)
