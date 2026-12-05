"""Zone 1 "Burger Street" big businesses: stand (5 stages), truck, burgerJoint (4 stages)."""
import math

from . import town_kit as K
from .biz_kit import (CHROME, DARK, GOLD, INK, LEAF, WHITE, WOOD, WOOD_D, Biz, bench, bulb_row, capsule,
                      chalkboard, deck, flagpole, ic_burger, ic_fries, lights, pole, rbox, round_planter, steam,
                      stool, table_set, wheels)
from .town_kit import beam, frame, rot, shade

TAU = math.pi * 2


# ====================================================================== Burger Stand (red / mustard)
def stand():
    B = Biz('stand', 5, 1)
    R, R_D, Y = '#e8342a', '#b8231c', '#ffc928'
    cz = -2.2
    # ---- s1: street cart with parasol, griddle, chalkboard, crates
    p = B.p(1)
    with frame(p, 0, cz):
        p.box(0, 0.32, 0, 2.8, 0.8, 1.15, WHITE, bevel=0.06, seg=2, cell='satin')
        p.box(0, 0.32, 0.58, 2.7, 0.22, 0.03, R)
        p.box(0, 1.0, 0.58, 2.7, 0.06, 0.03, Y)
        p.sign(0.7, 0.5, 0.59, 1.1, 0.3, 'sg_stand', depth=0.012)
        p.sign(-0.75, 0.42, 0.59, 0.42, 0.42, 'badge', depth=0.012)
        p.box(0, 1.12, 0, 3.0, 0.08, 1.3, Y, bevel=0.03, seg=1, cell='satin')
        p.box(-0.6, 1.2, -0.12, 1.0, 0.05, 0.62, '#c4c9d0', cell='metal')
        for dx in (-0.95, -0.65, -0.35):
            p.cyl(dx, 1.25, -0.12, 0.13, 0.05, '#7a3e22', seg=10)
        for dx, col in ((0.85, R), (1.02, Y)):
            p.cyl(dx, 1.2, 0.32, 0.065, 0.26, col, seg=8, cell='gloss')
            p.cyl(dx, 1.46, 0.32, 0.025, 0.08, col, seg=5)
        p.box(0.35, 1.2, -0.2, 0.5, 0.14, 0.36, '#f3c27a')
        for i in range(3):
            p.sphere(0.2 + i * 0.14, 1.4, -0.2, 0.065, '#e8a040', seg=6, rings=3, sy=0.6)
        wheels(p, 0, 0, 3.05, 0.34)
        beam(p, (-1.4, 0.85, -0.38), (-2.0, 1.0, -0.38), 0.03, CHROME, cell='chrome')
        beam(p, (-1.4, 0.85, 0.38), (-2.0, 1.0, 0.38), 0.03, CHROME, cell='chrome')
        beam(p, (-2.0, 1.0, -0.42), (-2.0, 1.0, 0.42), 0.045, DARK)
    chalkboard(p, -2.9, cz + 2.4, 25)
    p.box(2.4, 0, cz - 0.6, 0.62, 0.44, 0.52, WOOD, bevel=0.02, seg=1)
    p.box(2.4, 0.44, cz - 0.6, 0.56, 0.38, 0.48, '#c98b4a', bevel=0.02, seg=1)
    p.box(2.5, 0, cz + 0.15, 0.52, 0.38, 0.44, '#c98b4a', bevel=0.02, seg=1)
    round_planter(p, 3.6, cz + 2.6, 0.45, pot=R, flowers=[Y, WHITE])
    q = B.p(1, until=1)
    K.umbrella(q, 0.9, cz - 0.25, 1.3, 1.45, R, Y, n=10, y=1.12)
    B.staff(1, 'chef', -0.4, cz - 0.95)
    # ---- s2: booth (posts, back wall with shelves, striped awning roof, BURGERS sign, burger on top)
    p = B.p(2)
    with frame(p, 0, cz):
        for sx in (-1.75, 1.75):
            p.box(sx, 0, 0.75, 0.12, 2.6, 0.12, R, cell='satin')
            p.box(sx, 0, -1.85, 0.14, 2.95, 0.14, R, cell='satin')
        p.box(0, 0, -1.95, 3.6, 2.9, 0.12, WHITE)
        K.tiled_wall(p, -1.7, 1.7, 0.0, 1.0, -1.88, 'brick', '#f06a56')
        for i in range(3):
            p.box(-1.0 + i * 1.0, 1.6, -1.8, 0.8, 0.05, 0.2, WOOD)
            for j in range(4):
                p.cyl(-1.27 + i * 1.0 + j * 0.18, 1.65, -1.8, 0.05, 0.22, (R, Y, '#ff8a2a')[(i + j) % 3], seg=6,
                      cell='gloss')
        p.sign(1.0, 1.85, -1.88, 0.75, 0.75, 'menu_chalk', depth=0.03, back=WOOD)
        K.awning(p, 0, 2.95, -0.55, 4.0, 2.9, R, WHITE, n=9, drop=0.55)
        K.sign_box(p, 0, 3.0, -1.75, 2.8, 0.7, 'sg_stand', frame_c=Y, depth=0.16, bulbs=7)
        p.cyl(0, 2.95, -2.0, 0.09, 1.0, DARK, seg=8, cell='metal')
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.2), 0, 3.95, cz - 2.0, until=3)
    p.box(-2.3, 0, cz - 1.2, 0.5, 0.9, 0.5, '#2f8f6a', bevel=0.04, seg=1, cell='satin')  # bin
    p.box(-2.3, 0.9, cz - 1.2, 0.56, 0.08, 0.56, '#256f53', bevel=0.02, seg=1)
    B.staff(2, 'cashier', 0.9, cz - 0.95)
    # ---- s3: bar counter + stools on a plank deck, planters
    p = B.p(3)
    deck(p, -3.0, cz + 0.65, 3.0, cz + 2.4, 'planks', '#d9a46a', seed=1)
    with frame(p, 0, cz):
        p.box(0, 0, 1.05, 3.6, 1.0, 0.3, R, bevel=0.03, seg=1, cell='satin')
        p.box(0, 0.1, 1.21, 3.5, 0.2, 0.02, Y)
        p.box(0, 1.0, 1.1, 3.8, 0.07, 0.55, WOOD, bevel=0.02, seg=1, cell='satin')
        for dx in (-1.35, -0.45, 0.45, 1.35):
            stool(p, dx, 1.75, R, y=0.06)
    for sx in (-1, 1):
        K.planter(p, sx * 3.5, cz + 1.6, 0.9, 0.6, R, LEAF, y=0.0, flowers=[Y, WHITE])
    # ---- s4: kitchen hut with chimney, neon OPEN pole, giant burger on a mast
    p = B.p(4)
    with frame(p, -3.7, cz - 0.6):
        p.box(0, 0, 0, 2.6, 2.7, 3.0, '#fff1dc', bevel=0.05, seg=1)
        p.box(0, 0, 1.52, 2.64, 0.5, 0.05, R)
        K.window(p, 0, 1.0, 1.52, 1.4, 1.0, 'lit', frame_c=R)
        K.awning(p, 0, 2.3, 1.95, 1.9, 0.8, R, WHITE, n=5, drop=0.3)
        p.box(0, 2.7, 0, 2.9, 0.3, 3.3, Y, bevel=0.06, seg=2, cell='satin')
        p.box(0.6, 3.0, -0.6, 0.5, 1.2, 0.5, '#c94f3a', bevel=0.03, seg=1)
        p.box(0.6, 4.2, -0.6, 0.64, 0.12, 0.64, DARK)
        steam(p, 0.6, 4.6, -0.6, 1.1, 3)
    with frame(p, 0, cz):
        p.box(0, 3.66, -1.9, 0.7, 0.2, 0.7, DARK, bevel=0.03, seg=1)
        p.cyl(0, 3.86, -1.9, 0.12, 1.0, CHROME, seg=10, cell='chrome')
    B.icon(4, 'burger_giant', lambda q: ic_burger(q, 1.75), 0, 4.85, cz - 1.9)
    pole(p, 4.4, cz + 2.0, 2.3)
    K.sign_box(p, 4.4, 2.3, cz + 2.0, 1.3, 0.5, 'neon_open', frame_c='#2a2236', depth=0.12, mat=1, yaw=-20)
    # ---- s5: string-light patio with tables and parasols
    p = B.p(5)
    deck(p, -5.3, 0.9, 5.3, 5.3, 'bigtile', '#ffe3a6', edge='#f2b84a', seed=2)
    for x, z, c in ((-3.4, 2.9, (R, WHITE)), (0.0, 3.8, (Y, R)), (3.4, 2.9, (R, WHITE))):
        table_set(p, x, z, top=WHITE, chair=c[0] if c[0] != Y else R, umb=c, chairs=2, y=0.06)
    lights(p, [(-5.2, 1.0), (-5.2, 5.2), (5.2, 5.2)], 3.1, n=6)
    for x in (-1.9, 1.9):
        K.planter(p, x, 5.0, 0.6, 0.5, Y, LEAF, y=0.06, flowers=[R, WHITE])
    return B


# ====================================================================== Food Truck (teal / orange)
def _truck_body(p, body, stripe, panel, roof):
    """Step-van facing +z (serving side), long axis x, cab at +x. Lot-local frame set by the caller."""
    rbox(p, -0.4, 0.55, 0, 4.9, 2.45, 2.3, 0.35, body, top=roof, cell='gloss')
    rbox(p, 2.55, 0.55, 0, 1.3, 1.95, 2.25, 0.4, body, top=body, cell='gloss')
    p.box(-0.4, 0.55, 0, 4.92, 0.32, 2.32, stripe, cell='gloss')
    p.box(2.55, 0.55, 0, 1.32, 0.32, 2.27, stripe, cell='gloss')
    p.box(0.1, 0.38, 0, 6.3, 0.18, 2.1, DARK)                                 # chassis
    p.box(3.24, 0.5, 0, 0.12, 0.4, 2.0, CHROME, cell='chrome')               # bumper
    p.plane_uv(2.62, 1.55, 1.14, 0.95, 0.75, 'glass')                        # cab side window
    p.box(3.21, 1.45, 0, 0.05, 0.8, 1.9, '#1b2c44')                          # windshield
    p.plane_uv(3.24, 1.47, 0, 1.8, 0.75, 'glass', yaw=90)
    for sz in (-1, 1):
        p.sphere(3.2, 0.95, sz * 0.8, 0.12, '#fff6d0', seg=8, rings=4, cell='g_warm', mat=1, ao=False)
    # serving hatch (+z side): lit interior, frame, counter shelf, prop-up flap
    p.plane_uv(-0.6, 1.25, 1.16, 2.6, 1.15, 'shop_int', mat=1)
    for sx in (-1, 1):
        p.box(-0.6 + sx * 1.35, 1.2, 1.17, 0.1, 1.25, 0.06, WHITE)
    p.box(-0.6, 2.4, 1.17, 2.8, 0.1, 0.06, WHITE)
    p.box(-0.6, 1.15, 1.32, 2.9, 0.07, 0.36, '#c4c9d0', cell='metal')
    p.box(0, 0, 0, 2.9, 0.06, 1.0, panel, pos=(-0.6, 2.42, 1.2), R=rot(0, -62), cell='gloss')
    for sx in (-1, 1):
        beam(p, (-0.6 + sx * 1.3, 2.4, 1.2), (-0.6 + sx * 1.3, 2.88, 2.1), 0.02, CHROME, cell='chrome')
    for x in (-2.0, 2.3):  # wheels: tyre + hub on both sides
        for sz in (-1, 1):
            p.cyl(0, 0, 0, 0.42, 0.3, DARK, seg=16, pos=(x, 0.44, sz * 1.0), R=rot(0, 90 * sz))
            p.cyl(0, 0, 0, 0.2, 0.32, CHROME, seg=10, pos=(x, 0.44, sz * 1.0), R=rot(0, 90 * sz), cell='chrome')
        p.box(x, 0.86, 0, 1.05, 0.1, 2.36, shade(body, 0.8), bevel=0.03, seg=1)  # wheel arch lip
    p.box(-1.3, 0.0, 1.35, 1.0, 0.25, 0.45, '#c4c9d0', bevel=0.02, seg=1, cell='metal')  # step


def truck():
    B = Biz('truck', 4, 1)
    TE, TE_D, OR, CR = '#19b3a6', '#0f7f86', '#ff7a2f', '#fff1dc'
    tz = -2.4
    # ---- s1: plain cream truck with a teal stripe and a small sign
    p = B.p(1, until=1)
    with frame(p, 0, tz):
        _truck_body(p, CR, TE, TE, '#e9e1d3')
        p.sign(-0.6, 0.72, 1.17, 1.6, 0.4, 'sg_truck_plain', depth=0.012)
    p = B.p(1)
    chalkboard(p, 3.2, tz + 2.6, -20)
    p.box(-3.6, 0, tz + 1.6, 0.5, 0.9, 0.5, TE, bevel=0.04, seg=1, cell='satin')
    p.box(-3.6, 0.9, tz + 1.6, 0.56, 0.08, 0.56, TE_D, bevel=0.02, seg=1)
    B.staff(1, 'cashier', -0.6, tz + 0.3)
    # ---- s2: painted orange truck + roof sign + roof burger
    p = B.p(2)
    with frame(p, 0, tz):
        _truck_body(p, OR, TE, TE, WHITE)
        p.sign(-0.6, 0.66, 1.17, 2.6, 0.55, 'sg_truck', depth=0.012)
        for sx in (-1, 1):
            p.box(-0.9 + sx * 1.2, 3.0, 0, 0.1, 0.55, 0.1, DARK, cell='metal')
        K.sign_box(p, -0.9, 3.35, 0.3, 3.0, 0.62, 'sg_truck', frame_c=WHITE, depth=0.14)
        p.cyl(1.0, 3.0, -0.2, 0.32, 0.18, DARK, seg=12)
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.4), 1.0, 3.18, tz - 0.2)
    # ---- s3: awning over the hatch, tables with stools, bunting
    p = B.p(3)
    K.awning(p, -0.6, 2.62, tz + 1.95, 3.6, 1.5, OR, WHITE, n=8, drop=0.35, frame_c=CHROME)
    for sx in (-1, 1):
        p.cyl(-0.6 + sx * 1.75, 0, tz + 2.65, 0.04, 2.3, CHROME, seg=6, cell='chrome')
    for x, z in ((-3.4, 2.4), (0.6, 3.4), (3.6, 2.0)):
        table_set(p, x, z, top=WHITE, chair=TE, chairs=3)
    pts = [(-5.0, -0.6), (-2.4, 0.5), (0.0, 0.6), (2.6, 0.5), (5.0, -0.6)]
    for x, z in (pts[0], pts[-1]):
        pole(p, x, z, 3.2, TE_D)
    for a, b in zip(pts, pts[1:]):
        for i in range(6):
            t = (i + 0.5) / 6
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            y = 3.0 - 0.35 * math.sin(math.pi * t)
            V = [(-0.16, 0, 0), (0.16, 0, 0), (0, -0.38, 0)]
            p.add(V, [(0, 2, 1), (1, 2, 0)], (OR, TE, '#ffd23f', WHITE)[i % 4], pos=(x, y, z),
                  R=rot(math.degrees(math.atan2(b[1] - a[1], b[0] - a[0])) * -1), cell='satin', ao=False)
        beam(p, (a[0], 3.02, a[1]), (b[0], 3.02, b[1]), 0.012, DARK, seg=3, ao=False)
    # ---- s4: string lights on a plank deck, fries cart, menu board, planters
    p = B.p(4)
    deck(p, -5.3, 0.6, 5.3, 5.3, 'planks', '#e2b07a', seed=3)
    lights(p, [(-5.2, 0.8), (-5.2, 5.2), (5.2, 5.2), (5.2, 0.8)], 3.0, post=TE_D)
    with frame(p, 4.1, 0.9, -25):
        p.box(0, 0.3, 0, 1.6, 0.75, 0.9, '#ffd23f', bevel=0.05, seg=2, cell='gloss')
        p.box(0, 0.42, 0.46, 1.5, 0.18, 0.02, '#e8342a')
        p.box(0, 1.05, 0, 1.75, 0.06, 1.0, WHITE, bevel=0.02, seg=1)
        wheels(p, 0, 0, 1.75, 0.3)
        p.cyl(0, 1.11, 0, 0.1, 0.55, CHROME, seg=8, cell='chrome')
    B.icon(4, 'fries', lambda q: ic_fries(q, 1.1), 4.1, 1.72, 0.9, yaw=-25, tag='spin')
    for x in (-1.6, 1.6):
        K.planter(p, x, 5.0, 1.0, 0.5, TE, LEAF, y=0.06, flowers=[OR, WHITE])
    B.staff(4, 'chef', -1.3, tz + 0.3)
    return B


# ====================================================================== Burger Joint (brick / cream / mustard)
def burgerJoint():
    B = Biz('burgerJoint', 4, 1)
    BR, CR, MU, CK = '#d0553a', '#fff3d6', '#ffb81e', '#2b2b33'
    ROOF = '#4a4a56'
    hz, HW, HD, HH = -3.0, 5.0, 4.4, 3.1
    # ---- s1: brick hut with a walk-up hatch, mustard awning, sign, mustard roof with vents
    p = B.p(1)
    with frame(p, 0, hz):
        K.tiled_box(p, 0, 0, 0, HW, HH, HD, 'brick', BR, T=2.0)
        p.box(0, 0, HD / 2 + 0.02, HW + 0.04, 0.45, 0.05, CK)
        for sx in (-1, 1):  # cream corner quoins
            p.box(sx * (HW / 2 - 0.12), 0.45, HD / 2 + 0.03, 0.3, HH - 0.45, 0.06, CR)
        p.plane_uv(-0.6, 1.1, HD / 2 - 0.05, 2.4, 1.15, 'shop_int', mat=1)
        p.box(-0.6, 1.0, HD / 2 + 0.15, 2.7, 0.1, 0.45, '#c4c9d0', cell='metal')
        for sx in (-1, 1):
            p.box(-0.6 + sx * 1.3, 1.0, HD / 2 + 0.03, 0.12, 1.35, 0.08, CR)
        p.box(-0.6, 2.3, HD / 2 + 0.03, 2.72, 0.12, 0.08, CR)
        K.door(p, 1.75, 0, HD / 2 + 0.04, 0.95, 2.2, MU, frame_c=CR, step=False)
        K.awning(p, -0.15, 2.72, HD / 2 + 0.7, 4.4, 1.25, MU, CR, n=9, drop=0.4)
        K.sign_box(p, 0, HH + 0.05, HD / 2 + 0.05, 3.6, 0.8, 'sg_joint', frame_c=CK, depth=0.14)
        p.box(0, HH, 0, HW + 0.2, 0.32, HD + 0.2, CR, bevel=0.05, seg=1, cell='satin')
        p.box(0, HH + 0.32, 0, HW - 0.2, 0.04, HD - 0.2, ROOF)
        for x in (-1.6, 1.6):
            p.cyl(x, HH + 0.36, -1.2, 0.28, 0.5, CHROME, seg=10, cell='metal')
            p.cyl(x, HH + 0.86, -1.2, 0.36, 0.1, CHROME, seg=10, r2=0.1, cell='metal')
    bench(p, -3.6, hz + 3.0, 0, wood=MU)
    round_planter(p, 4.0, hz + 3.0, 0.5, pot=CK)
    B.staff(1, 'cashier', -0.6, hz + HD / 2 - 0.5)
    # ---- s2: soft checker patio with mustard / red parasols + roof burger
    p = B.p(2)
    deck(p, -5.3, -0.6, 5.3, 5.3, 'checker_soft', '#ffe7d2', edge='#c8462c', seed=4)
    for x, z, umb in ((-3.5, 1.3, (MU, CR)), (0.0, 2.5, (BR, CR)), (3.5, 1.3, (MU, CR)), (-2.0, 4.2, None),
                      (2.0, 4.2, None)):
        table_set(p, x, z, top=CR, chair=BR if umb != (BR, CR) else MU, umb=umb, chairs=2, y=0.06)
    with frame(p, 0, hz):
        p.box(1.0, HH + 0.36, 0.2, 0.6, 0.25, 0.6, CK, bevel=0.03, seg=1)
        p.cyl(1.0, HH + 0.61, 0.2, 0.1, 0.6, CHROME, seg=8, cell='chrome')
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.6), 1.0, HH + 1.21, hz + 0.2, until=3)
    # ---- s3: brick side wing with a glass dining room + second floor with lit windows and a red cornice
    p = B.p(3)
    with frame(p, -3.85, hz + 0.4):
        K.tiled_box(p, 0, 0, 0, 2.7, 2.9, 3.6, 'brick', BR, T=2.0)
        p.box(0, 0, 1.82, 2.72, 0.45, 0.05, CK)
        K.window(p, 0, 0.7, 1.84, 1.9, 1.6, 'lit', frame_c=CR, mull=(3, 1))
        K.awning(p, 0, 2.6, 2.25, 2.6, 0.9, BR, CR, n=6, drop=0.3)
        p.box(0, 2.9, 0, 2.9, 0.3, 3.8, CR, bevel=0.05, seg=1, cell='satin')
        p.box(0, 3.2, 0, 2.5, 0.04, 3.4, ROOF)
        K.planter(p, 0, 0.6, 2.0, 0.5, CR, LEAF, y=3.2, flowers=[BR, MU, '#ffffff'])
    UH = 2.5
    with frame(p, 0.4, hz - 0.5, 0, HH + 0.36):
        K.tiled_box(p, 0, 0, 0, 4.0, UH, 3.0, 'brick', '#b8452f', T=2.0)
        p.box(0, 0, 0, 4.06, 0.2, 3.06, CR)
        for x in (-1.0, 1.0):
            K.window(p, x, 0.75, 1.5, 1.1, 1.1, 'lit', frame_c=CR, mull=(2, 2), lintel=CR)
        p.box(0, UH, 0, 4.3, 0.32, 3.3, CK, bevel=0.06, seg=2, cell='satin')
        p.box(0, UH + 0.1, 1.66, 4.3, 0.08, 0.02, MU)
        p.box(0, UH + 0.32, 0, 3.9, 0.04, 2.9, ROOF)
    with frame(p, 0, hz):
        K.sign_box(p, -1.9, HH + 0.4, -0.9, 1.2, 0.5, 'neon_open', frame_c=CK, depth=0.12, mat=1)
    # ---- s4: spinning neon burger on the upper roof, neon BURGERS sign, string lights
    p = B.p(4)
    top = HH + 0.36 + UH + 0.36
    with frame(p, 0.4, hz - 0.5, 0, top):
        p.cyl(0, 0, 0, 0.55, 0.3, CK, seg=14)
        p.cyl(0, 0.3, 0, 0.12, 0.9, CHROME, seg=8, cell='chrome')
        p.torus(0, 2.15, 0, 1.75, 0.08, '#ffffff', seg=28, seg2=4, R=rot(0, 90), cell='g_orange', mat=1, ao=False)
        for a in (0, 180):
            beam(p, (0, 1.2, 0), (1.7 * math.cos(math.radians(a)), 2.15, 0), 0.03, CHROME, cell='chrome')
    B.icon(4, 'burger_giant', lambda q: ic_burger(q, 2.2), 0.4, top + 1.2, hz - 0.5)
    K.sign_box(p, 0.4, HH + 0.36 + 0.5, hz + 1.03, 2.6, 0.75, 'neon_joint', frame_c=CK, depth=0.12, mat=1)
    lights(p, [(-5.2, -0.4), (-5.2, 5.2), (5.2, 5.2), (5.2, -0.4)], 3.2, post=CK)
    return B


BUILDERS = [stand, truck, burgerJoint]
