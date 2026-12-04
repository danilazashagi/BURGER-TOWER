"""Finish 'order pickup' counters: one themed counter per kitchen + shared hand-off props.

Contract: scratchpad CONTRACT.md / docs/ART_DIRECTION.md "Finish counters".
Game space (three.js): x right, y up, +z toward the gameplay camera. Origin = floor level (deck top),
centre of the counter's STAFF-side edge where the belt ends. The belt arrives from +z with its top at
BELT; it runs into a lowered hand-off bay (|x| < BAY) between two counter wings (top at TOP).
Customers queue on the SERVICE side (-z) facing +z; the worker stands on the staff side (+z).

Every counter = `<id>_body` (counter, bay, pylons, equipment) + `<id>_deck` (the pickup floor the
characters stand on, a raised platform at belt level with pillars down to the kitchen floor).
"""
import math

from mathutils import Vector

from . import empire as E
from . import empire_geo as G
from .empire_geo import Part, mix, rot

TAU = math.pi * 2
BELT = 0.62          # belt top at the belt end (local)
TOP = 1.25           # counter top
D = 2.2              # counter depth (z from 0 to -D)
BAY = 3.62           # half width of the hand-off bay (belt half width 3.6)
WX0, WX1 = 3.66, 6.0  # wing span (|x|)
WC = (WX0 + WX1) / 2
DROP = 6.38          # deck top -> kitchen floor (FLOOR_Y -7 with the belt top at world y 0)
HANDOFF_Y = 0.665

# deck outline
DX0, DX1, DZ0, DZ1 = -11.0, 11.6, -8.8, 2.8
CUT = 4.7            # conveyor cut-out (|x| < CUT for z > 0)

# queue: front nearest the hand-off, curving away to the right
QUEUE = [(1.75, -3.05), (2.55, -4.3), (3.6, -5.35), (4.9, -6.1), (6.3, -6.55), (7.75, -6.8), (9.2, -6.9),
         (10.6, -6.95)]
WORKER = (-5.2, 0.95)
PY_W = 1.15         # half spacing of the sign pylon posts
EXIT = (-9.8, -2.9)
HANDOFF = (0.0, -1.1)


def scaled(p, pivot, k_, fn, *args, **kw):
    """Runs fn(p, *args) with everything it adds scaled by k_ about pivot (game coords)."""
    from mathutils import Matrix
    P = Vector(pivot)
    prev = p.xf
    M = Matrix.Translation(P) @ Matrix.Scale(k_, 4) @ Matrix.Translation(-P)
    p.xf = M if prev is None else prev @ M
    try:
        fn(p, *args, **kw)
    finally:
        p.xf = prev


EQ = 1.25            # equipment scale (chunky, readable at phone distance)


def yaw_to(a, b):
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1]))


# ====================================================================== small helpers
def decal(p, x, y, z, w, d, region, mat=0, yaw=0.0):
    """Horizontal textured quad at height y facing +y; image top points to -z."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    hw, hd = w / 2, d / 2
    V = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    return p.add(V, [(0, 1, 2, 3)], '#ffffff', uv=lambda fi, ci, v: uvs[ci], pos=(x, y, z), R=rot(yaw), mat=mat,
                 ao=False)


def disc_uv(p, x, y, z, r, region, seg=24, mat=0, color='#ffffff'):
    """Flat round decal facing +y, region mapped as a circle."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    cu, cv, ru, rv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2
    V = [(0, 0, 0)] + [(r * math.cos(TAU * i / seg), 0, -r * math.sin(TAU * i / seg)) for i in range(seg)]
    F = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]

    def uv(fi, ci, v):
        return (cu + v[0] / r * ru, cv - v[2] / r * rv)
    return p.add(V, F, color, uv=uv, pos=(x, y, z), mat=mat, ao=False)


def quad_uv(p, w, h, region, origin, R=None, off=(0, 0, 0), mat=0):
    """Textured quad facing +z in the frame R, centred at origin + R @ off."""
    R = R if R is not None else rot()
    u0, v0, u1, v1 = G.TEX.uv(region)
    hw, hh = w / 2, h / 2
    V = [(-hw, -hh, 0), (hw, -hh, 0), (hw, hh, 0), (-hw, hh, 0)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    c = Vector(origin) + R @ Vector(off)
    return p.add(V, [(0, 1, 2, 3)], '#ffffff', uv=lambda fi, ci, v: uvs[ci], pos=tuple(c), R=R, mat=mat, ao=False)


def board(p, x, y, z, w, h, front, back=None, frame='#ffffff', depth=0.12, mat_f=0, mat_b=0, rim=0.08):
    """Sign board (bottom at y) with a frame; front faces +z, back (optional) faces -z."""
    p.box(x, y - rim, z, w + 2 * rim, h + 2 * rim, depth, frame, bevel=0.03)
    p.plane_uv(x, y, z + depth / 2 + 0.004, w, h, front, mat=mat_f)
    if back:
        p.plane_uv(x, y, z - depth / 2 - 0.004, w, h, back, yaw=180, mat=mat_b)


def stripes(p, x0, x1, y0, y1, z, n, c1, c2, face=1, slant=0.6):
    """Hazard stripes as vertex-colored parallelograms on a vertical plane at z, facing +z (face=1) or -z."""
    w = (x1 - x0) / n
    sk = (y1 - y0) * slant
    for i in range(n):
        a = x0 + i * w
        V = [(a, y0, z), (a + w, y0, z), (a + w + sk, y1, z), (a + sk, y1, z)]
        V = [(min(max(vx, x0), x1), vy, vz) for vx, vy, vz in V]
        F = [(0, 1, 2, 3)] if face > 0 else [(3, 2, 1, 0)]
        p.add(V, F, c1 if i % 2 == 0 else c2, ao=False)


def bottle(p, x, y, z, body, cap, s=1.0):
    p.lathe([(0, 0), (0.075 * s, 0), (0.08 * s, 0.03 * s), (0.08 * s, 0.24 * s), (0.05 * s, 0.3 * s),
             (0.03 * s, 0.33 * s)], x, y, z, [body, body, body, cap, cap], seg=8, cell='satin')
    p.cyl(x, y + 0.33 * s, z, 0.012 * s, 0.08 * s, cap, r2=0.004, seg=5, caps=False)


def napkins(p, x, y, z, body='#e8edf2', cell='metal', yaw=0.0):
    p.box(x, y, z, 0.34, 0.26, 0.2, body, bevel=0.03, cell=cell, R=rot(yaw), pos=(x, y, z))
    p.box(x, y + 0.24, z, 0.22, 0.05, 0.12, '#ffffff', ao=False, R=rot(yaw), pos=(x, y + 0.24, z))


def bell(p, x, y, z, body='#e8b23a', cell='metal'):
    p.cyl(x, y, z, 0.13, 0.025, '#2a2a30', seg=12)
    p.lathe([(0.12, 0.025), (0.115, 0.06), (0.09, 0.11), (0.05, 0.14), (0, 0.15)], x, y, z, body, seg=12, cell=cell)
    p.cyl(x, y + 0.15, z, 0.012, 0.04, '#d8dde4', seg=5, cell='metal')
    p.sphere(x, y + 0.2, z, 0.025, '#d8dde4', seg=6, rings=3, cell='metal')


def cups(p, x, y, z, color, n=5, band='#ffffff'):
    for k in range(n):
        yy = y + k * 0.05
        p.lathe([(0.075, 0), (0.1, 0.2)], x, yy, z, color if k < n - 1 else band, seg=9, caps=False,
                cell='satin')
    p.cyl(x, y + (n - 1) * 0.05 + 0.2, z, 0.1, 0.0, color, seg=9)


def trays(p, x, y, z, color, n=4, yaw=0.0):
    for k in range(n):
        p.box(0, 0, 0, 0.78, 0.035, 0.56, color if k % 2 == 0 else mix(color, '#000000', 0.15), bevel=0.025,
              cell='satin', pos=(x, y + k * 0.04, z), R=rot(yaw))


def portion(p, x, y, z, paper='#ffffff', band='#e8342a', s=0.55, yaw=0.0):
    """Mini wrapped burger (shelf dressing)."""
    p.lathe([(0, 0), (0.33 * s, 0), (0.36 * s, 0.08 * s), (0.36 * s, 0.2 * s), (0.3 * s, 0.32 * s),
             (0.16 * s, 0.39 * s), (0, 0.4 * s)], x, y, z, [paper, band, paper, paper, paper, paper], seg=10,
            cell='matte', phase=math.radians(yaw))


def kbag(p, x, y, z, color='#c98f55', s=1.0, yaw=0.0):
    R = rot(yaw)
    p.box(0, 0, 0, 0.36 * s, 0.42 * s, 0.24 * s, color, bevel=0.012, cell='matte', pos=(x, y, z), R=R)
    p.box(0, 0, 0, 0.34 * s, 0.07 * s, 0.22 * s, mix(color, '#000000', 0.15), cell='matte',
          pos=Vector((x, y, z)) + R @ Vector((0, 0.42 * s, 0)), R=R @ rot(0, 0, 0))


def plant(p, x, y, z, pot, leaf='#3fa34d', s=1.0):
    p.lathe([(0, 0), (0.15 * s, 0), (0.19 * s, 0.26 * s), (0.2 * s, 0.3 * s), (0, 0.3 * s)], x, y, z, pot, seg=10,
            cell='satin')
    for k in range(6):
        a = TAU * k / 6 + 0.3
        p.sphere(x + 0.1 * s * math.cos(a), y + (0.42 + 0.08 * (k % 2)) * s, z - 0.1 * s * math.sin(a), 0.14 * s,
                 mix(leaf, '#ffffff', 0.1 * (k % 3)), seg=7, rings=4, sy=1.2)
    p.sphere(x, y + 0.6 * s, z, 0.14 * s, leaf, seg=7, rings=4, sy=1.3)


def stanchions(p, pts, side=0.95, post='#d8dde4', post_cell='metal', rope='#e8342a', rope_cell='satin', h=0.95,
               cap=None, glow=False, ends=True):
    """Queue line posts + ropes along both sides of a polyline of queue spots."""
    for sgn in (-1, 1):
        rail = []
        for i, (x, z) in enumerate(pts):
            a = pts[max(0, i - 1)]
            b = pts[min(len(pts) - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(tx, tz) or 1
            nx, nz = -tz / L, tx / L
            rail.append((x + nx * side * sgn, z + nz * side * sgn))
        for i, (x, z) in enumerate(rail):
            if i % 2 and i != len(rail) - 1:
                continue
            p.cyl(x, 0, z, 0.16, 0.05, post, seg=10, cell=post_cell)
            p.cyl(x, 0.05, z, 0.035, h - 0.05, post, seg=7, cell=post_cell)
            p.sphere(x, h, z, 0.06, cap or post, seg=8, rings=4, cell='g_cyan' if glow else post_cell,
                     mat=1 if glow else 0, ao=False)
        idx = [i for i in range(len(rail)) if i % 2 == 0 or i == len(rail) - 1]
        for i, j in zip(idx, idx[1:]):
            a = Vector((rail[i][0], h - 0.1, rail[i][1]))
            b = Vector((rail[j][0], h - 0.1, rail[j][1]))
            sag = 0.0 if glow else 0.12
            n = 4
            prev = a
            for k in range(1, n + 1):
                t = k / n
                q = a.lerp(b, t) - Vector((0, sag * 4 * t * (1 - t), 0))
                E.beam(p, prev, q, 0.03 if not glow else 0.02, rope, seg=5, cell=rope_cell if not glow else 'g_cyan',
                       mat=1 if glow else 0, ao=False)
                prev = q


# ====================================================================== counter skeleton
class Theme:
    """Palette + hooks of one kitchen."""
    id = 'classic'
    kick = '#3b414b'
    body = '#fff3dc'
    body_cell = 'satin'
    top = '#eef2f6'
    top_cell = 'metal'
    top_decal = None
    nose = '#e8342a'
    nose_cell = 'satin'
    bay = '#e4e9ee'
    bay_cell = 'satin'
    roller = '#c9d3de'
    bumper = '#e8342a'
    inset = '#3a2a22'
    shelf = '#ffffff'
    post = '#e8342a'
    post_cell = 'satin'
    sign_l = 'cl_order'
    sign_r = 'cl_sign'
    menu = 'cl_menu'
    sign_glow = False
    menu_glow = False
    frame = '#ffffff'
    rail = '#eef2f6'
    rail_cell = 'metal'
    shade = '#e8342a'
    shade_cell = 'gloss'

    def deck_cell(self, i, j):
        return '#fff6e6' if (i + j) % 2 else '#ffe6c2'

    def facade(self, p, x0, x1):
        """Service-side (-z) facade of the span x0..x1 (z = -D)."""

    def end_face(self, p, s):
        """Outer end face of a wing (x = s * WX1)."""

    def top_left(self, p):
        """Equipment on the left wing (worker side)."""

    def top_right(self, p):
        """Equipment on the right wing."""

    def pad(self, p):
        """Hand-off pad on the bay at HANDOFF."""

    def pylon(self, p, s):
        """Sign pylon over wing s."""

    def deck_extras(self, p):
        """Queue line, planters etc. on the deck."""

    def shelf_items(self, p, s, y):
        """Items on one shelf of the staff-side shelving (y = shelf top)."""


def build_counter(T):
    body = Part(f'counter_{T.id}_body')
    p = body
    # ---------------------------------------------------------------- wings
    for s in (-1, 1):
        cx = s * WC
        w = WX1 - WX0
        p.box(cx, 0, -D / 2, w - 0.08, 0.16, D - 0.1, T.kick, cell='satin')
        p.box(cx, 0.14, -D / 2, w, TOP - 0.12 - 0.14, D, T.body, bevel=0.035, cell=T.body_cell)
        p.box(cx, TOP - 0.12, -D / 2, w + 0.16, 0.12, D + 0.16, T.top, bevel=0.04, seg=2, cell=T.top_cell)
        if T.top_decal:
            decal(p, cx, TOP + 0.002, -D / 2, w + 0.04, D + 0.04, T.top_decal)
        # staff-side open shelving facing the camera (+z)
        p.box(cx, 0.22, 0.004, w - 0.3, TOP - 0.52, 0.02, T.inset, cell='matte', ao=False)
        for y in (0.24, 0.68):
            p.box(cx, y - 0.04, 0.05, w - 0.3, 0.04, 0.12, T.shelf, cell='satin')
            T.shelf_items(p, s, y)
        # side posts of the shelving
        for e in (-1, 1):
            p.box(cx + e * (w / 2 - 0.12), 0.14, 0.03, 0.08, TOP - 0.26, 0.08, T.shelf, cell='satin')
        T.end_face(p, s)
        T.pylon(p, s)
    # ---------------------------------------------------------------- bay (belt ends here)
    p.box(0, 0.12, -D / 2, 2 * WX0 - 0.02, BELT - 0.06 - 0.12, D - 0.02, T.body, cell=T.body_cell)
    p.box(0, 0, -D / 2, 2 * WX0 - 0.08, 0.14, D - 0.12, T.kick, cell='satin')
    p.box(0, BELT - 0.07, -D / 2, 2 * BAY, 0.07, D, T.bay, bevel=0.02, cell=T.bay_cell)
    for zz in (-0.12, -0.36, -0.6):  # end rollers continuing the belt
        p.cyl(0, 0, 0, 0.058, 2 * BAY - 0.1, T.roller, seg=10, pos=(-BAY + 0.05, BELT - 0.003, zz),
              R=rot(0, 0, -90), cell='metal')
    for sx in (-1, 1):  # coloured guide strips along the bay edges
        p.box(sx * (BAY - 0.25), BELT, -D / 2 - 0.05, 0.14, 0.012, D - 0.4, T.bumper, cell='satin', ao=False)
    # stop bumper on the service edge
    p.box(0, BELT, -D + 0.1, 2 * BAY, 0.18, 0.16, T.bumper, bevel=0.05, seg=2, cell='satin')
    # pass rail over the bumper (the 'pickup shelf' edge) + heat lamps aimed at the hand-off
    for xx in (-BAY + 0.25, 0.0, BAY - 0.25):
        p.cyl(xx, BELT + 0.18, -D + 0.1, 0.035, 0.3, T.rail, seg=6, cell=T.rail_cell)
    p.cyl(0, 0, 0, 0.05, 2 * BAY - 0.3, T.rail, seg=8, cell=T.rail_cell, pos=(-BAY + 0.15, BELT + 0.5, -D + 0.1),
          R=rot(0, 0, -90))
    for s in (-1, 1):
        heat_lamp(p, T, s)
    T.facade(p, -WX1, WX1)
    T.top_left(p)
    T.top_right(p)
    T.pad(p)
    # ---------------------------------------------------------------- deck
    deck = Part(f'counter_{T.id}_deck')
    xs = sorted(set([DX0 + i for i in range(int(DX1 - DX0) + 1)] + [DX1, -CUT, CUT]))
    zs = sorted(set([DZ0 + i * 1.0 for i in range(int(DZ1 - DZ0) + 1)] + [DZ1, 0.0]))
    for i, (x0, x1) in enumerate(zip(xs, xs[1:])):
        for j, (z0, z1) in enumerate(zip(zs, zs[1:])):
            if z0 >= 0 and -CUT < (x0 + x1) / 2 < CUT:
                continue
            deck.quad((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, z1 - z0, T.deck_cell(round(x0 - DX0), round(z0 - DZ0)),
                      ao=False, cell='satin')
    # slab edge + skirt + pillars down to the kitchen floor
    out = [(DX0, DZ1), (-CUT, DZ1), (-CUT, 0), (CUT, 0), (CUT, DZ1), (DX1, DZ1), (DX1, DZ0), (DX0, DZ0)]
    deck.prism([(x, z) for x, z in reversed(out)], -0.42, 0.42 - 0.01, T.skirt if hasattr(T, 'skirt') else T.kick,
               cell='satin')
    for x, z in ((DX0 + 0.6, DZ0 + 0.6), (DX1 - 0.6, DZ0 + 0.6), (DX0 + 0.6, DZ1 - 0.6), (DX1 - 0.6, DZ1 - 0.6),
                 (-CUT - 0.6, DZ1 - 0.6), (CUT + 0.6, DZ1 - 0.6), (-4.0, DZ0 + 0.6), (4.0, DZ0 + 0.6)):
        deck.box(x, -DROP, z, 0.6, DROP - 0.4, 0.6, getattr(T, 'skirt', T.kick), cell='satin')
    deck_rail(deck, T)
    tray_return(deck, T, -9.2, -7.6)
    T.deck_extras(deck)
    return body, deck


def heat_lamp(p, T, s):
    """Arm from the inner pylon post reaching over the bay edge, warm lamp aimed at the hand-off."""
    px = s * (WC - PY_W)
    y = TOP + 2.55
    a = Vector((px, y, -1.85))
    b = Vector((s * 2.1, y + 0.3, -1.5))
    E.beam(p, a, b, 0.06, T.rail, seg=8, cell=T.rail_cell)
    p.sphere(a.x, a.y, a.z, 0.1, T.rail, seg=8, rings=4, cell=T.rail_cell)
    R = (Vector((HANDOFF[0], HANDOFF_Y + 1.6, HANDOFF[1])) - b).normalized()
    Rm = Vector((0, -1, 0)).rotation_difference(R).to_matrix()
    p.lathe([(0.0, 0.3), (0.1, 0.3), (0.16, 0.2), (0.34, 0.02), (0.4, -0.14), (0.0, -0.14)], 0, 0, 0, T.shade,
            seg=14, cell=T.shade_cell, pos=tuple(b), R=Rm)
    p.cyl(0, 0, 0, 0.32, 0.012, '#ffffff', seg=14, cell='g_warm', mat=1, ao=False,
          pos=tuple(b + Rm @ Vector((0, -0.145, 0))), R=Rm)


def tray_return(p, T, x, z):
    """Tray-return / bin cabinet in the back corner (deck dressing)."""
    p.box(x, 0, z, 1.5, 1.15, 0.8, T.body, bevel=0.05, cell=T.body_cell)
    p.box(x, 1.15, z, 1.6, 0.08, 0.9, T.top, bevel=0.03, cell=T.top_cell)
    p.box(x + 0.3, 0.75, z + 0.402, 0.6, 0.12, 0.02, '#1a1a1e', ao=False)
    p.box(x - 0.4, 0.1, z + 0.402, 0.5, 0.9, 0.02, T.nose, ao=False, cell='satin')
    trays(p, x + 0.25, 1.23, z, T.bumper, n=4)


def deck_rail(p, T):
    """Railing along the back and side edges of the deck; the left side stays open near the counter (exit)."""
    h = 1.0
    runs = [((DX0 + 0.25, DZ0 + 0.25), (DX1 - 0.25, DZ0 + 0.25)),
            ((DX1 - 0.25, DZ0 + 0.25), (DX1 - 0.25, DZ1 - 0.25)),
            ((DX0 + 0.25, DZ0 + 0.25), (DX0 + 0.25, -4.2))]
    for (x0, z0), (x1, z1) in runs:
        L = math.hypot(x1 - x0, z1 - z0)
        n = max(1, round(L / 2.0))
        for k in range(n + 1):
            t = k / n
            x, z = x0 + (x1 - x0) * t, z0 + (z1 - z0) * t
            p.cyl(x, 0, z, 0.05, h, T.post, seg=8, cell=T.post_cell)
            p.sphere(x, h, z, 0.07, T.post, seg=8, rings=4, cell=T.post_cell)
        E.beam(p, (x0, h - 0.05, z0), (x1, h - 0.05, z1), 0.04, T.rail, seg=6, cell=T.rail_cell)
        E.beam(p, (x0, h * 0.5, z0), (x1, h * 0.5, z1), 0.025, T.rail, seg=6, cell=T.rail_cell)


# ====================================================================== themes
RED, RED_D, YEL, CREAM = '#e8342a', '#b8231c', '#ffc928', '#fff3dc'
STEEL, CHROME, DARK = '#c9d3de', '#eef2f6', '#33333b'


class Classic(Theme):
    id = 'classic'
    skirt = '#e8342a'

    def deck_cell(self, i, j):
        if (i * 3 + j) % 7 == 0 and (i + j) % 2 == 0:
            return '#ff8a6a'
        return '#fff6e6' if (i + j) % 2 else '#ffe0b8'

    def facade(self, p, x0, x1):
        z = -D - 0.003
        for s in (-1, 1):
            cx = s * WC
            # cream tile face with a red band and mustard pin stripe
            for k in range(4):
                p.box(cx - 0.9 + k * 0.6, 0.2, z, 0.56, 0.5, 0.02, '#fff8ec' if k % 2 else '#ffeccc', ao=False,
                      cell='satin')
            p.box(cx, 0.76, z - 0.01, WX1 - WX0, 0.3, 0.04, RED, cell='satin', ao=False)
            p.box(cx, 0.72, z - 0.012, WX1 - WX0, 0.04, 0.04, YEL, ao=False)
            p.sign(cx, 0.73, z - 0.04, 0.34, 0.34, 'badge', depth=0.02, back=RED)
        p.box(0, 0.16, z, 2 * BAY - 0.1, 0.24, 0.03, RED, ao=False, cell='satin')
        p.box(0, 0.42, z, 2 * BAY - 0.1, 0.04, 0.03, YEL, ao=False)

    def end_face(self, p, s):
        x = s * (WX1 + 0.004)
        p.box(x, 0.76, -D / 2, 0.02, 0.3, D, RED, ao=False, cell='satin')

    def shelf_items(self, p, s, y):
        cx = s * WC
        if y < 0.5:
            for k, c in enumerate((RED, YEL, RED)):
                cups(p, cx - 0.7 + k * 0.3, y, 0.16, c, n=4)
            kbag(p, cx + 0.35, y, 0.14)
            kbag(p, cx + 0.75, y, 0.14, s=0.9)
        else:
            for k in range(3):
                portion(p, cx - 0.65 + k * 0.36, y, 0.17)
            trays(p, cx + 0.55, y, 0.12, RED, n=3)

    def top_left(self, p):
        scaled(p, (-WC - 0.05, TOP, -1.05), EQ, register, -WC - 0.05, TOP, -1.05, body='#e8342a', trim='#fff3dc')
        scaled(p, (-WX0 - 0.35, TOP, -1.75), EQ, napkins, -WX0 - 0.35, TOP, -1.75, body='#eef2f6')
        scaled(p, (-WX0 - 0.3, TOP, -0.45), EQ, bottle, -WX0 - 0.3, TOP, -0.45, RED, '#ffffff')
        scaled(p, (-WX0 - 0.55, TOP, -0.35), EQ, bottle, -WX0 - 0.55, TOP, -0.35, YEL, RED)

    def top_right(self, p):
        scaled(p, (WC + 0.35, TOP, -1.25), EQ, soda_fountain, WC + 0.35, TOP, -1.25)
        scaled(p, (WX0 + 0.35, TOP, -1.75), EQ, bell, WX0 + 0.35, TOP, -1.75, body='#eef2f6')
        scaled(p, (WX0 + 0.55, TOP, -0.5), EQ, trays, WX0 + 0.55, TOP, -0.5, RED, n=4, yaw=8)

    def pad(self, p):
        x, z = HANDOFF
        p.box(x, BELT, z, 2.2, 0.03, 1.7, RED, bevel=0.03, cell='satin')
        decal(p, x, BELT + 0.033, z, 2.0, 1.5, 'liner')

    def pylon(self, p, s):
        x = s * WC
        for e in (-1, 1):
            p.cyl(x + e * PY_W, TOP, -1.85, 0.07, 3.0, RED, seg=8, cell='satin')
            p.sphere(x + e * PY_W, TOP + 3.05, -1.85, 0.1, YEL, seg=8, rings=4, cell='satin')
        if s < 0:
            board(p, x, TOP + 2.05, -1.85, 2.5, 0.73, 'cl_order', 'cl_menu', frame=RED)
        else:
            board(p, x, TOP + 1.72, -1.85, 2.5, 1.04, 'cl_sign', 'cl_menu', frame='#ffffff')

    def deck_extras(self, p):
        stanchions(p, QUEUE[:6], post='#d8dde4', rope=RED, h=0.95)
        for x in (DX0 + 0.8, DX1 - 0.8):
            plant(p, x, 0, DZ0 + 0.8, RED, s=1.6)


def register(p, x, y, z, body, trim, screen='pos', yaw=0.0, cell='satin'):
    """POS register: drawer base, keypad, cashier screen facing +z (camera), customer screen facing -z."""
    p.box(x, y, z, 0.8, 0.22, 0.62, body, bevel=0.04, cell=cell)
    p.box(x, y + 0.04, z + 0.315, 0.62, 0.1, 0.01, mix(body, '#000000', 0.25), ao=False)
    p.box(x, y + 0.22, z + 0.05, 0.5, 0.06, 0.3, trim, bevel=0.02, cell='satin')
    for i in range(3):
        for j in range(2):
            p.box(x - 0.15 + i * 0.15, y + 0.28, z + 0.0 + j * 0.12, 0.1, 0.025, 0.08, '#ffffff' if (i + j) % 2 else
                  '#ffd23f', ao=False)
    p.cyl(x, y + 0.22, z - 0.18, 0.04, 0.38, '#3a3a44', seg=6)
    Rb = rot(0, -18)
    o = (x, y + 0.5, z - 0.18)
    p.box(0, 0, 0, 0.66, 0.46, 0.06, '#2a2a30', bevel=0.02, pos=o, R=Rb)
    quad_uv(p, 0.58, 0.38, screen, o, Rb, (0, 0.23, 0.034), mat=1)
    quad_uv(p, 0.42, 0.28, screen, o, Rb @ rot(180), (0, 0.23, 0.034), mat=1)


def soda_fountain(p, x, y, z):
    p.box(x, y, z, 1.25, 0.95, 0.72, RED, bevel=0.06, cell='gloss')
    p.box(x, y + 0.95, z, 1.25, 0.18, 0.72, '#fff3dc', bevel=0.05, cell='satin')
    p.sign(x, y + 0.97, z + 0.36, 0.95, 0.14, 'cl_order', depth=0.01)
    p.box(x, y + 0.02, z + 0.42, 1.1, 0.05, 0.22, '#c9d3de', cell='metal')       # drip tray
    p.box(x, y + 0.1, z + 0.4, 1.0, 0.36, 0.1, '#2a2a30', ao=False)                # niche
    for k in range(3):
        xx = x - 0.36 + k * 0.36
        p.box(xx, y + 0.5, z + 0.38, 0.18, 0.16, 0.12, '#eef2f6', bevel=0.03, cell='metal')
        p.cyl(xx, y + 0.4, z + 0.4, 0.03, 0.1, '#c9d3de', seg=6, cell='metal')
        p.box(xx, y + 0.62, z + 0.45, 0.1, 0.18, 0.04, (YEL, '#2f8ff0', '#3cc46a')[k], bevel=0.015, cell='gloss')
    cups(p, x - 0.36, y + 0.07, z + 0.42, '#ffffff', n=1, band=RED)


class Diner(Theme):
    post = '#eef2f6'
    post_cell = 'metal'
    id = 'diner'
    shade = '#14b8a6'
    kick = '#1d1d22'
    body = '#e21e3c'
    body_cell = 'gloss'
    top = '#eef2f6'
    top_cell = 'metal'
    top_decal = 'formica'
    nose = CHROME
    bay = '#eef2f6'
    bay_cell = 'satin'
    roller = '#f2f5f8'
    bumper = '#14b8a6'
    inset = '#0f6f6a'
    shelf = '#f2f5f8'
    skirt = '#14b8a6'

    def deck_cell(self, i, j):
        return '#f7f7f2' if (i + j) % 2 else '#202024'

    def facade(self, p, x0, x1):
        z = -D - 0.004
        for s in (-1, 1):
            cx = s * WC
            for k, yy in enumerate((0.36, 0.62, 0.88)):  # chrome ribs
                p.cyl(0, 0, 0, 0.03, WX1 - WX0, CHROME, seg=6, cell='metal', pos=(cx - (WX1 - WX0) / 2, yy, z),
                      R=rot(0, 0, -90), ao=False)
            p.box(cx, 0.14, z, WX1 - WX0, 0.12, 0.03, '#14b8a6', ao=False, cell='gloss')
        for yy in (0.28, 0.46):
            p.cyl(0, 0, 0, 0.025, 2 * BAY - 0.1, CHROME, seg=6, cell='metal', pos=(-BAY + 0.05, yy, z),
                  R=rot(0, 0, -90), ao=False)
        # neon tube along the counter nose (glow)
        p.cyl(0, 0, 0, 0.03, 2 * WX1, '#ffffff', seg=6, cell='g_cyan', mat=1, pos=(-WX1, TOP - 0.17, -D - 0.1),
              R=rot(0, 0, -90), ao=False)

    def end_face(self, p, s):
        x = s * (WX1 + 0.005)
        for yy in (0.36, 0.62, 0.88):
            p.cyl(0, 0, 0, 0.03, D, CHROME, seg=6, cell='metal', pos=(x, yy, -D), R=rot(0, 90), ao=False)

    def shelf_items(self, p, s, y):
        cx = s * WC
        if y < 0.5:
            for k in range(4):  # glass soda bottles
                xx = cx - 0.75 + k * 0.2
                p.lathe([(0, 0), (0.06, 0), (0.06, 0.16), (0.025, 0.26), (0.02, 0.32), (0, 0.32)], xx, y, 0.16,
                        '#3a1a10', seg=7, cell='gloss')
            cups(p, cx + 0.35, y, 0.16, '#ffffff', n=4, band='#e21e3c')
            cups(p, cx + 0.7, y, 0.16, '#14b8a6', n=4)
        else:
            for k in range(3):
                portion(p, cx - 0.65 + k * 0.36, y, 0.17, band='#14b8a6')
            trays(p, cx + 0.55, y, 0.12, '#14b8a6', n=3)

    def top_left(self, p):
        scaled(p, (-WC - 0.05, TOP, -1.05), EQ, register, -WC - 0.05, TOP, -1.05, body='#14b8a6', trim=CHROME, cell='gloss')
        scaled(p, (-WX0 - 0.35, TOP, -1.75), EQ, napkins, -WX0 - 0.35, TOP, -1.75)
        scaled(p, (-WX0 - 0.3, TOP, -0.45), EQ, bottle, -WX0 - 0.3, TOP, -0.45, '#e21e3c', '#ffffff')
        scaled(p, (-WX0 - 0.55, TOP, -0.35), EQ, bottle, -WX0 - 0.55, TOP, -0.35, YEL, '#e21e3c')

    def top_right(self, p):
        scaled(p, (WC + 0.45, TOP, -1.2), EQ, shake_machine, WC + 0.45, TOP, -1.2)
        scaled(p, (WX0 + 0.6, TOP, -0.55), EQ, cloche, WX0 + 0.6, TOP, -0.55)
        scaled(p, (WX0 + 0.35, TOP, -1.75), EQ, bell, WX0 + 0.35, TOP, -1.75, body=CHROME)

    def pad(self, p):
        x, z = HANDOFF
        p.cyl(x, BELT, z, 1.05, 0.02, '#e21e3c', seg=28, cell='gloss')
        p.cyl(x, BELT + 0.02, z, 1.0, 0.02, CHROME, seg=28, cell='metal')
        p.torus(x, BELT + 0.04, z, 0.98, 0.025, '#14b8a6', seg=28, seg2=5, cell='gloss')

    def pylon(self, p, s):
        x = s * WC
        for e in (-1, 1):
            p.cyl(x + e * PY_W, TOP, -1.85, 0.06, 3.0, CHROME, seg=8, cell='metal')
            p.sphere(x + e * PY_W, TOP + 3.04, -1.85, 0.09, '#ffffff', seg=8, rings=4, cell='g_pink', mat=1)
        if s < 0:
            board(p, x, TOP + 2.05, -1.85, 2.5, 0.73, 'di_order', 'di_menu', frame='#1d1d22', mat_f=1, mat_b=1)
        else:
            board(p, x, TOP + 1.72, -1.85, 2.5, 1.04, 'di_neon', 'di_menu', frame='#1d1d22', mat_f=1, mat_b=1)

    def deck_extras(self, p):
        stanchions(p, QUEUE[:6], post=CHROME, rope='#14b8a6', h=0.95)
        for x in (DX0 + 0.8, DX1 - 0.8):  # chrome stools at the ends of the deck
            E.stool(p, x, DZ0 + 0.9, seat='#e21e3c')
        for k in range(2):
            E.stool(p, -9.4 + k * 1.1, DZ0 + 0.9, seat='#14b8a6')


def shake_machine(p, x, y, z):
    p.box(x, y, z, 1.0, 0.1, 0.6, '#1d1d22', bevel=0.03)
    p.box(x, y + 0.1, z - 0.18, 1.0, 0.95, 0.26, CHROME, bevel=0.06, cell='metal')
    p.box(x, y + 0.85, z, 1.0, 0.22, 0.6, '#14b8a6', bevel=0.06, cell='gloss')
    for k in range(3):
        xx = x - 0.3 + k * 0.3
        p.cyl(xx, y + 0.55, z + 0.1, 0.02, 0.3, CHROME, seg=5, cell='metal')
        col = ('#ff9ec4', '#fff3dc', '#8a4a2a')[k]
        p.lathe([(0.06, 0), (0.1, 0.3)], xx, y + 0.1, z + 0.1, CHROME, seg=9, caps=False, cell='metal')
        p.cyl(xx, y + 0.1, z + 0.1, 0.06, 0.01, CHROME, seg=9, cell='metal')
        p.sphere(xx, y + 0.42, z + 0.1, 0.08, col, seg=8, rings=4, sy=0.7, cell='satin')
    p.sign(x, y + 0.86, z + 0.3, 0.55, 0.18, 'di_order', depth=0.01, mat=1)


def cloche(p, x, y, z, base='#eef2f6', dome='#d9f2ff'):
    p.cyl(x, y, z, 0.32, 0.03, base, seg=14, cell='metal')
    p.cyl(x, y + 0.03, z, 0.04, 0.16, base, seg=6, cell='metal')
    p.cyl(x, y + 0.19, z, 0.34, 0.02, base, seg=14, cell='metal')
    # pie (wedge cut) under a glass dome
    p.cyl(x, y + 0.21, z, 0.27, 0.07, '#e9a54a', seg=14, cell='satin')
    p.cyl(x, y + 0.28, z, 0.25, 0.012, '#b8231c', seg=14, cell='satin')
    p.lathe([(0.32, 0.0), (0.31, 0.14), (0.25, 0.3), (0.13, 0.4), (0, 0.42)], x, y + 0.21, z, dome, seg=14,
            caps=False, cell='gloss')
    p.sphere(x, y + 0.66, z, 0.04, base, seg=6, rings=3, cell='metal')


class Premium(Theme):
    id = 'premium'
    rail = '#d8ab45'
    shade = '#d8ab45'
    shade_cell = 'metal'
    post = '#d8ab45'
    post_cell = 'metal'
    kick = '#d8ab45'
    body = '#4a2a19'
    body_cell = 'satin'
    top = '#1e1c1d'
    top_cell = 'gloss'
    top_decal = 'marble'
    nose = '#d8ab45'
    bay = '#e9e3da'
    bay_cell = 'gloss'
    roller = '#d8ab45'
    bumper = '#d8ab45'
    inset = '#21120b'
    shelf = '#6b3f26'
    skirt = '#2b2522'

    def deck_cell(self, i, j):
        # walnut planks with tone variation (staggered)
        tones = ['#7a4a2a', '#6b3f26', '#835233', '#714428']
        return tones[(i * 7 + j * 3 + (j % 2) * 2) % 4]

    def facade(self, p, x0, x1):
        z = -D - 0.004
        for s in (-1, 1):
            cx = s * WC
            for k in range(9):  # vertical fluting
                p.cyl(cx - 1.0 + k * 0.25, 0.22, z, 0.05, 0.82, '#5a341f', seg=6, cell='satin', ao=False)
            p.box(cx, 1.04, z - 0.01, WX1 - WX0, 0.05, 0.04, '#d8ab45', cell='metal', ao=False)
            p.box(cx, 0.18, z - 0.01, WX1 - WX0, 0.04, 0.04, '#d8ab45', cell='metal', ao=False)
        for k in range(28):
            p.cyl(-BAY + 0.18 + k * 0.255, 0.2, z, 0.045, 0.32, '#5a341f', seg=6, cell='satin', ao=False)
        # brass foot rail on the service side
        p.cyl(0, 0, 0, 0.04, 2 * WX1 - 0.2, '#d8ab45', seg=8, cell='metal', pos=(-WX1 + 0.1, 0.3, -D - 0.32),
              R=rot(0, 0, -90))
        for xx in (-5.0, -2.0, 2.0, 5.0):
            p.cyl(0, 0, 0, 0.025, 0.32, '#d8ab45', seg=6, cell='metal', pos=(xx, 0.3, -D - 0.32), R=rot(0, 90))

    def end_face(self, p, s):
        x = s * (WX1 + 0.005)
        p.box(x, 1.04, -D / 2, 0.02, 0.05, D, '#d8ab45', cell='metal', ao=False)

    def shelf_items(self, p, s, y):
        cx = s * WC
        if y < 0.5:
            for k in range(4):  # wine bottles lying in a rack look: standing dark bottles with gold foil
                xx = cx - 0.75 + k * 0.2
                p.lathe([(0, 0), (0.065, 0), (0.065, 0.2), (0.025, 0.28), (0.022, 0.34), (0, 0.34)], xx, y, 0.16,
                        ['#1f3d2a', '#1f3d2a', '#1f3d2a', '#d8ab45', '#d8ab45'], seg=7, cell='gloss')
            for k in range(3):
                p.cyl(cx + 0.25 + k * 0.25, y, 0.16, 0.08, 0.02, '#ffffff', seg=10, cell='gloss')
                p.cyl(cx + 0.25 + k * 0.25, y + 0.02, 0.16, 0.012, 0.12, '#e8f4ff', seg=5, cell='gloss')
                p.lathe([(0.02, 0.14), (0.07, 0.2), (0.075, 0.3)], cx + 0.25 + k * 0.25, y, 0.16, '#e8f4ff', seg=8,
                        caps=False, cell='gloss')
        else:
            for k in range(3):
                portion(p, cx - 0.65 + k * 0.36, y, 0.17, paper='#1e1a17', band='#d8ab45')
            kbag(p, cx + 0.55, y, 0.14, color='#1e1a17')

    def top_left(self, p):
        scaled(p, (-WC - 0.05, TOP, -1.05), EQ, register, -WC - 0.05, TOP, -1.05, body='#1e1a17', trim='#d8ab45', cell='gloss')
        scaled(p, (-WX0 - 0.45, TOP, -1.75), EQ, bankers_lamp, -WX0 - 0.45, TOP, -1.75)
        p.box(-WX0 - 0.5, TOP, -0.45, 0.5, 0.03, 0.36, '#d8ab45', cell='metal')  # brass receipt tray

    def top_right(self, p):
        x, z = WC + 0.4, -1.2
        p.box(x, TOP, z, 1.3, 0.06, 0.8, '#7a4a2a', bevel=0.02, cell='satin')  # carving board
        scaled(p, (x, TOP + 0.06, z), EQ, cloche, x, TOP + 0.06, z, base='#d8ab45', dome='#e6c06a')
        scaled(p, (WX1 - 0.4, TOP, -0.35), EQ, plant, WX1 - 0.4, TOP, -0.35, '#1e1a17', s=0.9)
        scaled(p, (WX0 + 0.35, TOP, -1.75), EQ, bell, WX0 + 0.35, TOP, -1.75, body='#d8ab45')

    def pad(self, p):
        x, z = HANDOFF
        p.cyl(x, BELT, z, 1.08, 0.03, '#d8ab45', seg=28, cell='metal')
        p.cyl(x, BELT + 0.0, z, 1.0, 0.04, '#e9e3da', seg=28, cell='gloss')
        disc_uv(p, x, BELT + 0.042, z, 0.98, 'marble_w', seg=28)

    def pylon(self, p, s):
        x = s * WC
        for e in (-1, 1):
            p.cyl(x + e * PY_W, TOP, -1.85, 0.06, 3.0, '#d8ab45', seg=8, cell='metal')
            p.lathe([(0.0, 0), (0.1, 0.0), (0.06, 0.12), (0, 0.2)], x + e * PY_W, TOP + 3.0, -1.85, '#d8ab45', seg=8,
                    cell='metal')
        if s < 0:
            board(p, x, TOP + 2.05, -1.85, 2.5, 0.73, 'pr_order', 'pr_menu', frame='#d8ab45')
        else:
            board(p, x, TOP + 1.72, -1.85, 2.5, 1.04, 'pr_sign', 'pr_menu', frame='#d8ab45')
        # warm pendant over the wing
        p.lathe([(0, 0.25), (0.28, 0.0), (0.3, -0.02), (0.0, -0.02)], x, TOP + 2.75 - 0.9, -0.8, '#1e1a17', seg=12,
                cell='satin')

    def deck_extras(self, p):
        stanchions(p, QUEUE[:6], post='#d8ab45', rope='#9b1b2a', h=0.95, cap='#d8ab45')
        # carpet runner under the queue
        p.ribbon(QUEUE[:6], 1.5, 0.012, '#7a1622', cell='matte', ao=False)
        for x in (DX0 + 0.8, DX1 - 0.8):
            plant(p, x, 0, DZ0 + 0.8, '#1e1a17', s=1.8)


def bankers_lamp(p, x, y, z):
    p.box(x, y, z, 0.36, 0.05, 0.24, '#d8ab45', bevel=0.02, cell='metal')
    p.cyl(x, y + 0.05, z, 0.02, 0.3, '#d8ab45', seg=6, cell='metal')
    p.lathe([(0.0, 0.0), (0.17, -0.02), (0.2, -0.08), (0.0, -0.08)], x, y + 0.42, z, '#1f6a45', seg=10,
            cell='gloss')
    p.cyl(x, y + 0.3, z, 0.12, 0.02, '#ffffff', seg=10, cell='g_warm', mat=1, ao=False)


class Factory(Theme):
    id = 'factory'
    rail = '#ffcc1a'
    rail_cell = 'satin'
    shade = '#3d4652'
    shade_cell = 'metal'
    post = '#ffcc1a'
    kick = '#2b2b2b'
    body = '#1f6fe0'
    body_cell = 'satin'
    top = '#9aa4ae'
    top_cell = 'metal'
    nose = '#ffcc1a'
    bay = '#c4ccd6'
    roller = '#d7dee6'
    bumper = '#ffcc1a'
    inset = '#2d3540'
    shelf = '#9aa4ae'
    skirt = '#3d4652'

    def deck_cell(self, i, j):
        return '#8e98a4' if (i + j) % 2 else '#848e9a'

    def facade(self, p, x0, x1):
        z = -D - 0.004
        for s in (-1, 1):
            cx = s * WC
            quad_uv(p, WX1 - WX0 - 0.2, 0.6, 'diamond', (cx, 0.72, z), rot(180))
            stripes(p, cx - (WX1 - WX0) / 2, cx + (WX1 - WX0) / 2, 0.14, 0.36, z - 0.002, 12, '#ffcc1a', '#222222',
                    face=-1)
            for e in (-1, 1):
                for yy in (0.46, 0.98):
                    p.sphere(cx + e * 1.05, yy, z, 0.035, '#d7dee6', seg=6, rings=3, cell='metal')
        stripes(p, -BAY + 0.05, BAY - 0.05, 0.14, BELT - 0.08, z - 0.002, 26, '#ffcc1a', '#222222', face=-1)

    def end_face(self, p, s):
        x = s * (WX1 + 0.004)
        quad_uv(p, D - 0.3, 0.6, 'diamond', (x, 0.72, -D / 2), rot(s * 90))

    def shelf_items(self, p, s, y):
        cx = s * WC
        if y < 0.5:
            for k in range(3):  # sealed crates
                p.box(cx - 0.6 + k * 0.4, y, 0.15, 0.34, 0.3, 0.22, ('#ff6d00', '#ffcc1a', '#3cc46a')[k], bevel=0.02,
                      cell='satin')
            p.cyl(cx + 0.65, y, 0.15, 0.13, 0.34, '#c9d3de', seg=10, cell='metal')
        else:
            for k in range(3):
                portion(p, cx - 0.65 + k * 0.36, y, 0.17, paper='#d7dee6', band='#ffcc1a')
            trays(p, cx + 0.55, y, 0.12, '#3d4652', n=3)

    def top_left(self, p):
        # control console instead of a till: slanted panel, big red button, screen to camera
        x, z = -WC - 0.05, -1.05
        p.box(x, TOP, z, 0.95, 0.3, 0.7, '#3d4652', bevel=0.04, cell='metal')
        p.box(0, 0, 0, 0.9, 0.06, 0.5, '#2d3540', pos=(x, TOP + 0.3, z), R=rot(0, 0))
        p.cyl(x - 0.25, TOP + 0.36, z + 0.1, 0.11, 0.05, '#ffcc1a', seg=12, cell='satin')
        p.cyl(x - 0.25, TOP + 0.41, z + 0.1, 0.08, 0.06, '#ff2a1a', seg=12, cell='gloss')
        for k in range(3):
            p.sphere(x + 0.05 + k * 0.13, TOP + 0.38, z + 0.18, 0.035, '#ffffff', seg=6, rings=3,
                     cell=('g_green', 'g_orange', 'g_red')[k], mat=1, ao=False)
        p.cyl(x + 0.2, TOP + 0.3, z - 0.15, 0.04, 0.3, '#3d4652', seg=6)
        o, Rb = (x + 0.1, TOP + 0.6, z - 0.15), rot(0, -15)
        p.box(0, 0, 0, 0.7, 0.48, 0.07, '#2d3540', bevel=0.02, pos=o, R=Rb)
        quad_uv(p, 0.62, 0.4, 'fa_menu', o, Rb, (0, 0.24, 0.039), mat=1)
        scaled(p, (-WX0 - 0.35, TOP, -1.8), EQ, gauge, -WX0 - 0.35, TOP, -1.8)

    def top_right(self, p):
        scaled(p, (WC + 0.35, TOP, -1.25), EQ, robot_arm, WC + 0.35, TOP, -1.25)
        p.box(WX0 + 0.5, TOP, -0.45, 0.6, 0.35, 0.45, '#ffcc1a', bevel=0.03, cell='satin')  # parts bin
        p.box(WX0 + 0.5, TOP + 0.35, -0.45, 0.62, 0.04, 0.47, '#2b2b2b')

    def pad(self, p):
        x, z = HANDOFF
        p.cyl(x, BELT, z, 1.08, 0.025, '#2b2b2b', seg=28, cell='satin')
        for k in range(16):  # yellow/black ring segments
            a0 = TAU * k / 16
            if k % 2:
                continue
            V = []
            for t in (0, 1):
                a = a0 + t * TAU / 16
                V += [(0.9 * math.cos(a), 0, -0.9 * math.sin(a)), (1.06 * math.cos(a), 0, -1.06 * math.sin(a))]
            p.add([V[0], V[1], V[3], V[2]], [(0, 1, 2, 3)], '#ffcc1a', pos=(x, BELT + 0.027, z), ao=False)
        p.cyl(x, BELT + 0.0, z, 0.88, 0.05, '#c9d3de', seg=28, cell='metal')   # turntable
        p.torus(x, BELT + 0.05, z, 0.6, 0.012, '#8e98a4', seg=24, seg2=4, cell='metal')

    def pylon(self, p, s):
        x = s * WC
        for e in (-1, 1):  # I-beam posts
            xx = x + e * PY_W
            p.box(xx, TOP, -1.85, 0.2, 3.0, 0.05, '#3d4652', cell='metal')
            p.box(xx, TOP, -1.85, 0.06, 3.0, 0.2, '#3d4652', cell='metal')
            stripes(p, xx - 0.1, xx + 0.1, TOP + 0.02, TOP + 0.7, -1.85 + 0.03, 3, '#ffcc1a', '#222222', slant=0.15)
        if s < 0:
            board(p, x, TOP + 2.05, -1.85, 2.5, 0.73, 'fa_order', 'fa_menu', frame='#3d4652', mat_b=1)
        else:
            board(p, x, TOP + 1.72, -1.85, 2.5, 1.04, 'fa_sign', 'fa_menu', frame='#ffcc1a', mat_b=1)
        # orange beacon on the outer post
        bx = x + s * PY_W
        p.cyl(bx, TOP + 3.0, -1.85, 0.12, 0.06, '#2b2b2b', seg=10)
        p.lathe([(0.1, 0), (0.1, 0.12), (0.06, 0.2), (0, 0.22)], bx, TOP + 3.06, -1.85, '#ffffff', seg=10,
                cell='g_orange', mat=1, ao=False)

    def deck_extras(self, p):
        # yellow walkway lines along the queue, barrier posts with chains
        p.ribbon(QUEUE[:6], 0.08, 0.01, '#ffcc1a', ao=False, cell='satin')
        for sgn in (-1, 1):
            off = []
            for i, (x, z) in enumerate(QUEUE[:6]):
                a = QUEUE[max(0, i - 1)]
                b = QUEUE[min(5, i + 1)]
                tx, tz = b[0] - a[0], b[1] - a[1]
                L = math.hypot(tx, tz) or 1
                off.append((x - tz / L * 1.1 * sgn, z + tx / L * 1.1 * sgn))
            p.ribbon(off, 0.14, 0.01, '#ffcc1a', ao=False, cell='satin')
        stanchions(p, QUEUE[:6], post='#ffcc1a', post_cell='satin', rope='#2b2b2b', h=0.9, cap='#ff2a1a')
        for x, z in ((DX0 + 0.9, DZ0 + 0.9), (DX1 - 0.9, DZ0 + 0.9)):
            p.cyl(x, 0, z, 0.38, 0.95, '#1f6fe0', seg=12, cell='satin')
            p.cyl(x, 0.95, z, 0.4, 0.06, '#3d4652', seg=12, cell='metal')
            for yy in (0.25, 0.7):
                p.torus(x, yy, z, 0.385, 0.02, '#3d4652', seg=16, seg2=4, cell='metal')


def gauge(p, x, y, z):
    p.cyl(x, y, z, 0.03, 0.35, '#3d4652', seg=6, cell='metal')
    p.cyl(0, 0, 0, 0.17, 0.06, '#d7dee6', seg=14, cell='metal', pos=(x, y + 0.5, z - 0.03), R=rot(0, 90))
    p.cyl(0, 0, 0, 0.14, 0.005, '#ffffff', seg=14, pos=(x, y + 0.5, z + 0.03), R=rot(0, 90), ao=False)
    p.box(0, 0, 0, 0.02, 0.12, 0.01, '#ff2a1a', pos=(x, y + 0.5, z + 0.04), R=rot(0, 0, -35), ao=False)


def robot_arm(p, x, y, z):
    O, Y, DK = '#ff6d00', '#ffcc1a', '#2b2b2b'
    p.cyl(x, y, z, 0.42, 0.12, DK, seg=14, cell='satin')
    p.cyl(x, y + 0.12, z, 0.32, 0.26, Y, seg=14, cell='satin')
    E.beam(p, (x, y + 0.38, z), (x - 0.35, y + 1.35, z + 0.15), 0.13, O, seg=10, cell='gloss')
    p.sphere(x, y + 0.42, z, 0.2, DK, seg=10, rings=5, cell='satin')
    p.sphere(x - 0.35, y + 1.35, z + 0.15, 0.17, DK, seg=10, rings=5, cell='satin')
    E.beam(p, (x - 0.35, y + 1.35, z + 0.15), (x - 1.25, y + 1.15, z + 0.55), 0.1, O, seg=10, cell='gloss')
    p.sphere(x - 1.25, y + 1.15, z + 0.55, 0.12, DK, seg=8, rings=4, cell='satin')
    E.beam(p, (x - 1.25, y + 1.15, z + 0.55), (x - 1.3, y + 0.85, z + 0.6), 0.07, '#c9d3de', seg=8, cell='metal')
    for e in (-1, 1):  # gripper fingers
        E.beam(p, (x - 1.3 + e * 0.06, y + 0.86, z + 0.6), (x - 1.3 + e * 0.14, y + 0.66, z + 0.6), 0.035,
               '#c9d3de', seg=6, cell='metal')
    stripes(p, x - 0.32, x + 0.32, y + 0.14, y + 0.36, z + 0.33, 6, Y, DK)


class Future(Theme):
    id = 'future'
    rail = '#eef3fb'
    rail_cell = 'gloss'
    shade = '#eef3fb'
    post = '#eef3fb'
    post_cell = 'gloss'
    kick = '#0a1028'
    body = '#eef3fb'
    body_cell = 'gloss'
    top = '#1b2a5c'
    top_cell = 'gloss'
    nose = '#2ff3ff'
    bay = '#1b2a5c'
    bay_cell = 'gloss'
    roller = '#cfd9ea'
    bumper = '#eef3fb'
    inset = '#16224a'
    shelf = '#eef3fb'
    skirt = '#16224a'

    def deck_cell(self, i, j):
        return '#1b2a5c' if (i + j) % 2 else '#16224a'

    def facade(self, p, x0, x1):
        z = -D - 0.004
        for s in (-1, 1):
            cx = s * WC
            p.box(cx, 0.5, z, WX1 - WX0 - 0.3, 0.05, 0.02, '#ffffff', cell='g_cyan', mat=1, ao=False)
            p.box(cx, 0.9, z, WX1 - WX0 - 0.3, 0.03, 0.02, '#ffffff', cell='g_pink', mat=1, ao=False)
            p.box(cx, 0.56, z, 0.7, 0.3, 0.02, '#16224a', ao=False, cell='gloss')
            quad_uv(p, 0.26, 0.26, 'badge', (cx, 0.71, z - 0.012), rot(180))
        p.box(0, 0.3, z, 2 * BAY - 0.2, 0.04, 0.02, '#ffffff', cell='g_cyan', mat=1, ao=False)
        # glowing nose strip
        p.box(0, TOP - 0.1, -D - 0.08, 2 * WX1 + 0.1, 0.035, 0.02, '#ffffff', cell='g_cyan', mat=1, ao=False)
        p.box(0, TOP - 0.1, 0.08, 2 * WX1 + 0.1, 0.035, 0.02, '#ffffff', cell='g_cyan', mat=1, ao=False)

    def end_face(self, p, s):
        x = s * (WX1 + 0.08)
        p.box(x, TOP - 0.1, -D / 2, 0.02, 0.035, D + 0.12, '#ffffff', cell='g_cyan', mat=1, ao=False)
        p.box(s * (WX1 + 0.004), 0.5, -D / 2, 0.02, 0.05, D - 0.3, '#ffffff', cell='g_pink', mat=1, ao=False)

    def shelf_items(self, p, s, y):
        cx = s * WC
        if y < 0.5:
            for k in range(4):  # glowing drink capsules
                xx = cx - 0.75 + k * 0.22
                p.cyl(xx, y, 0.16, 0.07, 0.26, '#eef3fb', seg=8, cell='gloss')
                p.cyl(xx, y + 0.08, 0.16, 0.072, 0.1, '#ffffff', seg=8, cell=('g_cyan', 'g_pink', 'g_green',
                                                                                 'g_cyan')[k], mat=1, ao=False)
            for k in range(2):
                p.sphere(cx + 0.35 + k * 0.35, y + 0.14, 0.16, 0.14, '#eef3fb', seg=10, rings=6, cell='gloss')
        else:
            for k in range(3):
                portion(p, cx - 0.65 + k * 0.36, y, 0.17, paper='#eef3fb', band='#ff3fd2')
            trays(p, cx + 0.55, y, 0.12, '#1b2a5c', n=3)

    def top_left(self, p):
        # floating tablet POS on a slim stalk
        x, z = -WC - 0.05, -1.05
        p.cyl(x, TOP, z, 0.26, 0.05, '#eef3fb', seg=16, cell='gloss')
        p.torus(x, TOP + 0.05, z, 0.24, 0.015, '#ffffff', seg=16, seg2=4, cell='g_cyan', mat=1, ao=False)
        p.cyl(x, TOP + 0.05, z, 0.035, 0.42, '#eef3fb', seg=8, cell='gloss')
        o, Rb = (x, TOP + 0.45, z), rot(0, -20)
        p.box(0, 0, 0, 0.78, 0.5, 0.05, '#eef3fb', bevel=0.03, pos=o, R=Rb)
        quad_uv(p, 0.7, 0.42, 'pos_fu', o, Rb, (0, 0.25, 0.029), mat=1)
        quad_uv(p, 0.7, 0.42, 'pos_fu', o, Rb @ rot(180), (0, 0.25, 0.029), mat=1)
        scaled(p, (-WX0 - 0.35, TOP, -1.75), EQ, napkins, -WX0 - 0.35, TOP, -1.75, body='#eef3fb', cell='gloss')

    def top_right(self, p):
        scaled(p, (WC + 0.35, TOP, -1.15), EQ, holo_projector, WC + 0.35, TOP, -1.15)
        scaled(p, (WX0 + 0.35, TOP, -1.75), EQ, bell, WX0 + 0.35, TOP, -1.75, body='#eef3fb', cell='gloss')

    def pad(self, p):
        x, z = HANDOFF
        p.cyl(x, BELT, z, 1.08, 0.03, '#eef3fb', seg=32, cell='gloss')
        disc_uv(p, x, BELT + 0.032, z, 1.0, 'fu_pad', seg=32, mat=1)

    def pylon(self, p, s):
        x = s * WC
        for e in (-1, 1):
            p.cyl(x + e * PY_W, TOP, -1.85, 0.08, 3.0, '#eef3fb', seg=10, cell='gloss')
            p.cyl(x + e * PY_W, TOP + 0.6, -1.85, 0.083, 1.6, '#ffffff', seg=10, cell='g_cyan', mat=1, ao=False)
            p.sphere(x + e * PY_W, TOP + 3.0, -1.85, 0.1, '#eef3fb', seg=10, rings=5, cell='gloss')
        if s < 0:
            board(p, x, TOP + 2.05, -1.85, 2.5, 0.73, 'fu_order', 'fu_menu', frame='#eef3fb', mat_f=1, mat_b=1)
        else:
            board(p, x, TOP + 1.72, -1.85, 2.5, 1.04, 'fu_sign', 'fu_menu', frame='#eef3fb', mat_f=1, mat_b=1)

    def deck_extras(self, p):
        # cyan glow seams on the floor + light-beam queue posts
        for xx in range(int(DX0) + 2, int(DX1), 2):
            if abs(xx) < CUT:
                p.box(xx, 0.0, (DZ0 + 0) / 2, 0.04, 0.006, -DZ0, '#ffffff', cell='g_cyan', mat=1, ao=False)
            else:
                p.box(xx, 0.0, (DZ0 + DZ1) / 2, 0.04, 0.006, DZ1 - DZ0, '#ffffff', cell='g_cyan', mat=1, ao=False)
        for zz in range(int(DZ0) + 1, int(DZ1) + 1, 2):
            if zz > 0:
                for sgn in (-1, 1):
                    a, b = sorted((sgn * CUT, sgn * DX1 if sgn > 0 else DX0))
                    p.box((a + b) / 2, 0.0, zz, b - a, 0.006, 0.04, '#ffffff', cell='g_pink', mat=1, ao=False)
            else:
                p.box((DX0 + DX1) / 2, 0.0, zz, DX1 - DX0, 0.006, 0.04, '#ffffff', cell='g_pink', mat=1, ao=False)
        stanchions(p, QUEUE[:6], post='#eef3fb', post_cell='gloss', rope='#ffffff', h=0.9, glow=True)
        for x in (DX0 + 0.9, DX1 - 0.9):
            p.cyl(x, 0, DZ0 + 0.9, 0.35, 0.1, '#eef3fb', seg=14, cell='gloss')
            p.cyl(x, 0.1, DZ0 + 0.9, 0.06, 1.7, '#eef3fb', seg=8, cell='gloss')
            p.torus(x, 1.9, DZ0 + 0.9, 0.3, 0.04, '#ffffff', seg=18, seg2=5, cell='g_pink', mat=1, ao=False)
            p.torus(x, 1.4, DZ0 + 0.9, 0.22, 0.03, '#ffffff', seg=18, seg2=5, cell='g_cyan', mat=1, ao=False)


def holo_projector(p, x, y, z):
    p.cyl(x, y, z, 0.48, 0.1, '#eef3fb', seg=18, cell='gloss')
    p.cyl(x, y + 0.1, z, 0.4, 0.03, '#16224a', seg=18, cell='gloss')
    p.torus(x, y + 0.12, z, 0.42, 0.018, '#ffffff', seg=18, seg2=4, cell='g_cyan', mat=1, ao=False)
    # hologram burger: glowing layered discs floating above the pad
    yy = y + 0.38
    for r, h, c in ((0.3, 0.1, 'g_cyan'), (0.33, 0.06, 'g_pink'), (0.31, 0.05, 'g_green'), (0.32, 0.06, 'g_cyan')):
        p.cyl(x, yy, z, r, h, '#ffffff', seg=14, cell=c, mat=1, ao=False)
        yy += h + 0.03
    p.lathe([(0.32, 0), (0.3, 0.1), (0.2, 0.2), (0, 0.24)], x, yy, z, '#ffffff', seg=14, cell='g_cyan', mat=1,
            ao=False)


THEMES = [Classic(), Diner(), Premium(), Factory(), Future()]


# ====================================================================== shared props
def prop_tray():
    p = Part('prop_tray')
    p.box(0, 0, 0, 0.9, 0.04, 0.64, RED, bevel=0.03, cell='satin')
    for s in (-1, 1):
        p.box(s * 0.44, 0.0, 0, 0.04, 0.08, 0.64, RED, bevel=0.015, cell='satin')
        p.box(0, 0.0, s * 0.31, 0.9, 0.08, 0.04, RED, bevel=0.015, cell='satin')
    decal(p, 0, 0.042, 0, 0.8, 0.54, 'liner')
    return p.finish(ao_height=0.05, ao_min=0.85)


def prop_portion():
    """Wrapped burger in branded paper, ~0.72 wide, origin bottom centre, sticker faces up/front (+z)."""
    p = Part('prop_portion')
    W, R_, Wd = '#fffaf0', RED, '#efe3cc'
    prof = [(0, 0), (0.32, 0), (0.355, 0.035), (0.36, 0.11), (0.335, 0.2), (0.26, 0.27), (0.14, 0.31), (0, 0.32)]
    p.lathe(prof, 0, 0, 0, [W, R_, R_, W, W, W, W], seg=18, cell='matte')
    # paper overlap seam over the top (front to back) + folded end tucks at the sides
    arc = [(-0.345, 0.11), (-0.31, 0.22), (-0.22, 0.29), (-0.1, 0.325), (0.0, 0.333), (0.1, 0.325), (0.22, 0.29),
           (0.31, 0.22), (0.345, 0.11)]
    for (z0, y0), (z1, y1) in zip(arc, arc[1:]):
        V = [(-0.07, y0 + 0.012, z0), (0.07, y0 + 0.012, z0), (0.07, y1 + 0.012, z1), (-0.07, y1 + 0.012, z1)]
        p.add(V, [(3, 2, 1, 0)], Wd, cell='matte')
    for sx in (-1, 1):
        V = [(sx * 0.352, 0.05, -0.16), (sx * 0.352, 0.05, 0.16), (sx * 0.33, 0.22, 0.0)]
        p.add(V, [(0, 1, 2) if sx > 0 else (2, 1, 0)], Wd, cell='matte')
    # sticker on the front slope
    r = G.TEX.uv('badge')
    p.add([(-0.11, -0.11, 0), (0.11, -0.11, 0), (0.11, 0.11, 0), (-0.11, 0.11, 0)], [(0, 1, 2, 3)], '#ffffff',
          uv=lambda fi, ci, v: [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])][ci],
          pos=(0.13, 0.236, 0.276), R=rot(25, -45), ao=False)
    return p.finish(ao_height=0.08, ao_min=0.85)


def prop_bag():
    p = Part('prop_bag')
    K = '#c98f55'
    p.box(0, 0, 0, 0.5, 0.6, 0.32, K, bevel=0.015, cell='matte')
    # folded top
    p.add([(-0.25, 0.6, -0.16), (0.25, 0.6, -0.16), (0.25, 0.72, 0.0), (-0.25, 0.72, 0.0)], [(0, 1, 2, 3), (3, 2, 1, 0)],
          mix(K, '#000000', 0.08), cell='matte')
    p.add([(-0.25, 0.6, 0.16), (0.25, 0.6, 0.16), (0.25, 0.72, 0.0), (-0.25, 0.72, 0.0)], [(3, 2, 1, 0), (0, 1, 2, 3)],
          K, cell='matte')
    r = G.TEX.uv('bag')
    p.add([(-0.22, 0.04, 0), (0.22, 0.04, 0), (0.22, 0.52, 0), (-0.22, 0.52, 0)], [(0, 1, 2, 3)], '#ffffff',
          uv=lambda fi, ci, v: [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])][ci], pos=(0, 0, 0.162),
          ao=False)
    return p.finish(ao_height=0.06, ao_min=0.85)


def prop_coin():
    """Gold coin, d 0.4, origin at the centre, faces +z / -z."""
    p = Part('prop_coin')
    r, t = 0.2, 0.05
    p.cyl(0, 0, 0, r, t, '#f2b632', seg=20, cell='metal', pos=(0, 0, -t / 2), R=rot(0, 90), caps=False)
    p.torus(0, 0, 0, r - 0.012, 0.014, '#f7c548', seg=20, seg2=4, cell='metal', pos=(0, 0, t / 2), R=rot(0, 90))
    p.torus(0, 0, 0, r - 0.012, 0.014, '#f7c548', seg=20, seg2=4, cell='metal', pos=(0, 0, -t / 2), R=rot(0, 90))
    u0, v0, u1, v1 = G.TEX.uv('coin')
    cu, cv, ru, rv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2
    n = 20
    for side in (1, -1):
        V = [(0, 0, side * t / 2)] + [(r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), side * t / 2)
                                      for i in range(n)]
        F = [(0, 1 + i, 1 + (i + 1) % n) if side > 0 else (0, 1 + (i + 1) % n, 1 + i) for i in range(n)]
        p.add(V, F, '#ffffff', cell='metal', uv=lambda fi, ci, v, sd=side: (cu + sd * v[0] / r * ru, cv + v[1] / r * rv),
              ao=False)
    return p.finish(ao_height=0.01, ao_min=1.0)


def prop_cash():
    p = Part('prop_cash')
    w, d = 0.56, 0.27
    p.box(0, 0, 0, w, 0.012, d, '#7fd98a', cell='matte')
    r = G.TEX.uv('cash')
    p.add([(-w / 2, 0.0125, d / 2), (w / 2, 0.0125, d / 2), (w / 2, 0.0125, -d / 2), (-w / 2, 0.0125, -d / 2)],
          [(0, 1, 2, 3)], '#ffffff', uv=lambda fi, ci, v: [(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])][ci],
          ao=False)
    return p.finish(ao_height=0.01, ao_min=1.0)


def props():
    return [prop_tray(), prop_portion(), prop_bag(), prop_coin(), prop_cash()]
