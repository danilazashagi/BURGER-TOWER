"""Classic Burger Kitchen decor (v0.1 look, rebuilt): cream/red tiles, steel, ketchup red, mustard."""
import math

import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

from . import decor_conv as C
from .decor_kit import (INTER, TAU, Part, _canvas, _glow_text, _text, band, bar, bolt, bowl, can, condiment_caddy,
                        cutlery_cup, disc, foot, frame_picture, glass_bottle, glass_stack, handle, herb_pot, jar, mix,
                        mug, napkin_holder, pan, panel, plate_stack, pot, rbox, rot, salt_pepper, squeeze_bottle,
                        top_decal, tumbler, uvq, wall_clock)

RED, MUSTARD, ORANGE, STEEL, STEEL_L = '#e8302a', '#ffc21c', '#ff8f1f', '#d6dde6', '#e9eef3'
WALL_X = 30.0
FLOOR = C.FLOOR_Y
CY = C.COUNTER_Y

CONV = C.ConvPal(rail=STEEL, cap=ORANGE, panel_c=STEEL_L, slot='#3a414c', hub='#c9d3de', bolt_c='#9aa6b4',
                 leg='#8a95a3', rail_cell='brushed', panel_cell='brushed', motor=RED, motor_cell='gloss')
CTR = C.CtrPal(body='#e3e9ef', top='#f1f5f9', nose=RED, door=RED, handle_c='#f2f5f8', kick='#3b414b', back='#d7dee6',
               body_cell='brushed', top_cell='brushed', top_region='cl_steel', back_region='cl_tiles')


# ====================================================================== textures
def textures(T):
    T.brushed('cl_steel', '#eef2f6', w=256, h=256)
    T.brushed('cl_steel_v', '#e6ecf2', w=128, h=256, vertical=True)
    T.tiles('cl_tiles', 8, 2, lambda i, j: RED if (i + j) % 7 == 3 else '#ffffff', '#c9d3dc', w=512, h=64, gap=4)
    T.tiles('cl_wall_tiles', 6, 6, lambda i, j: '#ffffff' if j != 2 else RED, '#cfdbe5', w=192, h=192, gap=5,
            offset=True)
    T.wood('cl_board', '#d39a5a', '#a86b36', w=128, h=96, seed=4, vertical=False)
    T.label('lb_ketchup', RED, '#ffffff', 'KETCHUP', band='#ffffff', w=160, h=80)
    T.label('lb_mustard', MUSTARD, RED, 'MUSTARD', band=RED, w=160, h=80)
    T.label('lb_mayo', '#ffffff', '#2f6fc0', 'MAYO', band='#2f6fc0', w=160, h=80)
    T.label('lb_cup', '#ffffff', RED, 'BURGERS', burger=True, band=RED, w=192, h=96)
    T.label('lb_tomato', RED, '#ffffff', 'TOMATO', sub='PREMIUM', band='#3fa34d', w=160, h=80)
    T.label('lb_pickles', '#3fa34d', '#ffffff', 'PICKLES', band='#ffffff', w=160, h=80)
    T.label('lb_beans', '#2f6fc0', '#ffffff', 'BEANS', band=MUSTARD, w=160, h=80)
    T.label('lb_oil', MUSTARD, '#7a4a12', 'OIL', band='#3fa34d', w=128, h=64)
    T.label('lb_syrup', '#7a3d1e', '#ffd99a', 'SYRUP', w=128, h=64)
    T.label('lb_soda', RED, '#ffffff', 'COLA', w=128, h=64)
    T.label('lb_lemon', '#ffe14a', '#3a8a2a', 'LEMON', w=128, h=64)

    def sack(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#e8d6b0')
        for k in range(0, W, 10):
            d.line((k, 0, k, H), fill='#dcc79c', width=2)
        d.rounded_rectangle((W * 0.12, H * 0.22, W * 0.88, H * 0.78), 12, outline=RED, width=8)
        _text(im, 'FLOUR', W / 2, H * 0.5, INTER, W * 0.64, H * 0.36, RED, 0.0)
    T.poster('lb_flour', 128, 96, sack, rough=0.8)

    def box(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#c99a5e')
        d.rectangle((0, H * 0.4, W, H * 0.6), fill='#b88a4f')
        _text(im, 'BUNS', W / 2, H * 0.5, INTER, W * 0.7, H * 0.36, '#ffffff', 0.0, shadow=(0, 4, '#8a5a22'))
    T.poster('lb_box', 128, 96, box, rough=0.8)

    def box2(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#c99a5e')
        d.rectangle((W * 0.08, H * 0.12, W * 0.92, H * 0.88), outline='#ffffff', width=6)
        _text(im, 'FRIES', W / 2, H * 0.5, INTER, W * 0.7, H * 0.36, RED, 0.0)
    T.poster('lb_box2', 128, 96, box2, rough=0.8)

    def fridge_in(im, d, W, H):
        """Reach-in fridge seen through the glass: lit interior, 3 wire shelves with drinks."""
        a = np.zeros((H, W, 3), np.float32)
        t = np.linspace(0, 1, H)[:, None]
        a[:] = (np.array([215, 238, 250]) * (1 - t) + np.array([150, 196, 226]) * t)[:, None, :][:, 0:1, :]
        a = np.broadcast_to(a[:, :1, :], (H, W, 3)).copy()
        im.paste(Image.fromarray(a.astype(np.uint8)))
        d = ImageDraw.Draw(im)
        cols = [RED, '#3fa34d', MUSTARD, '#2f6fc0', '#ffffff', ORANGE, '#7a3d1e']
        for r in range(3):
            y = int(H * (0.3 + r * 0.32))
            d.rectangle((0, y, W, y + 8), fill='#e9eef3')
            d.line((0, y + 10, W, y + 10), fill='#8aa0b8', width=3)
            x, k = 10, r * 3
            while x < W - 30:
                c = cols[k % len(cols)]
                bw = 34 if k % 3 else 46
                bh = int(H * (0.2 if k % 3 else 0.14))
                if k % 3:
                    d.rounded_rectangle((x, y - bh, x + bw, y), 10, fill=c)
                    d.rectangle((x + bw * 0.3, y - bh - 18, x + bw * 0.7, y - bh), fill=c)
                    d.rectangle((x + 2, y - bh * 0.62, x + bw - 2, y - bh * 0.3), fill='#ffffff')
                else:
                    d.rounded_rectangle((x, y - bh, x + bw, y), 6, fill=c)
                    d.rectangle((x, y - bh, x + bw, y - bh + 8), fill='#d7dee6')
                x += bw + 8
                k += 1
        hl = Image.new('L', (W, H), 0)
        ImageDraw.Draw(hl).polygon([(W * 0.15, 0), (W * 0.35, 0), (W * 0.05, H), (0, H), (0, H * 0.7)], fill=70)
        im.paste(Image.new('RGB', (W, H), '#ffffff'), (0, 0), hl)
    T.poster('cl_fridge_in', 128, 192, fridge_in, rough=0.05)

    def oven(im, d, W, H):
        g = Image.new('RGB', (W, H), '#401808')
        gd = ImageDraw.Draw(g)
        for k in range(6):
            gd.ellipse((W * 0.1 + k * W * 0.14, H * 0.55, W * 0.24 + k * W * 0.14, H * 0.8), fill='#ff9a2a')
        gd.rectangle((0, H * 0.78, W, H * 0.84), fill='#c86a18')
        gd.rectangle((W * 0.05, H * 0.12, W * 0.95, H * 0.2), fill='#ff7a1a')
        g = g.filter(ImageFilter.GaussianBlur(6))
        im.paste(g)
    T.glow_panel('cl_oven', 192, 96, oven)

    def poster(im, d, W, H):
        d.rectangle((0, 0, W, H), fill=MUSTARD)
        for k in range(14):
            a = TAU * k / 14
            d.polygon([(W / 2, H * 0.46), (W / 2 + math.cos(a) * W, H * 0.46 + math.sin(a) * W),
                       (W / 2 + math.cos(a + 0.2) * W, H * 0.46 + math.sin(a + 0.2) * W)], fill='#ffd75a')
        T.paste_burger(im, W // 2, int(H * 0.45), int(W * 0.82))
        d = ImageDraw.Draw(im)
        d.rectangle((0, H * 0.78, W, H), fill=RED)
        _text(im, 'FRESH!', W / 2, H * 0.89, INTER, W * 0.8, H * 0.16, '#ffffff', 0.0)
        _text(im, 'TASTY', W / 2, H * 0.1, INTER, W * 0.7, H * 0.13, RED, 0.06, '#ffffff')
    T.poster('cl_poster', 160, 224, poster)

    def poster2(im, d, W, H):
        d.rectangle((0, 0, W, H), fill='#2f6fc0')
        d.ellipse((W * 0.1, H * 0.12, W * 0.9, H * 0.68), fill='#ffffff')
        cup_ = [(W * 0.36, H * 0.24), (W * 0.64, H * 0.24), (W * 0.6, H * 0.6), (W * 0.4, H * 0.6)]
        d.polygon(cup_, fill=RED)
        d.rectangle((W * 0.34, H * 0.2, W * 0.66, H * 0.25), fill='#ffffff')
        d.line((W * 0.52, H * 0.22, W * 0.6, H * 0.08), fill=MUSTARD, width=10)
        _text(im, 'ICE COLD', W / 2, H * 0.8, INTER, W * 0.84, H * 0.16, '#ffffff', 0.0)
    T.poster('cl_poster2', 160, 224, poster2)
    T.clock('cl_clock', face='#ffffff', ink='#24262b', rim=RED)


# ====================================================================== counter tops
def _bun_tray(p, x, y, z, yaw=0.0, tray=RED, n=6):
    R = rot(yaw)
    rbox(p, 0, 0, 0, 1.7, 0.08, 1.15, tray, bev=0.03, seg=1, cell='gloss', pos=(x, y, z), R=R)
    for k in range(n):
        o = Vector((x, y + 0.08, z)) + R @ Vector(((k % 3 - 1) * 0.5, 0, (k // 3 - 0.5) * 0.52))
        p.lathe([(0, 0), (0.22, 0), (0.23, 0.08), (0.15, 0.21), (0, 0.24)], o.x, o.y, o.z, '#f2a24a', seg=8,
                cell='gloss')
        for j in range(3):
            a = j * 2.1 + k
            p.sphere(o.x + math.cos(a) * 0.1, o.y + 0.205, o.z + math.sin(a) * 0.09, 0.025, '#fff6dc', seg=3,
                     rings=2, sy=0.6, ao=False)


def _board(p, x, y, z, yaw=0.0):
    R = rot(yaw)
    rbox(p, 0, 0, 0, 1.9, 0.12, 1.15, '#c98a4b', bev=0.035, seg=1, cell='wood', pos=(x, y, z), R=R)
    o = Vector((x, y + 0.121, z))
    C = [R @ Vector(v) + o for v in ((-0.92, 0, 0.55), (0.92, 0, 0.55), (0.92, 0, -0.55), (-0.92, 0, -0.55))]
    uvq(p, [tuple(c) for c in C], 'cl_board')
    t = o + R @ Vector((-0.45, 0, -0.1))
    p.sphere(t.x, t.y + 0.27, t.z, 0.3, '#ef3a2c', seg=8, rings=5, sy=0.85, cell='gloss')
    p.cyl(t.x, t.y + 0.5, t.z, 0.09, 0.06, '#3d9b35', seg=5)
    for k in range(3):  # sliced tomato rounds
        s = o + R @ Vector((0.05 + k * 0.2, 0, -0.25))
        p.cyl(0, 0, 0, 0.17, 0.05, '#ef3a2c', seg=8, cell='gloss', pos=(s.x, s.y + 0.03 + k * 0.01, s.z), R=rot(0, 0, 18))
    l = o + R @ Vector((0.45, 0, 0.2))
    for k in range(3):
        p.sphere(l.x + math.cos(k * 2.1) * 0.15, l.y + 0.12 + k * 0.03, l.z + math.sin(k * 2.1) * 0.13, 0.22,
                 ('#58c23a', '#7ad44a', '#4aa832')[k % 3], seg=6, rings=3, sy=0.55, cell='satin')
    kb = o + R @ Vector((0.1, 0.02, 0.38))  # chef knife
    p.box(0, 0, 0, 0.8, 0.02, 0.14, '#eef3f8', cell='chrome', pos=(kb.x, kb.y, kb.z), R=R)
    kh = o + R @ Vector((0.72, 0.02, 0.38))
    p.box(0, 0, 0, 0.42, 0.07, 0.09, '#2a2a2a', cell='satin', pos=(kh.x, kh.y, kh.z), R=R)


def _cup_stack(p, x, y, z, n=4):
    for k in range(n):
        yy = y + k * 0.12
        p.lathe([(0, 0), (0.2, 0), (0.26, 0.6), (0, 0.6)], x, yy, z, '#ffffff', seg=10, cell='satin', caps=k == n - 1)
    band(p, x, y + 0.36 + (n - 1) * 0.12, z, 0.25, 0.22, 'lb_cup', seg=10, r2=0.262)


def _drink(p, x, y, z, s=1.0):
    p.lathe([(0, 0), (0.22 * s, 0), (0.29 * s, 0.78 * s), (0, 0.78 * s)], x, y, z, '#ffffff', seg=10, cell='satin')
    band(p, x, y + 0.2 * s, z, 0.247 * s, 0.42 * s, 'lb_cup', seg=10, r2=0.277 * s)
    p.cyl(x, y + 0.78 * s, z, 0.3 * s, 0.05 * s, '#ffffff', seg=10, cell='satin')
    bar(p, (x + 0.06, y + 0.8 * s, z), (x + 0.16, y + 1.25 * s, z - 0.03), 0.03, RED, seg=5, cell='satin')


def _fryer(p, x, y, z):
    rbox(p, x, y, z, 1.8, 0.95, 1.45, '#dfe6ee', bev=0.06, cell='brushed')
    p.box(x, y + 0.94, z, 1.6, 0.04, 1.2, '#2a2d33', cell='metal')
    for s in (-1, 1):
        xx = x + s * 0.42
        p.box(xx, y + 0.95, z, 0.7, 0.02, 1.0, '#c88a1a', cell='gloss', ao=False)   # oil
        # wire basket with fries
        p.box(xx, y + 0.86, z - 0.05, 0.62, 0.42, 0.78, '#9aa4ae', cell='metal')
        for k in range(9):
            fx = xx - 0.22 + (k % 3) * 0.2
            fz = z - 0.3 + (k // 3) * 0.25
            p.box(0, 0, 0, 0.06, 0.36, 0.06, '#ffcf3a', cell='satin', pos=(fx, y + 1.08 + (k % 3) * 0.04, fz),
                  R=rot(k * 37, (k % 3 - 1) * 12, (k % 2 - 0.5) * 18))
        bar(p, (xx, y + 1.3, z + 0.35), (xx, y + 1.36, z + 0.95), 0.035, '#9aa4ae', seg=5, cell='chrome')
        rbox(p, xx, y + 1.3, z + 0.95, 0.12, 0.12, 0.34, RED, bev=0.04, seg=1, cell='gloss')
    p.box(x, y + 0.95, z - 0.7, 1.8, 0.6, 0.1, '#dfe6ee', cell='brushed')
    for k in range(3):
        p.cyl(0, 0, 0, 0.07, 0.06, '#24262b', seg=8, cell='satin', pos=(x - 0.5 + k * 0.5, y + 0.55, z + 0.73),
              R=rot(0, 90))


def ctr_a():
    p = C.counter(CTR, name='ctrA')
    condiment_caddy(p, 6.25, CY, -2.6, yaw=90, regions=['lb_ketchup', 'lb_mustard', 'lb_mayo'])
    squeeze_bottle(p, 7.0, CY, -2.0, RED, '#ffffff', 'lb_ketchup', s=0.9)
    squeeze_bottle(p, 6.55, CY, -1.45, MUSTARD, RED, 'lb_mustard', s=0.8)
    _bun_tray(p, 8.6, CY, 1.6, yaw=20)
    _cup_stack(p, 9.85, CY, -2.2)
    _drink(p, 9.5, CY, -1.3)
    _drink(p, 10.15, CY, -0.8, 0.85)
    napkin_holder(p, 6.6, CY, 2.9, yaw=90)
    salt_pepper(p, 6.5, CY, 0.4)
    # ticket rail on the upstand with 3 order slips
    p.box(10.75, CY + 0.35, 0, 0.06, 0.08, 4.0, '#c9d3de', cell='chrome')
    for k, zz in enumerate((-1.2, 0.0, 1.3)):
        p.box(0, 0, 0, 0.01, 0.5, 0.32, '#fffdf2', cell='matte', pos=(10.71, CY - 0.1, zz), R=rot(0, 0, 4 - k * 3), ao=False)
    return p


def ctr_b():
    p = C.counter(CTR, name='ctrB')
    pot(p, 7.6, CY, -1.6, r=0.62, h=0.78)
    _board(p, 7.3, CY, 1.9, yaw=-20)
    squeeze_bottle(p, 9.8, CY, 0.2, MUSTARD, RED, 'lb_mustard')
    cutlery_cup(p, 9.9, CY, -0.9)
    herb_pot(p, 10.2, CY, -2.6, seed=1)
    herb_pot(p, 10.25, CY, -3.3, pot_c='#e8b06a', seed=2, r=0.2)
    jar(p, 10.2, CY, 1.6, '#e8f4ff', '#3fa34d', 'lb_pickles', fill='#a8d86a')
    jar(p, 10.25, CY, 2.35, '#e8f4ff', RED, 'lb_tomato', r=0.26, h=0.5, fill='#ff7a5a')
    return p


def ctr_c():
    p = C.counter(CTR, name='ctrC')
    _fryer(p, 7.6, CY, 0.4)
    plate_stack(p, 9.9, CY, -2.4, n=6)
    glass_stack(p, 9.4, CY, -3.2, n=3)
    _bun_tray(p, 9.5, CY, 2.7, yaw=-80, tray=MUSTARD, n=3)
    mug(p, 6.3, CY, -2.6, RED)
    mug(p, 6.7, CY, -3.1, '#ffffff', inner='#f0e0c0')
    glass_bottle(p, 10.3, CY, -0.6, '#f3c44a', '#3fa34d', 'lb_oil', shape='squat')
    return p


# ====================================================================== floor decor
def fridge():
    p = Part('fridge')
    rbox(p, 0, 0.3, 0, 3.4, 6.9, 2.6, '#e6ecf2', bev=0.16, seg=3, cell='brushed')
    for x in (-1.2, 1.2):
        for z in (-0.95, 0.95):
            foot(p, x, 0, z, '#9aa4ae', r=0.14, h=0.3)
    p.box(0, 0.3, 1.24, 3.2, 0.5, 0.06, '#3b414b', cell='satin')   # kick plate with vent slots
    for k in range(9):
        p.box(-1.2 + k * 0.3, 0.42, 1.28, 0.16, 0.24, 0.02, '#24262b', cell='matte', ao=False)
    for x in (-0.84, 0.84):
        # upper glass door: frame + glass showing the lit interior
        rbox(p, x, 2.75, 1.3, 1.62, 3.6, 0.14, '#f4f7fa', bev=0.05, cell='brushed')
        panel(p, x, 3.0, 1.37, 1.26, 3.1, 'cl_fridge_in', face='+z')
        p.box(x, 2.75, 1.3, 1.64, 0.06, 0.2, '#2a2d33', cell='rubber', ao=False)  # gasket
        # lower solid door
        rbox(p, x, 0.85, 1.3, 1.62, 1.82, 0.14, '#f4f7fa', bev=0.05, cell='brushed')
        hx = x * 0.12 + (0.1 if x > 0 else -0.1)
        handle(p, hx, 4.3, 1.37, 2.2, RED, axis='y', face='+z', r=0.055, stand=0.14, cell='gloss')
        handle(p, hx, 2.1, 1.37, 0.9, RED, axis='y', face='+z', r=0.055, stand=0.14, cell='gloss')
        for yy in (3.0, 6.0, 1.0, 2.4):
            p.box(x + (0.8 if x > 0 else -0.8), yy, 1.33, 0.1, 0.24, 0.1, '#c9d3de', cell='chrome')  # hinges
    # red header with a temperature display (glow) + branded badge
    rbox(p, 0, 6.45, 0.02, 3.42, 0.62, 2.62, RED, bev=0.1, cell='gloss')
    p.box(-1.0, 6.6, 1.34, 0.9, 0.3, 0.03, '#0d2230', cell='gloss', ao=False)
    p.box(-1.0, 6.64, 1.36, 0.74, 0.2, 0.01, '#ffffff', cell='g_cyan', mat=1, ao=False)
    p.cyl(0, 0, 0, 0.22, 0.04, '#ffffff', seg=12, cell='gloss', pos=(0.9, 6.76, 1.34), R=rot(0, 90))
    p.cyl(0, 0, 0, 0.16, 0.05, MUSTARD, seg=12, cell='gloss', pos=(0.9, 6.76, 1.35), R=rot(0, 90))
    # top: condenser grille + stock boxes
    p.box(0, 7.07, 0, 3.0, 0.08, 2.2, '#b8c3cf', cell='metal')
    for k in range(6):
        p.box(-1.25 + k * 0.5, 7.15, 0.2, 0.08, 0.06, 1.6, '#8a95a3', cell='metal', ao=False)
    rbox(p, -0.7, 7.15, -0.2, 1.2, 0.8, 0.9, '#c99a5e', bev=0.04, cell='matte')
    panel(p, -0.7, 7.25, 0.25, 1.0, 0.6, 'lb_box', face='+z')
    rbox(p, 0.65, 7.15, -0.1, 1.0, 0.6, 0.8, '#c99a5e', bev=0.04, cell='matte')
    panel(p, 0.65, 7.2, 0.3, 0.86, 0.5, 'lb_box2', face='+z')
    return p


def _range(lite=False):
    p = Part('rangeLite' if lite else 'range')
    rbox(p, 0, 0.25, 0, 4.2, 3.35, 2.8, '#e3e9ef', bev=0.14, seg=2 if not lite else 1, cell='brushed')
    p.box(0, 0, 0, 4.0, 0.25, 2.6, '#3b414b', cell='satin')
    p.box(0, 3.6, 0, 4.0, 0.12, 2.6, '#2c3038', cell='metal', ao=False)
    # oven door: window with glowing interior, red bar handle
    rbox(p, 0, 0.55, 1.38, 3.2, 1.9, 0.12, '#dfe6ee', bev=0.05, cell='brushed')
    panel(p, 0, 0.75, 1.45, 2.6, 1.25, 'cl_oven', face='+z', mat=1)
    bar(p, (-1.5, 2.65, 1.62), (1.5, 2.65, 1.62), 0.07, RED, seg=8, cell='gloss')
    for xx in (-1.4, 1.4):
        bar(p, (xx, 2.65, 1.45), (xx, 2.65, 1.62), 0.05, '#c9d3de', seg=6, cell='chrome')
    if lite:
        for x, z in ((-1, -0.6), (1, -0.6), (-1, 0.6), (1, 0.6)):
            p.cyl(x, 3.66, z, 0.5, 0.06, '#555c66', seg=8, cell='metal')
        return p
    # control strip with knobs
    p.box(0, 2.95, 1.4, 4.0, 0.5, 0.06, '#2c3038', cell='satin', ao=False)
    for i in range(5):
        p.cyl(0, 0, 0, 0.14, 0.14, RED, seg=10, cell='gloss', pos=(-1.6 + i * 0.8, 3.2, 1.43), R=rot(0, 90))
        p.box(-1.6 + i * 0.8, 3.24, 1.57, 0.03, 0.1, 0.01, '#ffffff', cell='satin', ao=False)
    # burners: cast-iron grates over the hob
    for x, z in ((-1, -0.6), (1, -0.6), (-1, 0.6), (1, 0.6)):
        p.cyl(x, 3.72, z, 0.28, 0.04, '#1e2126', seg=10, cell='metal')
        p.torus(x, 3.78, z, 0.42, 0.04, '#3a3f47', seg=12, seg2=4, cell='metal')
        for k in range(4):
            a = k * 90 + 45
            p.box(0, 0, 0, 0.9, 0.06, 0.06, '#3a3f47', cell='metal', pos=(x, 3.76, z), R=rot(a))
    pot(p, -1, 3.84, -0.6, r=0.55, h=0.7)
    pan(p, 1, 3.84, 0.6, r=0.6, yaw=-30, food=None)
    for k in range(2):
        p.lathe([(0, 0), (0.24, 0), (0.25, 0.06), (0.2, 0.12), (0, 0.13)], 0.85 + k * 0.38, 3.88, 0.5 + k * 0.2,
                '#7a3d1e', seg=10, cell='matte')
    pan(p, -1.0, 3.84, 0.6, r=0.45, yaw=200)
    # backsplash shelf with salt pots
    p.box(0, 3.72, -1.32, 4.0, 1.1, 0.12, '#dfe6ee', cell='brushed')
    p.box(0, 4.6, -1.15, 3.6, 0.06, 0.36, '#c9d3de', cell='chrome')
    for k, c in enumerate((RED, '#ffffff', MUSTARD)):
        p.cyl(-1.0 + k * 1.0, 4.66, -1.15, 0.13, 0.3, c, seg=8, cell='gloss')
    return p


def _shelf(lite=False):
    p = Part('shelfLite' if lite else 'shelf')
    W, D = 3.6, 1.4
    for x in (-W / 2, W / 2):
        for z in (-D / 2, D / 2):
            p.cyl(x, 0, z, 0.07, 7.4, '#d0d9e3', seg=6, cell='metal')
            if not lite:
                p.cyl(x, 0, z, 0.09, 0.12, '#24262b', seg=6, cell='rubber')
    for i in range(4):
        y = 0.6 + i * 1.8
        p.box(0, y, 0, W + 0.2, 0.08, D + 0.1, '#d7dee6', cell='chrome')
        if not lite:
            for z in (-D / 2, D / 2):
                p.box(0, y + 0.05, z, W + 0.1, 0.08, 0.05, '#c9d3de', cell='chrome', ao=False)
    if lite:
        cols = [MUSTARD, RED, '#3fa34d', ORANGE, '#ffffff']
        for i in range(4):
            y = 0.68 + i * 1.8
            for j in range(4):
                p.box(-1.3 + j * 0.86, y, 0, 0.66, 0.6 + (i + j) % 2 * 0.3, 0.9, cols[(i + j) % 5], cell='satin')
        return p
    # shelf 1 (bottom): flour sacks + boxes
    y = 0.68
    for k, x in enumerate((-1.2, -0.25)):
        rbox(p, x, y, 0.05, 0.86, 0.9, 0.7, '#e8d6b0', bev=0.18, seg=2, cell='matte')
        panel(p, x, y + 0.14, 0.41, 0.66, 0.52, 'lb_flour', face='+z')
    rbox(p, 0.95, y, 0, 1.2, 0.9, 1.0, '#c99a5e', bev=0.04, cell='matte')
    panel(p, 0.95, y + 0.14, 0.5, 1.0, 0.62, 'lb_box', face='+z')
    # shelf 2: cans + jars
    y = 2.48
    for k in range(5):
        can(p, -1.45 + k * 0.42, y, 0.25, ('lb_tomato', 'lb_beans')[k % 2], r=0.19, h=0.46)
    for k in range(3):
        can(p, -1.24 + k * 0.42, y + 0.46, 0.25, 'lb_tomato', r=0.19, h=0.46)
    jar(p, 0.75, y, 0.2, '#e8f4ff', '#3fa34d', 'lb_pickles', r=0.26, h=0.7, fill='#a8d86a')
    jar(p, 1.4, y, 0.2, '#e8f4ff', RED, 'lb_tomato', r=0.24, h=0.6, fill='#ff7a5a')
    # shelf 3: bottles + stacked bowls
    y = 4.28
    for k, (c, lab, shp) in enumerate(((MUSTARD, 'lb_oil', 'squat'), ('#7a3d1e', 'lb_syrup', 'tall'),
                                       (RED, 'lb_soda', 'tall'), ('#ffe14a', 'lb_lemon', 'tall'))):
        glass_bottle(p, -1.45 + k * 0.45, y, 0.2, c, '#ffffff' if k else '#3fa34d', lab, shape=shp, s=0.9)
    for k in range(4):
        bowl(p, 0.9, y + k * 0.1, 0.15, r=0.5, h=0.3, color='#ffffff', inner='#f4f4f4')
    # shelf 4: pots + boxes
    y = 6.08
    pot(p, -1.0, y, 0.1, r=0.55, h=0.6)
    rbox(p, 0.6, y, 0, 1.0, 0.7, 0.9, '#c99a5e', bev=0.04, cell='matte')
    panel(p, 0.6, y + 0.1, 0.45, 0.86, 0.5, 'lb_box2', face='+z')
    rbox(p, 1.45, y, 0.1, 0.5, 0.5, 0.6, RED, bev=0.05, cell='gloss')
    return p


def lamp():
    p = Part('lamp')
    r = 1.25
    # enamel cone shade: outer orange, white inner (glow), steel rim, bulb, cord + ceiling canopy
    p.lathe([(0.22, 0.95), (0.3, 0.78), (r * 0.9, 0.12), (r, 0.0)], 0, 0, 0, ORANGE, seg=16, cell='gloss',
            caps=False)
    p.torus(0, 0.0, 0, r, 0.045, '#e6ebf0', seg=16, seg2=3, cell='chrome')
    p.lathe([(r * 0.97, 0.01), (r * 0.86, 0.11), (0.3, 0.7), (0.22, 0.86)], 0, 0, 0, '#ffffff', seg=16,
            cell='g_bulb', mat=1, caps=False)
    p.sphere(0, 0.18, 0, 0.3, '#ffffff', seg=12, rings=6, sy=0.85, cell='g_white', mat=1)
    p.cyl(0, 0.82, 0, 0.2, 0.25, '#2b2f36', seg=10, cell='satin')
    p.cyl(0, 1.05, 0, 0.035, 6.0, '#2b2f36', seg=5, cell='satin', caps=False)
    p.cyl(0, 6.9, 0, 0.3, 0.12, '#e6ebf0', seg=10, cell='chrome')
    return p


def wall():
    """16-long wall module on the right (x = WALL_X - 0.2), mirrored by a 180 deg turn."""
    p = Part('wall')
    M, x = 16.0, WALL_X - 0.2
    p.box(x, FLOOR, 0, 0.5, 0.5, M, '#5a6270', cell='satin')                  # baseboard
    p.box(x, FLOOR + 3.2, 0, 0.3, 1.2, M, RED, cell='gloss', ao=False)          # red band
    p.box(x - 0.02, FLOOR + 4.6, 0, 0.3, 0.45, M, MUSTARD, cell='gloss', ao=False)
    p.cyl(0, 0, 0, 0.1, M, '#e6ebf0', seg=8, cell='chrome', pos=(x - 0.2, FLOOR + 4.42, -M / 2), R=rot(0, 90))
    # tiled splash band between the stripes
    panel(p, x - 0.16, FLOOR + 0.5, -4, 7.8, 2.7, 'cl_wall_tiles', face='-x')
    # pot shelf with brackets, pots and jars
    p.box(x - 0.5, FLOOR + 8.4, -3, 1.0, 0.14, 6, '#c9d3de', cell='chrome')
    for zz in (-5.6, -0.4):
        p.box(x - 0.3, FLOOR + 7.7, zz, 0.6, 0.7, 0.1, '#9aa4ae', cell='metal')
    pot(p, x - 0.55, FLOOR + 8.54, -5.0, r=0.42, h=0.55, body=RED, lid='#ffffff')
    pot(p, x - 0.55, FLOOR + 8.54, -3.8, r=0.38, h=0.45)
    jar(p, x - 0.55, FLOOR + 8.54, -2.8, '#e8f4ff', MUSTARD, 'lb_pickles', r=0.26, h=0.6, fill='#a8d86a')
    for k in range(3):
        glass_bottle(p, x - 0.55, FLOOR + 8.54, -2.0 + k * 0.45, (MUSTARD, '#7a3d1e', RED)[k], '#ffffff',
                     ('lb_oil', 'lb_syrup', 'lb_soda')[k], shape='tall', s=0.95)
    # utensil rail with ladles, spatula and a pan
    p.cyl(0, 0, 0, 0.05, 5.0, '#e6ebf0', seg=6, cell='chrome', pos=(x - 0.35, FLOOR + 7.0, 1.0), R=rot(0, 90))
    for k in range(4):
        zz = 1.6 + k * 0.9
        bar(p, (x - 0.35, FLOOR + 7.0, zz), (x - 0.38, FLOOR + 5.9, zz), 0.03, '#c9d3de', seg=5, cell='chrome')
        if k % 2 == 0:
            p.sphere(x - 0.4, FLOOR + 5.8, zz, 0.16, '#c9d3de', seg=8, rings=4, sy=0.6, cell='chrome')
        else:
            p.box(x - 0.4, FLOOR + 5.5, zz, 0.04, 0.4, 0.3, '#2b2f36', cell='satin')
    # red frame for the menu sign + framed posters + wall clock
    rbox(p, x - 0.1, FLOOR + 10.3, 4, 0.3, 3.6, 6.8, RED, bev=0.12, cell='gloss')
    frame_picture(p, x - 0.15, FLOOR + 7.6, 4.0, 1.6, 2.2, 'cl_poster', frame='#2b2f36', face='-x')
    frame_picture(p, x - 0.15, FLOOR + 7.6, 6.4, 1.6, 2.2, 'cl_poster2', frame='#2b2f36', face='-x')
    wall_clock(p, x - 0.15, FLOOR + 15.5, -3.0, 'cl_clock', r=0.8, rim=RED, face='-x')
    return p


def build():
    return [C.conveyor_drive(CONV, name='conv'), C.conveyor(CONV, True, 'convLite'), ctr_a(), ctr_b(), ctr_c(),
            C.counter_lite(CTR), fridge(), _range(), _range(True), _shelf(), _shelf(True), lamp(), wall()]


LOD = {'conv': 'convLite', 'ctrA': 'ctrLite', 'ctrB': 'ctrLite', 'ctrC': 'ctrLite', 'range': 'rangeLite',
       'shelf': 'shelfLite'}

# sets that may carry a glow primitive (they had one before: no extra draw calls)
GLOW = {'fridge', 'range', 'rangeLite', 'lamp'}
