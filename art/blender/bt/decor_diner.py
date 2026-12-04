"""American Diner decor: b/w checker, teal + cherry red, chrome, neon, formica, jukebox."""
import math

import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

from . import decor_conv as C
from .decor_kit import (INTER, TAU, Part, _glow_text, _text, band, bar, bowl, condiment_caddy, disc, frame_picture,
                        glass_bottle, mix, mug, napkin_holder, panel, plate_stack, rbox, rot, salt_pepper,
                        squeeze_bottle, top_decal, tumbler, uvq, wall_clock)

TEAL, CHERRY, CHROME, RED = '#14b8a6', '#e21e3c', '#eef2f6', '#ff1744'
WALL_X = 30.0
FLOOR = C.FLOOR_Y
CY = C.COUNTER_Y

CONV = C.ConvPal(rail=CHROME, cap=RED, panel_c=TEAL, slot='#1d2328', hub='#f2f5f8', bolt_c='#f2f5f8', leg='#c9d3de',
                 rail_cell='chrome', cap_cell='gloss', panel_cell='gloss', motor=CHROME, motor_cell='chrome',
                 wear='#ffffff')
CTR = C.CtrPal(body=CHERRY, top='#f6fffd', nose=CHROME, door='#ff4560', handle_c='#f2f5f8', kick='#1d1d22',
               back=TEAL, body_cell='gloss', top_cell='gloss', nose_cell='chrome', door_cell='gloss',
               plain_top=True, back_region='di_checker')

GLOW = {'jukebox', 'ctrC', 'lamp', 'wall'}


# ====================================================================== textures
def textures(T):
    T.tiles('di_checker', 16, 2, lambda i, j: '#1d1d22' if (i + j) % 2 else '#f7f7f2', '#9a9a9a', w=512, h=64, gap=2,
            rough=0.15)
    T.label('lb_ketchup', RED, '#ffffff', 'KETCHUP', band='#ffffff', w=160, h=80)
    T.label('lb_mustard', '#ffc21c', RED, 'MUSTARD', band=RED, w=160, h=80)
    T.label('lb_cola', RED, '#ffffff', 'COLA', w=128, h=64)
    T.label('lb_root', '#6b3a1e', '#ffe0a0', 'ROOT BEER', w=128, h=64)
    T.label('lb_maple', '#c8742a', '#ffffff', 'MAPLE', w=128, h=64)
    T.label('lb_cup', '#ffffff', TEAL, 'DINER', burger=True, band=RED, w=192, h=96)

    def window(im, d, W, H):
        t = np.linspace(0, 1, H)[:, None, None]
        top, mid, bot = np.array([255, 170, 120]), np.array([255, 120, 160]), np.array([120, 80, 170])
        a = np.where(t < 0.55, top * (1 - t / 0.55) + mid * (t / 0.55), mid * (1 - (t - 0.55) / 0.45) + bot * ((t - 0.55) / 0.45))
        im.paste(Image.fromarray(np.broadcast_to(a, (H, W, 3)).astype(np.uint8)))
        d = ImageDraw.Draw(im)
        d.ellipse((W * 0.58, H * 0.32, W * 0.82, H * 0.56), fill='#ffe9a8')
        x = 0
        rng = np.random.default_rng(3)
        while x < W:  # city skyline with lit windows
            bw, bh = int(30 + rng.random() * 60), int(H * (0.15 + rng.random() * 0.3))
            d.rectangle((x, H * 0.7 - bh, x + bw, H), fill='#3a2350')
            for yy in range(int(H * 0.7 - bh + 10), int(H * 0.7), 14):
                for xx in range(x + 6, x + bw - 8, 12):
                    if rng.random() < 0.4:
                        d.rectangle((xx, yy, xx + 5, yy + 6), fill='#ffd36a')
            x += bw + 4
        d.rectangle((0, H * 0.7, W, H), fill='#2a1a3a')
        for k in range(0, W, 60):
            d.rectangle((k, H * 0.84, k + 30, H * 0.86), fill='#ffd36a')
    T.glow_panel('di_window', 320, 256, window)

    def juke(im, d, W, H):
        g = Image.new('RGB', (W, H), '#2a0f22')
        gd = ImageDraw.Draw(g)
        cols = ['#ffd23f', '#ff8a1f', '#ff3fd2', '#2ff3ff']
        for k in range(12):
            gd.rounded_rectangle((W * 0.06 + (k % 6) * W * 0.15, H * 0.1 + (k // 6) * H * 0.42, W * 0.18 + (k % 6) * W * 0.15,
                                  H * 0.46 + (k // 6) * H * 0.42), 10, fill='#fff3d6')
            gd.line((W * 0.08 + (k % 6) * W * 0.15, H * 0.2 + (k // 6) * H * 0.42, W * 0.16 + (k % 6) * W * 0.15,
                     H * 0.2 + (k // 6) * H * 0.42), fill=cols[k % 4], width=6)
            for j in range(3):
                gd.line((W * 0.08 + (k % 6) * W * 0.15, H * (0.28 + j * 0.05) + (k // 6) * H * 0.42,
                         W * 0.16 + (k % 6) * W * 0.15, H * (0.28 + j * 0.05) + (k // 6) * H * 0.42), fill='#8a6a5a',
                        width=3)
        im.paste(g)
    T.glow_panel('di_juke', 256, 128, juke)

    def grille(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#7d1730')
        for k in range(14):
            y = H * 0.06 + k * H * 0.066
            d.rounded_rectangle((W * 0.06, y, W * 0.94, y + H * 0.03), 6, fill='#e6ebf0')
            d.line((W * 0.08, y + 2, W * 0.92, y + 2), fill='#ffffff', width=2)
        d.ellipse((W * 0.36, H * 0.32, W * 0.64, H * 0.68), fill='#ffd23f', outline='#e6ebf0', width=8)
        _text(im, 'HITS', W / 2, H / 2, INTER, W * 0.2, H * 0.12, '#7d1730', 0.0)
    T.poster('di_grille', 192, 192, grille, rough=0.2)

    def record(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#111114')
        for k in range(12):
            r = W * (0.48 - k * 0.025)
            d.ellipse((W / 2 - r, H / 2 - r, W / 2 + r, H / 2 + r), outline='#2a2a30', width=2)
        d.ellipse((W * 0.33, H * 0.33, W * 0.67, H * 0.67), fill=RED)
        d.ellipse((W * 0.48, H * 0.48, W * 0.52, H * 0.52), fill='#111114')
        d.arc((W * 0.12, H * 0.12, W * 0.88, H * 0.88), 200, 250, fill='#6a6a7a', width=6)
    T.poster('di_record', 128, 128, record, rough=0.1)

    def shake_poster(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#bff1e8')
        for k in range(8):
            d.rectangle((0, k * H / 8, W, k * H / 8 + H / 16), fill='#a7eadf')
        cx = W / 2
        d.polygon([(cx - W * 0.2, H * 0.3), (cx + W * 0.2, H * 0.3), (cx + W * 0.1, H * 0.72), (cx - W * 0.1, H * 0.72)],
                  fill='#ff8fb1')
        d.ellipse((cx - W * 0.22, H * 0.18, cx + W * 0.22, H * 0.36), fill='#ffffff')
        d.ellipse((cx - W * 0.05, H * 0.1, cx + W * 0.05, H * 0.18), fill=RED)
        d.line((cx + W * 0.05, H * 0.2, cx + W * 0.16, H * 0.02), fill=RED, width=10)
        d.rectangle((cx - W * 0.12, H * 0.72, cx + W * 0.12, H * 0.76), fill='#e6ebf0')
        _text(im, 'SHAKES', W / 2, H * 0.87, INTER, W * 0.84, H * 0.14, CHERRY, 0.06, '#ffffff')
    T.poster('di_poster', 160, 224, shake_poster)

    def rock(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#1d1d22')
        for k in range(16):
            a = TAU * k / 16
            d.polygon([(W / 2, H * 0.45), (W / 2 + math.cos(a) * W, H * 0.45 + math.sin(a) * W),
                       (W / 2 + math.cos(a + 0.2) * W, H * 0.45 + math.sin(a + 0.2) * W)], fill='#2a2a33')
        d.ellipse((W * 0.2, H * 0.22, W * 0.8, H * 0.68), fill='#ffd23f')
        _text(im, '50s', W / 2, H * 0.45, INTER, W * 0.5, H * 0.2, CHERRY, 0.0)
        _text(im, 'ROCK & ROLL', W / 2, H * 0.84, INTER, W * 0.86, H * 0.12, '#2ff3ff', 0.0)
    T.poster('di_poster2', 160, 224, rock)

    def pie_top(im, d, W, H):
        d.ellipse((0, 0, W, H), fill='#d98a3a')
        d.ellipse((W * 0.06, H * 0.06, W * 0.94, H * 0.94), fill='#9b2335')
        for k in range(-3, 4):
            x = W / 2 + k * W * 0.12
            d.line((x, 0, x, H), fill='#f0b860', width=14)
            d.line((0, x, W, x), fill='#f0b860', width=14)
        d.ellipse((0, 0, W, H), outline='#e8a04c', width=22)
    T.poster('di_pie', 96, 96, pie_top, rough=0.6)
    T.clock('di_clock', face='#ffffff', ink='#1d1d22', rim=TEAL)

    def vinyl(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#d81f3c')
        for k in range(6):
            x = (k + 0.5) * W / 6
            d.line((x, 0, x, H), fill='#a8142c', width=8)
            d.line((x - W / 12 + 4, 0, x - W / 12 + 4, H), fill='#f04a62', width=6)
        for k in range(0, W, W // 6):
            d.line((k, 0, k, H), fill='#fff5f0', width=5)
    T.poster('di_vinyl', 192, 128, vinyl, rough=0.25)


# ====================================================================== small props
def shake(p, x, y, z, c, s=1.0):
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    p.lathe(S([(0, 0), (0.26, 0), (0.08, 0.08), (0.07, 0.32), (0.2, 0.42), (0.34, 1.05), (0.3, 1.1), (0, 1.08)]), x, y,
            z, ['#dff4ff', '#dff4ff', '#dff4ff', c, c, c, c], seg=8, cell='glass')
    p.sphere(x, y + 1.13 * s, z, 0.31 * s, '#ffffff', seg=8, rings=4, sy=0.65, cell='satin')
    p.sphere(x + 0.04 * s, y + 1.38 * s, z, 0.09 * s, '#e0102c', seg=6, rings=3, cell='gloss')
    bar(p, (x - 0.08 * s, y + 0.9 * s, z), (x - 0.2 * s, y + 1.65 * s, z + 0.02), 0.035 * s, '#ffffff', seg=4,
        cell='satin')


def shake_machine(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))

    def at(v):
        return tuple(o + R @ Vector(v))
    rbox(p, 0, 0, 0, 1.6, 0.28, 1.1, CHROME, bev=0.06, seg=1, cell='chrome', pos=at((0, 0, 0)), R=R)
    rbox(p, 0, 0, 0, 0.55, 2.0, 0.6, '#6fe3d0', bev=0.14, seg=2, cell='gloss', pos=at((0, 0.28, -0.3)), R=R)
    rbox(p, 0, 0, 0, 1.7, 0.55, 0.85, '#6fe3d0', bev=0.2, seg=2, cell='gloss', pos=at((0, 2.2, -0.15)), R=R)
    p.box(0, 0, 0, 1.4, 0.12, 0.02, '#ffffff', cell='gloss', pos=at((0, 2.42, 0.28)), R=R, ao=False)
    for xx in (-0.52, 0, 0.52):
        bar(p, at((xx, 2.2, 0.1)), at((xx, 1.55, 0.1)), 0.035, CHROME, seg=5)
        p.lathe([(0, 0), (0.15, 0), (0.21, 0.66), (0.18, 0.68), (0, 0.06)], 0, 0, 0, '#dfe6ee', seg=8, cell='chrome',
                pos=at((xx, 0.3, 0.1)), R=R)
        p.cyl(0, 0, 0, 0.16, 0.12, '#ff8fb1' if xx else '#8a4b2a', seg=8, cell='satin', pos=at((xx, 0.88, 0.1)), R=R)


def pie_stand(p, x, y, z, glass=True):
    p.lathe([(0, 0), (0.3, 0), (0.08, 0.06), (0.06, 0.3), (0.62, 0.32), (0.7, 0.36), (0, 0.36)], x, y, z, CHROME,
            seg=12, cell='chrome')
    p.lathe([(0, 0.36), (0.6, 0.36), (0.62, 0.52), (0, 0.52)], x, y, z, '#e8a04c', seg=12, cell='matte')
    from .decor_kit import disc as _disc
    _disc(p, x, y + 0.525, z, 0.6, 'di_pie', seg=12, R=rot(0, -90))
    if glass:
        p.lathe([(0.7, 0.36), (0.68, 0.9), (0.5, 1.2), (0.12, 1.32), (0, 1.33)], x, y, z, '#dff4ff', seg=12,
                cell='glass', caps=False)
        p.sphere(x, y + 1.38, z, 0.08, CHROME, seg=6, rings=3, cell='chrome')


def coffee_machine(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))

    def at(v):
        return tuple(o + R @ Vector(v))
    rbox(p, 0, 0, 0, 1.15, 1.9, 0.95, '#2a2d33', bev=0.1, seg=1, cell='gloss', pos=at((0, 0, -0.05)), R=R)
    rbox(p, 0, 0, 0, 1.2, 0.2, 1.0, CHROME, bev=0.06, seg=1, cell='chrome', pos=at((0, 1.9, -0.05)), R=R)
    p.box(0, 0, 0, 0.95, 0.08, 0.55, CHROME, cell='chrome', pos=at((0, 0.02, 0.4)), R=R)
    p.box(0, 0, 0, 0.95, 0.1, 0.5, CHROME, cell='chrome', pos=at((0, 1.0, 0.32)), R=R)
    for xx in (-0.26, 0.26):
        p.lathe([(0, 0), (0.28, 0), (0.33, 0.28), (0.28, 0.56), (0.1, 0.66), (0, 0.66)], 0, 0, 0,
                ['#5a2c14', '#5a2c14', '#d9eef7', '#d9eef7', '#d9eef7'], seg=8, cell='glass', pos=at((xx, 0.1, 0.36)), R=R)
        p.cyl(0, 0, 0, 0.12, 0.06, '#1d1d22', seg=6, cell='satin', pos=at((xx, 0.76, 0.36)), R=R)
    p.box(0, 0, 0, 0.12, 0.08, 0.04, '#ffffff', cell='g_green', mat=1, pos=at((0.36, 1.66, 0.42)), R=R, ao=False)
    p.box(0, 0, 0, 0.12, 0.08, 0.04, '#ffffff', cell='g_red', mat=1, pos=at((0.16, 1.66, 0.42)), R=R, ao=False)


def menu_stand(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    o = Vector((x, y, z))
    p.box(0, 0, 0, 0.36, 0.04, 0.18, CHROME, cell='chrome', pos=tuple(o), R=R)
    p.box(0, 0, 0, 0.34, 0.46, 0.03, RED, cell='gloss', pos=tuple(o + R @ Vector((0, 0.04, 0))), R=R @ rot(0, -8))


# ====================================================================== counters
def ctr_a():
    p = C.counter(CTR, name='ctrA')
    shake_machine(p, 7.2, CY, -1.6, yaw=-90)
    shake(p, 6.3, CY, 1.0, '#ff8fb1')
    shake(p, 6.9, CY, 1.8, '#8a4b2a')
    napkin_holder(p, 9.6, CY, 2.2, yaw=90)
    glass_bottle(p, 10.25, CY, -3.0, '#d01030', '#ffffff', 'lb_cola', shape='tall')
    glass_bottle(p, 10.25, CY, -2.5, '#6b3a1e', '#ffffff', 'lb_root', shape='tall')
    menu_stand(p, 6.2, CY, 3.0, yaw=90)
    return p


def ctr_b():
    p = C.counter(CTR, name='ctrB')
    pie_stand(p, 7.0, CY, -2.0)
    condiment_caddy(p, 6.5, CY, 1.6, body=CHROME, yaw=90, regions=['lb_ketchup', 'lb_mustard', None],
                    cols=('#e8302a', '#ffc21c', '#ffffff'))
    shake(p, 9.2, CY, 0.4, '#fff0c8')
    glass_bottle(p, 9.9, CY, -2.6, '#c8742a', CHROME, 'lb_maple', shape='squat', s=0.9)
    salt_pepper(p, 9.6, CY, 2.4)
    plate_stack(p, 10.0, CY, 1.4, n=5, rim=TEAL)
    return p


def ctr_c():
    p = C.counter(CTR, name='ctrC')
    coffee_machine(p, 8.2, CY, -1.2, yaw=-90)
    napkin_holder(p, 6.5, CY, 2.0, yaw=90)
    pie_stand(p, 9.4, CY, 2.4, glass=False)
    for k, (dx, dz) in enumerate(((6.4, -2.6), (6.8, -3.2), (6.3, -0.3))):
        mug(p, dx, CY, dz, '#ffffff' if k != 1 else RED, inner='#5a2c14')
    return p


# ====================================================================== floor decor
def _bench(p, z, s, lite):
    seg = 1 if lite else 2
    rbox(p, 0, 0, z, 4.2, 2.6, 1.6, '#b81731', bev=0.16, seg=seg, cell='gloss')
    rbox(p, 0, 2.6, z - s * 0.05, 4.0, 0.5, 1.5, CHERRY, bev=0.2, seg=seg, cell='gloss')
    rbox(p, 0, 2.6, z + s * 0.6, 4.0, 3.4, 0.7, CHERRY, bev=0.28, seg=seg, cell='gloss')
    if not lite:  # channel-tufted vinyl face + white piping + chrome kick strip
        panel(p, 0, 3.15, z + s * 0.25, 3.7, 2.6, 'di_vinyl', face='+z' if s < 0 else '-z')
        bar(p, (-2.0, 6.0, z + s * 0.6), (2.0, 6.0, z + s * 0.6), 0.12, '#fff5f0', seg=6, cell='gloss')
        p.box(0, 0.05, z - s * 0.81, 4.22, 0.3, 0.02, CHROME, cell='chrome', ao=False)


def booth(lite=False):
    p = Part('boothLite' if lite else 'booth')
    for s in (-1, 1):
        _bench(p, s * 2.1, s, lite)
    p.lathe([(0, 0), (0.62, 0), (0.6, 0.12), (0.22, 0.25), (0.2, 4.4), (0.3, 4.6), (0, 4.6)], 0, 0, 0, CHROME,
            seg=6 if lite else 10, cell='chrome')
    rbox(p, 0, 4.6, 0, 3.6, 0.22, 2.4, '#f4fffc', bev=0.08, seg=1, cell='gloss')
    p.box(0, 4.6, 0, 3.66, 0.1, 2.46, CHROME, cell='chrome', ao=False)
    if lite:
        return p
    shake(p, -0.8, 4.82, 0.3, '#ff8fb1')
    shake(p, 0.9, 4.82, 0.5, '#8a4b2a', 0.9)
    napkin_holder(p, 0.9, 4.82, -0.5, frame=CHROME)
    salt_pepper(p, -0.2, 4.82, -0.7)
    menu_stand(p, -1.2, 4.82, -0.6)
    return p


def jukebox():
    p = Part('jukebox')
    rbox(p, 0, 0, 0, 3.4, 5.0, 2.0, '#7d1730', bev=0.25, seg=2, cell='gloss')
    p.lathe([(0, -1.0), (1.7, -1.0), (1.7, 1.0), (0, 1.0)], 0, 0, 0, '#7d1730', seg=16, cell='gloss',
            pos=(0, 5.0, 0), R=rot(0, 90), caps=True)
    # glowing tubes along the arch and the sides
    p.torus(0, 0, 0, 1.55, 0.14, '#ffffff', seg=16, seg2=5, cell='g_orange', mat=1, pos=(0, 5.0, 1.02), R=rot(0, 90))
    p.torus(0, 0, 0, 1.25, 0.12, '#ffffff', seg=16, seg2=5, cell='g_pink', mat=1, pos=(0, 5.0, 1.04), R=rot(0, 90))
    for s in (-1, 1):
        p.cyl(s * 1.55, 0.4, 1.0, 0.13, 4.6, '#ffffff', seg=6, cell='g_cyan' if s > 0 else 'g_gold', mat=1)
    # chrome arch trim, record display (glow), speaker grille, coin slot
    rbox(p, 0, 3.0, 1.0, 2.4, 1.5, 0.14, CHROME, bev=0.06, seg=1, cell='chrome')
    panel(p, 0, 3.12, 1.08, 2.1, 1.12, 'di_juke', face='+z', mat=1)
    panel(p, 0, 0.6, 1.005, 2.6, 2.2, 'di_grille', face='+z')
    p.box(0, 0.2, 1.0, 3.0, 0.3, 0.06, CHROME, cell='chrome')
    p.sphere(0, 6.55, 0.6, 0.5, '#ffffff', seg=8, rings=4, sy=0.5, cell='g_gold', mat=1)
    p.box(1.1, 2.6, 1.02, 0.18, 0.1, 0.04, '#24262b', cell='satin', ao=False)
    return p


def stools(lite=False):
    p = Part('stoolsLite' if lite else 'stools')
    for i in range(3):
        z = (i - 1) * 2.6
        p.lathe([(0, 0), (0.8, 0), (0.78, 0.1), (0.2, 0.22), (0.12, 0.3), (0.12, 4.4), (0.4, 4.45), (0, 4.46)], 0, 0, z,
                CHROME, seg=8 if lite else 12, cell='chrome')
        if not lite:
            p.torus(0, 2.2, z, 0.45, 0.05, CHROME, seg=10, seg2=3, cell='chrome')
            for a in (0, 90, 180, 270):
                bar(p, (0, 2.2, z), (0.45 * math.cos(math.radians(a)), 2.2, z + 0.45 * math.sin(math.radians(a))), 0.025,
                    CHROME, seg=4)
        p.lathe([(0, 0), (0.92, 0), (0.95, 0.12), (0.9, 0.35), (0.8, 0.46), (0, 0.5)], 0, 4.45, z,
                [CHROME, CHERRY, CHERRY, CHERRY, CHERRY], seg=8 if lite else 14, cell='gloss')
        if not lite:
            p.torus(0, 4.83, z, 0.55, 0.04, '#fff5f0', seg=12, seg2=3, cell='gloss', ao=False)
    return p


def lamp():
    p = Part('lamp')
    p.lathe([(0.2, 0.9), (0.3, 0.75), (1.05, 0.2), (1.1, 0)], 0, 0, 0, CHERRY, seg=16, cell='gloss', caps=False)
    p.torus(0, 0, 0, 1.1, 0.04, CHROME, seg=16, seg2=3, cell='chrome')
    p.lathe([(1.08, 0.01), (0.98, 0.15), (0.28, 0.72), (0.2, 0.86)], 0, 0, 0, '#ffffff', seg=16, cell='g_bulb', mat=1,
            caps=False)
    p.sphere(0, 0.1, 0, 0.36, '#ffffff', seg=10, rings=5, sy=0.85, cell='g_white', mat=1)
    p.cyl(0, 0.82, 0, 0.2, 0.25, CHROME, seg=8, cell='chrome')
    p.cyl(0, 1.05, 0, 0.035, 6.0, CHROME, seg=5, cell='chrome', caps=False)
    return p


def wall():
    p = Part('wall')
    M, x = 16.0, WALL_X - 0.2
    p.box(x, FLOOR, 0, 0.3, 4.2, M, TEAL, cell='gloss')
    for k in range(8):  # wainscot panel seams
        p.box(x - 0.16, FLOOR + 0.4, -M / 2 + 1 + k * 2, 0.02, 3.4, 0.06, mix(TEAL, '#000000', 0.25), cell='gloss',
              ao=False)
    p.cyl(0, 0, 0, 0.14, M, CHROME, seg=8, cell='chrome', pos=(x - 0.05, FLOOR + 4.3, -M / 2), R=rot(0, 90))
    panel(p, x - 0.17, FLOOR + 4.45, 0, M, 1.0, 'di_checker', face='-x')
    p.box(x - 0.03, FLOOR + 5.45, 0, 0.36, 0.25, M, RED, cell='gloss', ao=False)
    # window with a view (glowing sunset city), chrome frame + mullion
    rbox(p, x, FLOOR + 5.6, 4, 0.3, 5.2, 6.4, CHROME, bev=0.18, seg=1, cell='chrome')
    panel(p, x - 0.16, FLOOR + 5.9, 4, 5.8, 4.6, 'di_window', face='-x', mat=1)
    p.box(x - 0.2, FLOOR + 8.1, 4, 0.2, 0.12, 5.8, CHROME, cell='chrome', ao=False)
    p.box(x - 0.2, FLOOR + 5.9, 4, 0.2, 4.6, 0.12, CHROME, cell='chrome', ao=False)
    # posters, framed records, neon-rim clock
    frame_picture(p, x - 0.15, FLOOR + 8.0, -2.0, 1.6, 2.2, 'di_poster', frame=CHROME, face='-x', cell='chrome')
    frame_picture(p, x - 0.15, FLOOR + 8.0, -5.0, 1.6, 2.2, 'di_poster2', frame=CHROME, face='-x', cell='chrome')
    for k, zz in enumerate((-6.6, -3.5)):
        p.box(x - 0.12, FLOOR + 10.6, zz, 0.06, 1.3, 1.3, '#1d1d22', cell='gloss')
        disc(p, x - 0.16, FLOOR + 11.25, zz, 0.6, 'di_record', seg=14, R=rot(-90))
    wall_clock(p, x - 0.12, FLOOR + 14.0, 0.0, 'di_clock', r=0.9, rim=TEAL, face='-x')
    p.torus(0, 0, 0, 0.98, 0.05, '#ffffff', seg=16, seg2=3, cell='g_pink', mat=1, pos=(x - 0.2, FLOOR + 14.0, 0.0),
            R=rot(-90) @ rot(0, 90))
    return p


def build():
    return [C.conveyor_drive(CONV, name='conv'), C.conveyor(CONV, True, 'convLite'), ctr_a(), ctr_b(), ctr_c(),
            C.counter_lite(CTR), booth(), booth(True), jukebox(), stools(), stools(True), lamp(), wall()]


LOD = {'conv': 'convLite', 'ctrA': 'ctrLite', 'ctrB': 'ctrLite', 'ctrC': 'ctrLite', 'booth': 'boothLite',
       'stools': 'stoolsLite'}
