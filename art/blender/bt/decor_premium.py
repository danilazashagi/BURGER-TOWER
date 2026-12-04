"""Premium Restaurant decor: walnut, black/gold marble, brass, warm dim spots, wine, white linen."""
import math

import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

from . import decor_conv as C
from .decor_kit import (SERIF, TAU, Part, _text, band, bar, disc, frame_picture, glass_bottle, mix, panel,
                        plate_stack, rbox, rot, top_decal, uvq)

WALNUT, WALNUT_D, BRASS = '#6b3f26', '#4a2a19', '#d8ab45'
WALL_X = 30.0
FLOOR = C.FLOOR_Y
CY = C.COUNTER_Y

CONV = C.ConvPal(rail='#2b2522', cap=BRASS, panel_c=WALNUT_D, slot='#1a1412', hub=BRASS, bolt_c=BRASS, leg='#2b2522',
                 rail_cell='gloss', cap_cell='brass', panel_cell='wood', motor='#2b2522', motor_cell='gloss',
                 wear='#f3eadb')
CTR = C.CtrPal(body=WALNUT_D, top='#1e1c1d', nose=BRASS, door=WALNUT, handle_c=BRASS, kick='#141012', back='#2b2522',
               body_cell='wood', top_cell='gloss', nose_cell='brass', door_cell='wood', plain_top=True,
               door_region='pr_wood')

GLOW = {'diningTable', 'floorLamp', 'ctrA', 'ctrB', 'ctrC', 'lamp', 'wall'}


# ====================================================================== textures
def textures(T):
    T.wood('pr_wood', '#7a4a2c', '#4a2a19', w=128, h=192, seed=11, planks=0)
    T.wood('pr_panel', '#6b3f26', '#3e2314', w=192, h=192, seed=12)
    T.marble('pr_marble', '#f4f1ea', '#c9c3b6', '#d8ab45', w=128, h=128, seed=7)

    def wine_label(bg, fg, crest, name):
        def draw(im, d, W, H):
            d.rectangle((0, 0, W, H), fill='#3a0d1a' if bg == 'red' else '#1d3a24')
            for cx in (W * 0.25, W * 0.75):
                d.rounded_rectangle((cx - W * 0.18, H * 0.12, cx + W * 0.18, H * 0.88), 6, fill='#f6ead2',
                                    outline=crest, width=4)
                d.ellipse((cx - W * 0.05, H * 0.2, cx + W * 0.05, H * 0.42), outline=crest, width=4)
                _text(im, name, cx, H * 0.6, SERIF, W * 0.3, H * 0.16, fg, 0.0)
                d.line((cx - W * 0.1, H * 0.74, cx + W * 0.1, H * 0.74), fill=crest, width=3)
        return draw
    T.poster('lb_wine_red', 192, 96, wine_label('red', '#5a1020', BRASS, 'GRAND CRU'))
    T.poster('lb_wine_green', 192, 96, wine_label('green', '#1d3a24', '#9b1b30', 'RESERVE'))

    def rack(im, d, W, H):
        """Wine rack cubbies with bottle ends (5 x 8 cells)."""
        d.rectangle((0, 0, W, H), fill='#4a2a19')
        cw, ch = W / 5, H / 8
        rng = np.random.default_rng(5)
        for r in range(8):
            for c in range(5):
                x0, y0 = c * cw + 6, r * ch + 6
                d.rectangle((x0, y0, x0 + cw - 12, y0 + ch - 12), fill='#1a0f0a')
                d.line((x0, y0, x0 + cw - 12, y0), fill='#2a1a10', width=4)
                if (r * 7 + c * 3) % 5:
                    cx, cy = x0 + (cw - 12) / 2, y0 + (ch - 12) / 2
                    R = min(cw, ch) * 0.34
                    d.ellipse((cx - R, cy - R, cx + R, cy + R), fill='#2e0d18' if rng.random() < 0.6 else '#1d3a24')
                    d.ellipse((cx - R * 0.7, cy - R * 0.85, cx + R * 0.2, cy - R * 0.2), fill='#6a3a48')
                    d.ellipse((cx - R * 0.35, cy - R * 0.35, cx + R * 0.35, cy + R * 0.35),
                              fill=BRASS if rng.random() < 0.5 else '#9b1b30')
    T.poster('pr_rack', 160, 256, rack, rough=0.35)

    def painting(im, d, W, H):
        t = np.linspace(0, 1, H)[:, None, None]
        sky = np.array([255, 214, 150]) * (1 - t) + np.array([232, 150, 90]) * t
        im.paste(Image.fromarray(np.broadcast_to(sky, (H, W, 3)).astype(np.uint8)))
        d = ImageDraw.Draw(im)
        for k, (c, y0, amp) in enumerate((('#9b6a4a', 0.45, 0.08), ('#5f6e4a', 0.58, 0.06), ('#2f5d50', 0.72, 0.05))):
            pts = [(0, H)] + [(x, H * (y0 + amp * math.sin(x / W * 6 + k * 1.7))) for x in range(0, W + 8, 8)] + [(W, H)]
            d.polygon(pts, fill=c)
        d.ellipse((W * 0.62, H * 0.16, W * 0.76, H * 0.3), fill='#fff0c8')
        for k in range(4):  # cypress trees
            x = W * (0.15 + k * 0.08)
            d.ellipse((x - 10, H * 0.5, x + 10, H * 0.78), fill='#1f3d30')
        im2 = im.filter(ImageFilter.GaussianBlur(1.2))
        im.paste(im2)
    T.poster('pr_painting', 256, 192, painting, rough=0.5)

    def portrait(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#2a1a14')
        d.ellipse((W * 0.2, H * 0.08, W * 0.8, H * 0.92), fill='#3a2620')
        T.paste_burger(im, W // 2, int(H * 0.5), int(W * 0.74))
        d = ImageDraw.Draw(im)
        d.ellipse((W * 0.2, H * 0.08, W * 0.8, H * 0.92), outline=BRASS, width=6)
    T.poster('pr_portrait', 160, 208, portrait, rough=0.5)

    def menu(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#f6ead2')
        d.rectangle((8, 8, W - 8, H - 8), outline=BRASS, width=4)
        _text(im, 'MENU', W / 2, H * 0.14, SERIF, W * 0.6, H * 0.1, '#3a0d1a', 0.0)
        for k in range(5):
            d.line((W * 0.18, H * (0.32 + k * 0.12), W * 0.82, H * (0.32 + k * 0.12)), fill='#8a6a4a', width=4)
    T.poster('pr_menu', 96, 128, menu, rough=0.7)

    def shade(im, d, W, H):
        g = Image.new('RGB', (W, H), '#ffd9a0')
        gd = ImageDraw.Draw(g)
        for k in range(0, W, 16):
            gd.line((k, 0, k, H), fill='#f5c27a', width=5)
        im.paste(g.filter(ImageFilter.GaussianBlur(1)))
    T.glow_panel('pr_shade', 128, 64, shade)


# ====================================================================== small props
def wine_glass(p, x, y, z, wine=True, s=1.0):
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    p.lathe(S([(0, 0), (0.22, 0), (0.03, 0.05), (0.03, 0.58), (0.16, 0.68), (0.24, 0.88), (0.22, 1.08), (0.0, 0.7)]),
            x, y, z, '#e8f4ff', seg=8, cell='glass')
    if wine:
        p.lathe(S([(0, 0.68), (0.15, 0.7), (0.21, 0.84), (0, 0.84)]), x, y, z, '#8a1027', seg=8, cell='gloss')


def candle(p, x, y, z, glow=True):
    p.lathe([(0, 0), (0.2, 0), (0.22, 0.04), (0.08, 0.1), (0.06, 0.3), (0.16, 0.36), (0.14, 0.4), (0, 0.4)], x, y, z,
            BRASS, seg=8, cell='brass')
    p.cyl(x, y + 0.38, z, 0.1, 0.5, '#fff4dc', seg=6, cell='satin')
    p.sphere(x, y + 0.98, z, 0.07, '#ffffff', seg=5, rings=3, sy=1.8, cell='g_warm' if glow else 'satin',
             mat=1 if glow else 0)


def cloche(p, x, y, z):
    p.lathe([(0, 0), (0.85, 0), (0.86, 0.05), (0.75, 0.08), (0, 0.08)], x, y, z, '#e6ebf0', seg=14, cell='chrome')
    p.lathe([(0.74, 0.08), (0.72, 0.3), (0.55, 0.6), (0.3, 0.74), (0, 0.78)], x, y, z, '#eef2f6', seg=14,
            cell='chrome')
    p.lathe([(0.1, 0), (0.06, 0.08), (0.12, 0.14), (0, 0.2)], x, y + 0.76, z, BRASS, seg=6, cell='brass')


def mills(p, x, y, z):
    for dx, c in ((-0.2, '#3a2418'), (0.2, '#b07a4a')):
        p.lathe([(0, 0), (0.13, 0), (0.12, 0.3), (0.08, 0.45), (0.12, 0.7), (0.1, 0.82), (0, 0.88)], x + dx, y, z,
                [c, c, c, c, c, BRASS], seg=8, cell='gloss')


def charcuterie(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    rbox(p, 0, 0, 0, 1.8, 0.12, 1.0, '#c48a50', bev=0.04, seg=1, cell='wood', pos=tuple(o), R=R)
    for i in range(4):
        s = o + R @ Vector((-0.55 + i * 0.18, 0.12 + i * 0.012, -0.15))
        p.cyl(0, 0, 0, 0.24, 0.04, '#b8323a', seg=8, cell='satin', pos=tuple(s), R=R @ rot(0, 0, 15))
    c = o + R @ Vector((0.25, 0.12, 0.15))
    p.prism([(c.x - 0.25, c.z - 0.15), (c.x + 0.25, c.z - 0.15), (c.x, c.z + 0.2)], c.y, 0.22, '#ffd166', cell='satin')
    for i in range(6):
        g = o + R @ Vector((0.55 + (i % 3) * 0.12, 0.2 + (i // 3) * 0.1, -0.2 + (i % 2) * 0.1))
        p.sphere(g.x, g.y, g.z, 0.08, '#5b2a6e', seg=5, rings=3, cell='gloss', ao=False)


def copper_pot(p, x, y, z):
    p.lathe([(0, 0), (0.55, 0), (0.6, 0.06), (0.6, 0.55), (0.64, 0.6), (0.58, 0.6), (0, 0.5)], x, y, z, '#c8743a', seg=12,
            cell='brass')
    bar(p, (x + 0.6, y + 0.5, z), (x + 1.3, y + 0.56, z), 0.045, BRASS, seg=5, cell='brass')


# ====================================================================== counters
def ctr_a():
    p = C.counter(CTR, name='ctrA')
    glass_bottle(p, 6.4, CY, -2.4, '#3a0d1a', BRASS, 'lb_wine_red')
    glass_bottle(p, 6.9, CY, -1.9, '#1d3a24', '#9b1b30', 'lb_wine_green')
    wine_glass(p, 6.5, CY, -1.2)
    wine_glass(p, 7.0, CY, -0.8, wine=False)
    charcuterie(p, 8.8, CY, 1.8, yaw=23)
    candle(p, 6.6, CY, 2.4)
    p.box(10.0, CY, -2.0, 0.1, 0.9, 0.7, BRASS, cell='brass')  # menu easel
    panel(p, 9.94, CY + 0.06, -2.0, 0.6, 0.8, 'pr_menu', face='-x')
    return p


def ctr_b():
    p = C.counter(CTR, name='ctrB')
    cloche(p, 7.4, CY, -1.2)
    mills(p, 6.4, CY, 1.6)
    copper_pot(p, 9.4, CY, 1.4)
    candle(p, 9.8, CY, -2.4)
    plate_stack(p, 9.6, CY, -0.6, n=4, rim=BRASS)
    return p


def ctr_c():
    p = C.counter(CTR, name='ctrC')
    charcuterie(p, 7.0, CY, 0, yaw=11)
    glass_bottle(p, 9.4, CY, -2.0, '#3a0d1a', BRASS, 'lb_wine_red')
    # ice bucket with a bottle
    p.lathe([(0, 0), (0.32, 0), (0.4, 0.62), (0.42, 0.66), (0, 0.6)], 9.9, CY, 0.4, '#e6ebf0', seg=10, cell='chrome')
    glass_bottle(p, 9.9, CY + 0.1, 0.4, '#1d3a24', BRASS, None, s=0.8)
    wine_glass(p, 9.0, CY, 2.4)
    wine_glass(p, 9.4, CY, 2.8)
    candle(p, 6.4, CY, 2.6)
    return p


# ====================================================================== floor decor
def wine_rack():
    p = Part('wineRack')
    W, H, D = 4.6, 8.4, 1.6
    rbox(p, 0, 0, 0, W, H, D, WALNUT_D, bev=0.08, seg=1, cell='wood')
    rbox(p, 0, H, 0, W + 0.3, 0.3, D + 0.2, WALNUT, bev=0.08, seg=1, cell='wood')
    p.box(0, 0, 0, W + 0.2, 0.3, D + 0.1, '#2a1a10', cell='wood')
    panel(p, 0, 0.5, D / 2 + 0.002, W - 0.3, H - 0.8, 'pr_rack', face='+z')
    # a few bottles pulled out (necks + foil) so the rack is not flat, brass label rail
    for k, (c, r) in enumerate(((1, 6), (3, 3), (0, 1), (4, 4), (2, 7))):
        x = (c - 2) * (W - 0.3) / 5
        y = 0.5 + (r + 0.5) * (H - 0.8) / 8
        p.lathe([(0, 0), (0.15, 0), (0.15, 0.5), (0.06, 0.75), (0.05, 1.0), (0, 1.02)], 0, 0, 0,
                ['#2e0d18', '#2e0d18', '#2e0d18', '#2e0d18', BRASS], seg=6, cell='glass', pos=(x, y, D / 2 - 0.4),
                R=rot(0, 90))
    for k in range(3):
        p.box(0, 0.42 + k * 2.6, D / 2 + 0.02, W - 0.3, 0.06, 0.04, BRASS, cell='brass', ao=False)
    return p


def plant():
    p = Part('plant')
    p.lathe([(0, 0), (1.0, 0), (1.22, 1.8), (1.32, 1.9), (1.3, 2.0), (1.1, 2.0), (0, 1.8)], 0, 0, 0,
            ['#1c1a1b', '#1c1a1b', BRASS, BRASS, '#3a2418', '#3a2418'], seg=12, cell='gloss')
    greens = ['#2f8f46', '#3fae55', '#5cc46a', '#28743a']
    for i in range(10):  # leaf clusters (slightly flattened)
        a = i * 2.4
        rr = 0 if i == 0 else 0.7 + (i % 3) * 0.25
        p.sphere(math.cos(a) * rr, 3.1 + (i % 4) * 0.6, math.sin(a) * rr, 0.88 - (i % 3) * 0.1, greens[i % 4], seg=10,
                 rings=6, sy=0.9, cell='satin')
    for k in range(5):  # stems
        a = k * 1.25
        bar(p, (0, 1.9, 0), (math.cos(a) * 0.6, 3.2, math.sin(a) * 0.6), 0.05, '#3a5a2a', seg=4, cell='matte')
    return p


def dining_table():
    p = Part('diningTable')
    p.lathe([(0, 0), (0.7, 0), (0.72, 0.1), (0.3, 0.3), (0.18, 0.6), (0.18, 4.2), (0, 4.2)], 0, 0, 0, WALNUT_D, seg=10,
            cell='wood')
    # tablecloth: top + draped skirt with a soft hem
    p.lathe([(0, 4.42), (1.95, 4.42), (2.05, 4.35), (2.08, 3.6), (2.12, 3.35), (2.0, 3.35), (0, 4.0)], 0, 0, 0,
            '#fffaf0', seg=18, cell='matte')
    for s in (-1, 1):
        # place setting: charger + plate, knife & fork, wine glass, napkin
        p.cyl(s * 0.95, 4.42, 0, 0.5, 0.03, BRASS, seg=12, cell='brass')
        p.lathe([(0, 0), (0.42, 0), (0.44, 0.05), (0, 0.03)], s * 0.95, 4.45, 0, '#ffffff', seg=12, cell='ceramic')
        for dz in (-0.62, 0.62):
            p.box(s * 0.95, 4.43, dz, 0.7, 0.015, 0.07, '#e6ebf0', cell='chrome', ao=False)
        wine_glass(p, s * 0.45, 4.42, 0.65 * s)
        p.prism([(s * 1.05 - 0.15, -0.1), (s * 1.05 + 0.15, -0.1), (s * 1.05, 0.15)], 4.5, 0.28, '#9b1b30', cell='satin')
        # upholstered chair (velvet seat + back, walnut legs, brass caps)
        x = s * 3.0
        rbox(p, x, 2.75, 0, 1.6, 0.4, 1.6, '#7a1a2c', bev=0.14, seg=2, cell='satin')
        rbox(p, x + s * 0.7, 3.05, 0, 0.3, 3.0, 1.6, WALNUT, bev=0.1, seg=1, cell='wood')
        rbox(p, x + s * 0.52, 3.3, 0, 0.12, 2.3, 1.3, '#7a1a2c', bev=0.05, seg=1, cell='satin')
        for dx, dz in ((-0.6, -0.6), (0.6, -0.6), (-0.6, 0.6), (0.6, 0.6)):
            p.cyl(x + dx, 0.12, dz, 0.09, 2.65, WALNUT_D, seg=6, r2=0.07, cell='wood')
            p.cyl(x + dx, 0, dz, 0.1, 0.12, BRASS, seg=6, cell='brass')
    candle(p, 0, 4.42, 0)
    p.sphere(0, 4.42, 0.55, 0.2, '#e8f4ff', seg=6, rings=3, sy=1.4, cell='glass')  # bud vase
    p.sphere(0, 4.95, 0.55, 0.12, '#c8233a', seg=6, rings=3, cell='satin')
    return p


def floor_lamp():
    p = Part('floorLamp')
    p.lathe([(0, 0), (0.62, 0), (0.7, 0.08), (0.55, 0.2), (0.12, 0.26), (0.08, 0.5)], 0, 0, 0, BRASS, seg=12,
            cell='brass')
    p.cyl(0, 0.4, 0, 0.07, 6.8, BRASS, seg=6, cell='brass', caps=False)
    p.sphere(0, 3.6, 0, 0.12, BRASS, seg=6, rings=3, cell='brass')
    # pleated shade: inner lit surface (glow) + outer fabric
    from .decor_kit import band as _band
    _band(p, 0, 7.0, 0, 0.9, 1.4, 'pr_shade', seg=16, r2=0.7, mat=1)
    p.lathe([(0.92, 0.0), (0.72, 1.42)], 0, 7.0, 0, '#f5dca0', seg=16, cell='matte', caps=False)
    p.torus(0, 7.0, 0, 0.92, 0.03, BRASS, seg=16, seg2=3, cell='brass')
    p.torus(0, 8.42, 0, 0.72, 0.03, BRASS, seg=16, seg2=3, cell='brass')
    return p


def lamp():
    p = Part('lamp')
    p.lathe([(0.15, 1.0), (0.3, 0.9), (0.95, 0.35), (1.05, 0)], 0, 0, 0, BRASS, seg=16, cell='brass', caps=False)
    p.torus(0, 0, 0, 1.05, 0.04, '#b8892f', seg=16, seg2=3, cell='brass')
    p.lathe([(1.03, 0.01), (0.92, 0.32), (0.28, 0.85)], 0, 0, 0, '#ffffff', seg=16, cell='g_warm', mat=1, caps=False)
    p.sphere(0, 0.12, 0, 0.3, '#ffffff', seg=10, rings=5, sy=0.8, cell='g_bulb', mat=1)
    p.cyl(0, 1.0, 0, 0.03, 6.0, '#2b2522', seg=5, cell='satin', caps=False)
    return p


def wall():
    p = Part('wall')
    M, x = 16.0, WALL_X - 0.2
    p.box(x, FLOOR, 0, 0.3, 4.6, M, WALNUT, cell='wood')
    for i in range(4):  # raised walnut panels with moulding
        z = -6 + i * 4
        rbox(p, x - 0.18, FLOOR + 0.6, z, 0.12, 3.4, 3.2, '#7d4a2c', bev=0.05, seg=1, cell='wood')
        panel(p, x - 0.245, FLOOR + 0.8, z, 2.8, 3.0, 'pr_panel', face='-x')
    p.box(x - 0.03, FLOOR + 4.6, 0, 0.36, 0.16, M, BRASS, cell='brass', ao=False)
    p.box(x - 0.03, FLOOR, 0, 0.36, 0.3, M, '#2a1a10', cell='wood', ao=False)
    # gold-framed painting + portrait, sconces with glowing shades
    frame_picture(p, x - 0.1, FLOOR + 9.5, 3.0, 5.0, 3.4, 'pr_painting', frame=BRASS, face='-x', border=0.3,
                  cell='brass', depth=0.2)
    frame_picture(p, x - 0.1, FLOOR + 9.0, -4.5, 1.6, 2.1, 'pr_portrait', frame=BRASS, face='-x', border=0.2,
                  cell='brass', depth=0.16)
    for z in (-1.5, 7.5):
        p.box(x - 0.1, FLOOR + 9, z, 0.2, 0.8, 0.3, BRASS, cell='brass')
        bar(p, (x - 0.15, FLOOR + 9.4, z), (x - 0.5, FLOOR + 9.55, z), 0.04, BRASS, seg=5, cell='brass')
        p.lathe([(0.4, 0), (0.25, 0.7)], x - 0.5, FLOOR + 9.6, z, '#ffffff', seg=10, cell='g_warm', mat=1, caps=False)
    return p


def build():
    return [C.conveyor_drive(CONV, name='conv'), C.conveyor(CONV, True, 'convLite'), ctr_a(), ctr_b(), ctr_c(),
            C.counter_lite(CTR), wine_rack(), plant(), dining_table(), floor_lamp(), lamp(), wall()]


LOD = {'conv': 'convLite', 'ctrA': 'ctrLite', 'ctrB': 'ctrLite', 'ctrC': 'ctrLite'}
