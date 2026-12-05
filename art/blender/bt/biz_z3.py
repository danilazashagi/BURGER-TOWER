"""Zone 3 "Piazza" big businesses: premiumHouse, pizza, bakery (4 stages each)."""
import math

from . import town_kit as K
from .biz_kit import (BRASS, CHROME, DARK, GOLD, LEAF, LEAF_L, WHITE, WOOD, WOOD_D, Biz, bench, capsule,
                      chalkboard, deck, flat_roof, ic_burger, ic_cake3, ic_cupcake, ic_pizza, lights, pole,
                      railing, rbox, round_planter, scallops, sprinkles, steam, table_set, tree)
from .town_kit import beam, frame, rot, shade

TAU = math.pi * 2


def topiary(p, x, z, r=0.45, pot='#e9e1d3', leaf='#3f9a3a'):
    p.box(x, 0, z, r * 1.3, r * 1.1, r * 1.3, pot, bevel=0.04, seg=1, cell='satin')
    p.cyl(x, r * 1.1, z, 0.05, r * 0.6, WOOD_D, seg=6)
    p.sphere(x, r * 1.7 + r * 0.8, z, r * 0.95, leaf, seg=12, rings=7, cell='leaf')


def dining_table(p, x, z, cloth=WHITE, chair='#1f3d33', y=0.0):
    p.cyl(x, y, z, 0.45, 0.74, cloth, seg=12, r2=0.42, cell='satin')
    p.cyl(x, y + 0.74, z, 0.46, 0.03, cloth, seg=12, cell='satin')
    p.cyl(x, y + 0.77, z, 0.04, 0.16, '#e8f8ff', seg=6, cell='gloss')
    p.sphere(x + 0.15, y + 0.8, z, 0.04, '#fff6c8', seg=5, rings=3, cell='g_warm', mat=1, ao=False)
    for a in (0.3, 0.3 + math.pi):
        cx, cz = x + 0.72 * math.cos(a), z - 0.72 * math.sin(a)
        with frame(p, cx, cz, math.degrees(a) + 90, y):
            p.box(0, 0, 0, 0.44, 0.46, 0.42, chair, bevel=0.04, seg=1, cell='satin')
            p.box(0, 0.46, 0.18, 0.44, 0.5, 0.07, chair, bevel=0.03, seg=1, cell='satin')


# ====================================================================== Premium Burger House (green / brass / brick)
def premiumHouse():
    B = Biz('premiumHouse', 4, 3)
    GR, GR_D, BR, ST, BRK = '#1f5e48', '#143f31', '#e6b445', '#f2e8d6', '#b8553a'
    hx, hz, W, D, H = 0.0, -2.9, 7.6, 4.6, 4.3
    # ---- s1: brick house: stone base and cornice, tall framed windows, green door, sign, sconces, topiaries
    p = B.p(1)
    with frame(p, hx, hz):
        K.tiled_box(p, 0, 0, 0, W, H, D, 'brick', BRK, T=2.0)
        p.box(0, 0, 0, W + 0.1, 0.55, D + 0.1, ST, bevel=0.03, seg=1)
        for sx in (-1, 1):
            p.box(sx * (W / 2 - 0.2), 0.55, D / 2 + 0.03, 0.4, H - 0.55, 0.1, ST)
        for x in (-2.55, -1.35, 1.35, 2.55):
            K.window(p, x, 0.9, D / 2 + 0.03, 0.85, 2.3, 'lit', frame_c=ST, mull=(2, 3), lintel=ST)
        p.box(0, 0.55, D / 2 + 0.06, 1.7, 3.1, 0.1, ST)
        K.door(p, 0, 0.55, D / 2 + 0.12, 1.2, 2.3, GR, frame_c=BR, double=True, step=False)
        p.box(0, 0, D / 2 + 0.45, 2.0, 0.28, 0.8, ST, bevel=0.03, seg=1)
        p.box(0, 0, D / 2 + 0.9, 2.4, 0.14, 0.6, ST, bevel=0.02, seg=1)
        K.sign_box(p, 0, 3.0, D / 2 + 0.12, 3.6, 0.9, 'sg_house', frame_c=BR, depth=0.12)
        for sx in (-1, 1):
            p.box(sx * 1.15, 2.0, D / 2 + 0.2, 0.14, 0.2, 0.2, BR, cell='metal')
            p.sphere(sx * 1.15, 2.35, D / 2 + 0.28, 0.13, WHITE, seg=8, rings=4, cell='g_warm', mat=1, ao=False)
        K.cornice(p, -W / 2, W / 2, H, D / 2, ST, depth=0.4, h=0.35)
        p.box(0, H, 0, W + 0.2, 0.5, D + 0.2, ST, bevel=0.05, seg=1, cell='satin')
        p.box(0, H + 0.5, 0, W - 0.2, 0.04, D - 0.2, '#5d6f66')
    for sx in (-1, 1):
        topiary(p, hx + sx * 2.0, hz + D / 2 + 1.0)
    B.staff(1, 'waiter', hx + 1.0, hz + D / 2 + 0.6)
    # ---- s2: terrace decks with brass railings, dining tables, green parasols, gold burger emblem on the roof
    p = B.p(2)
    for sx in (-1, 1):
        x0, x1 = (-5.3, -1.4) if sx < 0 else (1.4, 5.3)
        deck(p, x0, -0.5, x1, 3.6, 'herring', '#c88a52', edge=GR_D, h=0.32, seed=7)
        pts = [(x1 if sx < 0 else x0, 3.55), (x0 if sx < 0 else x1, 3.55), (x0 if sx < 0 else x1, -0.45)]
        with frame(p, 0, 0, 0, 0.32):
            railing(p, pts, 0.85, BR, post_c=GR)
        for zz in (0.6, 2.4):
            dining_table(p, (x0 + x1) / 2 - 0.9, zz, chair=GR, y=0.32)
        K.umbrella(p, (x0 + x1) / 2 + 0.8, 1.5, 2.2, 1.15, GR, ST, n=8, y=0.32, finial=BR)
    with frame(p, hx, hz):
        p.box(0, H + 0.5, D / 2 - 0.4, 1.4, 0.3, 0.8, GR, bevel=0.04, seg=1)
    B.icon(2, 'gold_burger', lambda q: ic_burger(q, 1.2, gold=True), hx, H + 0.8, hz + D / 2 - 0.4, until=3)
    # ---- s3: green entrance canopy on brass poles, red carpet, brass rope posts
    p = B.p(3)
    with frame(p, hx, hz + D / 2):
        p.box(0, 2.95, 1.6, 2.2, 0.22, 3.2, GR, bevel=0.06, seg=2, cell='satin')
        p.box(0, 2.9, 3.18, 2.24, 0.12, 0.06, BR, cell='metal')
        for sx in (-1, 1):
            for zz in (1.4, 3.05):
                p.cyl(sx * 1.0, 0, zz, 0.06, 2.95, BR, seg=8, cell='metal')
        p.box(0, 0.0, 3.1, 1.3, 0.04, 5.0, '#c8232c', cell='satin')
        for sx in (-1, 1):
            for zz in (2.2, 3.9, 5.6):
                p.cyl(sx * 0.95, 0, zz, 0.12, 0.05, BR, seg=10, cell='metal')
                p.cyl(sx * 0.95, 0, zz, 0.035, 0.9, BR, seg=6, cell='metal')
                p.sphere(sx * 0.95, 0.93, zz, 0.07, BR, seg=6, rings=3, cell='metal')
            for za, zb in ((2.2, 3.9), (3.9, 5.6)):
                mid = (sx * 0.95, 0.66, (za + zb) / 2)
                beam(p, (sx * 0.95, 0.86, za), mid, 0.03, '#c8232c', seg=4, cell='satin')
                beam(p, mid, (sx * 0.95, 0.86, zb), 0.03, '#c8232c', seg=4, cell='satin')
    B.staff(3, 'doorman', hx - 1.4, hz + D / 2 + 3.4)
    # ---- s4: rooftop garden (planters, small trees, lights) + giant gold burger on a brass plinth
    p = B.p(4)
    with frame(p, hx, hz, 0, H + 0.54):
        for sx in (-1, 1):
            K.planter(p, sx * 2.8, 0.0, 1.2, 3.2, ST, LEAF, y=0.0, h=0.4, flowers=['#ff5a8a', '#ffd23f', WHITE])
        tree(p, -2.8, -1.0, 0.7)
        tree(p, 2.8, 1.0, 0.7)
        p.cyl(0, 0, -0.4, 1.0, 0.5, GR, seg=16, cell='satin')
        p.cyl(0, 0.5, -0.4, 0.85, 0.12, BR, seg=16, cell='metal')
        lights(p, [(-3.5, 2.1), (3.5, 2.1)], 2.0, post=GR_D, n=10)
    B.icon(4, 'gold_burger_giant', lambda q: ic_burger(q, 2.4, gold=True), hx, H + 0.54 + 0.62, hz - 0.4)
    return B


# ====================================================================== Pizza Forno (green / white / red, terracotta)
def oven(p, x, z, y=0.0, s=1.0, TERRA='#e0683e'):
    p.box(x, y, z, 1.9 * s, 0.75 * s, 1.9 * s, '#e9dcc8', bevel=0.05, seg=1)
    p.lathe([(0, 0), (0.85 * s, 0), (0.85 * s, 0.1 * s), (0.8 * s, 0.4 * s), (0.62 * s, 0.75 * s),
             (0.32 * s, 0.95 * s), (0, 1.0 * s)], x, y + 0.75 * s, z, TERRA, seg=16, cell='matte')
    p.box(x, y + 0.75 * s, z + 0.66 * s, 0.7 * s, 0.55 * s, 0.3 * s, '#2a1a14', bevel=0.12 * s, seg=3)
    p.box(x, y + 0.8 * s, z + 0.8 * s, 0.56 * s, 0.32 * s, 0.03, '#ff9a2a', mat=1, cell='g_orange', ao=False)
    p.cyl(x + 0.35 * s, y + 1.5 * s, z - 0.35 * s, 0.13 * s, 0.9 * s, '#b8b8c0', seg=8, cell='metal')
    p.cyl(x + 0.35 * s, y + 2.4 * s, z - 0.35 * s, 0.18 * s, 0.08 * s, DARK, seg=8)


def pizza():
    B = Biz('pizza', 4, 3)
    GN, GN_D, RD, CR, TR = '#2f9e4f', '#1f7a3a', '#e03a2e', '#fff0d8', '#e0683e'
    px, pz, W, D, H = -1.0, -3.0, 6.6, 4.2, 3.2
    # ---- s1: pizzeria with terracotta gable roof, green/white awning, sign + wood-fired dome oven
    p = B.p(1)
    with frame(p, px, pz):
        p.box(0, 0, 0, W, H, D, CR, bevel=0.05, seg=1)
        p.box(0, 0, 0, W + 0.06, 0.5, D + 0.06, GN_D, bevel=0.02, seg=1)
        K.window(p, -1.7, 0.7, D / 2 + 0.05, 1.9, 1.5, 'shop', frame_c=GN, mull=(2, 1))
        K.window(p, 1.9, 0.9, D / 2 + 0.05, 1.3, 1.3, 'lit', frame_c=GN, mull=(2, 2), shutters=GN)
        K.door(p, 0.4, 0, D / 2 + 0.04, 1.0, 2.2, GN, frame_c=WHITE)
        K.awning(p, -1.2, 2.55, D / 2 + 0.6, 3.6, 1.1, GN, WHITE, n=8, drop=0.4)
        K.gable_roof(p, 0, 0, W, D, H, 1.5, 0.4, TR, CR)
        K.sign_box(p, 0, H + 0.25, D / 2 + 0.45, 3.6, 0.9, 'sg_pizza', frame_c=WHITE, depth=0.12)
        p.box(W / 2 - 1.0, H + 0.4, -0.8, 0.6, 1.9, 0.6, '#c95c34', bevel=0.04, seg=1)
        p.box(W / 2 - 1.0, H + 2.3, -0.8, 0.74, 0.14, 0.74, DARK)
    oven(p, 3.9, -2.6, s=1.0, TERRA=TR)
    table_set(p, 2.8, 0.7, top=RD, chair=GN, chairs=2)
    chalkboard(p, -3.9, 0.6, 20)
    B.staff(1, 'chef', 3.9, -1.3)
    # ---- s2: second awning (red/white), checker tablecloth tables, pizza slice on the roof ridge
    p = B.p(2)
    with frame(p, px, pz + D / 2):
        K.awning(p, 1.9, 2.55, 0.6, 1.9, 1.1, RD, WHITE, n=5, drop=0.4)
    deck(p, -5.3, 0.0, 5.3, 5.3, 'cobble', '#f2d8b8', seed=8)
    for x, z in ((-3.4, 1.6), (-0.2, 2.2), (3.0, 1.6), (-1.8, 4.2), (1.6, 4.3)):
        p.cyl(x, 0.06, z, 0.46, 0.72, RD, seg=4, r2=0.46, phase=math.pi / 4, cell='satin')
        p.box(x, 0.78, z, 0.66, 0.02, 0.66, WHITE, R=rot(45), pos=(x, 0.78, z), cell='satin')
        for a in (0.4, 0.4 + math.pi):
            cx, cz = x + 0.65 * math.cos(a), z - 0.65 * math.sin(a)
            with frame(p, cx, cz, math.degrees(a) + 90, 0.06):
                p.box(0, 0.42, 0, 0.42, 0.05, 0.4, GN, cell='satin')
                for sx in (-1, 1):
                    p.box(sx * 0.17, 0, 0, 0.04, 0.42, 0.36, GN_D)
                p.box(0, 0.47, 0.18, 0.42, 0.42, 0.05, GN, cell='satin')
    B.icon(2, 'pizza', lambda q: ic_pizza(q, 1.4, R=rot(0, 70), pos=(0, 0.6, 0)), px, H + 1.6, pz, until=3)
    # ---- s3: wooden pergola with vines and string lights over the patio
    p = B.p(3)
    posts = [(-5.0, 0.4), (-5.0, 5.0), (5.0, 5.0), (5.0, 0.4), (0.0, 5.0)]
    for x, z in posts:
        p.box(x, 0.06, z, 0.22, 2.8, 0.22, WOOD, bevel=0.02, seg=1, cell='satin')
    for z in (0.4, 5.0):
        p.box(0, 2.86, z, 10.4, 0.22, 0.2, WOOD, bevel=0.02, seg=1, cell='satin')
    for x in [(-5.0 + 1.25 * i) for i in range(9)]:
        p.box(x, 3.08, 2.7, 0.12, 0.14, 5.0, WOOD_D, cell='satin')
    from .town_props import blob
    for i, (x, z) in enumerate(((-4.6, 0.6), (-2.2, 4.8), (1.0, 0.5), (4.4, 4.6), (4.7, 1.6), (-4.8, 3.2))):
        blob(p, x, 3.15, z, 0.55, LEAF if i % 2 else LEAF_L, seed=20 + i, seg=8, rings=4, sy=0.55)
    for z in (1.4, 2.7, 4.0):
        K.string_lights(p, (-5.0, 3.0, z), (5.0, 3.0, z), 0.4, n=12)
    # ---- s4: giant pizza slice sign on a mast, chimney smoke, second oven on the patio
    p = B.p(4)
    with frame(p, px, pz):
        steam(p, W / 2 - 1.0, H + 2.8, -0.8, 1.3, 4)
        p.box(-1.6, H + 0.6, -0.4, 0.5, 0.5, 0.5, DARK, bevel=0.03, seg=1)
        p.cyl(-1.6, H + 1.1, -0.4, 0.1, 1.6, CHROME, seg=8, cell='chrome')
    B.icon(4, 'pizza_giant', lambda q: ic_pizza(q, 3.0, R=rot(0, 72), pos=(0, 1.2, 0)), px - 1.6, H + 2.4,
           pz - 0.4)
    oven(p, -4.0, -0.5, s=0.75, TERRA=TR)
    return B


# ====================================================================== Sweet Bakery (pink / chocolate / cream)
def bakery():
    B = Biz('bakery', 4, 3)
    PK, PK_D, CH, CR, MI = '#ffb3cf', '#ff7aa8', '#7a4128', '#fff3e0', '#9be7d6'
    bx, bz, W, D, H = -0.6, -3.0, 6.6, 4.2, 3.4
    # ---- s1: cream shop, chocolate frosting cornice with icing drips, pink striped awning, cake window
    p = B.p(1)
    with frame(p, bx, bz):
        p.box(0, 0, 0, W, H, D, CR, bevel=0.05, seg=1)
        p.box(0, 0, 0, W + 0.06, 0.5, D + 0.06, PK_D, bevel=0.02, seg=1)
        for sx in (-1, 1):
            p.box(sx * (W / 2 - 0.12), 0.5, D / 2 + 0.03, 0.26, H - 0.5, 0.06, PK)
        p.plane_uv(-1.15, 0.65, D / 2 - 0.05, 3.0, 1.6, 'cake_win', mat=1)
        for x in (-2.65, 0.35):
            p.box(x, 0.6, D / 2 + 0.03, 0.12, 1.75, 0.08, WHITE)
        p.box(-1.15, 0.6, D / 2 + 0.03, 3.12, 0.1, 0.1, WHITE)
        p.box(-1.15, 2.3, D / 2 + 0.03, 3.12, 0.1, 0.08, WHITE)
        K.door(p, 1.6, 0, D / 2 + 0.04, 1.0, 2.25, CH, frame_c=WHITE)
        K.awning(p, -0.4, 2.75, D / 2 + 0.7, W - 0.6, 1.2, PK, WHITE, n=12, drop=0.45)
        rbox(p, 0, H, 0, W + 0.4, 0.55, D + 0.4, 0.25, CH, cell='gloss')
        for i in range(26):
            t = (i + 0.5) / 26
            x = -W / 2 - 0.15 + t * (W + 0.3)
            p.sphere(x, H + 0.02, D / 2 + 0.2, 0.15 + 0.05 * (i % 3 == 0), CR, seg=6, rings=3, sy=1.5, cell='gloss')
        rbox(p, 0, H + 0.55, 0, W + 0.1, 0.12, D + 0.1, 0.22, CR, cell='gloss')
        p.box(0, H + 0.67, 0, W - 0.4, 0.03, D - 0.4, '#ffd1e2')
        sprinkles(p, 0, H + 0.69, 0, 1.75, 2.4, 26, lift=0.0)
        K.sign_box(p, -0.3, H - 0.65, D / 2 + 0.12, 3.4, 0.62, 'sg_bakery', frame_c=WHITE, depth=0.1)
    bench(p, -3.7, -0.2, 0, wood=PK_D, metal=CH)
    for i, x in enumerate((2.9, 3.6)):
        p.box(x, 0, -0.3 - i * 0.2, 0.62, 0.36 + i * 0.36, 0.5, WOOD, bevel=0.02, seg=1)
    B.staff(1, 'barista', 1.6, bz + D / 2 + 0.7)
    # ---- s2: pastel cake display cart, flower pots, cupcake on the roof
    p = B.p(2)
    with frame(p, 3.6, 1.2, -15):
        p.box(0, 0.25, 0, 1.8, 0.8, 0.9, MI, bevel=0.05, seg=2, cell='gloss')
        p.box(0, 1.05, 0, 1.9, 0.06, 1.0, WHITE)
        for i, c in enumerate((PK, '#ffe9b0', '#c9a2ff')):
            p.cyl(-0.55 + i * 0.55, 1.11, 0, 0.22, 0.28, c, seg=12, cell='satin')
            p.cyl(-0.55 + i * 0.55, 1.39, 0, 0.23, 0.05, WHITE, seg=12, cell='gloss')
            p.sphere(-0.55 + i * 0.55, 1.47, 0, 0.05, '#e8283a', seg=6, rings=3, cell='gloss')
        from .biz_kit import wheels
        wheels(p, 0, 0, 1.9, 0.26)
        K.umbrella(p, 0.3, -0.2, 1.3, 1.15, PK, WHITE, n=10, y=1.05)
    for x in (-5.0, 0.9):
        round_planter(p, x, 0.2, 0.42, pot=PK, flowers=['#ffffff', '#ffd23f'])
    p.box(bx + 1.6, H + 0.69, bz - 0.3, 0.8, 0.2, 0.8, CH, bevel=0.04, seg=1)
    B.icon(2, 'cupcake', lambda q: ic_cupcake(q, 1.3), bx + 1.6, H + 0.89, bz - 0.3, until=3)
    # ---- s3: pink café corner (side room) with tables, chimney with steam
    p = B.p(3)
    with frame(p, 4.25, -2.4):
        p.box(0, 0, 0, 2.0, 2.9, 3.4, PK, bevel=0.05, seg=1, cell='satin')
        K.window(p, 0, 0.8, 1.72, 1.3, 1.4, 'lit', frame_c=WHITE, mull=(2, 2))
        rbox(p, 0, 2.9, 0, 2.3, 0.3, 3.7, 0.2, CH, cell='gloss')
        scallops(p, -1.1, 1.1, 2.95, 1.86, 6, [WHITE], r=0.16)
    deck(p, -5.3, 1.2, 5.3, 5.3, 'checker_soft', '#ffe0ec', edge=PK_D, seed=9)
    for x, z, umb in ((-3.4, 2.7, (PK, WHITE)), (0.0, 3.4, (MI, WHITE)), (3.4, 3.2, (PK, WHITE))):
        table_set(p, x, z, top=WHITE, chair=PK_D, umb=umb, chairs=2, y=0.06)
    with frame(p, bx, bz):
        p.box(-2.3, H + 0.67, -1.0, 0.6, 1.3, 0.6, CR, bevel=0.03, seg=1)
        p.box(-2.3, H + 1.97, -1.0, 0.74, 0.14, 0.74, CH)
        steam(p, -2.3, H + 2.35, -1.0, 1.1, 3)
    # ---- s4: giant 3-tier cake on the roof, string lights
    p = B.p(4)
    with frame(p, bx + 0.6, bz - 0.2, 0, H + 0.69):
        p.cyl(0, 0, 0, 1.4, 0.18, WHITE, seg=24, cell='gloss')
        p.torus(0, 0.12, 0, 1.4, 0.07, PK, seg=24, seg2=4, cell='gloss')
    B.icon(4, 'cake', lambda q: ic_cake3(q, 1.75), bx + 0.6, H + 0.87, bz - 0.2)
    lights(p, [(-5.2, 1.3), (-5.2, 5.2), (5.2, 5.2)], 3.0, post=CH, bulb='g_pink')
    return B


BUILDERS = [premiumHouse, pizza, bakery]
