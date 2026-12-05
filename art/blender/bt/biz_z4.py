"""Zone 4 "Harbour Market" big businesses: factory, noodle, taco (4 stages each)."""
import math

from . import town_kit as K
from .biz_kit import (CHROME, DARK, GOLD, LEAF, LEAF_L, WHITE, WOOD, WOOD_D, Biz, bench, capsule, chalkboard, deck,
                      flagpole, ic_bowl, ic_burger, ic_taco, lights, pole, railing, rbox, round_planter, steam,
                      stool, table_set, wheels)
from .town_kit import beam, frame, rot, shade

TAU = math.pi * 2


# ====================================================================== Burger Factory (steel blue / safety yellow)
def _hall(p, x, z, w, d, h, wall, trim, teeth=3, roof='#e9edf2'):
    """Industrial hall facing +z: ribbed walls, hazard base, sawtooth roof with glazing toward the camera."""
    p.box(x, 0, z, w, h, d, wall, bevel=0.04, seg=1, cell='satin')
    p.box(x, 0, z, w + 0.06, 0.4, d + 0.06, '#3a3f4a', bevel=0.02, seg=1)
    fz = z + d / 2
    for i in range(int(w / 0.6)):
        xx = x - w / 2 + 0.3 + i * 0.6
        p.box(xx, 0.4, fz + 0.02, 0.08, h - 0.5, 0.05, shade(wall, 0.85))
    p.plane_uv(x, 0.0, fz + 0.035, w, 0.38, 'hazard')
    tw = w / teeth
    for i in range(teeth):
        cx = x - w / 2 + tw * (i + 0.5)
        V = [(-tw / 2, 0, -d / 2), (tw / 2, 0, -d / 2), (tw / 2, 0, d / 2), (-tw / 2, 0, d / 2),
             (-tw / 2, 1.3, d / 2 - 0.05), (tw / 2, 1.3, d / 2 - 0.05)]
        F = [(3, 2, 5, 4), (0, 3, 4), (2, 1, 5), (1, 0, 4, 5)]
        fs = p.add(V, F, [shade('#bfe6ff', 1.0), wall, wall, roof], pos=(cx, h, z), cell='satin')
        p._fix_normals(fs)
        with frame(p, cx, z + d / 2 - 0.02, 0, h):
            p.plane_uv(0, 0.08, -0.03, tw - 0.3, 1.1, 'glass', pitch=-2)
        p.box(cx, h + 1.25, z + d / 2 - 0.05, tw + 0.05, 0.1, 0.16, trim)
    p.box(x, h - 0.1, z, w + 0.2, 0.18, d + 0.2, trim, cell='satin')


def _van(p, x, z, yaw, body='#ffffff', stripe='#2d4a6e'):
    with frame(p, x, z, yaw):
        rbox(p, -0.4, 0.45, 0, 3.0, 1.9, 1.7, 0.15, body, cell='gloss')
        rbox(p, 1.6, 0.45, 0, 1.1, 1.45, 1.65, 0.3, '#ffc62e', cell='gloss')
        p.box(-0.4, 1.0, 0.86, 2.6, 0.35, 0.02, stripe)
        p.sign(-0.4, 1.4, 0.87, 0.5, 0.5, 'badge', depth=0.01)
        p.box(2.17, 1.25, 0, 0.04, 0.5, 1.4, '#1b2c44')
        for xx in (-1.3, 1.5):
            for sz in (-1, 1):
                p.cyl(0, 0, 0, 0.34, 0.25, DARK, seg=12, pos=(xx, 0.36, sz * 0.8), R=rot(0, 90 * sz))
                p.cyl(0, 0, 0, 0.15, 0.27, CHROME, seg=8, pos=(xx, 0.36, sz * 0.8), R=rot(0, 90 * sz),
                      cell='chrome')


def factory():
    B = Biz('factory', 4, 4)
    BL, BL_D, YE, RD, GY = '#3d6ea8', '#2d4a6e', '#ffc62e', '#e8342a', '#dfe5ec'
    fx, fz, W, D, H = -1.3, -2.8, 6.4, 5.0, 3.8
    # ---- s1: sawtooth hall, roller door, sign, pallets, worker
    p = B.p(1)
    _hall(p, fx, fz, W, D, H, BL, YE)
    with frame(p, fx, fz + D / 2):
        p.box(-1.2, 0.0, 0.06, 2.6, 2.7, 0.1, '#2a2f38')
        p.plane_uv(-1.2, 0.05, 0.12, 2.4, 2.55, 'roller')
        p.box(-1.2, 2.7, 0.08, 2.8, 0.16, 0.16, YE)
        K.door(p, 1.6, 0, 0.08, 0.95, 2.2, YE, frame_c=GY, step=False)
        K.sign_box(p, 0, H - 0.95, 0.1, 4.6, 0.8, 'sg_factory', frame_c=YE, depth=0.12)
    for i, (x, z) in enumerate(((2.9, -0.2), (3.9, 0.6))):
        p.box(x, 0, z, 1.1, 0.14, 1.1, WOOD, cell='satin')
        for j in range(2 + i):
            p.box(x - 0.25 + 0.5 * (j % 2), 0.14 + 0.45 * (j // 2), z, 0.46, 0.44, 0.9,
                  ('#c98b4a', '#d9a05a')[j % 2], bevel=0.02, seg=1)
    B.staff(1, 'worker', fx - 1.2, fz + D / 2 + 0.9)
    # ---- s2: second hall on the right + enclosed conveyor bridge, burger on the main roof
    p = B.p(2)
    _hall(p, 3.85, -3.3, 2.9, 3.6, 3.2, '#6aa0d8', YE, teeth=2)
    with frame(p, 3.85, -3.3 + 1.8):
        p.plane_uv(0, 0.6, 0.04, 1.6, 1.4, 'shop_int', mat=1)
    p.box(1.95 + 0.0, 2.2, -3.6, 1.1, 0.9, 1.0, GY, bevel=0.04, seg=1, cell='metal')
    p.box(1.95, 2.48, -3.08, 1.0, 0.36, 0.02, '#ffffff', cell='g_warm', mat=1, ao=False)
    with frame(p, fx, fz):
        p.box(0, H + 1.4, -0.6, 1.0, 0.35, 1.0, YE, bevel=0.04, seg=1)
    B.icon(2, 'burger', lambda q: ic_burger(q, 1.5), fx, H + 1.75, fz - 0.6, until=3)
    # ---- s3: branded water tower, loading dock with a delivery van, safety rail
    p = B.p(3)
    tx, tz, th = -4.25, -4.25, 6.2
    for sx in (-1, 1):
        for sz in (-1, 1):
            beam(p, (tx + sx * 0.75, 0, tz + sz * 0.6), (tx + sx * 0.5, th, tz + sz * 0.4), 0.07, RD,
                 cell='satin')
    for y in (2.0, 4.0):
        for a, b in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            sc = 0.75 - 0.25 * y / th
            beam(p, (tx + a[0] * sc, y, tz + a[1] * sc * 0.8), (tx + b[0] * sc, y, tz + b[1] * sc * 0.8), 0.04,
                 RD)
    p.cyl(tx, th, tz, 1.0, 1.8, GY, seg=18, cell='metal')
    p.cyl(tx, th + 0.6, tz, 1.02, 0.5, YE, seg=18, cell='satin')
    p.cyl(tx, th + 1.8, tz, 1.1, 0.6, BL_D, seg=18, r2=0.1, cell='satin')
    with frame(p, tx, tz + 1.02, 0, th + 0.62):
        p.sign(0, 0, 0.02, 0.45, 0.45, 'badge', depth=0.01)
    deck(p, 0.6, -1.2, 5.3, 1.3, 'plate', '#c9d2dc', edge='#3a3f4a', h=0.55, seed=10)
    p.plane_uv(2.95, 0.0, 1.31, 4.6, 0.52, 'hazard')
    railing(p, [(0.7, -1.1), (0.7, 1.2)], 1.45, YE)
    _van(p, 3.3, 3.1, 0)
    # ---- s4: giant roof burger on a gantry, two striped chimneys with smoke
    p = B.p(4)
    with frame(p, fx, fz):
        for sx in (-1, 1):
            p.box(sx * 0.9, H + 1.4, -0.6, 0.16, 1.5, 0.16, YE, cell='satin')
        p.box(0, H + 2.9, -0.6, 2.2, 0.25, 0.9, YE, bevel=0.04, seg=1, cell='satin')
        for i, x in enumerate((2.3, 3.2)):
            hh = 3.4 - i * 0.6
            for k in range(4):
                p.cyl(x, H + k * hh / 4, -1.7, 0.32, hh / 4, (RD, WHITE)[k % 2], seg=12, cell='satin')
            p.cyl(x, H + hh, -1.7, 0.38, 0.18, DARK, seg=12)
            steam(p, x, H + hh + 0.5, -1.7, 1.3 - i * 0.2, 4)
    B.icon(4, 'burger_giant', lambda q: ic_burger(q, 2.6), fx, H + 3.15, fz - 0.6)
    lights(p, [(-5.2, 1.0), (-5.2, 5.2), (0.2, 5.2)], 3.0, post=BL_D, bulb='g_warm')
    return B


# ====================================================================== Noodle Lantern (vermilion / dark wood / gold)
def lantern(p, x, y, z, r=0.28, body='#e8342a', cap='#2a1a14'):
    """Hanging paper lantern: glowing band + ribbed body + caps (top at y)."""
    p.cyl(x, y - 0.12, z, r * 0.45, 0.12, cap, seg=8)
    p.sphere(x, y - 0.12 - r * 1.1, z, r, body, seg=10, rings=6, sy=1.1, cell='satin')
    p.cyl(x, y - 0.12 - r * 1.25, z, r * 1.01, r * 0.5, WHITE, seg=10, cell='g_orange', mat=1, ao=False)
    p.cyl(x, y - 0.24 - r * 2.2, z, r * 0.45, 0.12, cap, seg=8)
    p.cyl(x, y - 0.42 - r * 2.2, z, 0.03, 0.2, '#f2c14e', seg=4)


def _pagoda_roof(p, x, z, w, d, y, color, ridge='#2a1a14', rise=1.3, oh=0.7):
    """Hip roof with flared eaves and upturned gold corner tips."""
    hw, hd = w / 2 + oh, d / 2 + oh
    rw, rd = w * 0.28, 0.05
    lift = 0.25
    V = [(-hw, lift, hd), (hw, lift, hd), (hw, lift, -hd), (-hw, lift, -hd),
         (-hw + 0.35, 0.0 + 0.12, hd - 0.35), (hw - 0.35, 0.12, hd - 0.35), (hw - 0.35, 0.12, -hd + 0.35),
         (-hw + 0.35, 0.12, -hd + 0.35),
         (-rw, rise, rd), (rw, rise, rd), (rw, rise, -rd), (-rw, rise, -rd)]
    F = [(4, 5, 9, 8), (5, 6, 10, 9), (6, 7, 11, 10), (7, 4, 8, 11), (8, 9, 10, 11),
         (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    C = [color, shade(color, 0.9), shade(color, 0.8), shade(color, 0.9), ridge, color, color, color, color]
    fs = p.add(V, F, C, pos=(x, y, z), cell='satin')
    p._fix_normals(fs)
    p.box(x, y + rise - 0.05, z, 2 * rw + 0.4, 0.2, 0.3, ridge, bevel=0.04, seg=1)
    for sx in (-1, 1):
        p.sphere(x + sx * (rw + 0.2), y + rise + 0.12, z, 0.16, '#f2c14e', seg=8, rings=4, cell='metal')
        for sz in (-1, 1):
            beam(p, (x + sx * (hw - 0.1), y + lift, z + sz * (hd - 0.1)), (x + sx * (hw + 0.25), y + lift + 0.45,
                                                                           z + sz * (hd + 0.25)), 0.08, '#f2c14e',
                 seg=6, cell='metal')
    p.box(x, y - 0.02, z, w + 0.1, 0.14, d + 0.1, ridge)


def noodle():
    B = Biz('noodle', 4, 4)
    VM, VM_D, WD, GD, CR, RF = '#d9382c', '#a8231a', '#4a2a1c', '#f2c14e', '#fff3dc', '#2f7f7a'
    nx, nz, W, D, H = -0.4, -2.55, 6.2, 4.0, 3.0
    # ---- s1: noodle shop: red pillars, lattice windows, noren, flared teal roof, lanterns, sign
    p = B.p(1)
    with frame(p, nx, nz):
        p.box(0, 0, 0, W, H, D, CR, bevel=0.04, seg=1)
        p.box(0, 0, 0, W + 0.06, 0.45, D + 0.06, WD, bevel=0.02, seg=1)
        for x in (-W / 2 + 0.15, -1.0, 1.0, W / 2 - 0.15):
            p.box(x, 0, D / 2 + 0.15, 0.3, H, 0.3, VM, bevel=0.03, seg=1, cell='satin')
        p.box(0, H - 0.4, D / 2 + 0.15, W, 0.3, 0.32, WD)
        for x in (-2.05, 2.05):
            K.window(p, x, 0.8, D / 2 + 0.03, 1.4, 1.4, 'lit', frame_c=WD, mull=(4, 3), sill=False)
        p.plane_uv(0, 0.0, D / 2 + 0.02, 1.6, 2.4, 'shop_int', mat=1)
        for i in range(4):
            p.box(-0.6 + i * 0.4, 1.6, D / 2 + 0.28, 0.36, 0.85, 0.02, (VM_D, WHITE)[0] if i % 2 else VM_D)
        p.plane_uv(0, 1.85, D / 2 + 0.3, 0.6, 0.45, 'badge')
        K.sign_box(p, 0, H + 0.0, D / 2 + 0.3, 3.0, 0.75, 'sg_noodle', frame_c=GD, depth=0.1)
    _pagoda_roof(p, nx, nz, W, D, H + 0.75, RF, oh=0.55)
    for x in (-2.4, 2.4):
        lantern(p, nx + x, H + 0.95, nz + D / 2 + 0.75)
    round_planter(p, 4.2, -0.6, 0.45, pot=WD, leaf='#3f9a3a')
    B.staff(1, 'noodle', nx - 1.6, nz + D / 2 + 0.7)
    # ---- s2: outdoor bar counter with stools under a small roof, bowl on the roof ridge
    p = B.p(2)
    deck(p, -5.3, -0.3, 5.3, 5.3, 'planks', '#c89a6a', seed=11)
    with frame(p, nx, 1.3):
        p.box(0, 0.06, 0, 5.4, 0.95, 0.5, WD, bevel=0.03, seg=1, cell='satin')
        p.box(0, 1.01, 0.05, 5.6, 0.08, 0.75, VM, bevel=0.02, seg=1, cell='gloss')
        for i in range(6):
            stool(p, -2.25 + i * 0.9, 0.75, VM, y=0.06)
            p.cyl(-2.25 + i * 0.9, 1.09, -0.05, 0.16, 0.1, WHITE, seg=10, cell='gloss')
    B.icon(2, 'bowl', lambda q: ic_bowl(q, 1.3), nx, H + 2.35, nz, until=3)
    # ---- s3: upper floor with round windows and its own flared roof, more lanterns
    p = B.p(3)
    UH = 2.3
    with frame(p, nx, nz - 0.2, 0, H + 1.0):
        p.box(0, 0, 0, 4.4, UH, 3.0, CR, bevel=0.04, seg=1)
        for x in (-1.2, 1.2):
            p.cyl(0, 0, 0, 0.55, 0.06, '#ffd88a', seg=18, pos=(x, 1.1, 1.52), R=rot(0, 90), cell='g_warm', mat=1)
            p.torus(0, 0, 0, 0.58, 0.07, WD, seg=18, seg2=4, pos=(x, 1.1, 1.53), R=rot(0, 90))
        for sx in (-1, 1):
            p.box(sx * 2.05, 0, 1.52, 0.22, UH, 0.2, VM)
    _pagoda_roof(p, nx, nz - 0.2, 4.4, 3.0, H + 1.0 + UH, RF, rise=1.1, oh=0.55)
    for x in (-1.6, 0.0, 1.6):
        lantern(p, nx + x, H + 1.0 + UH + 0.2, nz - 0.2 + 2.0, r=0.22)
    # ---- s4: giant steaming bowl on the top ridge + lantern strings across the patio
    p = B.p(4)
    top = H + 1.0 + UH + 1.1
    p.box(nx, top + 0.1, nz - 0.2, 1.1, 0.3, 0.6, VM, bevel=0.04, seg=1)
    B.icon(4, 'bowl_giant', lambda q: ic_bowl(q, 2.4), nx, top + 0.4, nz - 0.2)
    for x in (-5.0, 5.0):
        p.box(x, 0.06, 4.9, 0.22, 3.1, 0.22, VM, bevel=0.02, seg=1, cell='satin')
        p.box(x, 3.1, 4.9, 0.5, 0.14, 0.5, GD, cell='metal')
    beam(p, (-5.0, 2.95, 4.9), (5.0, 2.95, 4.9), 0.02, WD, seg=3)
    for i in range(7):
        lantern(p, -4.2 + i * 1.4, 2.93, 4.9, r=0.2, body=(VM, GD)[i % 2])
    return B


# ====================================================================== Taco Fiesta (adobe / turquoise / magenta / lime)
def cactus(p, x, z, h=1.6, s=1.0, color='#4caf50'):
    capsule(p, (x, 0.3, z), (x, h * s, z), 0.22 * s, color, seg=10, rings=3, cell='satin')
    for sx, yy, hh in ((-1, 0.55, 0.5), (1, 0.8, 0.45)):
        beam(p, (x, yy * h * s, z), (x + sx * 0.4 * s, yy * h * s, z), 0.13 * s, color, seg=8)
        capsule(p, (x + sx * 0.4 * s, yy * h * s, z), (x + sx * 0.4 * s, (yy + hh) * h * s, z), 0.13 * s, color,
                seg=8, rings=2, cell='satin')
    p.sphere(x, h * s + 0.22 * s, z, 0.1 * s, '#ff4f9a', seg=6, rings=3)
    p.cyl(x, 0, z, 0.42 * s, 0.38 * s, '#d9773e', seg=12, r2=0.5 * s, cell='matte')


def agave(p, x, z, s=1.0, color='#7fc0a0'):
    for k in range(9):
        a = TAU * k / 9
        beam(p, (x, 0.05, z), (x + 0.55 * s * math.cos(a), 0.6 * s, z - 0.55 * s * math.sin(a)), 0.07 * s, color,
             seg=4, cell='satin')


def pinata(p, x, y, z, s=1.0):
    """Star pinata: core + 6 cones with tassels (hangs from y)."""
    cols = ['#ff4f9a', '#ffd23f', '#19b3a6', '#9be84a', '#ff8a2a', '#b48cff']
    p.sphere(x, y, z, 0.45 * s, '#ff4f9a', seg=10, rings=6, cell='satin')
    for k in range(6):
        a = TAU * k / 6
        d = (math.cos(a), math.sin(a))
        R = rot(0, 0, math.degrees(a) - 90)
        p.cyl(0, 0, 0, 0.26 * s, 0.75 * s, cols[k], seg=8, r2=0.02, pos=(x + d[0] * 0.3 * s, y + d[1] * 0.3 * s, z),
              R=R, cell='satin')
        p.box(x + d[0] * 1.02 * s, y + d[1] * 1.02 * s - 0.2 * s, z, 0.06 * s, 0.3 * s, 0.03, cols[(k + 2) % 6])


def taco():
    B = Biz('taco', 4, 4)
    AD, AD_D, TQ, MG, LM, YE = '#eea06a', '#c8743e', '#19b3a6', '#ff4f9a', '#9be84a', '#ffd23f'
    tx, tz, W, D, H = 0.0, -3.2, 5.6, 3.8, 3.0
    # ---- s1: adobe stand with vigas, turquoise trim, talavera counter, serape awning, sign
    p = B.p(1)
    with frame(p, tx, tz):
        rbox(p, 0, 0, 0, W, H, D, 0.35, AD, top='#f2b27e', cell='matte')
        rbox(p, 0, H, 0, W + 0.15, 0.3, D + 0.15, 0.4, AD_D, top='#d98a52', cell='matte')
        for i in range(6):
            p.cyl(0, 0, 0, 0.12, 0.5, WOOD_D, seg=8, pos=(-W / 2 + 0.55 + i * (W - 1.1) / 5, H - 0.25, D / 2 - 0.1),
                  R=rot(0, 90))
        p.plane_uv(-0.8, 1.05, D / 2 + 0.01, 2.4, 1.2, 'shop_int', mat=1)
        for sx in (-1, 1):
            p.box(-0.8 + sx * 1.25, 1.0, D / 2 + 0.04, 0.14, 1.35, 0.08, TQ)
        p.box(-0.8, 2.3, D / 2 + 0.04, 2.6, 0.14, 0.08, TQ)
        p.box(-0.8, 0.0, D / 2 + 0.3, 2.7, 1.0, 0.55, AD, bevel=0.03, seg=1)
        p.plane_uv(-0.8, 0.12, D / 2 + 0.58, 2.6, 0.78, 'talavera')
        p.box(-0.8, 1.0, D / 2 + 0.3, 2.9, 0.08, 0.7, TQ, bevel=0.02, seg=1, cell='satin')
        K.door(p, 1.8, 0, D / 2 + 0.03, 0.95, 2.2, TQ, frame_c=YE, step=False)
        K.awning(p, -0.8, 2.65, D / 2 + 0.7, 3.2, 1.0, MG, YE, n=8, drop=0.35)
        K.sign_box(p, 0, H + 0.3, D / 2 - 0.1, 3.4, 0.8, 'sg_taco', frame_c=WHITE, depth=0.12)
    cactus(p, -4.3, -1.0, 1.6)
    p.box(3.8, 0, -0.6, 0.6, 0.6, 0.6, '#d98a52', bevel=0.05, seg=1)
    B.staff(1, 'fiesta', tx - 0.8, tz + D / 2 - 0.4)
    # ---- s2: terracotta patio, papel picado strings, bright parasols, taco on the roof
    p = B.p(2)
    deck(p, -5.3, -0.9, 5.3, 5.3, 'pave', '#f0b088', edge=AD_D, seed=12)
    cols = [MG, YE, TQ, LM, '#ff8a2a', '#b48cff']
    for x in (-5.0, 5.0):
        p.box(x, 0.06, -0.6, 0.18, 3.0, 0.18, WOOD_D, cell='satin')
        p.box(x, 0.06, 5.0, 0.18, 3.0, 0.18, WOOD_D, cell='satin')
    for (a, b) in (((-5.0, -0.6), (5.0, 5.0)), ((5.0, -0.6), (-5.0, 5.0)), ((-5.0, 5.0), (5.0, 5.0))):
        n = 16
        beam(p, (a[0], 2.98, a[1]), (b[0], 2.98, b[1]), 0.012, '#ffffff', seg=3, ao=False)
        yaw = -math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        for i in range(n):
            t = (i + 0.5) / n
            x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            y = 2.96 - 0.35 * math.sin(math.pi * t)
            p.box(0, 0, 0, 0.42, 0.4, 0.02, cols[i % 6], pos=(x, y - 0.4, z), R=rot(yaw), cell='satin', ao=False)
    for x, z, umb in ((-3.2, 1.3, (MG, YE)), (0.4, 2.3, (TQ, WHITE)), (3.4, 1.3, (LM, YE)), (-1.6, 4.2, None),
                      (2.2, 4.3, None)):
        table_set(p, x, z, top=YE if umb else TQ, chair=TQ if umb and umb[0] != TQ else MG, umb=umb, chairs=2,
                  y=0.06)
    p.box(tx + 1.4, H + 0.3, tz - 0.3, 1.0, 0.3, 0.7, TQ, bevel=0.04, seg=1)
    B.icon(2, 'taco', lambda q: ic_taco(q, 1.4), tx + 1.4, H + 0.6, tz - 0.3, until=3)
    # ---- s3: cactus garden + outdoor bar with stools
    p = B.p(3)
    for (x, z, h) in ((-4.6, -2.2, 2.2), (-4.4, -4.6, 1.5), (4.6, -4.4, 1.9)):
        cactus(p, x, z, h)
    for (x, z) in ((-3.6, -3.4), (4.0, -2.9), (-4.8, 0.0)):
        agave(p, x, z, 0.9)
    with frame(p, 4.0, -1.8, 90):
        p.box(0, 0, 0, 2.6, 1.05, 0.55, AD_D, bevel=0.03, seg=1, cell='matte')
        p.plane_uv(0, 0.12, 0.28, 2.4, 0.8, 'talavera')
        p.box(0, 1.05, 0.05, 2.8, 0.08, 0.75, TQ, bevel=0.02, seg=1, cell='satin')
        for i in range(3):
            stool(p, -0.85 + i * 0.85, 0.75, MG)
        K.umbrella(p, 0, -0.5, 1.5, 1.4, YE, MG, n=10, y=1.13)
    # ---- s4: giant taco on the roof + star pinata sign on a mast
    p = B.p(4)
    with frame(p, tx - 0.6, tz - 0.3, 0, H + 0.3):
        p.box(0, 0, 0, 1.6, 0.4, 1.0, MG, bevel=0.05, seg=1, cell='gloss')
        p.box(0, 0.4, 0, 1.4, 0.06, 0.8, YE)
    B.icon(4, 'taco_giant', lambda q: ic_taco(q, 2.6), tx - 0.6, H + 0.76, tz - 0.3)
    with frame(p, -4.6, 3.6):
        p.box(0, 0.06, 0, 0.2, 4.2, 0.2, WOOD_D, cell='satin')
        p.box(0.8, 4.1, 0, 1.8, 0.16, 0.16, WOOD_D, cell='satin')
        beam(p, (1.5, 4.1, 0), (1.5, 3.5, 0), 0.02, DARK, seg=3)
    B.icon(4, 'pinata', lambda q: pinata(q, 0, 0, 0, 0.9), -3.1, 2.75, 3.6, tag='bob')
    return B


BUILDERS = [factory, noodle, taco]
