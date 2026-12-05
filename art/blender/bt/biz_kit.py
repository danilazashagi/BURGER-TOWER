"""Plaza businesses kit (biz_<z>.glb): stage bookkeeping, giant product icons and shop building blocks.

Game space, metres, lot-local: origin = lot plate centre (y = 0 on the plate top), front (+z) = walkway / pad /
camera side. Footprint must stay inside x, z in [-5.5, 5.5] (11 x 11 m on the 12 x 12 lot).

`B.p(k)` geometry appears at stage k and stays; `B.p(k, until=m)` only for stages k..m. `B.icon()` makes a separate
mesh node (origin on its own axis) so the runtime can spin (`*_spin_*`) or bob (`*_bob_*`) it. `B.staff()` places a
rigid staff figure (`*_staff_*`). The build turns this into full-replacement stage nodes `<id>_s1..sN` that share
mesh data.
"""
import math

from mathutils import Vector

from . import empire_geo as G
from . import town_kit as K
from .town_kit import Part, beam, frame, rot, shade

TAU = math.pi * 2
HALF = 5.5            # footprint half size (11 x 11 m)

WHITE, CREAM, INK, DARK = '#fffaf0', '#fff1dc', '#1f2430', '#33333b'
CHROME, STEEL, GOLD, BRASS = '#dfe5ec', '#9aabbf', '#f2b632', '#d4a640'
WOOD, WOOD_D, LEAF, LEAF_L = '#b07040', '#6b4026', '#4fbf3e', '#7bd650'
RED, YEL = '#ef3b2d', '#ffc928'


class Biz:
    def __init__(self, bid, stages, zone):
        self.id, self.n, self.zone = bid, stages, zone
        self.parts = {}
        self.icon_parts = {}
        self.icons = []      # (k, until, key, pos, yaw, tag)
        self.inst = []       # (k, until, prop, pos, yaw, tag)

    def p(self, k, until=None):
        key = (k, until or self.n)
        if key not in self.parts:
            self.parts[key] = Part(f'{self.id}_m{k}' + (f'to{until}' if until else ''))
        return self.parts[key]

    def icon(self, k, key, build, x, y, z, yaw=0.0, until=None, tag='spin'):
        """Separate node: `build(part)` authors the icon around its own origin (axis = +y)."""
        if key not in self.icon_parts:
            q = Part(f'{self.id}_{key}')
            build(q)
            self.icon_parts[key] = q
        self.icons.append((k, until or self.n, key, (x, y, z), yaw, tag))

    def staff(self, k, kind, x, z, yaw=0.0, y=0.0, until=None):
        self.inst.append((k, until or self.n, f'prop_staff_{kind}', (x, y, z), yaw, 'staff'))


# ====================================================================== small helpers
def capsule(p, a, b, r, color, seg=10, rings=4, **kw):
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


def _rr(w, d, r, seg=6):
    """Rounded-rect outline, CCW seen from above (game x right, z toward the camera)."""
    r = min(r, w / 2 - 1e-3, d / 2 - 1e-3)
    hw, hd = w / 2 - r, d / 2 - r
    pts = []
    for cx, cz, a0 in ((hw, -hd, 0), (-hw, -hd, 90), (-hw, hd, 180), (hw, hd, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cz - r * math.sin(a)))
    return pts


def rbox(p, x, y, z, w, h, d, r, color, top=None, seg=6, **kw):
    """Box with rounded vertical corners (streamline diners, pavilions, kiosks)."""
    out = [(x + a, z + b) for a, b in _rr(w, d, r, seg)]
    return p.prism(out, y, h, color, top_color=top, **kw)


def steam(p, x, y, z, s=1.0, n=3):
    for i, (dx, dy, r) in enumerate(((0.0, 0.0, 0.16), (0.14, 0.3, 0.13), (-0.06, 0.58, 0.1), (0.08, 0.82, 0.08))[:n]):
        p.sphere(x + dx * s, y + dy * s, z, r * s, '#ffffff', seg=8, rings=5, cell='satin', ao=False)


def deck(p, x0, z0, x1, z1, tile, color, edge=None, h=0.06, var=0.05, seed=0):
    """Raised patio floor: plain box (sides) + tiled top."""
    p.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, h, z1 - z0, edge or shade(color, 0.8), bevel=0.02, seg=1)
    K.tiled(p, x0 + 0.03, z0 + 0.03, x1 - 0.03, z1 - 0.03, h + 0.003, tile, color, var=var, seed=seed)


def lights(p, pts, h, post=DARK, bulb='g_warm', sag=0.35, n=8):
    for x, z in pts:
        p.cyl(x, 0, z, 0.12, 0.08, post, seg=8)
        p.cyl(x, 0.08, z, 0.05, h - 0.08, post, seg=6, cell='metal')
        p.sphere(x, h, z, 0.08, post, seg=6, rings=3)
    for a, b in zip(pts, pts[1:]):
        K.string_lights(p, (a[0], h - 0.1, a[1]), (b[0], h - 0.1, b[1]), sag, n=n, bulb=bulb)


def round_planter(p, x, z, r=0.6, pot=WHITE, leaf=LEAF, y=0.0, flowers=None):
    from .town_props import blob
    p.lathe([(0, 0), (r * 0.8, 0), (r, 0.5), (r * 1.06, 0.56), (r * 0.92, 0.58), (0, 0.58)], x, y, z, pot, seg=14,
            cell='satin')
    blob(p, x, y + 0.58 + r * 0.5, z, r * 0.92, leaf, seed=int(abs(x) * 7 + abs(z) * 3) + 1, seg=10, rings=6)
    blob(p, x + r * 0.25, y + 0.58 + r * 0.98, z + 0.1, r * 0.52, LEAF_L, seed=int(abs(x) * 5) + 2, seg=8, rings=5)
    for i, c in enumerate(flowers or []):
        a = 1.3 + i * 2.1
        p.sphere(x + r * 0.7 * math.cos(a), y + 0.58 + r * 0.75, z - r * 0.7 * math.sin(a), 0.11, c, seg=6, rings=3)


def tree(p, x, z, s=1.0, leaf=LEAF, trunk=WOOD_D):
    from .town_props import blob
    p.cyl(x, 0, z, 0.12 * s, 1.4 * s, trunk, seg=7, r2=0.09 * s)
    blob(p, x, 1.9 * s, z, 0.85 * s, leaf, seed=int(abs(x) * 11 + abs(z) * 5) + 3, seg=10, rings=6)
    blob(p, x + 0.3 * s, 2.45 * s, z + 0.15 * s, 0.55 * s, LEAF_L, seed=int(abs(z) * 9) + 4, seg=8, rings=5)


def bench(p, x, z, yaw=0.0, wood=WOOD, metal=DARK, w=1.5):
    with frame(p, x, z, yaw):
        for sx in (-1, 1):
            p.box(sx * (w / 2 - 0.12), 0, 0, 0.08, 0.42, 0.42, metal, cell='metal')
        p.box(0, 0.42, 0, w, 0.07, 0.46, wood, bevel=0.02, seg=1, cell='satin')
        p.box(0, 0.6, -0.2, w, 0.3, 0.06, wood, bevel=0.02, seg=1, cell='satin')


def stool(p, x, z, seat=RED, y=0.0):
    p.cyl(x, y, z, 0.17, 0.03, CHROME, seg=8, cell='chrome')
    p.cyl(x, y, z, 0.035, 0.7, CHROME, seg=6, cell='chrome')
    p.cyl(x, y + 0.7, z, 0.2, 0.09, seat, seg=12, cell='gloss')


def railing(p, pts, h, color, post_c=None, top=0.06, closed=False):
    pts = list(pts) + ([pts[0]] if closed else [])
    for x, z in pts[:-1] if closed else pts:
        p.box(x, 0, z, 0.08, h, 0.08, post_c or color)
    for a, b in zip(pts, pts[1:]):
        K.bar(p, (a[0], h, a[1]), (b[0], h, b[1]), top, top, color, cell='satin')
        K.bar(p, (a[0], h * 0.5, a[1]), (b[0], h * 0.5, b[1]), 0.035, 0.035, color)


def flagpole(p, x, z, h, region, y=0.0):
    p.cyl(x, y, z, 0.05, h, '#e9edf2', seg=6, cell='chrome')
    p.sphere(x, y + h, z, 0.08, GOLD, seg=6, rings=3, cell='metal')
    p.sign(x + 0.55, y + h - 0.85, z, 1.05, 0.7, region, depth=0.02, both=True)


def burst(p, x, y, z, cell, r=1.3, n=12, seed=0):
    """Firework burst (glow rays + core)."""
    for k in range(n):
        a = TAU * k / n + seed
        d = Vector((math.cos(a), math.sin(a) * 0.9, 0.25 * math.sin(3 * a + seed)))
        beam(p, (x + d.x * r * 0.3, y + d.y * r * 0.3, z + d.z), (x + d.x * r, y + d.y * r, z + d.z * 2), 0.05,
             '#ffffff', seg=3, cell=cell, mat=1, ao=False)
        p.sphere(x + d.x * r * 1.06, y + d.y * r * 1.06, z + d.z * 2.1, 0.08, '#ffffff', seg=4, rings=2, cell=cell,
                 mat=1, ao=False)
    p.sphere(x, y, z, 0.2, '#ffffff', seg=6, rings=3, cell=cell, mat=1, ao=False)


def bulb_row(p, x0, x1, y, z, n, cell='g_bulb', r=0.06):
    for i in range(n):
        t = (i + 0.5) / n
        p.sphere(x0 + (x1 - x0) * t, y, z, r, '#ffffff', seg=6, rings=3, cell=cell, mat=1, ao=False)


def scallops(p, x0, x1, y, z, n, colors, r=0.2, yaw=0.0):
    """Row of half-disc valance scallops facing +z (awning fringe, icing, bunting)."""
    for i in range(n):
        t = (i + 0.5) / n
        c = colors[i % len(colors)]
        p.cyl(0, 0, 0, r, 0.04, c, seg=10, pos=(x0 + (x1 - x0) * t, y, z), R=rot(yaw, 90), cell='satin')


# ====================================================================== architecture
def shop_block(p, cx, cz, w, h, d, wall, base, trim, windows=2, win_kind='shop', door_c=RED, parapet=True,
               roof_c='#8a93a3', door_x=0.0, win_h=1.45, cell='matte'):
    """Shop building facing +z: walls, base band, shop windows + door, parapet + roof skin."""
    p.box(cx, 0, cz, w, h, d, wall, bevel=0.06, seg=1, cell=cell)
    fz = cz + d / 2
    p.box(cx, 0, fz + 0.02, w + 0.04, 0.5, 0.06, base, bevel=0.02, seg=1)
    K.door(p, cx + door_x, 0, fz + 0.03, 1.1, 2.15, door_c, frame_c=trim)
    if windows:
        avail = w / 2 - 0.85 - 0.35
        ww = (avail - 0.4 * (windows // 2 - 1)) / max(1, windows // 2)
        for i in range(windows):
            side = -1 if i < windows / 2 else 1
            kk = i if side < 0 else i - windows // 2
            x = cx + door_x + side * (0.95 + 0.25 + ww / 2 + kk * (ww + 0.4))
            K.window(p, x, 0.7, fz + 0.06, ww, win_h, win_kind, frame_c=trim, mull=(2, 1))
    if parapet:
        p.box(cx, h, cz, w + 0.25, 0.4, d + 0.25, trim, bevel=0.07, seg=2, cell='satin')
        p.box(cx, h + 0.4, cz, w - 0.2, 0.04, d - 0.2, roof_c)
    return fz


def flat_roof(p, cx, cz, w, d, y, trim, roof_c='#c9cbd2', h=0.36):
    p.box(cx, y, cz, w + 0.25, h, d + 0.25, trim, bevel=0.07, seg=2, cell='satin')
    p.box(cx, y + h, cz, w - 0.2, 0.04, d - 0.2, roof_c)


def open_kiosk(p, cx, cz, w, h, d, wall, trim, roof=None, counter=WHITE, band=None):
    """Kiosk open to the front: floor, back + side walls, roof slab with a trim, front counter."""
    p.box(cx, 0, cz, w, 0.1, d, '#d9d2c6', bevel=0.03, seg=1)
    p.box(cx, 0, cz - d / 2 + 0.1, w, h, 0.2, wall, bevel=0.04, seg=1)
    for sx in (-1, 1):
        p.box(cx + sx * (w / 2 - 0.1), 0, cz, 0.2, h, d, wall, bevel=0.04, seg=1)
    p.box(cx, h, cz, w + 0.3, 0.26, d + 0.3, roof or trim, bevel=0.08, seg=2, cell='satin')
    p.box(cx, h - 0.05, cz + d / 2 + 0.1, w + 0.34, 0.12, 0.1, trim, cell='satin')
    p.box(cx, 0, cz + d / 2 - 0.25, w - 0.2, 1.0, 0.5, counter, bevel=0.04, seg=1, cell='satin')
    p.box(cx, 1.0, cz + d / 2 - 0.22, w - 0.1, 0.07, 0.62, trim, bevel=0.02, seg=1, cell='satin')
    if band:
        p.box(cx, 0.1, cz + d / 2 + 0.01, w - 0.2, 0.3, 0.04, band)


def wheels(p, x, z, w, r=0.26):
    for s in (-1, 1):
        p.torus(0, 0, 0, r, 0.08, DARK, seg=14, seg2=5, pos=(x + s * w / 2, r + 0.08, z), R=rot(0, 0, 90))
        p.cyl(0, 0, 0, 0.1, 0.1, CHROME, seg=8, pos=(x + s * (w / 2 - 0.03), r + 0.08, z), R=rot(0, 0, 90),
              cell='chrome')


def pole(p, x, z, h, color=DARK, r=0.07, y=0.0):
    p.cyl(x, y, z, r * 3, 0.12, color, seg=10)
    p.cyl(x, y + 0.12, z, r, h - 0.12, color, seg=8, cell='metal')


def chalkboard(p, x, z, yaw=0.0):
    with frame(p, x, z, yaw):
        for side in (1, -1):
            with frame(p, 0, side * 0.12, 0 if side > 0 else 180):
                p.sign(0, 0, 0, 0.7, 0.95, 'menu_chalk', depth=0.04, back=WOOD, pitch=-9)


def table_set(p, x, z, top=WHITE, chair=RED, umb=None, chairs=2, y=0.0):
    K.table(p, x, z, top=top, chair=chair, umb=umb, chairs=chairs, y=y)


# ====================================================================== giant icons (origin = bottom centre)
def ic_burger(p, s=1.0, gold=False):
    G.burger(p, 0, 0, 0, s, gold=gold, seg=16)


def ic_pizza(p, s=1.0, R=None, pos=(0, 0, 0)):
    """Pizza slice lying in its local xz plane, tip toward +z, origin at the slice centre."""
    R = R or rot()
    pos = Vector(pos)
    L, W = 1.0 * s, 0.86 * s
    outline = [(0, L * 0.55), (W / 2, -L * 0.45), (-W / 2, -L * 0.45)]
    V = [(a, 0, b) for a, b in outline] + [(a, 0.09 * s, b) for a, b in outline]
    F = [(0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5), (3, 4, 5), (2, 1, 0)]
    fs = p.add(V, F, ['#f2b04a', '#f2b04a', '#f2b04a', '#ffcf3a', '#e8a03c'], cell='satin', pos=tuple(pos), R=R)
    p._fix_normals(fs)
    capsule(p, pos + R @ Vector((-W / 2 - 0.02 * s, 0.07 * s, -L * 0.45)),
            pos + R @ Vector((W / 2 + 0.02 * s, 0.07 * s, -L * 0.45)), 0.09 * s, '#e09a42', seg=8, rings=3,
            cell='satin')
    for (a, b) in ((0.0, 0.05), (-0.17, -0.25), (0.18, -0.22), (0.0, 0.28), (0.02, -0.34)):
        c = pos + R @ Vector((a * s, 0.09 * s, b * s))
        p.cyl(0, 0, 0, 0.085 * s, 0.03 * s, '#d8322a', seg=10, pos=tuple(c), R=R, cell='satin')
    for (a, b) in ((0.1, 0.12), (-0.12, 0.0), (0.08, -0.3), (-0.2, -0.36)):
        c = pos + R @ Vector((a * s, 0.095 * s, b * s))
        p.sphere(0, 0, 0, 0.035 * s, '#3c9a3a', seg=6, rings=3, sy=0.4, pos=tuple(c), R=R)


def ic_cup(p, s=1.0, cup=WHITE, sleeve='#8a5236', lid=None, saucer=True, n_steam=3):
    y = 0.0
    if saucer:
        p.lathe([(0, 0), (0.5 * s, 0.02 * s), (0.56 * s, 0.08 * s), (0.5 * s, 0.1 * s), (0, 0.08 * s)], 0, 0, 0,
                cup, seg=18, cell='gloss')
        y = 0.08 * s
    p.lathe([(0, 0), (0.28 * s, 0), (0.36 * s, 0.75 * s), (0.38 * s, 0.8 * s), (0.34 * s, 0.8 * s), (0, 0.74 * s)],
            0, y, 0, [cup, cup, cup, '#7a4128', '#6b3a22'], seg=18, cell='gloss')
    p.lathe([(0.315 * s, 0.25 * s), (0.345 * s, 0.6 * s)], 0, y, 0, sleeve, seg=18, caps=False, cell='matte')
    p.torus(0, 0, 0, 0.16 * s, 0.05 * s, cup, seg=12, seg2=5, pos=(0.37 * s, y + 0.45 * s, 0), R=rot(0, 90),
            cell='gloss')
    if lid:
        p.lathe([(0.39 * s, 0.78 * s), (0.4 * s, 0.86 * s), (0.26 * s, 0.95 * s), (0, 0.97 * s)], 0, y, 0, lid,
                seg=18, cell='satin')
    if n_steam:
        steam(p, 0, y + 1.05 * s, 0, s, n_steam)


def ic_cupcake(p, s=1.0, frost='#ff8fc0', liner='#ffb3d0'):
    p.lathe([(0, 0), (0.3 * s, 0), (0.4 * s, 0.42 * s), (0.42 * s, 0.44 * s), (0, 0.44 * s)], 0, 0, 0,
            ['#ffffff', liner, liner, liner], seg=14, cell='satin')
    for k in range(12):
        a = TAU * k / 12
        p.box(0, 0, 0, 0.05 * s, 0.4 * s, 0.03 * s, shade(liner, 0.85),
              pos=(0.36 * s * math.cos(a), 0.02 * s, -0.36 * s * math.sin(a)), R=rot(math.degrees(a) + 90, 0, -8))
    for r, yy in ((0.42, 0.52), (0.32, 0.7), (0.2, 0.86)):
        p.torus(0, yy * s, 0, r * s * 0.82, r * s * 0.32, frost, seg=14, seg2=7, cell='gloss')
    p.sphere(0, 1.02 * s, 0, 0.1 * s, '#e8283a', seg=8, rings=5, cell='gloss')
    beam(p, (0, 1.1 * s, 0), (0.06 * s, 1.24 * s, 0), 0.012 * s, '#5a8a2a')
    sprinkles(p, 0, 0.66 * s, 0, 0.3 * s, s, 10)


def sprinkles(p, x, y, z, rr, s, n, seed=0, lift=None):
    cols = ['#ffe14a', '#5fd3ff', '#ffffff', '#7be05a', '#ff5a3c']
    for k in range(n):
        a = TAU * k / n * 1.3 + seed
        r = rr * (0.6 + 0.4 * ((k * 7) % 3) / 2)
        p.box(0, 0, 0, 0.03 * s, 0.03 * s, 0.1 * s, cols[k % 5],
              pos=(x + r * math.cos(a), y + (0.1 * s if lift is None else lift) * (k % 2), z - r * math.sin(a)),
              R=rot(k * 47))


def ic_cake3(p, s=1.0, tiers=(('#ffb3d0', '#ffffff'), ('#ffe9b0', '#ff8fbd'), ('#c9f2e6', '#ffffff'))):
    """3-tier celebration cake: tiers with icing drips, cream rosettes, cherry and candles on top."""
    y = 0.0
    for i, (r, h) in enumerate(((0.95, 0.62), (0.7, 0.55), (0.47, 0.48))):
        body, ice = tiers[i]
        p.cyl(0, y, 0, r * s, h * s, body, seg=20, cell='satin')
        p.cyl(0, y + h * s, 0, (r + 0.02) * s, 0.08 * s, ice, seg=20, cell='gloss')
        n = 10 - i * 2
        for k in range(n):
            a = TAU * (k + 0.5 * (i % 2)) / n
            p.sphere((r + 0.01) * s * math.cos(a), y + (h - 0.08 - 0.06 * (k % 2)) * s, -(r + 0.01) * s * math.sin(a),
                     0.09 * s, ice, seg=6, rings=3, sy=1.6, cell='gloss')
            p.sphere((r - 0.08) * s * math.cos(a), y + (h + 0.12) * s, -(r - 0.08) * s * math.sin(a), 0.08 * s,
                     WHITE, seg=5, rings=3, cell='satin')
        y += (h + 0.08) * s
    p.sphere(0, y + 0.12 * s, 0, 0.14 * s, '#e8283a', seg=10, rings=6, cell='gloss')
    for k in range(3):
        a = TAU * k / 3 + 0.5
        x, z = 0.28 * s * math.cos(a), -0.28 * s * math.sin(a)
        p.cyl(x, y, z, 0.035 * s, 0.32 * s, ('#5fd3ff', '#ffe14a', '#7be05a')[k], seg=6, cell='gloss')
        p.sphere(x, y + 0.38 * s, z, 0.05 * s, '#ffffff', seg=5, rings=3, sy=1.6, cell='g_warm', mat=1, ao=False)


def ic_fries(p, s=1.0, box='#e8342a', band='#ffc928'):
    p.lathe([(0, 0), (0.32 * s, 0), (0.44 * s, 0.75 * s), (0.42 * s, 0.75 * s), (0, 0.72 * s)], 0, 0, 0,
            [box, box, box, box], seg=4, phase=math.pi / 4, cell='gloss', smooth=False)
    p.box(0, 0.22 * s, 0.25 * s, 0.38 * s, 0.24 * s, 0.03 * s, band, R=rot(0, 9), pos=(0, 0.22 * s, 0.25 * s))
    p.sign(0, 0.22 * s, 0.3 * s, 0.28 * s, 0.28 * s, 'badge', depth=0.01, pitch=-9)
    for i in range(16):
        a = TAU * i / 16 * 2.3
        r = (0.06 + 0.18 * ((i * 5) % 7) / 6) * s
        x, z = r * math.cos(a), -r * math.sin(a)
        h = (0.5 + 0.3 * ((i * 3) % 5) / 4) * s
        p.box(x, 0.45 * s, z, 0.09 * s, h, 0.09 * s, ('#ffd23f', '#ffc21e', '#ffe06a')[i % 3], cell='satin',
              R=rot(i * 37, 6 * math.sin(i), 8 * math.cos(i * 1.7)), pos=(x, 0.45 * s, z))


def ic_taco(p, s=1.0):
    """Hard-shell taco standing on its curve, opening up, axis along x."""
    n = 14
    V, F = [], []
    for i in range(n + 1):
        a = math.pi * i / n
        for (r, w) in ((0.62, -0.32), (0.62, 0.32)):
            V.append((-r * math.cos(a) * s, (0.62 - r * math.sin(a)) * s, w * s))
    for i in range(n):
        F.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
    fs = p.add(V, F, '#f5c04a', cell='satin')
    p._fix_normals(fs)
    # thickness: a slightly smaller inner shell, flipped
    V2 = [(x * 0.93, (y - 0.62 * s) * 0.93 + 0.62 * s + 0.0, z * 1.0) for x, y, z in V]
    fs2 = p.add(V2, [tuple(reversed(f)) for f in F], '#e8a83a', cell='satin')
    for side in (-1, 1):  # shell side faces (half discs)
        pts = [(-0.62 * math.cos(math.pi * i / n) * s, 0.62 * s - 0.62 * math.sin(math.pi * i / n) * s)
               for i in range(n + 1)]
        Vs = [(x, y, side * 0.32 * s) for x, y in pts]
        f = list(range(n + 1))
        fs3 = p.add(Vs, [tuple(f if side > 0 else reversed(f))], '#f0b443', cell='satin')
    # filling: lettuce frills, tomato, cheese along the opening
    for i in range(9):
        x = (-0.5 + i * 0.125) * s
        p.sphere(x, 0.62 * s, 0.0, 0.17 * s, '#58c23a', seg=7, rings=4, sy=0.7, cell='leaf')
        if i % 2 == 0:
            p.sphere(x + 0.05 * s, 0.72 * s, 0.12 * s, 0.08 * s, '#ef3a2c', seg=6, rings=3, cell='gloss')
        else:
            p.box(x, 0.7 * s, -0.08 * s, 0.05 * s, 0.05 * s, 0.22 * s, '#ffc21a', R=rot(i * 40),
                  pos=(x, 0.72 * s, -0.08 * s))
    p.sphere(0.25 * s, 0.74 * s, 0.05 * s, 0.1 * s, '#7a3e22', seg=6, rings=3, sy=0.6)
    p.sphere(-0.2 * s, 0.73 * s, -0.04 * s, 0.1 * s, '#7a3e22', seg=6, rings=3, sy=0.6)


def ic_bowl(p, s=1.0, bowl='#e8342a', rim='#ffffff', band='#ffc928'):
    p.lathe([(0, 0), (0.28 * s, 0), (0.32 * s, 0.06 * s), (0.6 * s, 0.42 * s), (0.66 * s, 0.56 * s),
             (0.6 * s, 0.56 * s), (0, 0.46 * s)], 0, 0, 0, [bowl, bowl, bowl, rim, rim, '#f0c070'], seg=20,
            cell='gloss')
    p.lathe([(0.5 * s, 0.3 * s), (0.565 * s, 0.38 * s)], 0, 0, 0, band, seg=20, caps=False, cell='gloss')
    for i in range(7):  # noodle loops on top
        a = TAU * i / 7
        p.torus(0.26 * s * math.cos(a), 0.5 * s, -0.26 * s * math.sin(a), 0.1 * s, 0.025 * s, '#ffe39a', seg=10,
                seg2=4, R=rot(math.degrees(a), 70), cell='satin',
                pos=(0.26 * s * math.cos(a), 0.5 * s, -0.26 * s * math.sin(a)))
    p.sphere(-0.2 * s, 0.53 * s, 0.12 * s, 0.13 * s, '#ffffff', seg=8, rings=4, sy=0.7, cell='satin')  # egg
    p.sphere(-0.2 * s, 0.58 * s, 0.12 * s, 0.07 * s, '#ffb21e', seg=8, rings=4, sy=0.6, cell='gloss')
    p.box(0.22 * s, 0.5 * s, -0.12 * s, 0.32 * s, 0.05 * s, 0.32 * s, '#8a4a2a', R=rot(20),
          pos=(0.22 * s, 0.5 * s, -0.12 * s))  # chashu
    for i in range(5):
        p.cyl(0.05 * s * i - 0.1 * s, 0.52 * s, 0.3 * s, 0.03 * s, 0.03 * s, '#5cbf3e', seg=6)
    for dz in (-0.06, 0.06):  # chopsticks
        beam(p, (-0.1 * s, 0.5 * s, dz * s), (0.55 * s, 1.25 * s, dz * s - 0.08 * s), 0.025 * s, '#c98a4a', seg=5,
             cell='satin')
    steam(p, -0.1 * s, 0.9 * s, 0.0, s * 0.9, 3)


def ic_drink(p, s=1.0, liquid='#52e8ff', glass='#e8fbff', straw='#ff4fd2'):
    p.lathe([(0, 0), (0.24 * s, 0), (0.24 * s, 0.05 * s), (0.08 * s, 0.1 * s), (0.06 * s, 0.4 * s),
             (0.06 * s, 0.4 * s)], 0, 0, 0, glass, seg=14, cell='gloss')
    p.lathe([(0.06 * s, 0.4 * s), (0.42 * s, 0.75 * s), (0.5 * s, 1.15 * s), (0.47 * s, 1.15 * s), (0, 1.05 * s)],
            0, 0, 0, [glass, glass, glass, liquid], seg=16, cell='gloss')
    p.lathe([(0.1 * s, 0.44 * s), (0.4 * s, 0.75 * s), (0.45 * s, 1.03 * s), (0, 1.03 * s)], 0, 0, 0,
            liquid, seg=16, cell='gloss')
    beam(p, (0.1 * s, 0.7 * s, 0), (0.3 * s, 1.6 * s, 0.0), 0.04 * s, straw, seg=6, cell='gloss')
    p.torus(0.42 * s, 1.1 * s, 0.1 * s, 0.17 * s, 0.05 * s, '#9be84a', seg=12, seg2=4, R=rot(30, 90),
            pos=(0.42 * s, 1.12 * s, 0.1 * s), cell='gloss')
    p.cyl(0, 0, 0, 0.14 * s, 0.02 * s, '#d8ff8a', seg=10, R=rot(30, 90), pos=(0.42 * s, 1.12 * s, 0.11 * s))
    p.sphere(-0.15 * s, 1.17 * s, 0.05 * s, 0.09 * s, '#e8283a', seg=8, rings=4, cell='gloss')


def ic_crown(p, s=1.0, gold='#ffcc33', gem='#ff4fd2'):
    n = 8
    p.cyl(0, 0, 0, 0.7 * s, 0.35 * s, gold, seg=24, cell='metal')
    p.torus(0, 0.06 * s, 0, 0.7 * s, 0.06 * s, '#ffe27a', seg=24, seg2=4, cell='metal')
    for k in range(n):
        a = TAU * k / n
        x, z = 0.66 * s * math.cos(a), -0.66 * s * math.sin(a)
        V = [(-0.18 * s, 0, 0), (0.18 * s, 0, 0), (0, 0.5 * s, 0)]
        V = V + [(vx, vy, -0.08 * s) for vx, vy, _ in V]
        fs = p.add(V, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], gold, cell='metal',
                   pos=(x, 0.33 * s, z), R=rot(math.degrees(a) + 90))
        p._fix_normals(fs)
        p.sphere(x * 1.02, 0.86 * s, z * 1.02, 0.08 * s, '#fff6c8', seg=6, rings=3, cell='metal')
        if k % 2 == 0:
            p.sphere(x * 1.06, 0.18 * s, z * 1.06, 0.09 * s, gem, seg=6, rings=3, cell='gloss')
    p.sphere(0, 0.35 * s, 0, 0.5 * s, '#c8281e', seg=14, rings=6, sy=0.6, cell='satin')
    p.sphere(0, 0.72 * s, 0, 0.1 * s, gold, seg=8, rings=4, cell='metal')


def globe(p, x, y, z, r):
    """UV-mapped globe (atlas 'globe'), centre at (x, y, z)."""
    u0, v0, u1, v1 = K.TEX.uv('globe')
    seg, rings = 20, 10
    V, F = [], []
    for k in range(rings + 1):
        b = -math.pi / 2 + math.pi * k / rings
        for i in range(seg + 1):
            a = TAU * i / seg
            V.append((r * math.cos(b) * math.cos(a), r * math.sin(b), -r * math.cos(b) * math.sin(a)))
    for k in range(rings):
        for i in range(seg):
            a0 = k * (seg + 1) + i
            F.append((a0, a0 + 1, a0 + seg + 2, a0 + seg + 1))

    def guv(fi, ci, v):
        idx = F[fi][ci]
        i, k = idx % (seg + 1), idx // (seg + 1)
        return (u0 + (u1 - u0) * i / seg, v0 + (v1 - v0) * k / rings)
    p.add(V, F, '#ffffff', uv=guv, pos=(x, y, z), cell='satin')
