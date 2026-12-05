"""District 1 businesses: Bun Bros (burgerStand), Golden Crunch (fries), Sunny Squeeze (lemonade), Holey Moly (donut).

Everything is built in business-local game space: origin = business rect centre on the floor (y 0), front +z (the
vitrine / customer side, toward the camera). Per business:
  stage(bid, k)   -> Part `<id>_s<k>` (full replacement; one mesh = lit + glow primitives) + its roof icon
  icon(bid, k)    -> Part `<id>_s<k>_spin_icon` (origin on the spin axis) and its local position, or None
  vitrine(bid)    -> Part `<id>_vitrine` (local to the vitrine rect centre) + 12 slot positions
  machine(bid)    -> static Part `<id>_machine`, animated Part `<id>_machine_spin|_bob`, positions
  lot(bid)        -> Part `<id>_lot` (empty lot before purchase)
  stock_post(bid) -> Part `<id>_stock_post` (big only; local to the stock zone centre)
Readability rule (camera ~50 deg from the south): tall parts stay at the back of the rect, awnings are short so the
machine and the worker stay visible, the vitrine has no front glass or top rail over the items.
"""
import math

from mathutils import Vector

from . import district_layout as L
from . import empire_geo as G
from . import plaza_kit as PK
from . import town_kit as K
from .empire_geo import Part, rot
from .town_kit import beam

TAU = math.pi * 2
WHITE, CHROME, DARK, STEEL = '#fffaf2', '#dfe5ec', '#33333b', '#d9dee6'

STYLE = {
    'burgerStand': dict(brand='sg_bunbros', neon='neon_bunbros', menu='menu_burger', main='#e8342a',
                        dark='#b8231c', acc='#ffc928', light='#fff3df', floor='#ffe6dc', aw=('#e8342a', '#ffffff'),
                        aw3=('#ffc928', '#e8342a'), seat='#ffc928', flag=('#ffc928', '#e8342a')),
    'fries': dict(brand='sg_crunch', neon='neon_crunch', menu='menu_fries', main='#ffc21e', dark='#e8920c',
                  acc='#e8342a', light='#fff6d8', floor='#fff1cc', aw=('#e8342a', '#ffc21e'),
                  aw3=('#e8342a', '#ffffff'), seat='#e8342a', flag=('#e8342a', '#ffc21e')),
    'lemonade': dict(brand='sg_squeeze', neon='neon_squeeze', menu='menu_lemon', main='#ffe14a', dark='#2f9a4a',
                     acc='#2f9a4a', light='#fffbe6', floor='#fff6c4', aw=('#ffe14a', '#ffffff'),
                     aw3=('#2f9a4a', '#ffe14a'), seat='#2f9a4a', flag=('#ffe14a', '#2f9a4a')),
    'donut': dict(brand='sg_holey', neon='neon_holey', menu='menu_donut', main='#ff79b4', dark='#7a4128',
                  acc='#5fd3ff', light='#fff3df', floor='#ffe3f0', aw=('#ff79b4', '#ffffff'),
                  aw3=('#7a4128', '#ff79b4'), seat='#5fd3ff', flag=('#ff79b4', '#5fd3ff')),
}


def _rect(bid):
    r = L.R(L.BIZ[bid]['rect'])
    return r['w'] / 2, r['d'] / 2


def _loc(bid, key):
    return L.local(bid, L.BIZ[bid][key][:2])


# ====================================================================== small pieces
def table(p, x, z, top, seat):
    """Round bistro table with two stools (left / right), low enough not to hide anything."""
    p.cyl(x, 0, z, 0.22, 0.03, DARK, seg=10, cell='metal')
    p.cyl(x, 0.03, z, 0.045, 0.68, DARK, seg=8, cell='metal')
    p.cyl(x, 0.7, z, 0.4, 0.05, top, seg=16, cell='satin')
    for sx in (-1, 1):
        sx_ = x + sx * 0.66
        p.cyl(sx_, 0, z, 0.16, 0.03, CHROME, seg=10, cell='chrome')
        p.cyl(sx_, 0.03, z, 0.035, 0.42, CHROME, seg=6, cell='chrome')
        p.cyl(sx_, 0.42, z, 0.2, 0.09, seat, seg=12, cell='gloss')


def planter(p, x, z, s=1.0, pot=WHITE, flowers=('#ff5a8a', '#ffd23f', '#ffffff')):
    p.lathe([(0, 0), (0.2 * s, 0), (0.27 * s, 0.4 * s), (0.29 * s, 0.44 * s), (0, 0.44 * s)], x, 0, z, pot, seg=12,
            cell='gloss')
    from .town_props import blob
    blob(p, x, 0.58 * s, z, 0.3 * s, '#4fbf3e', seed=int(x * 10 + z * 3), seg=8, rings=5)
    for k in range(3):
        a = TAU * k / 3 + 0.4
        p.sphere(x + 0.17 * s * math.cos(a), 0.72 * s, z - 0.17 * s * math.sin(a), 0.07 * s, flowers[k % 3], seg=6,
                 rings=3, cell='satin', ao=False)


def pennants(p, a, b, cols, n=8, sag=0.25):
    K.string_lights  # noqa: B018  (same catenary idea)
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        q0 = Vector(a).lerp(Vector(b), t0) - Vector((0, sag * 4 * t0 * (1 - t0), 0))
        q1 = Vector(a).lerp(Vector(b), t1) - Vector((0, sag * 4 * t1 * (1 - t1), 0))
        m = (q0 + q1) / 2 - Vector((0, 0.32, 0))
        p.add([tuple(q0), tuple(q1), tuple(m)], [(0, 1, 2), (0, 2, 1)], cols[i % len(cols)], cell='satin', ao=False)
    beam(p, a, b, 0.01, DARK, seg=3, ao=False)


def flagpole(p, x, y, z, h, cols, d=1):
    """Pole with a two-colour pennant flying toward d (+1 = +x)."""
    p.cyl(x, y, z, 0.04, h, CHROME, seg=6, cell='chrome')
    p.sphere(x, y + h + 0.03, z, 0.06, '#ffc928', seg=6, rings=3, cell='gloss')
    p.add([(x + d * 0.03, y + h - 0.05, z), (x + d * 0.03, y + h - 0.55, z), (x + d * 0.75, y + h - 0.3, z + 0.08)],
          [(0, 1, 2), (0, 2, 1)], cols[0], cell='satin', ao=False)
    p.add([(x + d * 0.03, y + h - 0.3, z + 0.005), (x + d * 0.03, y + h - 0.55, z + 0.005),
           (x + d * 0.45, y + h - 0.42, z + 0.06)], [(0, 1, 2), (0, 2, 1)], cols[1], cell='satin', ao=False)


def board_post(p, x, z, w, h, region, y=0.6, post='#5d6270', yaw=0.0):
    with K.frame(p, x, z, yaw):
        for sx in (-1, 1):
            p.box(sx * (w / 2 - 0.08), 0, -0.04, 0.09, y + h * 0.6, 0.09, post, bevel=0.02, seg=1, cell='satin')
        p.box(0, y - 0.05, -0.05, w + 0.1, h + 0.1, 0.06, post, bevel=0.02, seg=1, cell='satin')
        p.sign(0, y, 0.0, w, h, region, depth=0.02, back=post)


def zigzag(p, x0, x1, y, z, h, cols, n=None):
    """Crinkle-cut crown: a row of triangular teeth along x, facing +z."""
    n = n or max(4, round((x1 - x0) / 0.36))
    w = (x1 - x0) / n
    for i in range(n):
        xa = x0 + i * w
        V = [(xa, y, z), (xa + w, y, z), (xa + w / 2, y + h, z), (xa, y, z - 0.12), (xa + w, y, z - 0.12),
             (xa + w / 2, y + h, z - 0.12)]
        PK.fix(p, p.add(V, [(0, 1, 2), (4, 3, 5), (1, 4, 5, 2), (3, 0, 2, 5), (3, 4, 1, 0)], cols[i % 2],
                        cell='gloss'))


# ====================================================================== big business stage
def big_stage(bid, k):
    S = STYLE[bid]
    hw, hd = _rect(bid)
    vx, _ = _loc(bid, 'vitrine')
    m = 1 if vx > 0 else -1          # vitrine side; the seating / machine side is -m
    p = Part(f'{bid}_s{k}')
    K.tiled(p, -hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1, 0.012, 'checker_soft', S['floor'], var=0.0, seed=2,
            cell_m=1.0)
    PK.ring_band(p, 0, 0, 2 * hw, 2 * hd, 0.3, 0.12, 0.0, 0.05, S['dark'], top=S['light'], seg=3)
    Hs = 2.9 if k == 1 else 3.3
    bz0, bz1 = -hd + 0.08, -hd + 1.18
    bc = (bz0 + bz1) / 2
    if bid == 'burgerStand':   # rounded diner block with a checker band
        PK.rr_slab(p, 0, bc, 2 * hw - 0.1, 1.1, 0.35, 0.0, Hs, S['main'], top=S['light'], seg=4, cell='satin')
        PK.rr_slab(p, 0, bc, 2 * hw - 0.04, 1.16, 0.37, 0.0, 0.36, S['dark'], seg=4, cell='satin')
        PK.rr_slab(p, 0, bc, 2 * hw + 0.02, 1.24, 0.4, Hs - 0.08, 0.18, S['light'], seg=4, cell='satin')
        for i in range(18):   # yellow / white checker band under the cornice
            x = -hw + 0.3 + (i + 0.5) * (2 * hw - 0.6) / 18
            p.box(x, Hs - 0.42, bz1 + 0.01, (2 * hw - 0.6) / 18, 0.2, 0.03, S['acc'] if i % 2 else WHITE,
                  cell='satin')
    else:                      # Golden Crunch: gold cabin, red base, crinkle-cut crown
        p.box(0, 0, bc, 2 * hw - 0.1, Hs, 1.1, S['main'], bevel=0.08, seg=2, cell='satin')
        p.box(0, 0, bc, 2 * hw - 0.04, 0.36, 1.16, S['acc'], bevel=0.05, seg=1, cell='satin')
        p.box(0, Hs - 0.06, bc, 2 * hw + 0.02, 0.16, 1.22, S['light'], bevel=0.05, seg=1, cell='satin')
        zigzag(p, -hw + 0.05, hw - 0.05, Hs + 0.1, bz1 + 0.08, 0.3, (S['acc'], S['main']))
    # facade: lit kitchen hatch (vitrine side), menu board, door (far vitrine side)
    hx = m * 0.75
    p.box(hx, 0.95, bz1 + 0.02, 1.7, 1.15, 0.06, WHITE, bevel=0.03, seg=1, cell='satin')
    p.box(hx, 1.03, bz1 + 0.05, 1.5, 0.95, 0.02, '#ffffff', mat=1, cell='g_amber', ao=False)
    p.box(hx, 0.95, bz1 + 0.05, 1.8, 0.1, 0.22, S['light'], bevel=0.02, seg=1, cell='satin')
    p.sign(-m * 0.95, 1.3, bz1 + 0.04, 1.3, 0.87, S['menu'], depth=0.04, back=S['dark'])
    dx = m * (hw - 0.62)
    p.box(dx, 0, bz1 + 0.02, 0.86, 2.05, 0.06, WHITE, bevel=0.02, seg=1)
    p.box(dx, 0.04, bz1 + 0.05, 0.72, 1.92, 0.04, S['dark'], bevel=0.02, seg=1, cell='gloss')
    p.cyl(0, 0, 0, 0.17, 0.02, '#bfe8ff', seg=12, pos=(dx, 1.45, bz1 + 0.08), R=rot(0, 90), cell='gloss')
    # short awning (stops before the machine so it never hides it)
    aw = S['aw3'] if k == 3 else S['aw']
    K.awning(p, 0, 2.78, bz1 + 0.35, 2 * hw - 0.3, 0.7, aw[0], aw[1], drop=0.28)
    # roof sign
    sz = bz0 + 0.9
    if k == 1:
        for sx in (-1, 1):
            p.box(sx * 1.2, Hs, sz, 0.12, 0.3, 0.12, DARK, cell='metal')
        K.sign_box(p, 0, Hs + 0.22, sz, 3.3, 0.82, S['brand'], frame_c=WHITE, depth=0.16)
    else:
        for sx in (-1, 1):
            p.box(sx * 1.6, Hs, sz, 0.14, 0.3, 0.14, DARK, cell='metal')
        K.sign_box(p, 0, Hs + 0.22, sz, 4.2, 1.05, S['neon' if k == 3 else 'brand'], frame_c=WHITE if k == 2 else
                   S['acc'], depth=0.18, mat=1 if k == 3 else 0, bulbs=11)
        p.cyl(0, Hs + 1.42, sz, 0.42, 0.08, CHROME, seg=16, cell='chrome')   # icon turntable
    # seating (machine side of the patio), planters, lights, flags
    sx_ = -m
    if k >= 2:
        table(p, sx_ * 1.35, 1.55, WHITE, S['seat'])
        planter(p, sx_ * (hw - 0.32), hd - 0.35, 0.9)
    if k == 3:
        table(p, sx_ * 2.6, 1.0, WHITE, S['seat'])
        for (px, pz) in ((sx_ * (hw - 0.15), hd - 0.15), (sx_ * 0.55, hd - 0.15)):
            p.cyl(px, 0, pz, 0.05, 2.75, DARK, seg=6, cell='metal')
            p.sphere(px, 2.78, pz, 0.07, S['acc'], seg=6, rings=3, cell='gloss')
        K.string_lights(p, (sx_ * (hw - 0.15), 2.7, hd - 0.15), (sx_ * 0.55, 2.7, hd - 0.15), 0.22, n=7)
        K.string_lights(p, (sx_ * (hw - 0.15), 2.7, hd - 0.15), (sx_ * (hw - 0.2), 2.75, bz1 + 0.1), 0.25, n=6)
        K.string_lights(p, (sx_ * 0.55, 2.7, hd - 0.15), (sx_ * 0.6, 2.75, bz1 + 0.1), 0.25, n=6)
        for sx in (-1, 1):
            flagpole(p, sx * (hw - 0.35), Hs + 0.1, bz0 + 0.3, 1.45, S['flag'], d=-sx)
    return p.finish(ao_height=0.5, ao_min=0.8)


# ====================================================================== mini stage
def mini_stage(bid, k):
    from . import mini_biz as MB
    S = STYLE[bid]
    hw, hd = _rect(bid)
    mx, _ = _loc(bid, 'machine')
    sb = -1 if mx > 0 else 1         # booth side = away from the machine
    p = Part(f'{bid}_s{k}')
    K.tiled(p, -hw + 0.1, -hd + 0.1, hw - 0.1, hd - 0.1, 0.012, 'checker_soft', S['floor'], var=0.0, seed=3,
            cell_m=1.0)
    PK.ring_band(p, 0, 0, 2 * hw, 2 * hd, 0.3, 0.12, 0.0, 0.05, S['dark'], top=S['light'], seg=3)
    Hb = 2.3 if k == 1 else 2.5
    bx, bw, bd = sb * 1.2, 2.3, 1.25
    bz = -hd + bd / 2 + 0.16
    MB.booth(p, bx, bz, bw, Hb, bd, S['main'], S['dark'], roof=S['light'], counter=S['light'], band=S['acc'])
    aw = S['aw3'] if k == 3 else S['aw']
    K.awning(p, bx, Hb - 0.02, bz + bd / 2 + 0.28, bw + 0.2, 0.56, aw[0], aw[1], drop=0.26)
    # booth goods on its counter
    cy, cz = 1.07, bz + bd / 2 - 0.22
    if bid == 'lemonade':
        p.lathe([(0, 0), (0.13, 0), (0.15, 0.32), (0.11, 0.38), (0, 0.38)], bx - 0.55, cy, cz, '#fff27a', seg=12,
                cell='gloss')
        p.cyl(bx - 0.55, cy + 0.38, cz, 0.06, 0.05, S['dark'], seg=8)
        with PK.low():
            for i in range(3):
                PK.lemon(p, bx + 0.15 + i * 0.27, cy, cz + 0.02 * i, 0.26)
    else:
        p.lathe([(0, 0), (0.08, 0), (0.05, 0.22), (0.32, 0.25), (0.32, 0.28), (0, 0.28)], bx - 0.45, cy, cz,
                WHITE, seg=14, cell='gloss')
        with PK.low():
            for i, ic in enumerate(('#ff79b4', '#7a4128', '#fff3df')):
                PK.donut(p, bx - 0.45 + (i - 1) * 0.2, cy + 0.31, cz, 0.22, icing=ic, R=rot(0, 0))
            PK.donut(p, bx + 0.45, cy + 0.15, cz + 0.02, 0.3, icing='#ff79b4')
    # sign over the booth front; icon above from s2
    sz = bz - 0.1
    if k == 1:
        p.box(bx, Hb + 0.2, sz, 0.1, 0.25, 0.1, DARK, cell='metal')
        K.sign_box(p, bx, Hb + 0.26, sz, 2.1, 0.46, S['brand'], frame_c=WHITE, depth=0.12)
    else:
        for s in (-1, 1):
            p.box(bx + s * 0.8, Hb + 0.2, sz, 0.1, 0.25, 0.1, DARK, cell='metal')
        K.sign_box(p, bx, Hb + 0.28, sz, 2.4, 0.56 if k == 2 else 0.84, S['neon' if k == 3 else 'brand'],
                   frame_c=WHITE if k == 2 else S['dark'], depth=0.14, mat=1 if k == 3 else 0, bulbs=8 if k == 3
                   else 0)
    if k >= 2:   # A-frame picture menu between the machine and the vitrine, planter at the back corner
        with K.frame(p, -sb * 2.1, 0.55, -sb * 20):
            p.box(0, 0, -0.18, 0.62, 1.0, 0.05, S['dark'], cell='satin', R=rot(0, -12), pos=(0, 0, 0.05))
            p.sign(0, 0.2, 0.12, 0.54, 0.36, S['menu'], depth=0.02, back=S['dark'], pitch=-12)
            p.box(0, 0, -0.32, 0.62, 0.95, 0.04, S['dark'], cell='satin', R=rot(0, 14), pos=(0, 0, -0.18))
        planter(p, -sb * (hw - 0.3), -hd + 0.3, 0.75)
    if k == 3:
        px, pz = -sb * (hw - 0.15), hd - 0.4
        p.cyl(px, 0, pz, 0.05, 2.55, DARK, seg=6, cell='metal')
        p.sphere(px, 2.58, pz, 0.07, S['acc'], seg=6, rings=3, cell='gloss')
        K.string_lights(p, (px, 2.5, pz), (bx - sb * bw / 2, Hb + 0.05, bz + bd / 2), 0.22, n=7)
        pennants(p, (bx + sb * (bw / 2), Hb + 0.15, bz + bd / 2 + 0.1), (sb * (hw - 0.15), 1.9, hd - 0.4),
                 (S['main'], WHITE, S['acc']), n=6, sag=0.15)
        p.cyl(sb * (hw - 0.15), 0, hd - 0.4, 0.05, 1.95, DARK, seg=6, cell='metal')
        planter(p, sb * (hw - 0.3), -0.25, 0.7)
    return p.finish(ao_height=0.5, ao_min=0.8)


def stage(bid, k):
    return big_stage(bid, k) if L.BIZ[bid]['kind'] == 'big' else mini_stage(bid, k)


# ====================================================================== roof icons
def icon(bid, k):
    """Giant product icon of stage k (or None): Part at the origin (spin axis) + its local position."""
    big = L.BIZ[bid]['kind'] == 'big'
    if k < 2:
        return None
    p = Part(f'{bid}_s{k}_spin_icon')
    s = 1.0 if k == 2 else 1.2
    if bid == 'burgerStand':
        PK.burger(p, 0, 0, 0, 1.05 * s)
    elif bid == 'fries':
        PK.fries(p, 0, 0, 0, 0.72 * s)
    elif bid == 'lemonade':
        PK.lemon(p, 0, 0, 0, 0.82 * s)
        c = Vector((0.0, 0.42 * 0.82 * s, 0.32 * 0.82 * s))
        R = rot(0, 90)
        p.cyl(0, -0.04 * s, 0, 0.36 * s, 0.08 * s, '#ffd21e', seg=18, pos=tuple(c), R=R, cell='gloss')
        p.cyl(0, 0.04 * s, 0, 0.31 * s, 0.012 * s, '#fff3a6', seg=18, pos=tuple(c), R=R, cell='gloss', ao=False)
        for j in range(8):
            a = TAU * j / 8
            V = [(0, 0.054 * s, 0), (0.28 * s * math.cos(a + 0.08), 0.054 * s, -0.28 * s * math.sin(a + 0.08)),
                 (0.28 * s * math.cos(a + TAU / 8 - 0.08), 0.054 * s, -0.28 * s * math.sin(a + TAU / 8 - 0.08))]
            p.add(V, [(0, 1, 2)], '#ffe23a', pos=tuple(c), R=R, cell='gloss', ao=False)
    else:
        PK.donut(p, 0, 0.62 * 0.9 * s, 0, 0.9 * s, icing='#ff79b4')
    o = p.finish(ao_height=0.05, ao_min=1.0)
    hw, hd = _rect(bid)
    if big:
        Hs = 3.3
        pos = (0, Hs + 1.5, -hd + 0.98)
    else:
        mx, _ = _loc(bid, 'machine')
        sb = -1 if mx > 0 else 1
        pos = (sb * 1.2, 2.5 + 0.28 + (0.56 if k == 2 else 0.84) + 0.2, -hd + 0.685)
    return o, pos


# ====================================================================== vitrine
def vitrine(bid):
    """Display counter at the vitrine rect (local to its centre): cabinet, counter top (front row), riser (back
    row), chrome corner posts, glass end panels, a lamp bar at the back. No glass or rail over the items.
    Slots: big = 5 front (0.70 m apart) + 7 back (0.48 m); mini = 6 front + 6 back (0.48 m). Order: front row first,
    centre-out; then the back row centre-out. Slot origin = item bottom centre, item front +z."""
    S = STYLE[bid]
    big = L.BIZ[bid]['kind'] == 'big'
    v = L.R(L.BIZ[bid]['vitrine'])
    w, d = v['w'], v['d']
    hw, hd = w / 2, d / 2
    p = Part(f'{bid}_vitrine')
    H = 0.86 if big else 0.8
    p.box(0, 0, 0, w - 0.06, H, d - 0.06, S['light'], bevel=0.05, seg=2, cell='satin')
    p.box(0, 0, 0, w - 0.02, 0.1, d - 0.02, S['dark'], bevel=0.03, seg=1, cell='satin')
    p.box(0, 0.16, hd - 0.04, w - 0.34, H - 0.36, 0.04, S['main'], bevel=0.02, seg=1, cell='gloss')
    p.box(0, H - 0.15, hd - 0.03, w - 0.22, 0.05, 0.03, '#ffffff', mat=1, cell='g_warm', ao=False)
    p.box(0, H, 0, w, 0.06, d, '#fbfbfb', bevel=0.02, seg=1, cell='gloss')
    top = H + 0.06
    rise = 0.3 if big else 0.28
    zf, zb = (0.23, -0.2) if big else (0.16, -0.18)
    rz0, rz1 = -hd + 0.03, zb + 0.2
    p.box(0, top, (rz0 + rz1) / 2, w - 0.14, rise, rz1 - rz0, S['main'], bevel=0.02, seg=1, cell='gloss')
    p.box(0, top + rise, (rz0 + rz1) / 2, w - 0.1, 0.02, rz1 - rz0 + 0.02, '#fbfbfb', cell='gloss')
    p.box(0, top, hd - 0.03, w - 0.1, 0.035, 0.03, S['acc'], cell='gloss')   # front edge strip
    ph = 0.98 if big else 0.86
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box(sx * (hw - 0.03), top, sz * (hd - 0.03), 0.045, ph, 0.045, CHROME, cell='chrome')
        p.box(sx * (hw - 0.03), top + ph, 0, 0.05, 0.04, d - 0.03, CHROME, cell='chrome')
        for side in (1, -1):
            p.plane_uv(sx * (hw - 0.03) + side * 0.006, top + 0.02, 0, d - 0.08, ph - 0.04, 'glass',
                       yaw=90 * side)
    p.box(0, top + ph - 0.04, -hd + 0.05, w - 0.02, 0.08, 0.1, S['dark'], cell='satin')
    p.box(0, top + ph - 0.05, -hd + 0.07, w - 0.12, 0.012, 0.05, '#ffffff', mat=1, cell='g_amber', ao=False)
    o = p.finish(ao_height=0.3, ao_min=0.82)
    if big:
        front = [0.0, -0.7, 0.7, -1.4, 1.4]
        back = [0.0, -0.48, 0.48, -0.96, 0.96, -1.44, 1.44]
    else:
        front = [-0.24, 0.24, -0.72, 0.72, -1.2, 1.2]
        back = list(front)
    slots = [(x, top, zf) for x in front] + [(x, top + rise + 0.02, zb) for x in back]
    return o, slots


# ====================================================================== machines
def machine(bid):
    """Returns (static Part, animated Part, anim tag ('spin' | 'bob'), anim local pos, out local pos)."""
    return {'burgerStand': m_grill, 'fries': m_fryer, 'lemonade': m_press, 'donut': m_ring}[bid]()


def _feet(p, hx, hz, col='#3a3f48'):
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(sx * hx, 0, sz * hz, 0.06, 0.12, col, seg=8, cell='metal')


def _chute(p, z0, z1, y, w, col=CHROME):
    p.box(0, y, (z0 + z1) / 2, w, 0.04, z1 - z0, col, cell='chrome', R=rot(0, 10), pos=(0, y, (z0 + z1) / 2))
    for sx in (-1, 1):
        p.box(sx * (w / 2), y, (z0 + z1) / 2, 0.03, 0.08, z1 - z0, col, cell='chrome', R=rot(0, 10),
              pos=(sx * w / 2, y, (z0 + z1) / 2))


def m_grill():
    """Bun Bros Auto Grill: stainless box, flame window, controls, chute; a mini burger spins on top."""
    p = Part('burgerStand_machine')
    _feet(p, 0.52, 0.32)
    p.box(0, 0.12, 0, 1.3, 0.98, 0.9, STEEL, bevel=0.07, seg=2, cell='metal')
    p.box(0, 0.12, 0, 1.34, 0.16, 0.94, '#e8342a', bevel=0.04, seg=1, cell='gloss')
    p.box(0, 0.98, 0, 1.36, 0.16, 0.96, '#e8342a', bevel=0.04, seg=1, cell='gloss')
    p.box(-0.13, 0.42, 0.44, 0.88, 0.5, 0.04, '#3a3f48', bevel=0.02, seg=1, cell='metal')
    p.plane_uv(-0.13, 0.46, 0.465, 0.8, 0.42, 'grill_win', mat=1)
    p.box(0.47, 0.4, 0.445, 0.28, 0.52, 0.03, '#2b2f36', bevel=0.01, seg=1)
    for j in range(2):
        p.cyl(0, 0, 0, 0.055, 0.05, '#ffc928', seg=10, pos=(0.47, 0.78 - j * 0.18, 0.46), R=rot(0, 90),
              cell='gloss')
    p.sphere(0.47, 0.49, 0.47, 0.035, '#ffffff', seg=6, rings=3, cell='g_green', mat=1, ao=False)
    _chute(p, 0.45, 0.78, 0.22, 0.5)
    p.box(0, 1.14, -0.15, 1.0, 0.14, 0.55, '#3a3f48', bevel=0.04, seg=1, cell='metal')
    p.cyl(-0.4, 1.14, -0.25, 0.09, 0.5, CHROME, seg=10, cell='chrome')
    p.cyl(-0.4, 1.64, -0.25, 0.12, 0.05, '#3a3f48', seg=10)
    p.cyl(0.05, 1.14, 0.15, 0.05, 0.24, CHROME, seg=8, cell='chrome')
    a = Part('burgerStand_machine_spin')
    a.cyl(0, 0, 0, 0.26, 0.03, CHROME, seg=14, cell='chrome')
    G.burger(a, 0, 0.03, 0, 0.42, seg=12)
    return (p.finish(ao_height=0.3, ao_min=0.8), a.finish(ao_height=0.05, ao_min=1.0), 'spin', (0.05, 1.38, 0.15),
            (0.0, 0.3, 0.64))


def m_fryer():
    """Golden Crunch fryer: stainless with red sides, glowing oil vat, splash back; the left basket bobs."""
    p = Part('fries_machine')
    _feet(p, 0.52, 0.3)
    p.box(0, 0.12, 0, 1.3, 0.76, 0.86, STEEL, bevel=0.06, seg=2, cell='metal')
    for sx in (-1, 1):
        p.box(sx * 0.655, 0.16, 0, 0.03, 0.66, 0.8, '#e8342a', bevel=0.01, seg=1, cell='gloss')
    p.box(0, 0.2, 0.432, 1.2, 0.16, 0.02, '#ffc21e', cell='gloss')
    p.box(0, 0.88, 0.02, 1.34, 0.05, 0.9, CHROME, bevel=0.02, seg=1, cell='chrome')
    u0, v0, u1, v1 = G.TEX.uv('oil')
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    p.add([(-0.55, 0, 0.3), (0.55, 0, 0.3), (0.55, 0, -0.26), (-0.55, 0, -0.26)], [(0, 1, 2, 3)], '#ffffff',
          uv=lambda fi, ci, v: uvs[ci], pos=(0, 0.935, 0), mat=1, ao=False)
    p.box(0, 0.93, -0.39, 1.3, 0.55, 0.08, '#e8342a', bevel=0.03, seg=1, cell='gloss')
    p.box(0, 1.4, -0.39, 1.34, 0.08, 0.12, '#ffc21e', bevel=0.02, seg=1, cell='gloss')
    p.box(0, 1.08, -0.34, 1.0, 0.05, 0.05, CHROME, cell='chrome')   # basket hanger rail
    for j in range(2):
        p.cyl(0, 0, 0, 0.05, 0.04, '#2b2f36', seg=10, pos=(0.45 - j * 0.16, 0.6, 0.44), R=rot(0, 90))
    _chute(p, 0.43, 0.76, 0.22, 0.48)
    _basket(p, 0.26, 1.05, -0.12, raised=True)
    a = Part('fries_machine_bob')
    _basket(a, 0, 0, 0)
    return (p.finish(ao_height=0.3, ao_min=0.8), a.finish(ao_height=0.05, ao_min=1.0), 'bob', (-0.26, 0.96, 0.02),
            (0.0, 0.3, 0.62))


def _basket(p, x, y, z, raised=False):
    """Wire fry basket (rim at y) full of golden fries, handle toward +z."""
    w, d, h = 0.42, 0.36, 0.24
    yb = y - h
    p.box(x, yb, z, w, h, d, '#9aa3ad', cell='metal', top=False)
    p.box(x, y - 0.03, z, w + 0.03, 0.03, d + 0.03, CHROME, cell='chrome')
    p.box(x, y - 0.06, z, w - 0.04, 0.05, d - 0.04, '#f6b52a', cell='satin')
    for j in range(7):
        fx = x - 0.15 + j * 0.05
        p.box(fx, y - 0.04, z - 0.08 + (j % 3) * 0.07, 0.035, 0.1 + (j % 2) * 0.04, 0.035,
              ('#ffd34a', '#f6b52a', '#ffe07a')[j % 3], cell='satin', R=rot(j * 25, 8 * (j % 3 - 1)),
              pos=(fx, y - 0.04, z - 0.08 + (j % 3) * 0.07))
    beam(p, (x, y - 0.02, z + d / 2), (x, y + 0.08, z + d / 2 + 0.3), 0.022, CHROME, seg=6, cell='chrome')
    beam(p, (x, y + 0.08, z + d / 2 + 0.3), (x, y + 0.1, z + d / 2 + 0.45), 0.04, '#e8342a', seg=8, cell='gloss')


def m_press():
    """Sunny Squeeze lemon press: yellow cabinet, white bowl, a big lemon half spins in it, spout + cup shelf."""
    p = Part('lemonade_machine')
    PK.rr_slab(p, 0, 0.05, 1.12, 1.0, 0.4, 0.0, 0.08, '#2f9a4a', top='#ffffff', seg=5, cell='satin')
    p.box(0, 0.08, 0, 0.86, 0.8, 0.74, '#ffe14a', bevel=0.08, seg=2, cell='gloss')
    p.box(0, 0.12, 0.37, 0.7, 0.12, 0.02, '#2f9a4a', cell='satin')
    p.box(0, 0.86, 0, 0.9, 0.06, 0.78, '#2f9a4a', bevel=0.02, seg=1, cell='satin')
    p.lathe([(0.18, 0.0), (0.36, 0.1), (0.4, 0.2), (0.37, 0.21), (0.3, 0.12), (0, 0.1)], 0, 0.92, -0.04, WHITE,
            seg=18, cell='gloss')
    p.box(0, 0.5, 0.36, 0.5, 0.04, 0.24, CHROME, cell='chrome')       # cup shelf
    beam(p, (0, 0.95, 0.3), (0, 0.95, 0.44), 0.035, CHROME, seg=8, cell='chrome')
    beam(p, (0, 0.95, 0.44), (0, 0.82, 0.46), 0.035, CHROME, seg=8, cell='chrome')
    with PK.low():
        for j, (lx, lz) in enumerate(((0.36, -0.28), (0.25, -0.33), (0.3, -0.2))):
            PK.lemon(p, lx, 0.92, lz, 0.17, R=rot(j * 50))
    a = Part('lemonade_machine_spin')
    r = 0.3
    prof = [(r * math.sin(math.pi / 2 * t / 6), -r * math.cos(math.pi / 2 * t / 6)) for t in range(7)]
    prof[0] = (0, prof[0][1])
    a.lathe(prof, 0, 0, 0, '#ffd21e', seg=18, caps=False, cell='satin')
    a.cyl(0, -0.005, 0, r, 0.025, '#fff3d0', seg=18, cell='satin')
    a.cyl(0, 0.0, 0, r * 0.88, 0.03, '#ffe866', seg=18, cell='gloss')
    for j in range(8):
        an = TAU * j / 8
        V = [(0, 0.032, 0), (r * 0.82 * math.cos(an + 0.07), 0.032, -r * 0.82 * math.sin(an + 0.07)),
             (r * 0.82 * math.cos(an + TAU / 8 - 0.07), 0.032, -r * 0.82 * math.sin(an + TAU / 8 - 0.07))]
        a.add(V, [(0, 1, 2)], '#fff27a', cell='gloss', ao=False)
    a.sphere(0, 0.03, 0, 0.04, '#fff3d0', seg=8, rings=3, sy=0.6)
    return (p.finish(ao_height=0.3, ao_min=0.8), a.finish(ao_height=0.05, ao_min=1.0), 'spin', (0, 1.18, -0.04),
            (0.0, 0.54, 0.38))


def m_ring():
    """Holey Moly donut fryer: pink basin with a glowing oil ring, donuts riding a turntable, batter hopper."""
    p = Part('donut_machine')
    p.cyl(0, 0, 0, 0.6, 0.08, '#7a4128', seg=20, cell='satin')
    p.cyl(0, 0.08, 0, 0.56, 0.6, '#ff79b4', seg=20, cell='gloss')
    p.cyl(0, 0.18, 0, 0.565, 0.08, '#fff3df', seg=20, caps=False, cell='satin')
    p.torus(0, 0.68, 0, 0.55, 0.05, CHROME, seg=20, seg2=5, cell='chrome')
    p.cyl(0, 0.62, 0, 0.5, 0.06, '#ffffff', seg=20, cell='g_amber', mat=1, ao=False)
    p.cyl(0, 0.62, 0, 0.12, 0.14, CHROME, seg=10, cell='chrome')
    # batter hopper on an arm from the back
    p.cyl(0, 0.08, -0.5, 0.05, 1.55, CHROME, seg=8, cell='chrome')
    beam(p, (0, 1.6, -0.5), (0, 1.6, -0.12), 0.04, CHROME, seg=8, cell='chrome')
    p.lathe([(0, 0), (0.04, 0), (0.06, 0.08), (0.2, 0.32), (0.22, 0.36), (0, 0.36)], 0, 1.12, -0.12, '#ff79b4',
            seg=14, cell='gloss')
    p.cyl(0, 1.48, -0.12, 0.2, 0.03, '#7a4128', seg=14)
    p.box(0, 0.28, 0.6, 0.4, 0.03, 0.34, CHROME, cell='chrome', R=rot(0, 14), pos=(0, 0.36, 0.62))
    a = Part('donut_machine_spin')
    a.cyl(0, -0.02, 0, 0.44, 0.02, '#c9ced6', seg=18, cell='metal')
    cols = ('#ff79b4', '#7a4128', '#fff3df', '#ff79b4', '#5fd3ff', '#7a4128')
    with PK.low():
        for j in range(6):
            an = TAU * j / 6
            PK.donut(a, 0.3 * math.cos(an), 0.04, -0.3 * math.sin(an), 0.2, icing=cols[j], R=rot(0, 0))
    return (p.finish(ao_height=0.3, ao_min=0.8), a.finish(ao_height=0.05, ao_min=1.0), 'spin', (0, 0.7, 0),
            (0.0, 0.42, 0.74))


# ====================================================================== lot + stock post
def lot(bid):
    hw, hd = _rect(bid)
    p = Part(f'{bid}_lot')
    PK.rr_slab(p, 0, 0, 2 * hw - 0.1, 2 * hd - 0.1, 0.45, 0.0, 0.06, '#efc79f', top='#fff1df', seg=5, bevel=0.02,
               cell='satin')
    PK.rr_slab(p, 0, 0, 2 * hw - 0.7, 2 * hd - 0.7, 0.3, 0.0, 0.066, '#ffe3c4', seg=5, cell='matte', ao=False)
    n = int((2 * hw - 1.0) / 0.5)
    for sz in (-1, 1):   # dashed outline marks
        for i in range(n):
            x = -hw + 0.6 + i * (2 * hw - 1.2) / (n - 1)
            p.box(x, 0.066, sz * (hd - 0.5), 0.26, 0.004, 0.07, '#f2a76a', cell='satin', ao=False)
    board_post(p, 0, -hd + 0.7, 1.5, 1.0, 'for_sale', y=0.45)
    for sx in (-1, 1):   # little cones at the front corners
        x, z = sx * (hw - 0.45), hd - 0.45
        p.cyl(x, 0.06, z, 0.17, 0.03, '#ff7a2a', seg=10)
        p.lathe([(0.13, 0), (0.03, 0.45), (0, 0.45)], x, 0.09, z, '#ff7a2a', seg=10, cell='gloss')
        p.lathe([(0.1, 0.14), (0.065, 0.28)], x, 0.09, z, WHITE, seg=10, caps=False, cell='gloss')
    return p.finish(ao_height=0.4, ao_min=0.82)


def stock_post(bid):
    """Sign post at the back end of the stock zone: box -> arrow toward the vitrine (local to the zone centre)."""
    st = L.R(L.BIZ[bid]['stock'])
    vx, _ = _loc(bid, 'vitrine')
    toward = -1 if L.BIZ[bid]['vitrine'][0] < st['cx'] else 1
    p = Part(f'{bid}_stock_post')
    z = -st['d'] / 2 - 0.3
    p.box(0, 0, z, 0.5, 0.1, 0.36, '#5d6270', bevel=0.03, seg=1, cell='satin')
    p.cyl(0, 0.1, z, 0.06, 1.2, '#2a5fae', seg=8, cell='gloss')
    W, H, y = 1.15, 0.86, 1.18
    p.box(0, y - 0.05, z - 0.02, W + 0.1, H + 0.1, 0.06, WHITE, bevel=0.03, seg=1, cell='satin')
    u0, v0, u1, v1 = G.TEX.uv('sg_stock')
    if toward < 0:
        u0, u1 = u1, u0
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    p.add([(-W / 2, 0, 0), (W / 2, 0, 0), (W / 2, H, 0), (-W / 2, H, 0)], [(0, 1, 2, 3)], '#ffffff',
          uv=lambda fi, ci, v: uvs[ci], pos=(0, y, z + 0.015), ao=False)
    for sx in (-1, 1):   # yellow bumpers at the zone's back corners
        p.box(sx * (st['w'] / 2 - 0.15), 0, -st['d'] / 2 - 0.05, 0.26, 0.16, 0.14, '#ffc928', bevel=0.04, seg=1,
              cell='gloss')
    return p.finish(ao_height=0.3, ao_min=0.82)
