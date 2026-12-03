"""Restaurant empire: 7 businesses x stages, plots, locked plot (see docs/ART_DIRECTION.md, Empire models).

Every business is authored as stage-tagged parts: `B.p(k)` holds geometry that appears at stage k and
stays; `B.p(k, until=m)` only for stages k..m (replaced later). `B.put()` places shared prop meshes
(customers, cars, spinning burger, airship) as linked instances. The build script turns this into
full-replacement stage nodes `<id>_s1..sN` that share mesh data (no duplicated bytes).

Plot: 6 x 6 units, top at y = 0, origin at the centre, front (camera side) = +z.
"""
import math

from mathutils import Vector

from . import empire_geo as G
from .empire_geo import Part, rot

TAU = math.pi * 2
PLOT = 6.0
H = PLOT / 2

# brand palette (sRGB)
RED, RED_D, YEL, ORA, WHITE, CREAM = '#e8342a', '#b8231c', '#ffc928', '#ff8a2a', '#fff8ee', '#ffe9c7'
TEAL, TEAL_D = '#19b3a6', '#0f7f86'
STEEL, STEEL_D, DARK = '#9aabbf', '#5b6c80', '#33333b'
GRASS, GRASS_D, DIRT, DIRT_D = '#79d354', '#5cbf45', '#c0864f', '#94603a'
PAVE, ASPH, ASPH_L = '#ddd5c8', '#4b505c', '#5a606d'
GOLD, WOOD, WOOD_D, GREEN_D = '#f2b632', '#7a4a2a', '#4e2d1c', '#1f5e48'


class Biz:
    def __init__(self, bid, stages):
        self.id = bid
        self.n = stages
        self.parts = {}
        self.inst = []      # (k, until, mesh, (x, y, z), yaw, scale, tag)
        self.plot = Part(f'{bid}_plot')

    def p(self, k, until=None):
        key = (k, until or self.n)
        if key not in self.parts:
            name = f'{self.id}_m{k}' + (f'to{until}' if until else '')
            self.parts[key] = Part(name)
        return self.parts[key]

    def put(self, k, mesh, x, z, yaw=0.0, y=0.0, s=1.0, until=None, tag=None):
        self.inst.append((k, until or self.n, mesh, (x, y, z), yaw, s, tag))

    def queue(self, k, pts, target, until=None, start=0):
        """Customers at pts [(x, z)] facing target (x, z)."""
        names = ['prop_customer_a', 'prop_customer_b', 'prop_customer_c', 'prop_customer_d', 'prop_customer_e']
        for i, (x, z) in enumerate(pts):
            yaw = math.degrees(math.atan2(target[0] - x, target[1] - z))
            self.put(k, names[(i + start) % len(names)], x, z, yaw, until=until)


# ====================================================================== small kit
def beam(p, a, b, r, color, seg=4, **kw):
    a, b = Vector(a), Vector(b)
    d = b - a
    R = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix()
    return p.cyl(0, 0, 0, r, d.length, color, seg=seg, pos=tuple(a), R=R, **kw)


def wire(p, a, b, sag, r=0.016, color='#2a2a30', n=4, bulbs=0, bulb='g_bulb'):
    pts = []
    for i in range(n + 1):
        t = i / n
        pts.append(Vector(a).lerp(Vector(b), t) - Vector((0, sag * 4 * t * (1 - t), 0)))
    for u, v in zip(pts, pts[1:]):
        beam(p, u, v, r, color, seg=3, ao=False)
    for i in range(bulbs):
        t = (i + 0.5) / bulbs
        q = Vector(a).lerp(Vector(b), t) - Vector((0, sag * 4 * t * (1 - t) + 0.05, 0))
        p.sphere(q.x, q.y, q.z, 0.06, '#ffffff', seg=6, rings=3, cell=bulb, mat=1, ao=False)


def bush(p, x, z, r=0.35, color=GRASS_D, y=0.0):
    p.sphere(x, y + r * 0.7, z, r, color, seg=8, rings=5, sy=0.8)


def tree(p, x, z, s=1.0, color='#4fbf3f'):
    p.cyl(x, 0, z, 0.07 * s, 0.7 * s, '#8a5a35', seg=6)
    p.sphere(x, 0.95 * s, z, 0.42 * s, color, seg=9, rings=6)
    p.sphere(x + 0.12 * s, 1.25 * s, z + 0.05 * s, 0.28 * s, G.mix(color, '#ffffff', 0.15), seg=8, rings=5)


def lamp(p, x, z, h=2.0, color=DARK):
    p.cyl(x, 0, z, 0.08, 0.12, color, seg=8)
    p.cyl(x, 0.12, z, 0.035, h - 0.12, color, seg=6)
    p.cyl(x, h - 0.02, z, 0.14, 0.06, color, seg=8)
    p.sphere(x, h - 0.06, z, 0.11, '#ffffff', seg=8, rings=4, cell='g_bulb', mat=1, ao=False)


def umbrella(p, x, z, h, R, c1, c2, n=8, y=0.0, finial=None):
    p.cyl(x, y, z, 0.025, h, '#f4f4f4', seg=5)
    V = [(0, h + R * 0.35, 0)]
    for i in range(n):
        a = TAU * i / n
        V.append((R * math.cos(a), h, -R * math.sin(a)))
    F, C = [], []
    for i in range(n):
        j = (i + 1) % n
        F.append((0, 1 + i, 1 + j))
        C.append(c1 if i % 2 == 0 else c2)
        F.append((0, 1 + j, 1 + i))   # underside
        C.append(G.mix(c1 if i % 2 == 0 else c2, '#000000', 0.25))
    p.add(V, F, C, pos=(x, y, z), cell='satin')
    if finial:
        p.sphere(x, y + h + R * 0.37, z, 0.05, finial, seg=6, rings=3, cell='metal')


def table(p, x, z, top=WHITE, leg=DARK, chairs=2, chair=RED, round_=True, umb=None):
    if round_:
        p.cyl(x, 0.42, z, 0.3, 0.04, top, seg=10)
    else:
        p.box(x, 0.42, z, 0.6, 0.04, 0.6, top)
    p.cyl(x, 0, z, 0.035, 0.42, leg, seg=5)
    p.cyl(x, 0, z, 0.14, 0.03, leg, seg=8)
    for i in range(chairs):
        a = TAU * i / chairs + 0.4
        cx, cz = x + 0.48 * math.cos(a), z - 0.48 * math.sin(a)
        p.box(cx, 0.24, cz, 0.24, 0.04, 0.24, chair, R=rot(math.degrees(a)), pos=(cx, 0.24, cz))
        p.cyl(cx, 0, cz, 0.025, 0.24, leg, seg=4)
        bx, bz = x + 0.6 * math.cos(a), z - 0.6 * math.sin(a)
        p.box(bx, 0.24, bz, 0.04, 0.3, 0.24, chair, R=rot(math.degrees(a)), pos=(bx, 0.24, bz))
    if umb:
        umbrella(p, x, z, 1.25, 0.7, umb[0], umb[1], finial=umb[2] if len(umb) > 2 else None)


def stool(p, x, z, seat=RED):
    p.cyl(x, 0, z, 0.03, 0.4, '#c8cdd4', seg=5, cell='metal')
    p.cyl(x, 0, z, 0.1, 0.02, '#c8cdd4', seg=6, cell='metal')
    p.cyl(x, 0.4, z, 0.13, 0.07, seat, seg=10, cell='satin')


def bin_(p, x, z, color=TEAL_D):
    p.cyl(x, 0, z, 0.15, 0.42, color, seg=8)
    p.cyl(x, 0.42, z, 0.16, 0.04, DARK, seg=8)


def planter(p, x, z, w=0.5, color=WOOD, plant=GRASS_D):
    p.box(x, 0, z, w, 0.3, w, color, bevel=0.03)
    bush(p, x, z, w * 0.55, plant, y=0.22)


def flag(p, x, z, h, region, yaw=0.0, pole='#e9edf2'):
    p.cyl(x, 0, z, 0.035, h, pole, seg=6, cell='metal')
    p.sphere(x, h, z, 0.05, GOLD, seg=6, rings=3, cell='metal')
    R = rot(yaw)
    off = R @ Vector((0.33, 0, 0))
    p.sign(x + off.x, h - 0.48, z + off.z, 0.62, 0.42, region, depth=0.015, yaw=yaw, both=True)


def a_frame(p, x, z, region, yaw=0.0, s=1.0):
    R = rot(yaw)
    for side in (1, -1):
        off = R @ Vector((0, 0, 0.1 * side * s))
        p.sign(x + off.x, 0, z + off.z, 0.55 * s, 0.7 * s, region if side == 1 else 'menu_chalk', depth=0.04,
               back=WOOD, yaw=yaw if side == 1 else yaw + 180, pitch=-8)


def fence(p, pts, h=0.45, color='#e8d4b0', post=None, step=0.6):
    post = post or color
    for a, b in zip(pts, pts[1:]):
        L = math.dist(a, b)
        n = max(1, round(L / step))
        for i in range(n + 1):
            t = i / n
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            p.box(x, 0, z, 0.08, h + 0.05, 0.08, post)
        for yy in (h * 0.4, h * 0.85):
            beam(p, (a[0], yy, a[1]), (b[0], yy, b[1]), 0.025, color, seg=4)


def pavers(p, x0, z0, x1, z1, size, colors, gap=0.03, y=0.006):
    """Grout quad + a grid of flat tiles with color variation (2 tris per tile)."""
    p.quad((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, z1 - z0, G.mix(colors[0], '#000000', 0.18), ao=False)
    nx, nz = max(1, round((x1 - x0) / size)), max(1, round((z1 - z0) / size))
    sx, sz = (x1 - x0) / nx, (z1 - z0) / nz
    for i in range(nx):
        for j in range(nz):
            c = colors[(i * 7 + j * 3 + (i * j) % 5) % len(colors)]
            p.quad(x0 + (i + 0.5) * sx, y + 0.006, z0 + (j + 0.5) * sz, sx - gap, sz - gap, c, ao=False)


TOP = 0.15  # plot tile thickness: the tile sits on the ground (y = 0); its surface and the business are at y = TOP


def plot_base(p, top=GRASS, rim='#d9d3c7'):
    """Raised tile from y = -TOP to 0 (the build lifts every plot/stage mesh by TOP afterwards)."""
    p.box(0, -TOP, 0, PLOT, TOP, PLOT, [rim] * 4 + [top, rim], bevel=0.05, seg=2, ao=False)


def lines(p, segs, w=0.07, color='#ffffff', y=0.02):
    for a, b in segs:
        p.ribbon([a, b], w, y, color, ao=False)


def window(p, x, y, z, w, h, frame=WHITE, yaw=0.0, glow=False, depth=0.06, sill=True):
    """Framed window on a wall facing +z (after yaw). Glass uses the glass cell or lit interior."""
    R = rot(yaw)
    if glow:
        p.sign(x, y, z, w, h, 'win_lit', depth=depth, back=frame, mat=1, yaw=yaw)
    else:
        p.sign(x, y, z, w, h, 'glass', depth=depth, back=frame, yaw=yaw)
    t = 0.06
    for dx, dy, ww, hh in ((0, -t, w + 2 * t, t), (0, h, w + 2 * t, t), (-(w + t) / 2, 0, t, h), ((w + t) / 2, 0, t, h)):
        o = R @ Vector((dx, 0, 0.02))
        p.box(x + o.x, y + dy, z + o.z, ww, hh, depth + 0.04, frame, R=R, pos=(x + o.x, y + dy, z + o.z))
    if sill:
        o = R @ Vector((0, 0, 0.06))
        p.box(x + o.x, y - t - 0.03, z + o.z, w + 0.2, 0.04, 0.12, frame, R=R, pos=(x + o.x, y - t - 0.03, z + o.z))


def awning(p, x, y, z, w, d, c1, c2, n=None, drop=0.35, yaw=0.0, valance=True):
    """Striped canopy: back edge at (y, z - d/2 rotated), sloping down to the front."""
    n = n or max(3, round(w / 0.3))
    R = rot(yaw)
    pitch = math.degrees(math.atan2(drop, d))
    L = math.hypot(d, drop)
    sw = w / n
    for i in range(n):
        lx = -w / 2 + (i + 0.5) * sw
        c = c1 if i % 2 == 0 else c2
        base = R @ Vector((lx, 0, -d / 2))
        Rs = R @ rot(0, pitch)
        # strip as a box whose local z runs from the back edge to the front edge
        V = [(-sw / 2, 0, 0), (sw / 2, 0, 0), (sw / 2, 0.04, 0), (-sw / 2, 0.04, 0),
             (-sw / 2, 0, L), (sw / 2, 0, L), (sw / 2, 0.04, L), (-sw / 2, 0.04, L)]
        F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)]
        p.add(V, F, c, pos=(x + base.x, y, z + base.z), R=Rs, cell='satin')
        if valance:
            fr = R @ Vector((lx, 0, d / 2))
            V = [(-sw / 2, 0, 0), (sw / 2, 0, 0), (sw / 2, 0.22, 0), (-sw / 2, 0.22, 0)]
            ff = p.add(V + [(0, -0.07, 0)], [(0, 1, 2, 3), (0, 4, 1)], c, pos=(x + fr.x, y - drop - 0.2, z + fr.z + 0.0),
                       R=R, cell='satin')
            ff += p.add(V + [(0, -0.07, 0)], [(3, 2, 1, 0), (1, 4, 0)], G.mix(c, '#000000', 0.2),
                        pos=(x + fr.x, y - drop - 0.2, z + fr.z - 0.005), R=R, cell='satin')


def sign_box(p, x, y, z, w, h, region, frame=WHITE, depth=0.12, mat=0, yaw=0.0, bulbs=0):
    """Chunky lightbox sign with a frame and optional marquee bulbs."""
    R = rot(yaw)
    p.box(x, y - 0.05, z, w + 0.12, h + 0.1, depth, frame, bevel=0.03, R=R, pos=(x, y - 0.05, z))
    o = R @ Vector((0, 0, depth / 2 + 0.005))
    p.sign(x + o.x, y, z + o.z, w, h, region, depth=0.02, back=frame, mat=mat, yaw=yaw)
    if bulbs:
        for i in range(bulbs):
            t = (i + 0.5) / bulbs
            for yy in (y - 0.02, y + h + 0.02):
                q = R @ Vector((-w / 2 + t * w, 0, depth / 2 + 0.03))
                p.sphere(x + q.x, yy, z + q.z, 0.035, '#ffffff', seg=6, rings=3, cell='g_bulb', mat=1, ao=False)


# ====================================================================== 1. Burger Stand (5)
def stand():
    B = Biz('stand', 5)
    pl = B.plot
    plot_base(pl)
    pavers(pl, -2.5, -2.2, 2.5, 2.6, 0.48, ['#e9e1d3', '#ddd3c2', '#f1eadf', '#d6ccbb'])
    pl.box(0, 0, 2.75, 6.0, 0.08, 0.22, '#cfd3d8', ao=False)  # curb
    for x in (-2.6, -1.7, 1.8, 2.6):
        bush(pl, x, -2.65, 0.34)
    tree(pl, 2.55, -1.4, 0.9)
    lamp(pl, -2.65, 2.3, 2.1)
    # ---- s1: bare street cart with a parasol and the chef
    p = B.p(1)
    cx, cz = 0.0, -0.7
    p.box(cx, 0.2, cz, 1.9, 0.5, 0.8, [WHITE, WHITE, WHITE, WHITE, WHITE, WHITE], bevel=0.06)
    p.box(cx, 0.2, cz + 0.405, 1.78, 0.16, 0.02, RED)
    p.box(cx, 0.52, cz + 0.405, 1.78, 0.06, 0.02, YEL)
    p.box(cx, 0.7, cz, 2.02, 0.07, 0.94, YEL, bevel=0.025)
    p.box(cx - 0.45, 0.77, cz - 0.1, 0.7, 0.04, 0.5, '#c4c9d0', cell='metal')
    for i, dx in enumerate((-0.65, -0.45, -0.25)):
        p.cyl(cx + dx, 0.81, cz - 0.1, 0.085, 0.04, '#7a3e22', seg=8)
    for dx, col in ((0.55, RED), (0.68, YEL)):
        p.cyl(cx + dx, 0.77, cz + 0.2, 0.05, 0.2, col, seg=6, cell='satin')
        p.cyl(cx + dx, 0.97, cz + 0.2, 0.02, 0.06, col, seg=4)
    p.box(cx + 0.3, 0.77, cz - 0.2, 0.36, 0.12, 0.26, '#f3c27a')  # bun tray
    for s in (-1, 1):
        p.torus(0, 0, 0, 0.24, 0.05, DARK, seg=14, seg2=5, pos=(cx + s * 1.0, 0.26, cz), R=rot(0, 0, 90))
        p.cyl(0, 0, 0, 0.06, 0.1, '#c4c9d0', seg=6, pos=(cx + s * 0.97, 0.26, cz), R=rot(0, 0, 90), cell='metal')
        for k in range(4):
            beam(p, (cx + s * 1.0, 0.26, cz), (cx + s * 1.0, 0.26 + 0.22 * math.cos(k * 0.785 * 2),
                                               cz + 0.22 * math.sin(k * 0.785 * 2)), 0.012, '#c4c9d0', seg=3)
    beam(p, (cx - 0.95, 0.62, cz - 0.3), (cx - 1.35, 0.75, cz - 0.3), 0.025, '#c4c9d0', cell='metal')
    beam(p, (cx - 0.95, 0.62, cz + 0.3), (cx - 1.35, 0.75, cz + 0.3), 0.025, '#c4c9d0', cell='metal')
    beam(p, (cx - 1.35, 0.75, cz - 0.32), (cx - 1.35, 0.75, cz + 0.32), 0.03, DARK)
    p.box(cx - 0.97, 0.0, cz, 0.06, 0.2, 0.06, '#c4c9d0')
    p.box(cx + 0.95, 0.0, cz, 0.06, 0.2, 0.06, '#c4c9d0')
    p.sign(cx + 0.45, 0.24, cz + 0.415, 0.26, 0.26, 'badge', depth=0.015)
    q = B.p(1, until=1)  # parasol, replaced by the awning booth
    umbrella(q, cx + 0.75, cz - 0.15, 1.55, 0.85, RED, YEL, n=10, y=0.7)
    B.put(1, 'prop_staff_chef', cx - 0.1, cz - 0.72, 0)
    # ---- s2: posts + striped awning + BURGERS sign, back panel, bin
    p = B.p(2)
    for sx in (-0.98, 0.98):
        p.box(cx + sx, 0.77, cz + 0.36, 0.07, 1.0, 0.07, RED)
        p.box(cx + sx, 0, cz - 1.12, 0.08, 1.85, 0.08, RED)
    p.box(cx, 0, cz - 1.17, 2.04, 1.82, 0.06, [WHITE, WHITE, WHITE, WHITE, WHITE, WHITE])
    p.box(cx, 0, cz - 1.135, 2.0, 0.3, 0.02, RED)
    for i in range(3):
        p.box(cx - 0.55 + i * 0.55, 1.15, cz - 1.08, 0.4, 0.03, 0.12, WOOD)
        p.box(cx - 0.6 + i * 0.55, 1.18, cz - 1.08, 0.12, 0.16, 0.08, (RED, YEL, ORA)[i], cell='satin')
    awning(p, cx, 1.86, cz - 0.3, 2.16, 1.75, RED, WHITE, n=8, drop=0.38)
    sign_box(p, cx, 1.86, cz - 1.1, 1.7, 0.43, 'stand_sign', frame=YEL, depth=0.1)
    bin_(p, cx + 1.45, cz + 0.45, RED)
    # ---- s3: chalk menu, stools, side bar, crates
    p = B.p(3)
    a_frame(p, cx - 1.75, cz + 1.15, 'menu_chalk', yaw=25)
    for dx in (-0.55, 0.0, 0.55):
        stool(p, cx + dx, cz + 0.85)
    p.box(cx, 0.68, cz + 0.6, 1.9, 0.05, 0.3, WOOD, bevel=0.015)
    for s in (-1, 1):
        beam(p, (cx + s * 0.8, 0.55, cz + 0.46), (cx + s * 0.8, 0.68, cz + 0.72), 0.02, WOOD_D)
    p.box(cx + 1.4, 0, cz - 0.3, 0.45, 0.3, 0.4, WOOD, bevel=0.02)
    p.box(cx + 1.4, 0.3, cz - 0.3, 0.4, 0.25, 0.36, '#c98b4a', bevel=0.02)
    planter(p, cx - 1.45, cz - 0.3, 0.4, RED)
    # ---- s4: neon OPEN pole sign + big rotating burger
    p = B.p(4)
    p.cyl(cx, 2.3, cz - 1.1, 0.14, 0.08, DARK, seg=8)
    p.cyl(cx, 2.38, cz - 1.1, 0.035, 0.12, DARK, seg=6)
    B.put(4, 'prop_burger_giant', cx, cz - 1.1, 0, y=2.48, s=0.85, tag='spin')
    px, pz = cx + 1.55, cz + 0.6
    p.cyl(px, 0, pz, 0.12, 0.1, DARK, seg=8)
    p.cyl(px, 0.1, pz, 0.05, 1.5, DARK, seg=6)
    sign_box(p, px, 1.55, pz, 0.95, 0.38, 'neon_open', frame='#2a2236', depth=0.1, mat=1, yaw=-20)
    for i in range(7):
        t = i / 6
        p.sphere(cx - 1.0 + 2.0 * t, 1.44, cz + 0.6, 0.05, '#ffffff', seg=6, rings=3,
                 cell='g_bulb', mat=1, ao=False)
    # ---- s5: queue + string lights + bunting + second cooler
    p = B.p(5)
    posts = [(-2.6, -1.9), (2.6, -1.9), (2.6, 2.0), (-2.6, 2.0)]
    for x, z in posts:
        p.cyl(x, 0, z, 0.05, 2.35, DARK, seg=6)
        p.sphere(x, 2.35, z, 0.07, DARK, seg=6, rings=3)
    for a, b in zip(posts, posts[1:] + posts[:1]):
        wire(p, (a[0], 2.3, a[1]), (b[0], 2.3, b[1]), 0.35, bulbs=7)
    for a in posts:
        wire(p, (a[0], 2.3, a[1]), (cx, 2.05, cz - 0.1), 0.25, bulbs=4, bulb='g_warm')
    p.box(cx - 1.45, 0, cz + 0.35, 0.5, 0.42, 0.38, TEAL, bevel=0.03)
    p.box(cx - 1.45, 0.42, cz + 0.35, 0.52, 0.06, 0.4, WHITE, bevel=0.02)
    B.queue(5, [(0.95, 0.75), (1.35, 1.35), (1.7, 1.95), (2.15, 2.4)], (0.2, -0.2))
    B.queue(5, [(-0.55, 0.35)], (-0.55, -1.0), start=4)
    return B


# ====================================================================== 2. Food Truck (4)
def truck():
    B = Biz('truck', 4)
    pl = B.plot
    plot_base(pl)
    pl.quad(0, 0.006, -0.1, 6.0, 4.4, ASPH, ao=False)
    lines(pl, [((-2.6, -2.2), (-2.6, 2.0)), ((2.6, -2.2), (2.6, 2.0)), ((-2.6, -2.2), (2.6, -2.2))], 0.08)
    pavers(pl, -3.0, 2.12, 3.0, 3.0, 0.42, ['#e9e1d3', '#ddd3c2', '#f1eadf'])
    pl.box(0, 0, 2.12, 6.0, 0.06, 0.12, '#cfd3d8', ao=False)
    for x in (-2.55, 2.55):
        tree(pl, x, -2.6, 0.85)
    bush(pl, 0, -2.75, 0.3)
    bush(pl, -1.0, -2.75, 0.28)
    bush(pl, 1.1, -2.75, 0.3)

    def body(p, painted):
        main = TEAL if painted else '#eef1f4'
        cab = TEAL_D if painted else '#cfd6de'
        tx, tz = -0.3, -0.75
        # box body (x -2.0 .. 0.9) and cab (0.9 .. 1.75)
        p.box(tx - 0.55, 0.32, tz, 2.9, 1.55, 1.5, main, bevel=0.1)
        p.box(tx + 1.32, 0.32, tz, 0.95, 0.95, 1.42, cab, bevel=0.12)
        p.box(tx + 1.62, 0.8, tz, 0.4, 0.3, 1.2, '#9fd8ff', cell='gloss', R=rot(0, 0, -18), pos=(tx + 1.66, 0.82, tz))
        p.box(tx + 1.32, 0.86, tz + 0.715, 0.5, 0.3, 0.02, '#9fd8ff', cell='gloss')
        p.box(tx + 0.0, 0.22, tz, 3.9, 0.14, 1.3, DARK)
        p.box(tx + 1.85, 0.3, tz, 0.12, 0.18, 1.3, '#c4c9d0', cell='metal')
        p.box(tx - 2.05, 0.3, tz, 0.1, 0.16, 1.3, '#c4c9d0', cell='metal')
        for s in (-1, 1):
            p.box(tx + 1.79, 0.5, tz + s * 0.5, 0.04, 0.12, 0.2, '#ffffff', cell='g_bulb', mat=1, ao=False)
        for wx in (-1.45, 0.25, 1.3):
            for s in (-1, 1):
                p.cyl(0, 0, 0, 0.3, 0.22, '#26262c', seg=12, pos=(tx + wx, 0.3, tz + s * 0.66), R=rot(0, 90))
                p.cyl(0, 0, 0, 0.15, 0.225, '#d8dde4', seg=8, pos=(tx + wx, 0.3, tz + s * 0.66), R=rot(0, 90),
                      cell='metal')
        if painted:
            p.box(tx - 0.55, 0.55, tz + 0.755, 2.9, 0.14, 0.02, ORA)
            p.box(tx - 0.55, 0.55, tz - 0.755, 2.9, 0.14, 0.02, ORA)
            p.box(tx + 1.32, 0.55, tz + 0.715, 0.95, 0.1, 0.02, ORA)
            p.box(tx - 0.55, 1.87, tz, 2.95, 0.06, 1.55, ORA, bevel=0.02)
        # serving hatch (front side, +z)
        p.box(tx - 0.65, 0.95, tz + 0.74, 1.5, 0.62, 0.04, '#3a2a2a')
        p.box(tx - 0.65, 0.92, tz + 0.82, 1.6, 0.05, 0.2, '#c4c9d0', cell='metal')
        p.box(0, 0, 0, 1.55, 0.04, 0.42, main, R=rot(0, -32), pos=(tx - 0.65, 1.57 + 0.11, tz + 0.76 + 0.18))
        p.box(0, 0, 0, 1.45, 0.02, 0.36, '#ffffff', cell='g_bulb', mat=1, ao=False, R=rot(0, -32),
              pos=(tx - 0.65, 1.57 + 0.11 - 0.012, tz + 0.76 + 0.18))
        return tx, tz

    p = B.p(1, until=1)
    tx, tz = body(p, False)
    p = B.p(2)
    body(p, True)
    # side lettering panel under the rear window + badge on the cab door
    p.sign(tx - 0.65, 0.6, tz + 0.77, 1.5, 0.3, 'truck_side', depth=0.012)
    p.sign(tx + 1.32, 0.42, tz + 0.73, 0.38, 0.38, 'badge', depth=0.012)
    p.cyl(tx - 0.55, 1.93, tz, 0.1, 0.12, DARK, seg=6)
    B.put(2, 'prop_burger_giant', tx - 0.55, tz, 0, y=2.05, s=0.75, tag='spin')
    B.put(1, 'prop_staff_chef', tx - 0.9, tz + 0.15, 0, y=0.38)
    # ---- s3: awning over hatch, folding tables, queue of 2
    p = B.p(3)
    awning(p, tx - 0.65, 2.0, tz + 1.25, 1.9, 0.95, ORA, WHITE, n=7, drop=0.3)
    for s in (-1, 1):
        p.cyl(tx - 0.65 + s * 0.9, 0, tz + 1.7, 0.03, 1.5, '#c4c9d0', seg=5, cell='metal')
    table(p, -2.1, 1.25, top=WHITE, chair=ORA, chairs=2)
    table(p, 1.9, 1.2, top=WHITE, chair=TEAL, chairs=2)
    a_frame(p, 1.0, 0.75, 'menu_chalk', yaw=-25, s=0.9)
    B.queue(3, [(tx - 0.55, 0.65), (tx - 0.15, 1.3)], (tx - 0.65, tz))
    # ---- s4: string lights, second hatch + chef, queue of 4
    p = B.p(4)
    posts = [(-2.7, 2.0), (2.7, 2.0)]
    for x, z in posts:
        p.cyl(x, 0, z, 0.05, 2.3, DARK, seg=6)
    wire(p, (-2.7, 2.25, 2.0), (tx - 1.95, 2.1, tz + 0.2), 0.3, bulbs=6)
    wire(p, (2.7, 2.25, 2.0), (tx + 0.9, 2.1, tz + 0.2), 0.3, bulbs=6)
    wire(p, (-2.7, 2.25, 2.0), (2.7, 2.25, 2.0), 0.4, bulbs=10, bulb='g_warm')
    sign_box(p, tx - 0.65, 2.0, tz + 0.15, 1.2, 0.3, 'neon_open', frame='#2a2236', depth=0.08, mat=1)
    p.box(tx - 2.3, 0, tz + 0.2, 0.45, 0.5, 0.45, '#ffffff', bevel=0.03)
    p.box(tx - 2.3, 0.5, tz + 0.2, 0.48, 0.06, 0.48, ORA, bevel=0.02)
    # second serving point: fries cart with its own parasol and cook
    fx, fz = 2.25, -0.3
    p.box(fx, 0.18, fz, 1.0, 0.42, 0.55, TEAL, bevel=0.05)
    p.box(fx, 0.6, fz, 1.1, 0.05, 0.62, ORA, bevel=0.02)
    p.box(fx - 0.2, 0.65, fz, 0.4, 0.14, 0.3, '#c4c9d0', cell='metal')
    for i in range(5):
        p.box(fx - 0.32 + i * 0.06, 0.72, fz + (i % 2) * 0.05, 0.03, 0.12, 0.03, '#ffd23f')
    p.sign(fx + 0.25, 0.22, fz + 0.28, 0.3, 0.3, 'badge', depth=0.015)
    for s_ in (-1, 1):
        p.cyl(0, 0, 0, 0.16, 0.06, DARK, seg=10, pos=(fx + s_ * 0.52, 0.16, fz), R=rot(0, 0, 90))
    umbrella(p, fx + 0.35, fz - 0.15, 1.45, 0.75, TEAL, ORA, n=10, y=0.0)
    B.put(4, 'prop_staff_chef', fx - 0.1, fz - 0.5, 0)
    B.queue(4, [(tx + 0.35, 1.85), (tx + 0.85, 2.35)], (tx - 0.65, tz), start=2)
    B.queue(4, [(-2.1, 1.85)], (-2.1, 1.25), start=4)
    return B


# ====================================================================== 3. Fast Food Restaurant (4)
def fast_food():
    B = Biz('fastFood', 4)
    pl = B.plot
    plot_base(pl)
    pavers(pl, -3.0, 0.15, 3.0, 2.95, 0.5, ['#efe7da', '#e1d7c6', '#f5efe4', '#dcd1bf'])
    pl.quad(1.95, 0.006, -1.2, 2.1, 2.9, ASPH, ao=False)
    lines(pl, [((1.0, -2.6), (2.9, -2.6)), ((1.0, -1.6), (2.9, -1.6)), ((1.0, -0.6), (2.9, -0.6))], 0.07)
    for x in (-2.7, 2.7):
        bush(pl, x, 2.7, 0.28, '#4fbf3f')
    bx, bz, W, D, Hh = -0.85, -1.45, 3.3, 2.1, 1.55
    # ---- s1: diner building
    p = B.p(1)
    p.box(bx, 0, bz, W, Hh, D, [WHITE, WHITE, WHITE, WHITE, WHITE, WHITE], bevel=0.05)
    p.box(bx, 0, bz + D / 2 + 0.005, W, 0.28, 0.04, RED)
    p.box(bx, Hh, bz, W + 0.16, 0.34, D + 0.16, RED, bevel=0.04)
    p.box(bx, Hh + 0.34, bz, W + 0.2, 0.06, D + 0.2, [WHITE] * 4 + ['#cfd3da', WHITE], bevel=0.02)
    p.box(bx, Hh + 0.4, bz + D / 2 + 0.04, W + 0.2, 0.12, 0.12, WHITE, bevel=0.02)
    p.sign(bx, Hh + 0.02, bz + D / 2 + 0.09, 2.6, 0.31, 'fascia', depth=0.02)
    for wx in (-1.15, 0.0):
        window(p, bx + wx, 0.42, bz + D / 2 + 0.02, 0.9, 0.85, frame=RED, sill=False)
    # door
    p.box(bx + 1.05, 0, bz + D / 2 + 0.03, 0.66, 1.18, 0.06, RED)
    p.sign(bx + 1.05, 0.05, bz + D / 2 + 0.065, 0.5, 1.02, 'glass', depth=0.01)
    awning(p, bx + 1.05, 1.42, bz + D / 2 + 0.3, 0.95, 0.5, RED, WHITE, n=4, drop=0.15)
    for wz in (-0.5, 0.45):
        window(p, bx + W / 2 + 0.02, 0.5, bz + wz, 0.6, 0.7, frame=RED, yaw=90, sill=False)
    p.box(bx - 0.6, Hh + 0.4, bz - 0.3, 0.7, 0.35, 0.55, '#c4c9d0', bevel=0.04, cell='metal')
    p.cyl(bx - 0.6, Hh + 0.75, bz - 0.3, 0.18, 0.04, '#8b96a3', seg=10)
    p.box(bx + 0.9, Hh + 0.4, bz - 0.5, 0.4, 0.25, 0.4, '#c4c9d0', bevel=0.03, cell='metal')
    bench = (bx - 1.2, bz + D / 2 + 0.55)
    p.box(bench[0], 0.28, bench[1], 0.9, 0.06, 0.3, WOOD, bevel=0.015)
    for s in (-1, 1):
        p.box(bench[0] + s * 0.35, 0, bench[1], 0.06, 0.28, 0.26, DARK)
    bin_(p, bx + 1.6, bz + D / 2 + 0.4, RED)
    B.put(1, 'prop_customer_c', bx + 1.0, bz + D / 2 + 0.6, 0)
    # ---- s2: pole sign + outdoor tables
    p = B.p(2)
    px, pz = 2.35, 1.0
    p.box(px, 0, pz, 0.36, 0.25, 0.36, '#c4c9d0', bevel=0.03)
    p.cyl(px, 0.25, pz, 0.1, 2.6, '#d8dde4', seg=8, cell='metal')
    sign_box(p, px, 2.5, pz, 0.85, 1.19, 'pole_sign', frame=WHITE, depth=0.16, bulbs=6)
    table(p, -2.2, 1.0, top=WHITE, chair=RED, chairs=2, umb=(RED, WHITE))
    table(p, -0.85, 1.35, top=WHITE, chair=YEL, chairs=2, umb=(YEL, RED))
    # ---- s3: extended dining room (annex with lit windows, customers inside) + people outside
    p = B.p(3)
    ax, aw = -2.65, 0.8
    p.box(ax + 0.12, 0, bz + 0.1, aw + 0.3, 1.25, D - 0.2, WHITE, bevel=0.04)
    p.box(ax + 0.12, 1.25, bz + 0.1, aw + 0.44, 0.22, D - 0.06, RED, bevel=0.03)
    window(p, ax + 0.12, 0.3, bz + D / 2 - 0.05 + 0.02, 0.8, 0.75, frame=RED, glow=True, sill=False)
    window(p, ax - 0.33, 0.3, bz + 0.1, 1.3, 0.75, frame=RED, glow=True, yaw=-90, sill=False)
    for wx in (-1.15, 0.0):
        p.sign(bx + wx, 0.46, bz + D / 2 + 0.06, 0.86, 0.8, 'win_lit', depth=0.01, mat=1)
    B.queue(3, [(bx + 0.55, 0.45), (bx - 0.25, 0.65)], (bx + 1.05, bz + 1.2), start=1)
    # ---- s4: rooftop giant burger + neon brand sign + mascot statue + crowd
    p = B.p(4)
    p.cyl(bx - 0.1, Hh + 0.4, bz - 0.05, 0.55, 0.18, RED, seg=14)
    p.cyl(bx - 0.1, Hh + 0.58, bz - 0.05, 0.12, 0.25, DARK, seg=8)
    B.put(4, 'prop_burger_giant', bx - 0.1, bz - 0.05, 0, y=Hh + 0.83, s=1.05, tag='spin')
    for s in (-1, 1):
        p.box(bx + s * 1.1, Hh + 0.4, bz + 0.85, 0.06, 0.25, 0.06, DARK)
    sign_box(p, bx, Hh + 0.62, bz + 0.85, 2.1, 0.52, 'neon_brand', frame='#2a2236', depth=0.1, mat=1)
    # mascot: burger with eyes and arms on a pedestal
    mx, mz = 1.0, 2.15
    p.box(mx, 0, mz, 0.6, 0.35, 0.6, RED, bevel=0.04)
    p.box(mx, 0.35, mz, 0.66, 0.05, 0.66, YEL, bevel=0.02)
    G.burger(p, mx, 0.4, mz, s=0.62)
    for s in (-1, 1):
        p.sphere(mx + s * 0.1, 0.4 + 0.62 * 0.68, mz + 0.27, 0.07, '#ffffff', seg=8, rings=4, ao=False)
        p.sphere(mx + s * 0.1, 0.4 + 0.62 * 0.68, mz + 0.325, 0.035, '#1c1c22', seg=6, rings=3, ao=False)
        beam(p, (mx + s * 0.32, 0.62, mz), (mx + s * 0.5, 0.95, mz + 0.05), 0.04, '#ffffff', seg=5)
        p.sphere(mx + s * 0.52, 0.99, mz + 0.05, 0.08, '#ffffff', seg=8, rings=4)
    B.queue(4, [(0.1, 0.9), (0.55, 1.45), (-0.4, 1.9), (1.75, 1.75), (2.1, 2.45)], (bx + 1.05, bz + 1.0), start=3)
    return B


# ====================================================================== 4. Drive-Thru (4)
def drive_thru():
    B = Biz('driveThru', 4)
    pl = B.plot
    plot_base(pl)
    for x, z in ((-2.6, 2.6), (0.4, 2.65), (-2.65, -2.6), (2.7, -2.65)):
        bush(pl, x, z, 0.3)
    tree(pl, -2.55, 1.2, 0.85)
    tree(pl, 2.65, -1.7, 0.8)
    for i in range(7):  # flower bed
        a = i / 6
        pl.sphere(-1.9 + a * 1.4, 0.06, 2.45 - 0.15 * math.sin(a * 6), 0.12, ('#ff5a8a', '#ffd23f', '#ffffff')[i % 3],
                  seg=6, rings=3, sy=0.7, ao=False)
    pl.box(-1.2, 0, 2.45, 1.7, 0.08, 0.45, '#8a5634', bevel=0.02)
    bx, bz = -0.7, -1.9
    lane1 = [(2.4, 3.05), (2.4, 0.2), (2.25, -0.25), (1.85, -0.5), (1.3, -0.58), (-3.05, -0.58)]
    lane2 = [(1.45, 3.05), (1.45, 1.0), (1.3, 0.55), (0.95, 0.25), (0.45, 0.05), (-0.1, -0.35), (-0.6, -0.55)]

    def lane(p, pts, arrows, y=0.008, edge_n=None):
        p.ribbon(pts, 0.92, y, ASPH, ao=False)
        for side in (-1, 1):
            edge = []
            for i, (x, z) in enumerate(pts[:edge_n]):
                a = pts[max(0, i - 1)]
                b = pts[min(len(pts) - 1, i + 1)]
                tx, tz = b[0] - a[0], b[1] - a[1]
                L = math.hypot(tx, tz)
                edge.append((x - tz / L * 0.43 * side, z + tx / L * 0.43 * side))
            p.ribbon(edge, 0.05, y + 0.008, YEL, ao=False)
        for (x, z), yaw in arrows:
            V = [(-0.08, 0, 0.2), (0.08, 0, 0.2), (0.08, 0, -0.05), (0.18, 0, -0.05), (0, 0, -0.25), (-0.18, 0, -0.05),
                 (-0.08, 0, -0.05)]
            p.add(V, [(0, 1, 2, 6), (3, 4, 5, 6, 2)], '#ffffff', pos=(x, y + 0.012, z), R=rot(yaw), ao=False)

    # ---- s1: booth + lane 1 + 1 car
    lane(pl, lane1, [((2.4, 2.3), 0), ((-2.2, -0.58), 90)])
    p = B.p(1)
    W, D, Hh = 2.8, 1.6, 1.5
    p.box(bx, 0, bz, W, Hh, D, [YEL] * 6, bevel=0.05)
    p.box(bx, 0, bz + D / 2 + 0.005, W, 0.3, 0.02, RED)
    p.box(bx, Hh, bz, W + 0.2, 0.3, D + 0.2, RED, bevel=0.04)
    p.box(bx, Hh + 0.3, bz, W + 0.26, 0.05, D + 0.26, [WHITE] * 4 + ['#d6d0c4', WHITE], bevel=0.02)
    window(p, bx - 0.45, 0.6, bz + D / 2 + 0.02, 0.85, 0.6, frame=RED, sill=False)
    p.box(bx - 0.45, 0.55, bz + D / 2 + 0.09, 1.0, 0.05, 0.18, '#c4c9d0', cell='metal')
    p.box(bx + 0.85, 0, bz + D / 2 + 0.03, 0.5, 1.1, 0.05, RED)
    p.sign(bx + 0.85, 0.05, bz + D / 2 + 0.06, 0.38, 0.95, 'glass', depth=0.01)
    window(p, bx + W / 2 + 0.02, 0.55, bz, 0.7, 0.6, frame=RED, yaw=90, sill=False)
    sign_box(p, bx - 0.4, Hh + 0.37, bz - 0.35, 1.65, 0.56, 'dt_sign', frame=RED, depth=0.12)
    p.box(bx - 1.0, Hh + 0.35, bz + 0.4, 0.5, 0.3, 0.45, '#c4c9d0', bevel=0.03, cell='metal')
    B.put(1, 'prop_staff_cashier', bx - 0.45, bz + 0.35, 0)
    B.put(1, 'prop_car_red', bx - 0.4, -0.58, -90)
    lamp(p, 0.95, 0.35, 1.9)
    # ---- s2: illuminated menu board with speaker, picnic table, 2 cars
    p = B.p(2)
    mx, mz = 3.0, 0.65
    for s in (-1, 1):
        p.box(mx, 0, mz + s * 0.4, 0.08, 0.6, 0.08, DARK)
    sign_box(p, mx, 0.6, mz, 0.95, 0.6, 'dt_menu', frame=DARK, depth=0.1, mat=1, yaw=-62)
    p.box(2.95, 0, 1.55, 0.16, 0.7, 0.16, RED, bevel=0.02)
    p.box(2.95, 0.55, 1.55, 0.2, 0.18, 0.2, DARK, bevel=0.02)
    table(p, -1.65, 0.95, top=WHITE, chair=RED, chairs=3, umb=(YEL, RED))
    bin_(p, -0.95, 0.5, RED)
    B.put(2, 'prop_car_blue', 2.4, 0.95, 180)
    B.put(2, 'prop_customer_b', -1.35, 1.6, -120)
    # ---- s3: second lane + menu board 2, 4 cars
    p = B.p(3)
    lane(p, lane2, [((1.45, 2.3), 0)], y=0.004, edge_n=3)
    sign_box(p, 0.55, 0.6, 1.35, 0.95, 0.6, 'dt_menu', frame=DARK, depth=0.1, mat=1, yaw=55)
    for s in (-1, 1):
        p.box(0.55 + s * 0.33, 0, 1.35 - s * 0.23, 0.08, 0.6, 0.08, DARK)
    B.put(3, 'prop_car_green', 1.45, 1.6, 180)
    B.put(3, 'prop_car_yellow', 2.4, 2.25, 180)
    # ---- s4: pickup awning + lights, giant fries on the roof, big arrow sign, 6 cars
    p = B.p(4)
    awning(p, bx - 0.45, 1.45, bz + D / 2 + 0.35, 1.5, 0.7, RED, YEL, n=6, drop=0.2)
    for i in range(7):
        p.sphere(bx - 1.15 + i * 0.233, 1.07, bz + D / 2 + 0.72, 0.045, '#ffffff', seg=6, rings=3, cell='g_bulb',
                 mat=1, ao=False)
    fx, fz, fy = bx + 0.9, bz + 0.15, Hh + 0.35
    p.box(fx, fy, fz, 0.8, 0.5, 0.56, RED, bevel=0.04)
    p.box(fx, fy + 0.5, fz, 0.95, 0.38, 0.66, RED, bevel=0.05)
    p.sign(fx, fy + 0.3, fz + 0.34, 0.5, 0.5, 'badge', depth=0.02)
    for i in range(16):
        u = (i % 6) / 5 - 0.5
        w_ = (i // 6) / 2 - 0.5
        hh = 0.55 + 0.25 * ((i * 7) % 5) / 4
        p.box(0, 0, 0, 0.1, hh, 0.1, '#ffcf3a', cell='satin', pos=(fx + u * 0.75, fy + 0.6, fz + w_ * 0.42),
              R=rot(i * 23, (i % 3 - 1) * 9, ((i * 5) % 3 - 1) * 10))
    ax, az = -1.0, 2.0
    for s in (-1, 1):
        p.cyl(ax + s * 0.6, 0, az, 0.06, 0.75, DARK, seg=6)
    sign_box(p, ax, 0.72, az, 1.6, 0.53, 'dt_sign', frame=RED, depth=0.12, bulbs=8)
    arrow = [(-0.5, 0.12), (0.15, 0.12), (0.15, 0.3), (0.55, 0.0), (0.15, -0.3), (0.15, -0.12), (-0.5, -0.12)]
    V = [(x, y, 0) for x, y in arrow] + [(x, y, -0.12) for x, y in arrow]
    n = len(arrow)
    F = [(0, 1, 5, 6), (1, 2, 3, 4, 5)]
    Fb = [(n + 6, n + 5, n + 1, n), (n + 5, n + 4, n + 3, n + 2, n + 1)]
    sides = [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)]
    p.add(V, F, '#ffffff', cell='g_warm', mat=1, pos=(ax + 0.2, 1.7, az + 0.06), ao=False)
    p.add(V, Fb + sides, RED, pos=(ax + 0.2, 1.7, az + 0.06), ao=False)
    for x in (-2.75, 2.85):
        flag(p, x, -2.0 if x < 0 else -1.0, 1.9, 'flag_yellow' if x < 0 else 'flag_red')
    B.put(4, 'prop_car_van', -2.35, -0.58, -90)
    B.put(4, 'prop_car_red', 1.45, 2.65, 180)
    return B


# ====================================================================== 5. Premium Burger House (4)
def premium():
    B = Biz('premiumHouse', 4)
    pl = B.plot
    plot_base(pl)
    pavers(pl, -3.0, -0.75, 3.0, 2.95, 0.3, ['#cfc6b8', '#bdb3a4', '#d9d1c4', '#c4baab', '#b3a898'], gap=0.025)
    pl.box(0, 0, 2.9, 6.0, 0.07, 0.1, '#a89c8a', ao=False)
    for x in (-2.75, 2.75):
        pl.box(x, 0, -1.7, 0.4, 0.55, 1.9, '#3f8f4a', bevel=0.12)
    bx, bz, W, D = 0.0, -1.75, 4.6, 1.8
    # ---- s1: two-storey brick house, wood storefront, brass sign
    p = B.p(1)
    brick = '#b4553a'
    u0, v0, u1, v1 = G.TEX.uv('brick')

    def brick_uv(fi, ci, v):
        if fi != 0:
            return G.TEX.center('matte')
        return (u0 + (u1 - u0) * (v[0] / W + 0.5), v0 + (v1 - v0) * min(1.0, v[1] / 3.0))
    hw, hd, Ht = W / 2, D / 2, 2.9
    V = [(-hw, 0, -hd), (hw, 0, -hd), (hw, Ht, -hd), (-hw, Ht, -hd), (-hw, 0, hd), (hw, 0, hd), (hw, Ht, hd), (-hw, Ht, hd)]
    F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3)]
    p.add(V, F, ['#ffffff', brick, brick, brick, brick], uv=brick_uv, pos=(bx, 0, bz))
    p.box(bx, 0, bz + hd + 0.06, W + 0.08, 1.35, 0.12, WOOD_D, bevel=0.03)
    p.box(bx, 1.35, bz + hd + 0.07, W + 0.14, 0.12, 0.2, GOLD, cell='metal', bevel=0.02)
    for wx in (-1.45, 1.45):
        window(p, bx + wx, 0.3, bz + hd + 0.13, 1.1, 0.85, frame=WOOD, glow=True, sill=False)
        p.box(bx + wx, 0.12, bz + hd + 0.16, 1.3, 0.12, 0.08, GOLD, cell='metal')
    p.box(bx, 0, bz + hd + 0.12, 1.05, 1.22, 0.06, GOLD, cell='metal')
    for s in (-1, 1):
        p.box(bx + s * 0.24, 0.04, bz + hd + 0.15, 0.44, 1.1, 0.04, '#5a2f1d', bevel=0.01)
        p.sign(bx + s * 0.24, 0.55, bz + hd + 0.175, 0.3, 0.45, 'win_lit', depth=0.01, mat=1)
        p.cyl(bx + s * 0.06, 0.45, bz + hd + 0.19, 0.02, 0.3, GOLD, seg=5, cell='metal')
    p.sign(bx, 1.62, bz + hd + 0.07, 2.4, 0.6, 'ph_sign', depth=0.06, back=GOLD)
    for wx in (-1.6, -0.55, 0.55, 1.6):
        window(p, bx + wx, 1.75 if abs(wx) < 1 else 1.7, bz + hd + 0.01, 0.6, 0.72, frame=CREAM)
    p.box(bx, Ht, bz, W + 0.3, 0.16, D + 0.3, CREAM, bevel=0.03)
    p.box(bx, Ht + 0.16, bz, W + 0.1, 0.22, D + 0.1, brick)
    p.box(bx, Ht + 0.38, bz, W + 0.24, 0.06, D + 0.24, [CREAM] * 4 + ['#8f7f72', CREAM], bevel=0.02)
    p.box(bx, Ht + 0.44, bz + D / 2 + 0.06, W + 0.24, 0.14, 0.12, CREAM, bevel=0.02)
    for x in (-1.7, 1.7):
        p.box(bx + x, Ht + 0.44, bz - 0.5, 0.4, 0.55, 0.4, brick, bevel=0.02)
        p.box(bx + x, Ht + 0.99, bz - 0.5, 0.48, 0.08, 0.48, CREAM, bevel=0.02)
    p.box(bx, 1.47, bz, W + 0.1, 0.08, D + 0.1, CREAM)
    for s in (-1, 1):
        p.box(bx + s * 0.75, 0.85, bz + hd + 0.2, 0.1, 0.2, 0.1, GOLD, cell='metal')
        p.box(bx + s * 0.75, 1.05, bz + hd + 0.2, 0.14, 0.24, 0.14, '#ffffff', cell='g_warm', mat=1, ao=False)
        p.box(bx + s * 0.75, 1.29, bz + hd + 0.2, 0.18, 0.04, 0.18, GOLD, cell='metal')
        tp = (bx + s * 0.95, bz + hd + 0.45)
        p.box(tp[0], 0, tp[1], 0.34, 0.32, 0.34, '#2e2e34', bevel=0.03)
        p.sphere(tp[0], 0.62, tp[1], 0.25, '#2f8a3e', seg=9, rings=6)
        p.cyl(tp[0], 0.3, tp[1], 0.03, 0.1, WOOD_D, seg=4)
    # ---- s2: terrace with umbrellas, planters
    p = B.p(2)
    p.box(0, 0, 0.55, 5.6, 0.08, 2.4, '#8a5634', bevel=0.02)
    for i in range(14):
        p.box(-2.8 + 0.2 + i * 0.4, 0.08, 0.55, 0.02, 0.005, 2.38, '#6e4229')
    for x in (-2.75, 2.75):
        for z in (-0.4, 0.55, 1.5):
            planter(p, x, z, 0.42, '#2e2e34', '#3f8f4a')
    for s in (-1, 1):
        for z in (1.65,):
            p.box(s * 1.7, 0.08, z, 1.6, 0.3, 0.3, '#2e2e34', bevel=0.02)
            p.box(s * 1.7, 0.38, z, 1.5, 0.2, 0.24, '#3f8f4a', bevel=0.08)
    for x, z in ((-1.7, 0.3), (1.7, 0.3)):
        table(p, x, z, top=CREAM, leg='#2e2e34', chairs=3, chair='#2e2e34', umb=(CREAM, '#f3ead8', GOLD))
    # ---- s3: red carpet, canopy over the door, velvet ropes, doorman
    p = B.p(3)
    p.ribbon([(0, bz + hd + 0.2), (0, 2.9)], 0.75, 0.1, '#c8102e', ao=False)
    p.ribbon([(0, bz + hd + 0.2), (0, 2.9)], 0.86, 0.095, GOLD, ao=False)
    p.box(bx, 1.28, bz + hd + 0.75, 1.3, 0.12, 1.3, GREEN_D, bevel=0.03)
    p.box(bx, 1.22, bz + hd + 0.75, 1.34, 0.06, 1.34, GOLD, cell='metal')
    for s in (-1, 1):
        p.cyl(bx + s * 0.6, 0, bz + hd + 1.35, 0.035, 1.25, GOLD, seg=6, cell='metal')
    for s in (-1, 1):
        pts = [(s * 0.55, z) for z in (0.6, 1.4, 2.2)]
        for x, z in pts:
            p.cyl(x, 0.1, z, 0.08, 0.03, GOLD, seg=8, cell='metal')
            p.cyl(x, 0.1, z, 0.025, 0.5, GOLD, seg=6, cell='metal')
            p.sphere(x, 0.62, z, 0.045, GOLD, seg=6, rings=3, cell='metal')
        for a, b in zip(pts, pts[1:]):
            wire(p, (a[0], 0.55, a[1]), (b[0], 0.55, b[1]), 0.1, r=0.022, color='#c8102e')
    B.put(3, 'prop_staff_doorman', 0.75, bz + hd + 0.6, 20, y=0.08)
    B.queue(3, [(-0.05, 2.35)], (0, -1.0), start=4)
    # ---- s4: rooftop garden + gold logo + spotlights
    p = B.p(4)
    ry = Ht + 0.38
    for x in (-1.8, -0.9, 0.9, 1.8):
        p.box(x, ry, bz + 0.65, 0.7, 0.28, 0.32, '#2e2e34', bevel=0.02)
        p.box(x, ry + 0.28, bz + 0.65, 0.64, 0.2, 0.26, '#3f8f4a', bevel=0.08)
    for x in (-1.9, 1.9):
        p.cyl(x, ry, bz - 0.4, 0.06, 0.5, WOOD_D, seg=6)
        p.sphere(x, ry + 0.75, bz - 0.4, 0.33, '#3fa34a', seg=9, rings=6)
    for a, b in (((-2.2, bz - 0.85), (2.2, bz - 0.85)),):
        for x, z in (a, b):
            p.cyl(x, ry, z, 0.03, 0.9, '#2e2e34', seg=5)
        wire(p, (a[0], ry + 0.88, a[1]), (b[0], ry + 0.88, b[1]), 0.18, bulbs=9, bulb='g_warm')
    p.cyl(0, ry, bz - 0.1, 0.5, 0.22, '#2e2e34', seg=14)
    p.cyl(0, ry + 0.22, bz - 0.1, 0.52, 0.05, GOLD, seg=14, cell='metal')
    B.put(4, 'prop_burger_gold', 0, bz - 0.1, 0, y=ry + 0.27, s=0.95, tag='spin')
    B.queue(4, [(-1.2, 1.6), (1.35, 1.35)], (0, -1.0), start=0)
    return B


# ====================================================================== 6. Burger Factory (4)
def factory():
    B = Biz('factory', 4)
    pl = B.plot
    plot_base(pl, top='#cfcfc8', rim='#a8a8a0')
    for i in range(6):
        for j in range(6):
            pl.quad(-2.5 + i, 0.006, -2.5 + j, 0.97, 0.97, '#c9c7bf' if (i + j) % 2 else '#d3d1c9', ao=False)
    lines(pl, [((-2.9, 0.15), (2.9, 0.15)), ((-2.9, 1.55), (2.9, 1.55))], 0.08, YEL)
    hx, hz, W, D, Hh = -1.0, -1.55, 3.6, 2.4, 1.7

    def hall(p, x, z, w, d, h, wall, teeth, trim=YEL):
        p.box(x, 0, z, w, h, d, [wall] * 6, bevel=0.04)
        for i in range(int(w / 0.3)):
            p.box(x - w / 2 + 0.15 + i * 0.3, 0.05, z + d / 2 + 0.01, 0.06, h - 0.15, 0.03, G.mix(wall, '#000000', 0.12))
        p.box(x, h - 0.1, z, w + 0.12, 0.12, d + 0.12, trim, bevel=0.02)
        tw = w / teeth
        for i in range(teeth):
            tx = x - w / 2 + tw * (i + 0.5)
            V = [(tx - tw / 2, h, z - d / 2), (tx + tw / 2, h, z - d / 2), (tx + tw / 2, h, z + d / 2),
                 (tx - tw / 2, h, z + d / 2), (tx + tw / 2, h + 0.5, z - d / 2), (tx + tw / 2, h + 0.5, z + d / 2)]
            F = [(3, 2, 5), (0, 4, 1), (2, 1, 4, 5), (0, 3, 5, 4)]
            fs = p.add(V, F, [wall, wall, '#9fd8ff', G.mix(wall, '#ffffff', 0.25)], ao=False)
            for lp in fs[2].loops:
                lp[p.luv].uv = G.TEX.center('gloss')

    # ---- s1: hall + chimney + sign + roller door
    p = B.p(1)
    hall(p, hx, hz, W, D, Hh, '#7f9bb8', 4)
    p.sign(hx - 0.2, Hh - 0.62, hz + D / 2 + 0.04, 2.7, 0.5, 'factory_sign', depth=0.04)
    p.sign(hx - 0.7, 0.0, hz + D / 2 + 0.04, 1.1, 1.0, 'roller', depth=0.03)
    p.sign(hx - 0.7, 1.0, hz + D / 2 + 0.05, 1.3, 0.1, 'hazard', depth=0.03)
    for s in (-1, 1):
        p.sign(hx - 0.7 + s * 0.6, 0.0, hz + D / 2 + 0.05, 0.1, 1.0, 'hazard', depth=0.03)
    p.box(hx + 0.9, 0, hz + D / 2 + 0.03, 0.5, 0.95, 0.05, '#5b6c80')
    window(p, hx + 0.9, 0.35, hz + D / 2 + 0.06, 0.3, 0.4, frame=YEL, sill=False)
    cx, cz = hx - 1.3, hz - 0.6
    p.cyl(cx, Hh, cz, 0.32, 1.7, ['#b8402e'], seg=12, r2=0.26)
    for k, yy in enumerate((Hh + 1.1, Hh + 1.45)):
        p.cyl(cx, yy, cz, 0.3 - k * 0.02, 0.16, '#ffffff', seg=12, r2=0.29 - k * 0.02)
    p.cyl(cx, Hh + 1.7, cz, 0.3, 0.1, DARK, seg=12)
    for k, (dx, dy, r) in enumerate(((0.05, 0.35, 0.3), (0.3, 0.75, 0.38), (0.7, 1.15, 0.45))):
        p.sphere(cx + dx, Hh + 1.8 + dy, cz - dx * 0.3, r, '#f4f4f4', seg=9, rings=6, ao=False)
    for i in range(3):
        p.box(1.0 + i * 0.55, 0, 0.6, 0.45, 0.45, 0.45, '#c98b4a', bevel=0.03)
    p.box(1.55, 0.45, 0.6, 0.45, 0.45, 0.45, '#d89a58', bevel=0.03)
    p.box(1.55, 0, 0.6, 1.6, 0.06, 0.6, WOOD)
    B.put(1, 'prop_staff_worker', 0.5, 0.75, -20)
    # ---- s2: second hall + conveyor bridge + ground conveyor with boxes
    p = B.p(2)
    h2x, h2z = 1.95, -1.9
    p.box(h2x, 0, h2z, 1.9, 2.2, 1.9, [WHITE] * 6, bevel=0.05)
    p.box(h2x, 2.2, h2z, 2.0, 0.14, 2.0, RED, bevel=0.03)
    p.box(h2x, 0, h2z + 0.955, 1.9, 0.3, 0.02, YEL)
    p.sign(h2x, 1.15, h2z + 0.97, 0.8, 0.8, 'badge', depth=0.03)
    p.sign(h2x, 0.0, h2z + 0.97, 1.1, 0.95, 'roller', depth=0.03)
    by = 1.1
    p.box(hx + W / 2 + 0.25, by, h2z + 0.3, 0.6, 0.55, 0.7, '#ffc62e', bevel=0.03)
    window(p, hx + W / 2 + 0.25, by + 0.15, h2z + 0.66, 0.4, 0.25, frame=YEL, sill=False)
    # ground conveyor from hall door to the loading zone
    cy = 0.32
    p.box(-0.6, cy, 0.9, 3.2, 0.08, 0.5, '#3a3a44')
    p.box(-0.6, cy + 0.08, 0.9, 3.15, 0.02, 0.4, '#6b6f7a')
    for x in (-2.0, -1.0, 0.0, 0.8):
        for s in (-1, 1):
            p.box(x, 0, 0.9 + s * 0.2, 0.06, cy, 0.06, '#c4c9d0', cell='metal')
    for x in (-1.9, -1.3, -0.7, -0.1, 0.5):
        p.box(x, cy + 0.1, 0.9, 0.3, 0.2, 0.3, RED, bevel=0.02)
        p.box(x, cy + 0.3, 0.9, 0.31, 0.03, 0.31, YEL)
    p.box(-2.25, 0, 0.9, 0.3, 0.9, 0.6, YEL, bevel=0.03)
    # ---- s3: water tower with logo + delivery trucks at the dock
    p = B.p(3)
    wx, wz = -2.35, 2.0
    for s1 in (-1, 1):
        for s2 in (-1, 1):
            beam(p, (wx + s1 * 0.45, 0, wz + s2 * 0.45), (wx + s1 * 0.3, 2.0, wz + s2 * 0.3), 0.04, '#5b6c80', seg=5)
    beam(p, (wx - 0.4, 0.9, wz - 0.4), (wx + 0.4, 0.9, wz + 0.4), 0.025, '#5b6c80', seg=4)
    beam(p, (wx + 0.4, 0.9, wz - 0.4), (wx - 0.4, 0.9, wz + 0.4), 0.025, '#5b6c80', seg=4)
    p.lathe([(0, 1.95), (0.55, 1.95), (0.6, 2.05), (0.6, 2.75), (0.45, 3.0), (0.1, 3.1), (0, 3.12)], wx, 0, wz,
            [RED, RED, RED, RED, '#ffffff', '#ffffff'], seg=16)
    p.sign(wx, 2.12, wz + 0.6, 0.6, 0.6, 'badge', depth=0.04)
    p.box(1.75, 0, -0.55, 2.3, 0.45, 0.6, '#9aa3ad', bevel=0.02)
    B.put(3, 'prop_car_delivery', 1.35, 0.55, 0)
    B.put(3, 'prop_car_delivery', 2.45, 0.75, 0)
    # ---- s4: giant rotating burger on the roof + 2nd chimney + workers + beacon
    p = B.p(4)
    p.cyl(hx + 0.4, Hh + 0.5, hz + 0.2, 0.45, 0.2, YEL, seg=12)
    p.cyl(hx + 0.4, Hh + 0.7, hz + 0.2, 0.1, 0.3, DARK, seg=8)
    B.put(4, 'prop_burger_giant', hx + 0.4, hz + 0.2, 0, y=Hh + 1.0, s=1.15, tag='spin')
    cx2, cz2 = h2x + 0.55, h2z - 0.5
    p.cyl(cx2, 2.34, cz2, 0.22, 1.1, '#c4c9d0', seg=10, r2=0.2, cell='metal')
    for k, (dx, dy, r) in enumerate(((0.05, 0.25, 0.22), (0.25, 0.6, 0.3))):
        p.sphere(cx2 + dx, 3.5 + dy, cz2, r, '#f4f4f4', seg=8, rings=5, ao=False)
    for x in (h2x - 0.8, h2x + 0.8):
        p.sphere(x, 2.36, h2z + 0.8, 0.09, '#ffffff', seg=8, rings=4, cell='g_orange', mat=1, ao=False)
    B.put(4, 'prop_staff_worker', -0.2, 1.4, 160)
    B.put(4, 'prop_staff_worker', 2.6, 1.95, -40)
    return B


# ====================================================================== 7. International Franchise (4)
def franchise():
    B = Biz('franchise', 4)
    pl = B.plot
    plot_base(pl)
    pavers(pl, -2.95, -2.95, 2.95, 2.95, 0.74, ['#f3f4f6', '#e3e6ea', '#eceef1'], gap=0.04)
    for x, z in ((-2.6, 2.6), (2.6, 2.6)):
        tree(pl, x, z, 0.75)

    def curtain_uv(w, h):
        u0, v0, u1, v1 = G.TEX.uv('curtain')

        def f(fi, ci, v):
            if fi >= 4:
                return G.TEX.center('matte')
            a = (v[0] if fi in (0, 1) else v[2])
            uu = (a / w + 0.5)
            return (u0 + (u1 - u0) * uu, v0 + (v1 - v0) * min(1.0, v[1] / h))
        return f

    def tower(p, x, z, w, d, h, frame, crown, sign=None):
        hw, hd = w / 2, d / 2
        V = [(-hw, 0, -hd), (hw, 0, -hd), (hw, h, -hd), (-hw, h, -hd), (-hw, 0, hd), (hw, 0, hd), (hw, h, hd), (-hw, h, hd)]
        F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3)]
        p.add(V, F, '#ffffff', uv=curtain_uv(w, h * (1.0 if h < 3 else 0.5)), pos=(x, 0, z))
        for s1 in (-1, 1):
            for s2 in (-1, 1):
                p.box(x + s1 * hw, 0, z + s2 * hd, 0.12, h + 0.05, 0.12, frame)
        for yy in [h * k / 4 for k in range(1, 4)]:
            p.box(x, yy, z, w + 0.06, 0.07, d + 0.06, frame)
        p.box(x, h, z, w + 0.2, 0.18, d + 0.2, crown, bevel=0.03)
        if sign:
            p.sign(x, h + 0.18, z + hd + 0.02, w * 0.95, w * 0.95 * 0.25, sign, depth=0.06, back=crown, mat=1)

    def mini_shop(p, x, z, w, d, h, wall, roof, region, yaw=0.0):
        R = rot(yaw)
        p.box(x, 0, z, w, h, d, [wall] * 6, bevel=0.03, R=R, pos=(x, 0, z))
        p.box(x, h, z, w + 0.1, 0.16, d + 0.1, roof, bevel=0.02, R=R, pos=(x, h, z))
        o = R @ Vector((0, 0, d / 2 + 0.02))
        p.sign(x + o.x, h + 0.01, z + o.z, w * 0.9, w * 0.9 * 0.19, region, depth=0.02, yaw=yaw)
        o2 = R @ Vector((0, 0, d / 2 + 0.01))
        p.sign(x + o2.x, 0.05, z + o2.z, w * 0.75, h * 0.6, 'win_lit', depth=0.01, yaw=yaw, mat=1)

    # ---- s1: HQ tower
    p = B.p(1)
    tx, tz = 0.0, -1.55
    p.box(tx, 0, tz, 2.6, 0.12, 2.6, '#d0d4da', bevel=0.03)
    tower(p, tx, tz, 2.0, 2.0, 5.2, WHITE, RED, 'neon_brand')
    p.box(tx, 0.12, tz + 1.02, 1.2, 0.85, 0.06, '#9fd8ff', cell='gloss')
    p.box(tx, 0.97, tz + 1.3, 1.6, 0.08, 0.7, RED, bevel=0.02)
    for s in (-1, 1):
        p.cyl(tx + s * 0.7, 0.12, tz + 1.55, 0.03, 0.85, '#d8dde4', seg=5, cell='metal')
        p.sign(tx + s * 1.01, 4.2, tz, 0.8, 0.8, 'badge', depth=0.02, yaw=s * 90)
    p.box(tx, 5.38, tz, 1.4, 0.4, 1.4, WHITE, bevel=0.03)
    p.cyl(tx, 5.78, tz, 0.04, 0.9, '#d8dde4', seg=5, cell='metal')
    p.sphere(tx, 6.68, tz, 0.07, '#ffffff', seg=6, rings=3, cell='g_red', mat=1, ao=False)
    for x in (-1.0, 1.0):
        planter(p, x, 0.5, 0.45, WHITE, '#3fa34a')
    # ---- s2: globe with 3 pins + 2 branded mini restaurants
    p = B.p(2)
    gx, gz, gr = 1.75, 1.2, 0.62
    p.box(gx, 0, gz, 0.9, 0.3, 0.9, WHITE, bevel=0.05)
    p.cyl(gx, 0.3, gz, 0.08, 0.25, '#d8dde4', seg=8, cell='metal')
    globe_y = 0.55 + gr
    u0, v0, u1, v1 = G.TEX.uv('globe')
    seg, rings = 20, 10
    V, F = [], []
    for k in range(rings + 1):
        lat = -math.pi / 2 + math.pi * k / rings
        for i in range(seg + 1):
            lon = TAU * i / seg
            V.append((gr * math.cos(lat) * math.cos(lon), gr * math.sin(lat), -gr * math.cos(lat) * math.sin(lon)))
    for k in range(rings):
        for i in range(seg):
            a = k * (seg + 1) + i
            F.append((a, a + 1, a + seg + 2, a + seg + 1))

    def guv(fi, ci, v):
        k, i = divmod(fi, seg)
        idx = F[fi][ci] - 0
        kk, ii = divmod(idx, seg + 1)
        return (u0 + (u1 - u0) * ii / seg, v0 + (v1 - v0) * kk / rings)
    globe = B.p(2, until=3)
    globe.add(V, F, '#ffffff', uv=guv, pos=(gx, globe_y, gz), cell='satin')
    lit = B.p(4)
    lit.add(V, F, '#ffffff', uv=guv, pos=(gx, globe_y, gz), mat=1, ao=False)
    p.torus(gx, globe_y, gz, gr + 0.14, 0.03, GOLD, seg=24, seg2=4, cell='metal', R=rot(0, 70, 20))

    def pins(p, n, start=0, glow='g_red'):
        spots = [(-35, 0.55), (10, 0.25), (45, 0.7), (-60, -0.1), (25, -0.35), (70, 0.2), (-15, 0.95), (-5, -0.6)]
        for th, lat in spots[start:start + n]:
            t = math.radians(th - 15)
            d = Vector((math.cos(lat) * math.sin(t), math.sin(lat), math.cos(lat) * math.cos(t)))
            base = Vector((gx, globe_y, gz)) + d * gr
            tip = base + d * 0.24
            beam(p, base, tip, 0.018, '#ffffff', seg=4, ao=False)
            p.sphere(tip.x, tip.y, tip.z, 0.075, '#ffffff', seg=8, rings=4, cell=glow, mat=1, ao=False)
    pins(p, 3)
    mini_shop(p, -2.15, 0.4, 1.3, 1.1, 0.9, WHITE, RED, 'fascia', yaw=25)
    mini_shop(p, 2.2, -0.75, 1.2, 1.0, 0.85, '#ffe7a8', TEAL, 'fascia', yaw=-25)
    # ---- s3: airship ad, 5 more pins, flags, third shop
    p = B.p(3)
    pins(p, 5, 3)
    for i, (x, reg) in enumerate(((-1.9, 'flag_red'), (-1.2, 'flag_yellow'), (-0.5, 'flag_teal'), (0.2, 'flag_red'))):
        flag(p, x, 2.2, 1.75, reg)
    mini_shop(p, -2.2, -1.6, 1.1, 1.0, 1.6, '#cfe9ff', ORA, 'fascia', yaw=15)
    B.put(3, 'prop_airship', -1.3, 0.2, -20, y=4.6, tag='bob')
    # ---- s4: globe fully lit (halo ring), fireworks, skyline tower
    p = B.p(4)
    p.torus(gx, globe_y, gz, gr + 0.25, 0.035, '#ffffff', seg=24, seg2=4, cell='g_gold', mat=1, ao=False,
            R=rot(0, 75, -25))
    for lon in range(10):
        a = TAU * lon / 10
        d = Vector((math.cos(a), 0.0, -math.sin(a)))
        q = Vector((gx, globe_y, gz)) + d * (gr + 0.02)
        p.sphere(q.x, q.y, q.z, 0.04, '#ffffff', seg=6, rings=3, cell='g_bulb', mat=1, ao=False)
    tower(p, 2.2, -2.2, 1.1, 1.1, 3.6, WHITE, TEAL)
    for (fx, fy, fz, col, r) in ((-1.9, 5.6, -1.0, 'g_pink', 0.65), (1.4, 6.3, -2.3, 'g_gold', 0.8),
                                 (2.3, 4.9, 0.0, 'g_cyan', 0.55)):
        for k in range(14):
            a = TAU * k / 14
            for e in (0.0, 0.7):
                d = Vector((math.cos(a) * math.cos(e), math.sin(e) * (1 if k % 2 else -1),
                            -math.sin(a) * math.cos(e)))
                beam(p, (fx, fy, fz), (fx + d.x * r, fy + d.y * r, fz + d.z * r), 0.02, '#ffffff', seg=3,
                     cell=col, mat=1, ao=False)
        p.sphere(fx, fy, fz, 0.08, '#ffffff', seg=6, rings=3, cell=col, mat=1, ao=False)
    return B


def airship():
    p = Part('prop_airship')
    prof = [(0, -1.1), (0.25, -1.0), (0.42, -0.7), (0.5, -0.2), (0.48, 0.4), (0.36, 0.85), (0.15, 1.1), (0, 1.15)]
    p.lathe(prof, 0, 0, 0, '#f6f7fa', seg=14, R=rot(0, 0, 90), pos=(0, 0, 0), cell='satin')
    for s in (-1, 1):
        p.sign(0, -0.2, s * 0.535, 1.0, 0.26, 'blimp', depth=0.02, yaw=0 if s > 0 else 180)
    for a in (0, 90, 180, 270):
        V = [(-0.85, 0, 0), (-1.15, 0, 0), (-1.2, 0.4, 0), (-1.0, 0.4, 0)]
        F = [(0, 1, 2, 3), (3, 2, 1, 0)]
        p.add(V, F, [RED, RED_D], R=rot(0, a), cell='satin')
    p.box(0.1, -0.6, 0, 0.5, 0.16, 0.22, RED, bevel=0.04)
    p.box(0.1, -0.54, 0.115, 0.4, 0.06, 0.01, '#ffffff', cell='g_bulb', mat=1, ao=False)
    return p.finish(ao_min=1.0)


# ====================================================================== locked plot
def locked():
    p = Part('locked_plot')
    plot_base(p, top='#c99a62', rim='#b08456')
    for x, z, r in ((-1.8, -1.6, 0.9), (1.6, 1.4, 0.7), (1.9, -1.9, 0.6), (-1.5, 1.9, 0.5)):
        p.cyl(x, 0.0, z, r, 0.015, '#8cc85a', seg=10, ao=False)
    for x, z in ((-0.6, -1.0), (0.9, 0.2), (-1.2, 0.5), (1.3, -1.2)):
        p.sphere(x, 0.03, z, 0.14, '#9b8f84', seg=6, rings=3, sy=0.6)
    c = 2.75
    fence(p, [(-c, c), (-c, -c), (c, -c), (c, c)], h=0.5, color='#f0f0f0', post='#d8d8d8')
    fence(p, [(-c, c), (-0.9, c)], h=0.5, color='#f0f0f0', post='#d8d8d8')
    fence(p, [(0.9, c), (c, c)], h=0.5, color='#f0f0f0', post='#d8d8d8')
    for s in (-1, 1):
        p.box(s * 0.55, 0, 1.7, 0.09, 1.2, 0.09, WOOD)
    p.sign(0, 1.0, 1.72, 1.4, 0.88, 'for_sale', depth=0.06, back=WHITE)
    for x, z in ((-1.4, 2.3), (1.4, 2.3)):
        p.cyl(x, 0, z, 0.17, 0.04, ORA, seg=8)
        p.cyl(x, 0.04, z, 0.13, 0.42, ORA, seg=8, r2=0.03)
        p.cyl(x, 0.17, z, 0.1, 0.07, '#ffffff', seg=8, r2=0.085)
    p.box(-1.8, 0, -1.2, 0.8, 0.08, 0.5, WOOD)
    p.box(-1.75, 0.08, -1.2, 0.75, 0.08, 0.45, '#a87a48')
    return p.finish()


BUILDERS = [stand, truck, fast_food, drive_thru, premium, factory, franchise]
