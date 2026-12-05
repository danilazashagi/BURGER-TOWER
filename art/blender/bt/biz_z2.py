"""Zone 2 "Diner Boulevard" big businesses: fastFood, cafe, driveThru (4 stages each)."""
import math

from . import town_kit as K
from .biz_kit import (CHROME, DARK, bulb_row, LEAF, WHITE, WOOD, Biz, bench, chalkboard, deck, flagpole, ic_burger, ic_cup,
                      ic_fries, lights, pole, railing, rbox, round_planter, scallops, steam, stool, table_set)
from .town_kit import beam, frame, rot, shade

TAU = math.pi * 2


# ====================================================================== Fast Food (streamline diner: cherry / teal / chrome)
def mascot(p, x, z, s=1.0, yaw=0.0):
    """Burger mascot statue on a plinth: burger body with eyes and a grin, arms up, white gloves, red shoes."""
    with frame(p, x, z, yaw):
        p.cyl(0, 0, 0, 0.75 * s, 0.45 * s, '#19b3a6', seg=16, cell='gloss')
        p.cyl(0, 0.45 * s, 0, 0.8 * s, 0.08 * s, WHITE, seg=16, cell='satin')
        for sx in (-1, 1):
            p.cyl(sx * 0.22 * s, 0.53 * s, 0, 0.07 * s, 0.45 * s, DARK, seg=6)
            p.box(sx * 0.22 * s, 0.53 * s, 0.08 * s, 0.24 * s, 0.14 * s, 0.4 * s, '#e23b4a', bevel=0.05 * s, seg=1,
                  cell='gloss')
        by = 0.95 * s
        from .empire_geo import burger
        burger(p, 0, by, 0, 1.5 * s, seg=16)
        for sx in (-1, 1):
            p.sphere(sx * 0.2 * s, by + 1.02 * s, 0.6 * s, 0.13 * s, WHITE, seg=8, rings=5, cell='gloss', ao=False)
            p.sphere(sx * 0.2 * s, by + 1.03 * s, 0.71 * s, 0.06 * s, '#1c1c22', seg=6, rings=3, ao=False)
            beam(p, (sx * 0.7 * s, by + 0.5 * s, 0), (sx * 1.05 * s, by + 1.15 * s, 0.1 * s), 0.06 * s, DARK, seg=6)
            p.sphere(sx * 1.08 * s, by + 1.22 * s, 0.1 * s, 0.15 * s, WHITE, seg=8, rings=5, cell='satin')
        p.box(0, by + 0.86 * s, 0.73 * s, 0.34 * s, 0.07 * s, 0.04 * s, '#8a2a1c', R=rot(0, 30),
              pos=(0, by + 0.86 * s, 0.7 * s), ao=False)


def fastFood():
    B = Biz('fastFood', 4, 2)
    CH, CH_D, TE, TE_D, CR = '#e23b4a', '#b02334', '#19b3a6', '#0f7f86', '#fff8ee'
    dx, dz, W, D, H = -1.0, -2.6, 6.8, 4.4, 3.3
    # ---- s1: streamline diner box: cherry base, white body, chrome ribs, ribbon windows, teal roof
    p = B.p(1)
    rbox(p, dx, 0, dz, W, 1.0, D, 0.9, CH, cell='gloss')
    rbox(p, dx, 1.0, dz, W - 0.04, H - 1.0, D - 0.04, 0.88, CR, cell='satin')
    for y in (1.02, 2.55):
        rbox(p, dx, y, dz, W + 0.05, 0.07, D + 0.05, 0.92, CHROME, cell='chrome')
    with frame(p, dx, dz + D / 2):
        for x in (-2.15, 2.15):
            K.window(p, x, 1.18, 0.02, 1.7, 1.25, 'lit', frame_c=CHROME, mull=(3, 1), sill=False)
        K.door(p, 0, 0, 0.04, 1.3, 2.3, TE, frame_c=CHROME, double=True)
        p.box(0, 2.42, 0.6, 2.2, 0.08, 1.2, CH, bevel=0.02, seg=1, cell='gloss')
        for sx in (-1, 1):
            beam(p, (sx * 1.0, 2.42, 1.15), (sx * 1.0, 2.9, 0.0), 0.025, CHROME, cell='chrome')
    rbox(p, dx, H, dz, W + 0.3, 0.45, D + 0.3, 1.05, TE, top=TE_D, cell='gloss')
    rbox(p, dx, H + 0.45, dz, W - 0.2, 0.04, D - 0.2, 0.8, '#bfeee6')
    K.sign_box(p, dx, H + 0.5, dz + D / 2 - 0.05, 3.4, 0.75, 'sg_fastfood', frame_c=CH, depth=0.14)
    p.box(dx + 2.2, H + 0.49, dz - 1.0, 1.3, 0.7, 1.0, '#c9d0d8', bevel=0.04, seg=1, cell='metal')
    p.box(4.0, 0, -3.8, 0.5, 0.95, 0.5, TE, bevel=0.04, seg=1, cell='gloss')
    B.staff(1, 'diner', dx + 1.2, dz + D / 2 + 0.6)
    # ---- s2: pole sign with neon DINER + spinning burger, patio tables, planters
    p = B.p(2)
    deck(p, -5.3, 0.4, 5.3, 5.3, 'checker_soft', '#e8faf6', edge=TE_D, seed=5)
    for x, z, c in ((-3.6, 2.0, CH), (-0.6, 2.6, TE), (2.4, 2.0, CH), (-2.2, 4.3, TE), (1.0, 4.4, CH)):
        table_set(p, x, z, top=WHITE, chair=c, chairs=2, y=0.06)
    with frame(p, 4.4, 3.6):
        p.cyl(0, 0, 0, 0.35, 0.2, DARK, seg=12)
        p.cyl(0, 0.2, 0, 0.13, 5.0, CHROME, seg=10, cell='chrome')
        K.sign_box(p, 0, 3.1, 0.2, 2.0, 0.75, 'neon_diner', frame_c=CH, depth=0.16, mat=1, bulbs=6)
        p.cyl(0, 5.2, 0, 0.45, 0.12, CH, seg=14, cell='gloss')
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.3), 4.4, 5.32, 3.6)
    for x in (-5.0, 5.0):
        K.planter(p, x, 0.9, 0.6, 0.9, TE, LEAF, y=0.06, flowers=[CH, WHITE])
    # ---- s3: glass dining annex on the right (booths behind big windows), teal roof
    p = B.p(3)
    ax, az, AW, AD = 3.85, -2.3, 2.8, 4.6
    rbox(p, ax, 0, az, AW, 0.7, AD, 0.5, CH, cell='gloss')
    rbox(p, ax, 0.7, az, AW - 0.1, 2.2, AD - 0.1, 0.45, '#cfeff6', cell='glass_c')
    with frame(p, ax, az + AD / 2 - 0.02):
        p.plane_uv(0, 0.75, 0.0, AW - 0.5, 2.0, 'win_lit', mat=1)
        for x in (-0.65, 0.65):
            p.box(x, 0.7, 0.03, 0.08, 2.2, 0.06, CHROME, cell='chrome')
    with frame(p, ax + AW / 2 - 0.02, az, 90):
        p.plane_uv(0, 0.75, 0.0, AD - 0.6, 2.0, 'win_lit', mat=1)
    rbox(p, ax, 2.9, az, AW + 0.3, 0.35, AD + 0.3, 0.6, TE, top=TE_D, cell='gloss')
    p.box(ax, 3.25, az, 0.12, 0.6, AD - 0.6, CH)
    # ---- s4: giant roof burger, cyan neon roof outline, burger mascot
    p = B.p(4)
    with frame(p, dx, dz):
        p.cyl(-1.2, H + 0.49, 0, 0.7, 0.35, CH, seg=16, cell='gloss')
        p.cyl(-1.2, H + 0.84, 0, 0.14, 0.7, CHROME, seg=10, cell='chrome')
        for sz in (-1, 1):
            p.box(0, H + 0.47, sz * (D / 2 + 0.17), W - 1.4, 0.07, 0.05, WHITE, cell='g_cyan', mat=1, ao=False)
    B.icon(4, 'burger_giant', lambda q: ic_burger(q, 2.3), dx - 1.2, H + 1.54, dz)
    mascot(p, -4.4, 3.9, 0.85, 20)
    lights(p, [(-5.2, 0.5), (-5.2, 5.2), (5.2, 5.2)], 3.1, post=TE_D, bulb='g_pink')
    return B


# ====================================================================== Sunny Café (lemon / mint / coffee)
def _cottage(p, x, z, w, d, floors, YL, MI, CO):
    """Café building facing +z; floors 1 or 2; mint gable roof; returns the eave height."""
    h1 = 3.0
    H = h1 + (2.5 if floors > 1 else 0.0)
    p.box(x, 0, z, w, H, d, '#fffaf0', bevel=0.05, seg=1)
    p.box(x, 0, z, w + 0.06, 0.45, d + 0.06, CO, bevel=0.02, seg=1)
    fz = z + d / 2
    for sx in (-1, 1):
        p.box(x + sx * (w / 2 - 0.1), 0.45, fz + 0.03, 0.22, H - 0.45, 0.06, YL)
    K.window(p, x - 1.1, 0.7, fz + 0.06, 1.9, 1.55, 'shop', frame_c=YL, mull=(3, 1))
    K.door(p, x + 1.25, 0, fz + 0.05, 1.0, 2.2, MI, frame_c=YL)
    if floors > 1:
        p.box(x, h1, fz + 0.04, w + 0.04, 0.16, 0.08, YL)
        for wx in (-1.3, 0.0, 1.3):
            K.window(p, x + wx, h1 + 0.55, fz + 0.06, 0.85, 1.2, 'home', frame_c=WHITE, mull=(2, 2),
                     shutters=MI if wx != 0.0 else None)
    K.gable_roof(p, x, z, w, d, H, 1.5, 0.35, MI, '#fffaf0')
    return H


def cafe():
    B = Biz('cafe', 4, 2)
    YL, MI, MI_D, CO, SK = '#ffd84a', '#7fd8c4', '#3fb8a6', '#7a3b1c', '#8fd3ff'
    cx, cz, W, D = -0.4, -3.1, 5.6, 3.8
    # ---- s1: cottage café with shop window, awning, sign, two bistro tables
    for k, until, floors in ((1, 3, 1), (4, None, 2)):
        p = B.p(k, until)
        H = _cottage(p, cx, cz, W, D, floors, YL, MI, CO)
        K.sign_box(p, cx - 0.2, H + 0.12, cz + D / 2 + 0.1, 3.2, 0.8, 'sg_cafe', frame_c=WHITE, depth=0.12)
        p.box(cx + 1.6, H + 0.6, cz - 0.6, 0.55, 1.4, 0.55, '#e9e1d3', bevel=0.03, seg=1)  # chimney
    p = B.p(1)
    K.awning(p, cx - 0.4, 2.7, cz + D / 2 + 0.65, 4.0, 1.2, YL, WHITE, n=9, drop=0.4)
    for x in (-2.6, 1.0):
        table_set(p, x, 0.9, top=WHITE, chair=MI_D, chairs=2)
    chalkboard(p, 2.9, 0.8, -20)
    B.staff(1, 'barista', cx + 1.25, cz + D / 2 + 0.7)
    # ---- s2: window flower boxes, planters, cup sign on the roof ridge
    p = B.p(2)
    with frame(p, cx, cz + D / 2):
        K.planter(p, -1.1, 0.35, 1.9, 0.35, MI, LEAF, y=0.32, h=0.32, flowers=['#ff5a8a', YL, WHITE])
    for x, c in ((-4.8, '#ff5a8a'), (4.0, YL)):
        round_planter(p, x, -1.0, 0.5, pot=MI, flowers=[c, WHITE])
    p.box(cx - 1.3, 4.3, cz, 0.5, 0.25, 0.5, CO, bevel=0.03, seg=1)
    B.icon(2, 'cup', lambda q: ic_cup(q, 1.0, sleeve=MI_D, n_steam=2), cx - 1.3, 4.55, cz, until=3)
    # ---- s3: wooden terrace with railing and parasols
    p = B.p(3)
    deck(p, -5.3, -0.9, 5.3, 5.3, 'planks', '#e6b882', seed=6)
    railing(p, [(-5.2, -0.8), (-5.2, 5.2), (-1.0, 5.2)], 0.9, WHITE)
    railing(p, [(1.0, 5.2), (5.2, 5.2), (5.2, -0.8)], 0.9, WHITE)
    for x, z, umb in ((-3.3, 1.4, (YL, WHITE)), (0.2, 2.0, (MI, WHITE)), (3.4, 1.4, (YL, WHITE)),
                      (-2.0, 3.9, (MI, WHITE)), (2.2, 3.9, (YL, WHITE))):
        table_set(p, x, z, top=WHITE, chair=MI_D if umb[0] == YL else YL, umb=umb, chairs=2, y=0.06)
    # ---- s4: upper floor (cottage swap) + giant coffee cup with steam on the roof
    p = B.p(4)
    p.box(cx + 1.4, 7.0, cz + 0.4, 1.4, 0.3, 1.4, CO, bevel=0.04, seg=1)
    B.icon(4, 'cup_giant', lambda q: ic_cup(q, 2.0, sleeve=MI_D, n_steam=3), cx + 1.4, 7.3, cz + 0.4, tag='spin')
    lights(p, [(-5.2, -0.8), (5.2, -0.8)], 3.2, post=CO, sag=0.6, n=12)
    return B


# ====================================================================== Drive-Thru (yellow / red, lanes)
def _lane(p, pts, w, color='#9aa0ab'):
    """Asphalt lane strip along a polyline (x, z) with dashed centre marks."""
    from .biz_kit import _rr  # noqa: F401
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        x0, x1 = min(a[0], b[0]) - w / 2, max(a[0], b[0]) + w / 2
        z0, z1 = min(a[1], b[1]) - w / 2, max(a[1], b[1]) + w / 2
        if i > 0:  # the previous segment owns the shared corner: no coplanar overlap
            if abs(b[0] - a[0]) > abs(b[1] - a[1]):
                if b[0] > a[0]:
                    x0 += w
                else:
                    x1 -= w
            elif b[1] > a[1]:
                z0 += w
            else:
                z1 -= w
        p.box((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, 0.035, z1 - z0, shade(color, 0.85))
        K.tiled(p, x0 + 0.02, z0 + 0.02, x1 - 0.02, z1 - 0.02, 0.037, 'asphalt', color, var=0.03)
        L = math.dist(a, b)
        n = int(L / 1.2)
        for i in range(n):
            t = (i + 0.5) / n
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            along_x = abs(b[0] - a[0]) > abs(b[1] - a[1])
            p.quad(x, 0.04, z, 0.55 if along_x else 0.12, 0.12 if along_x else 0.55, '#fff6d8', cell='satin',
                   ao=False)


def _arrow(p, x, z, yaw, color='#fff6d8', s=1.0):
    V = [(-0.18, 0, 0.5), (0.18, 0, 0.5), (0.18, 0, -0.05), (0.45, 0, -0.05), (0, 0, -0.6), (-0.45, 0, -0.05),
         (-0.18, 0, -0.05)]
    V = [(a * s, 0.045, b * s) for a, _, b in V]
    fs = p.add(V, [(0, 1, 2, 3, 4, 5, 6)], color, pos=(x, 0, z), R=rot(yaw), ao=False, cell='satin')
    for f in fs:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()


def _flag_l(p, x, z, h, region):
    """Flagpole whose flag flies toward -x (keeps the lot edge clear)."""
    p.cyl(x, 0, z, 0.05, h, '#e9edf2', seg=6, cell='chrome')
    p.sphere(x, h, z, 0.08, '#ffcc33', seg=6, rings=3, cell='metal')
    p.sign(x - 0.55, h - 0.85, z, 1.05, 0.7, region, depth=0.02, both=True)


def driveThru():
    B = Biz('driveThru', 4, 2)
    YE, RD, RD_D, CR = '#ffcf2e', '#e8342a', '#b8231c', '#fff8ee'
    bx, bz = 0.6, -0.9
    # ---- s1: lane U around a booth; booth with pick-up window on its left side, striped walls, lit roof
    p = B.p(1)
    _lane(p, [(-3.9, 4.15), (-3.9, -4.3), (3.9, -4.3), (3.9, 4.15)], 2.3)
    for x in (-3.9, 3.9):
        _arrow(p, x, 3.0, 0 if x < 0 else 180)
    _arrow(p, 0.0, -4.3, -90)
    with frame(p, bx, bz):
        rbox(p, 0, 0, 0, 3.0, 2.8, 3.2, 0.4, CR, cell='satin')
        rbox(p, 0, 0, 0, 3.04, 0.6, 3.24, 0.42, RD, cell='gloss')
        for i in range(6):  # red pinstripes on the front
            x = -1.25 + i * 0.5
            if abs(x) > 0.9:
                p.box(x, 0.6, 1.61, 0.22, 1.9, 0.03, RD)
        with frame(p, -1.52, 0.2, -90):
            p.plane_uv(0, 1.0, 0.0, 1.3, 1.1, 'shop_int', mat=1)
            p.box(0, 0.95, 0.12, 1.5, 0.08, 0.3, CHROME, cell='metal')
            K.awning(p, 0, 2.45, 0.55, 1.8, 0.8, RD, YE, n=4, drop=0.3)
        K.window(p, 0, 1.0, 1.62, 1.3, 1.1, 'lit', frame_c=RD)
        # chunky overhanging roof: red rim + yellow top, bulb row on the front edge, scalloped fringe
        rbox(p, 0, 2.8, 0, 3.9, 0.45, 4.1, 0.55, RD, top=RD_D, cell='gloss')
        rbox(p, 0, 3.25, 0, 3.5, 0.12, 3.7, 0.45, YE, cell='gloss')
        bulb_row(p, -1.7, 1.7, 3.02, 2.07, 8)
        scallops(p, -1.85, 1.85, 2.78, 2.04, 8, [YE, WHITE], r=0.2)
        K.sign_box(p, 0, 2.15, 1.66, 2.6, 0.55, 'sg_dt', frame_c=YE, depth=0.08)
    for x in (-2.55, 2.55):  # yellow curbs along the island
        p.box(x, 0, 0.0, 0.2, 0.16, 6.1, YE, bevel=0.03, seg=1, cell='satin')
    p.box(0, 0, -3.05, 4.9, 0.16, 0.2, YE, bevel=0.03, seg=1, cell='satin')
    B.staff(1, 'cashier', bx - 0.9, bz + 0.2, -90)
    # ---- s2: illuminated combo menu board + speaker, fries on the booth roof
    p = B.p(2)
    with frame(p, -1.9, 2.2, -90):
        for sx in (-0.9, 0.9):
            p.box(sx, 0, 0, 0.14, 1.2, 0.14, DARK, cell='metal')
        p.box(0, 1.1, -0.05, 2.1, 1.45, 0.22, RD, bevel=0.04, seg=1, cell='gloss')
        p.sign(0, 1.2, 0.07, 1.85, 1.2, 'dt_menu', depth=0.02, back=RD, mat=1)
        p.box(0, 2.55, -0.05, 2.1, 0.15, 0.3, YE, bevel=0.03, seg=1)
    with frame(p, -1.9, 0.4):
        p.box(0, 0, 0, 0.3, 1.0, 0.3, DARK, cell='metal')
        p.box(0, 1.0, 0, 0.45, 0.6, 0.35, RD, bevel=0.05, seg=1, cell='gloss')
    p.box(bx, 3.37, bz, 0.9, 0.3, 0.9, RD_D, bevel=0.04, seg=1)
    B.icon(2, 'fries', lambda q: ic_fries(q, 1.3), bx, 3.67, bz, until=3)
    # ---- s3: kitchen block with a second pick-up window on the right lane + DRIVE THRU roof sign
    p = B.p(3)
    with frame(p, 1.0, 2.6):
        rbox(p, 0, 0, 0, 2.8, 2.9, 1.7, 0.3, CR, cell='satin')
        rbox(p, 0, 0, 0, 2.84, 0.6, 1.74, 0.32, RD, cell='gloss')
        K.window(p, 0, 0.9, 0.87, 1.6, 1.3, 'shop', frame_c=RD)
        rbox(p, 0, 2.9, 0, 3.1, 0.35, 2.0, 0.4, YE, top='#f0b81e', cell='gloss')
        for sx in (-0.7, 0.7):
            beam(p, (sx, 3.25, -0.2), (sx, 3.9, 0.0), 0.05, DARK, cell='metal')
        K.sign_box(p, 0, 3.6, 0.2, 2.6, 0.85, 'sg_dt', frame_c=WHITE, depth=0.14)
    with frame(p, bx + 1.52, bz + 0.2, 90):
        p.plane_uv(0, 1.0, 0.0, 1.3, 1.1, 'shop_int', mat=1)
        p.box(0, 0.95, 0.12, 1.5, 0.08, 0.3, CHROME, cell='metal')
        K.awning(p, 0, 2.45, 0.55, 1.8, 0.8, YE, RD, n=4, drop=0.3)
    B.staff(3, 'chef', bx + 0.9, bz + 0.2, 90)
    # ---- s4: striped canopy over the left lane, giant fries tower, arrow sign, flags
    p = B.p(4)
    with frame(p, -3.8, 0.2):
        for sz in (-1.7, 1.7):
            p.cyl(-1.2, 0, sz, 0.24, 0.2, RD_D, seg=10)
            p.cyl(-1.2, 0.2, sz, 0.12, 3.4, CHROME, seg=8, cell='chrome')
            beam(p, (-1.2, 2.6, sz), (-0.3, 3.55, sz), 0.07, CHROME, seg=6, cell='chrome')
        rbox(p, 0, 3.55, 0, 2.9, 0.22, 4.4, 0.35, RD, cell='gloss')
        p.box(0, 3.52, 0, 2.6, 0.04, 4.1, '#ffffff', cell='g_warm', mat=1, ao=False)
        for i in range(7):  # red/white candy stripes across the top
            p.box(0, 3.77, -1.95 + i * 0.65, 2.7, 0.06, 0.32, (WHITE, YE)[i % 2], cell='gloss')
        for sx in (-1, 1):
            for i in range(7):
                p.cyl(0, 0, 0, 0.2, 0.04, (RD, YE)[i % 2], seg=10, pos=(sx * 1.47, 3.5, -1.95 + i * 0.65),
                      R=rot(90, 90), cell='satin')
        for zz in range(8):
            p.sphere(1.47, 3.42, -1.75 + zz * 0.5, 0.07, WHITE, seg=6, rings=3, cell='g_bulb', mat=1, ao=False)
            p.sphere(-1.47, 3.42, -1.75 + zz * 0.5, 0.07, WHITE, seg=6, rings=3, cell='g_bulb', mat=1, ao=False)
        K.sign_box(p, 0, 3.85, 2.2, 2.2, 0.55, 'sg_dt', frame_c=YE, depth=0.1)
    with frame(p, bx, bz):
        p.box(0, 3.37, 0, 1.2, 1.3, 1.2, YE, bevel=0.06, seg=1, cell='gloss')
        p.box(0, 3.72, 0.61, 0.9, 0.5, 0.02, RD)
    B.icon(4, 'fries_giant', lambda q: ic_fries(q, 2.6), bx, 4.67, bz)
    pole(p, -5.15, 4.6, 3.0)
    p.sign(-4.7, 2.2, 4.6, 1.0, 1.0, 'sg_arrow', depth=0.1, back=RD)
    _flag_l(p, 5.2, 1.0, 4.0, 'flag_red')
    _flag_l(p, 5.2, -2.0, 4.0, 'flag_teal')
    return B


BUILDERS = [fastFood, cafe, driveThru]
