"""Zone 5 "Skyline" (franchise, skyLounge) and zone 6 "Grand Pier" (burgerPier, goldTower) landmark businesses."""
import math

from . import town_kit as K
from .biz_kit import (BRASS, CHROME, DARK, GOLD, LEAF, LEAF_L, WHITE, WOOD, WOOD_D, Biz, bench, burst, capsule,
                      deck, flagpole, globe, ic_burger, ic_crown, ic_drink, lights, pole, railing, rbox,
                      round_planter, steam, table_set, tree)
from .town_kit import beam, frame, rot, shade

TAU = math.pi * 2


def curtain_box(p, x, z, w, d, y0, h, frame_c='#f4f6fa', floor_h=3.0, faces=(0, 90, -90)):
    """Glass curtain-wall block: curtain texture on the given faces, slab bands every floor, corner fins."""
    p.box(x, y0, z, w - 0.1, h, d - 0.1, '#2a4a7a')
    for yaw in faces:
        ww = w if yaw in (0, 180) else d
        off = d / 2 if yaw in (0, 180) else w / 2
        with frame(p, x, z, yaw, y0):
            K.tiled_wall(p, -ww / 2 + 0.2, ww / 2 - 0.2, 0.0, h, off, 'curtain', '#ffffff', var=0.0, ao=False,
                         T=3.0)
    n = int(h / floor_h)
    for k in range(1, n + 1):
        p.box(x, y0 + k * floor_h - 0.12, z, w + 0.1, 0.24, d + 0.1, frame_c, cell='gloss')
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box(x + sx * (w / 2 - 0.1), y0, z + sz * (d / 2 - 0.1), 0.34, h, 0.34, frame_c, cell='gloss')


def blimp(p, s=1.0, body='#ffffff', band='#e8342a'):
    """Small brand airship (origin = centre)."""
    prof = [(0, -2.2), (0.55, -1.9), (0.85, -1.2), (0.95, 0.0), (0.85, 1.2), (0.5, 1.9), (0, 2.2)]
    p.lathe([(r * s, y * s) for r, y in prof], 0, 0, 0, [body, body, band, band, body, body], seg=16,
            R=rot(0, 0, 90), pos=(0, 0, 0), cell='gloss')
    for a in (0, 90, 180, 270):
        p.box(0, 0, 0, 0.7 * s, 0.05 * s, 0.6 * s, band, pos=(-1.75 * s, 0, 0), R=rot(0, a, 0),
              cell='gloss')
    p.box(0, -0.95 * s, 0, 1.0 * s, 0.32 * s, 0.45 * s, '#f4f6fa', bevel=0.06 * s, seg=1, cell='gloss')
    for sz in (-1, 1):
        with frame(p, 0, sz * 0.9 * s, 0 if sz > 0 else 180):
            p.plane_uv(0.1 * s, -0.32 * s, 0.02, 1.3 * s, 0.62 * s, 'sg_hq', mat=1)


# ====================================================================== International Franchise (glass / white / brand red)
def franchise():
    B = Biz('franchise', 4, 5)
    NV, RD, WH, CY = '#18233d', '#e8342a', '#f4f6fa', '#52f2ff'
    tx, tz, TW, TD = 0.4, -2.45, 6.4, 5.2
    # ---- s1 (until 3): glass tower 10 m on a navy podium, entrance canopy, HQ sign
    for k, until, H in ((1, 3, 10.5), (4, None, 15.5)):
        p = B.p(k, until)
        p.box(tx, 0, tz, TW + 0.4, 1.4, TD + 0.4, NV, bevel=0.06, seg=1, cell='gloss')
        curtain_box(p, tx, tz, TW, TD, 1.4, H - 2.4)
        p.box(tx, H - 1.0, tz, TW + 0.4, 1.0, TD + 0.4, NV, bevel=0.06, seg=1, cell='gloss')
        p.box(tx, H - 0.55, tz + TD / 2 + 0.22, TW + 0.3, 0.12, 0.04, WH, cell='g_cyan', mat=1, ao=False)
        with frame(p, tx, tz + TD / 2):
            K.door(p, 0, 0, 0.25, 2.2, 1.3, '#2a4a7a', frame_c=WH, double=True, step=False)
            K.sign_box(p, 0, H - 3.4, 0.12, 5.2, 1.15, 'sg_hq', frame_c=NV, depth=0.18, mat=1)
        p.box(tx, H, tz, TW - 0.4, 0.06, TD - 0.4, '#c9d0d8')
    p = B.p(1)
    with frame(p, tx, tz + TD / 2):
        p.box(0, 2.9, 1.2, 4.6, 0.25, 2.4, WH, bevel=0.05, seg=1, cell='gloss')
        p.box(0, 2.85, 2.38, 4.6, 0.06, 0.04, WH, cell='g_cyan', mat=1, ao=False)
        for sx in (-1, 1):
            p.cyl(sx * 2.1, 0, 2.2, 0.08, 2.9, CHROME, seg=8, cell='chrome')
        p.box(0, 0, 2.6, 1.6, 0.04, 2.6, RD, cell='satin')
    for x in (-4.6, 4.9):
        round_planter(p, x, 0.6, 0.5, pot=WH, leaf='#3f9a3a')
    B.staff(1, 'doorman', tx + 1.6, tz + TD / 2 + 0.9)
    # ---- s2: globe on the roof (spinning), flag row along the front
    p = B.p(2, until=3)
    p.cyl(tx, 10.5, tz, 0.9, 0.5, WH, seg=16, cell='gloss')
    p.cyl(tx, 11.0, tz, 0.15, 0.6, CHROME, seg=8, cell='chrome')
    B.icon(2, 'globe', lambda q: (globe(q, 0, 0, 0, 1.6), q.torus(0, 0, 0, 1.95, 0.07, GOLD, seg=28, seg2=4,
                                                                    R=rot(0, 72), cell='metal')),
           tx, 13.2, tz, until=3)
    p = B.p(2)
    for i, x in enumerate((-4.7, -2.7, 2.5, 4.3)):
        flagpole(p, x, 4.6, 3.6, ('flag_red', 'flag_teal', 'flag_navy', 'flag_red')[i])
    # ---- s3: airship (bob) + glass kiosk with a brand roof
    B.icon(3, 'blimp', lambda q: blimp(q, 1.15), -2.4, 13.6, -4.0, yaw=-15, tag='bob')
    p = B.p(3)
    with frame(p, -3.9, 2.4, 15):
        rbox(p, 0, 0, 0, 2.3, 2.5, 1.6, 0.4, '#dff4ff', cell='glass_c')
        p.plane_uv(0, 0.4, 0.81, 1.8, 1.6, 'shop_int', mat=1)
        rbox(p, 0, 2.5, 0, 2.6, 0.25, 1.9, 0.5, RD, cell='gloss')
        p.box(0, 2.75, 0, 1.6, 0.5, 0.1, WH)
        p.sign(0, 2.77, 0.06, 1.4, 0.44, 'sg_hq', depth=0.02, mat=1)
    # ---- s4: 15.5 m tower (swap) with crown, spire light, fireworks, globe on a plinth in front
    p = B.p(4)
    with frame(p, tx, tz, 0, 15.5):
        p.box(0, 0, 0, TW - 1.2, 1.0, TD - 1.2, WH, bevel=0.08, seg=1, cell='gloss')
        p.box(0, 0.45, (TD - 1.2) / 2 + 0.02, TW - 1.2, 0.14, 0.03, WH, cell='g_pink', mat=1, ao=False)
        p.cyl(0, 1.0, 0, 0.5, 0.25, GOLD, seg=14, cell='metal')
    B.icon(4, 'crown', lambda q: ic_crown(q, 1.3), tx, 16.75, tz)
    for (fx, fy, fz, col, sd) in ((-3.6, 17.0, -3.0, 'g_pink', 0.0), (3.9, 17.8, -3.8, 'g_gold', 0.4),
                                  (-1.0, 18.6, -4.0, 'g_cyan', 0.8)):
        burst(p, fx, fy, fz, col, r=1.2, n=12, seed=sd)
    with frame(p, 4.1, 2.6):
        p.cyl(0, 0, 0, 0.9, 0.5, WH, seg=16, cell='gloss')
        p.cyl(0, 0.5, 0, 0.12, 0.5, CHROME, seg=8, cell='chrome')
        globe(p, 0, 2.0, 0, 1.0)
        p.torus(0, 2.0, 0, 1.25, 0.05, GOLD, seg=24, seg2=4, R=rot(0, 70), cell='metal')
    return B


# ====================================================================== Sky Lounge (white / cyan / lilac neon)
def lounger(p, x, z, yaw, c='#ffffff', y=0.0):
    with frame(p, x, z, yaw, y):
        p.box(0, 0.2, 0, 0.7, 0.14, 1.6, c, bevel=0.05, seg=1, cell='satin')
        p.box(0, 0.3, -0.62, 0.7, 0.55, 0.14, c, R=rot(0, -35), pos=(0, 0.3, -0.62), bevel=0.04, seg=1,
              cell='satin')
        for sz in (-0.6, 0.6):
            p.box(0, 0, sz, 0.6, 0.2, 0.08, '#c9d0d8', cell='metal')


def skyLounge():
    B = Biz('skyLounge', 4, 5)
    WH, CY, LI, MG, NV = '#fbfbff', '#52f2ff', '#b48cff', '#ff4fd2', '#22264a'
    sx, sz, W, D, H = 0.0, -2.45, 7.6, 5.2, 3.4
    # ---- s1: glass pavilion on a white plinth, thick roof slab with cyan glow edge, reflecting pool, loungers
    p = B.p(1)
    rbox(p, sx, 0, sz, W + 0.6, 0.35, D + 0.6, 1.2, WH, cell='gloss')
    rbox(p, sx, 0.35, sz, W - 0.4, H - 0.35, D - 0.4, 1.0, '#cfefff', cell='glass_c')
    with frame(p, sx, sz + (D - 0.4) / 2 - 0.02, 0, 0.35):
        p.plane_uv(0, 0.1, 0.0, W - 2.6, H - 0.7, 'win_lit', mat=1)
        for x in (-2.4, -0.8, 0.8, 2.4):
            p.box(x, 0, 0.03, 0.08, H - 0.35, 0.06, WH, cell='gloss')
    rbox(p, sx, H, sz, W + 0.4, 0.5, D + 0.4, 1.3, WH, cell='gloss')
    rbox(p, sx, H + 0.18, sz, W + 0.44, 0.12, D + 0.44, 1.32, '#ffffff', cell='g_cyan', mat=1, ao=False)
    rbox(p, sx, H + 0.5, sz, W - 0.2, 0.03, D - 0.2, 1.0, '#e7ebf5')
    K.sign_box(p, sx, H + 0.55, sz + D / 2 - 0.2, 3.8, 0.85, 'sg_lounge', frame_c=NV, depth=0.14, mat=1)
    deck(p, -5.3, 0.6, 5.3, 5.3, 'bigtile', '#f2f4fb', edge='#c9d0e8', h=0.12, seed=13)
    p.box(0, 0.12, 3.0, 6.0, 0.02, 1.8, '#3fc9df', cell='gloss')
    K.tiled(p, -2.95, 2.15, 2.95, 3.85, 0.145, 'water', '#ffffff', var=0.0)
    for x in (-4.3, 4.3):
        lounger(p, x, 3.2, 0, WH, y=0.12)
    B.staff(1, 'waiter', sx - 1.8, sz + D / 2 + 0.6)
    # ---- s2: roof terrace: glass railing, loungers, parasols, drink icon
    p = B.p(2)
    with frame(p, sx, sz, 0, H + 0.53):
        for (a, b) in (((-W / 2 + 0.3, -D / 2 + 0.3), (W / 2 - 0.3, -D / 2 + 0.3)),
                       ((-W / 2 + 0.3, -D / 2 + 0.3), (-W / 2 + 0.3, D / 2 - 0.3)),
                       ((W / 2 - 0.3, -D / 2 + 0.3), (W / 2 - 0.3, D / 2 - 0.3)),
                       ((-W / 2 + 0.3, D / 2 - 0.3), (W / 2 - 0.3, D / 2 - 0.3))):
            K.bar(p, (a[0], 0.95, a[1]), (b[0], 0.95, b[1]), 0.07, 0.07, CHROME, cell='chrome')
            K.bar(p, (a[0], 0.45, a[1]), (b[0], 0.45, b[1]), 0.05, 0.9, '#bfefff', cell='gloss')
        for x in (-2.4, 2.4):
            lounger(p, x, 0.6, 0, WH)
            K.umbrella(p, x + 0.9, -0.4, 2.0, 1.1, LI, WH, n=8)
    B.icon(2, 'drink', lambda q: ic_drink(q, 1.4), sx, H + 0.55, sz - 1.2, until=3)
    for x in (-4.7, 4.7):
        round_planter(p, x, 1.4, 0.5, pot=WH, leaf='#3fb86a', flowers=[MG, LI])
    # ---- s3: round upper floor with a white dome (helipad-style ring), lilac glow
    p = B.p(3)
    U = H + 0.53
    p.cyl(sx, U, sz - 0.4, 2.2, 2.4, '#cfefff', seg=24, cell='glass_c')
    with frame(p, sx, sz - 0.4, 0, U):
        for k in range(12):
            a = TAU * k / 12
            p.box(2.2 * math.cos(a), 0, -2.2 * math.sin(a), 0.14, 2.4, 0.14, WH, cell='gloss')
        p.cyl(0, 2.4, 0, 2.5, 0.25, WH, seg=24, cell='gloss')
        p.cyl(0, 2.47, 0, 2.53, 0.1, '#ffffff', seg=24, cell='g_lilac', mat=1, ao=False)
        p.sphere(0, 2.65, 0, 2.1, '#f2f6ff', seg=24, rings=10, sy=0.55, cell='gloss')
        p.lathe([(0, 0), (2.1, 0)], 0, 2.65, 0, WH, seg=24, caps=False)
        p.torus(0, 3.4, 0, 1.6, 0.08, '#ffffff', seg=24, seg2=4, cell='g_cyan', mat=1, ao=False)
        p.plane_uv(0, 0.3, 2.21, 2.6, 1.6, 'win_lit', mat=1)
    # ---- s4: rotating crown sign on a mast above the dome, neon rings
    p = B.p(4)
    top = U + 2.65 + 1.15
    with frame(p, sx, sz - 0.4, 0, top):
        p.cyl(0, 0, 0, 0.35, 0.3, WH, seg=12, cell='gloss')
        p.cyl(0, 0.3, 0, 0.1, 2.2, CHROME, seg=8, cell='chrome')
        for i, (yy, r) in enumerate(((0.9, 0.7), (1.5, 0.5))):
            p.torus(0, yy, 0, r, 0.05, '#ffffff', seg=20, seg2=4, cell=('g_magenta', 'g_cyan')[i], mat=1, ao=False)
    B.icon(4, 'crown', lambda q: ic_crown(q, 1.5, gem='#52f2ff'), sx, top + 2.5, sz - 0.4)
    lights(p, [(-5.2, 0.7), (-5.2, 5.2), (5.2, 5.2), (5.2, 0.7)], 3.0, post=NV, bulb='g_lilac')
    return B


# ====================================================================== Burger Pier (sky blue / white / gold, boardwalk)
def boat(p, s=1.0, hull='#ffffff', band='#3a8ff0', seat='#c98a4a'):
    """Small rowboat (origin = waterline centre)."""
    prof = [(0, -0.35), (0.45, -0.3), (0.7, -0.05), (0.72, 0.15)]
    p.lathe([(r * s, y * s) for r, y in prof], 0, 0, 0, [hull, hull, band], seg=12, caps=False, cell='gloss',
            scale=(1.9, 1.0, 1.0))
    p.box(0, -0.05 * s, 0, 1.2 * s, 0.06 * s, 0.9 * s, seat, cell='satin')
    p.cyl(0, 0.15 * s, 0, 0.72 * s, 0.04 * s, band, seg=12, scale=(1.9, 1.0, 1.0), cell='gloss')


def ferris(p, R=4.3, gold='#ffcc33', lilac='#b48cff', lit=False):
    """Ferris wheel rim + spokes + gondolas in the xy plane (origin = hub). Spins about local z."""
    n = 12
    for zz in (-0.35, 0.35):
        p.torus(0, 0, 0, R, 0.09, gold, seg=36, seg2=4, R=rot(0, 90), pos=(0, 0, zz), cell='metal')
        p.torus(0, 0, 0, R * 0.55, 0.06, lilac, seg=24, seg2=4, R=rot(0, 90), pos=(0, 0, zz), cell='satin')
    for k in range(n):
        a = TAU * k / n
        c, s_ = math.cos(a), math.sin(a)
        for zz in (-0.35, 0.35):
            beam(p, (0, 0, zz), (R * c, R * s_, zz), 0.04, WHITE, seg=4)
        beam(p, (R * c, R * s_, -0.4), (R * c, R * s_, 0.4), 0.05, gold, seg=4, cell='metal')
        p.sphere(R * c, R * s_ - 0.5, 0, 0.42, (lilac, '#3a8ff0', '#ff6a9a', '#ffd23f')[k % 4], seg=10, rings=6,
                 cell='gloss')
        p.box(R * c, R * s_ - 0.5, 0.36, 0.5, 0.25, 0.1, '#e8f8ff', cell='gloss')
        beam(p, (R * c, R * s_, 0), (R * c, R * s_ - 0.15, 0), 0.03, DARK, seg=3)
        if lit:
            for t in (0.3, 0.55, 0.8):
                p.sphere(R * c * t, R * s_ * t, 0.42, 0.07, WHITE, seg=5, rings=3, cell='g_bulb', mat=1, ao=False)
            p.sphere(R * c, R * s_, 0.45, 0.1, WHITE, seg=6, rings=3, cell='g_warm', mat=1, ao=False)
    p.cyl(0, 0, 0, 0.9, 0.9, gold, seg=18, R=rot(0, 90), pos=(0, 0, -0.45), cell='metal')
    with frame(p, 0, 0.47, 0):
        p.plane_uv(0, -0.75, 0.0, 1.5, 1.5, 'badge')


def burgerPier():
    B = Biz('burgerPier', 4, 6)
    SK, NV, WH, GD, LI, PL = '#3a8ff0', '#1d3a7a', '#ffffff', '#ffcc33', '#b48cff', '#d9a86a'
    # ---- s1: harbour pool, pier deck on posts, striped café hut, lifebuoys, sign
    p = B.p(1)
    p.box(0, 0, -2.2, 10.8, 0.04, 6.4, '#2aa7c9', cell='gloss')
    K.tiled(p, -5.35, -5.35, 5.35, 0.95, 0.045, 'water', '#ffffff', var=0.0)
    p.box(0, 0, 0.95, 10.8, 0.4, 0.2, WH, bevel=0.04, seg=1, cell='satin')
    deck(p, 0.6, -3.2, 5.3, 1.0, 'planks', PL, edge=WOOD_D, h=0.45, seed=14)
    for x in (0.8, 2.9, 5.1):
        p.cyl(x, 0, -3.1, 0.16, 0.6, WOOD_D, seg=8)
    deck(p, -5.3, 1.05, 5.3, 5.3, 'planks', PL, edge=WOOD_D, h=0.12, seed=15)
    with frame(p, 3.0, -1.4):
        p.box(0, 0.45, 0, 3.6, 2.7, 2.6, WH, bevel=0.05, seg=1)
        for i in range(9):
            p.box(-1.6 + i * 0.4, 0.45, 1.31, 0.2, 2.7, 0.02, SK)
        p.plane_uv(0, 1.4, 1.33, 2.2, 1.0, 'shop_int', mat=1)
        p.box(0, 1.35, 1.5, 2.6, 0.08, 0.4, WOOD, cell='satin')
        K.awning(p, 0, 3.0, 1.8, 3.9, 1.0, SK, WH, n=8, drop=0.35)
        rbox(p, 0, 3.15, 0, 4.0, 0.3, 3.0, 0.3, NV, cell='satin')
        K.sign_box(p, 0, 3.5, 1.2, 3.2, 0.8, 'sg_pier', frame_c=GD, depth=0.12)
        p.torus(-2.0, 1.6, 1.32, 0.32, 0.09, '#ff5a3c', seg=14, seg2=5, R=rot(0, 90), cell='gloss')
    for x in (-4.9, -1.2, 2.4):
        p.cyl(x, 0.12, 5.0, 0.12, 0.9, WOOD_D, seg=8)
        p.cyl(x, 1.02, 5.0, 0.15, 0.06, GD, seg=8, cell='metal')
    for a, b in ((-4.9, -1.2), (-1.2, 2.4)):
        mid = ((a + b) / 2, 0.65, 5.0)
        beam(p, (a, 0.95, 5.0), mid, 0.035, '#e8d4b0', seg=4)
        beam(p, mid, (b, 0.95, 5.0), 0.035, '#e8d4b0', seg=4)
    table_set(p, 0.4, 3.0, top=WH, chair=SK, umb=(SK, WH), chairs=2, y=0.12)
    B.staff(1, 'sailor', 3.0, -1.9)
    # ---- s2: boardwalk along the water with rope posts, two boats (bob), burger on the hut roof
    p = B.p(2)
    deck(p, -5.3, -1.0, 0.6, 1.0, 'planks', PL, edge=WOOD_D, h=0.45, seed=16)
    for x in (-5.1, -3.0, -0.9):
        p.cyl(x, 0, -0.9, 0.14, 0.5, WOOD_D, seg=8)
    railing(p, [(-5.2, -0.95), (0.6, -0.95)], 1.35, WH, post_c=NV)
    for x, z, s, c in ((-3.2, -3.3, 1.0, SK), (-0.8, -4.3, 0.9, '#ff6a9a')):
        B.icon(2, f'boat_{c[1:]}', lambda q, c=c, s=s: boat(q, s, band=c), x, 0.37 * s, z, yaw=20, tag='bob')
    with frame(p, 3.0, -1.4):
        p.cyl(0.8, 3.45, -0.6, 0.45, 0.25, NV, seg=12)
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.4), 3.8, 3.7, -2.0, until=3)
    table_set(p, -3.2, 3.0, top=WH, chair=LI, umb=(LI, WH), chairs=2, y=0.12)
    # ---- s3: burger Ferris wheel over the water (spins about local z: `_spinz_`)
    p = B.p(3)
    hx, hy, hz = -0.66, 5.3, -3.9
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(p, (hx + sx * 2.2, 0.2, hz + sz * 0.9), (hx, hy, hz + sz * 0.55), 0.12, WH, seg=6, cell='satin')
        p.box(hx + sx * 2.2, 0, hz, 0.6, 0.35, 2.3, NV, bevel=0.04, seg=1)
    p.cyl(hx, hy, hz - 0.6, 0.25, 1.2, GD, seg=10, R=rot(0, 90), pos=(hx, hy, hz - 0.6), cell='metal')
    B.icon(3, 'wheel', lambda q: ferris(q, 4.3), hx, hy, hz, until=3, tag='spinz')
    # ---- s4: lit wheel (swap), fireworks, string lights along the boardwalk, burger on the wheel axle tower
    p = B.p(4)
    B.icon(4, 'wheel_lit', lambda q: ferris(q, 4.3, lit=True), hx, hy, hz, tag='spinz')
    for (fx, fy, fz, col, sd) in ((3.5, 10.4, -2.8, 'g_lilac', 0.0), (-0.4, 11.6, -3.4, 'g_gold', 0.5),
                                  (3.8, 12.9, -4.0, 'g_pink', 0.9)):
        burst(p, fx, fy, fz, col, r=1.2, n=12, seed=sd)
    lights(p, [(-5.2, 1.2), (-5.2, 5.2), (5.2, 5.2)], 3.0, post=NV, bulb='g_warm')
    p.cyl(3.8, 3.45, -2.0, 0.12, 1.0, GD, seg=8, cell='metal')
    B.icon(4, 'burger_big', lambda q: ic_burger(q, 2.0), 3.8, 4.45, -2.0)
    return B


# ====================================================================== Golden Burger Tower (gold / lilac / marble)
def goldTower():
    B = Biz('goldTower', 4, 6)
    GD, GD_D, LI, LI_D, MB = '#ffcc33', '#d99a1e', '#8a5ad6', '#5b3a9a', '#f6f2ff'
    cx, cz = 0.0, -0.95
    # ---- s1: stepped marble plinth, lilac columns, gold burger statue, sign, flower beds
    p = B.p(1)
    for i, (w, h) in enumerate(((9.6, 0.3), (8.2, 0.3), (6.8, 0.3))):
        rbox(p, cx, 0.3 * i, cz, w, h, w * 0.8, 0.6, MB if i % 2 == 0 else '#e9e2fb', cell='gloss')
    pz = cz + 1.15
    rbox(p, cx, 0.9, pz, 3.0, 1.6, 3.0, 0.3, LI, cell='gloss')
    rbox(p, cx, 2.5, pz, 3.3, 0.25, 3.3, 0.35, GD, cell='metal')
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = cx + sx * 3.4, cz + sz * 2.3
            p.cyl(x, 0.9, z, 0.32, 0.25, GD, seg=12, cell='metal')
            p.cyl(x, 1.15, z, 0.24, 2.6, LI, seg=12, cell='gloss')
            p.cyl(x, 3.75, z, 0.34, 0.25, GD, seg=12, cell='metal')
            p.sphere(x, 4.2, z, 0.25, '#ffffff', seg=10, rings=5, cell='g_gold', mat=1, ao=False)
    K.sign_box(p, cx, 1.15, pz + 1.53, 2.6, 0.6, 'sg_gold', frame_c=GD, depth=0.1)
    for sx in (-1, 1):
        K.planter(p, cx + sx * 3.6, 4.4, 2.2, 0.8, MB, LEAF, y=0.0, flowers=['#ff6ab4', '#ffd23f', '#c9a2ff'])
    B.icon(1, 'gold_burger', lambda q: ic_burger(q, 2.2, gold=True), cx, 2.75, pz)
    B.staff(1, 'doorman', cx + 2.2, cz + 3.6)
    # ---- s2: faceted golden tower (12 m) behind the statue, glowing window bands
    p = B.p(2)
    tz, ty = cz - 2.05, 0.0
    prof = [(1.7, 0), (1.62, 4.9), (1.4, 9.9), (1.15, 13.1), (1.2, 13.4), (0, 13.4)]
    p.lathe(prof, cx, ty, tz, [GD, GD, GD, GD_D, GD_D], seg=8, phase=math.pi / 8, cell='metal', smooth=False)
    for y, r in ((3.9, 1.66), (6.7, 1.55), (9.5, 1.43)):
        p.cyl(cx, ty + y, tz, r + 0.02, 0.25, '#ffffff', seg=8, phase=math.pi / 8, cell='g_gold', mat=1,
              ao=False)
    K.door(p, cx, 0.9, tz + 1.62, 1.0, 2.0, LI_D, frame_c=GD, step=False)
    # ---- s3: observation ring near the top, glass railing, lilac underside glow
    p = B.p(3)
    RR = 2.45
    with frame(p, cx, tz, 0, ty + 11.1):
        p.cyl(0, 0, 0, RR, 0.35, LI, seg=24, cell='gloss')
        p.cyl(0, -0.08, 0, RR - 0.1, 0.08, '#ffffff', seg=24, cell='g_lilac', mat=1, ao=False)
        p.lathe([(RR, 0.35), (RR, 1.2)], 0, 0, 0, '#d8f4ff', seg=24, caps=False, cell='glass_c')
        p.torus(0, 1.2, 0, RR, 0.05, GD, seg=24, seg2=4, cell='metal')
        for k in range(8):
            a = TAU * k / 8 + 0.2
            beam(p, (1.35 * math.cos(a), -1.6, -1.35 * math.sin(a)), ((RR - 0.1) * math.cos(a), 0.0, -(RR - 0.1) * math.sin(a)),
                 0.06, GD, cell='metal')
    # ---- s4: gold crown + giant gold burger on top, light beams from the columns, fireworks
    p = B.p(4)
    top = ty + 13.4
    B.icon(4, 'crown', lambda q: ic_crown(q, 1.4, gold=GD, gem='#b48cff'), cx, top, tz)
    with frame(p, cx, tz, 0, top + 1.1):
        p.cyl(0, 0, 0, 0.12, 0.8, GD, seg=8, cell='metal')
    B.icon(4, 'gold_burger_top', lambda q: ic_burger(q, 1.9, gold=True), cx, top + 1.9, tz)
    for sx in (-1, 1):
        for sz in (-1, 1):
            x, z = cx + sx * 3.4, cz + sz * 2.3
            p.cyl(0, 0, 0, 0.16, 5.0, '#ffffff', seg=8, r2=0.4, pos=(x, 4.3, z), R=rot(0, sz * 10, -sx * 12),
                  cell='g_gold', mat=1, ao=False, caps=False)
    for (fx, fy, fz, col, sd) in ((-3.5, 15.0, -3.6, 'g_lilac', 0.0), (3.6, 16.2, -3.8, 'g_gold', 0.6)):
        burst(p, fx, fy, fz, col, r=1.1, n=10, seed=sd)
    return B


BUILDERS5 = [franchise, skyLounge]
BUILDERS6 = [burgerPier, goldTower]
