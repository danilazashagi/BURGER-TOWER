"""Stations atlas: one 1024 color texture (+ quarter-res roughness/metal map) for stations.glb.

Same layout rules as the empire / finish atlases (flat surface + glow swatch cells, then packed decal
regions drawn with Pillow). Everything is drawn here from code: brushed steel, perforated vent, hazard
and barber stripes, glass with fake reflections, gauge dial, wood grain, the printer screen and the
checker. Text: none except tick numbers (Inter Black, SIL OFL 1.1, rasterized only).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .empire_tex import INTER, TexBuilder, _text


def _solid(color, px=64):
    return Image.new('RGB', (px * 2, px * 2), color)


class StationsTex(TexBuilder):
    def build(self):
        rng = np.random.default_rng(11)
        # extra flat finishes (the base cells are matte / satin / gloss / metal)
        self.add('chrome', _solid('#ffffff'), 0.1, 1.0, scale=1.0)
        self.add('rubber', _solid('#ffffff'), 0.9, 0.0, scale=1.0)
        self.add('enamel', _solid('#ffffff'), 0.24, 0.0, scale=1.0)
        self.add('glow_w', _solid('#ffffff'), 0.5, 0.0, scale=1.0)
        # brushed steel: fine horizontal streaks (multiplied by vertex colour)
        a = np.full((256, 256), 228.0)
        for _ in range(900):
            y = rng.integers(0, 256)
            x0 = rng.integers(-60, 256)
            ln = rng.integers(30, 180)
            a[y, max(0, x0):min(256, x0 + ln)] += rng.normal(0, 14)
        a = np.clip(a, 150, 255)
        img = Image.fromarray(np.stack([a, a, a * 1.02], -1).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5))
        self.add('brushed', img, 0.32, 1.0, scale=0.5)
        # perforated vent: dark round holes in a light plate (tinted by vertex colour)
        v = Image.new('RGB', (256, 128), '#f2f2f2')
        d = ImageDraw.Draw(v)
        for j in range(5):
            for i in range(11):
                cx, cy = 16 + i * 22 + (11 if j % 2 else 0), 18 + j * 23
                if cx > 244:
                    continue
                d.ellipse((cx - 7, cy - 7, cx + 7, cy + 7), fill='#2a2c31')
                d.arc((cx - 7, cy - 7, cx + 7, cy + 7), 200, 340, fill='#ffffff', width=2)
        self.add('vent', v, 0.4, 0.5, scale=0.5)
        # louvre slots (horizontal)
        lv = Image.new('RGB', (128, 128), '#e8e8e8')
        d = ImageDraw.Draw(lv)
        for k in range(6):
            y = 10 + k * 20
            d.rounded_rectangle((10, y, 118, y + 10), 5, fill='#24262b')
            d.line((14, y + 11, 114, y + 11), fill='#ffffff', width=2)
        self.add('louvre', lv, 0.4, 0.3, scale=0.5)
        # diagonal stripes: hazard (yellow/black), barber (red/white), danger (red/black)
        for name, ca, cb in (('stripe_hz', '#ffcc1a', '#24262b'), ('stripe_rw', '#ffffff', '#e5322b'),
                             ('stripe_rk', '#ef3b2c', '#24262b')):
            s = Image.new('RGB', (256, 256), ca)
            d = ImageDraw.Draw(s)
            for x in range(-256, 512, 64):
                d.polygon([(x, 0), (x + 32, 0), (x + 32 + 256, 256), (x + 256, 256)], fill=cb)
            self.add(name, s, 0.3, scale=0.5)
        # glass: sky gradient + diagonal reflection streaks + food silhouettes at the bottom (hopper window)
        t = np.linspace(0, 1, 256)[:, None, None]
        top, bot = np.array([214, 244, 255], np.float32), np.array([120, 190, 230], np.float32)
        g = np.broadcast_to(top * (1 - t) + bot * t, (256, 256, 3)).copy()
        yy, xx = np.mgrid[0:256, 0:256]
        for off, wd in ((40, 22), (96, 8)):
            band = np.abs((xx + yy * 0.7) - (150 + off)) < wd
            g[band] = g[band] * 0.4 + 255 * 0.6
        self.add('glass', Image.fromarray(g.clip(0, 255).astype(np.uint8)), 0.05, 0.1, scale=0.5)
        gf = Image.fromarray(g.clip(0, 255).astype(np.uint8))
        d = ImageDraw.Draw(gf)
        for k in range(14):
            cx = 10 + k * 18 + rng.integers(-5, 6)
            cy = 222 + rng.integers(-14, 14)
            col = ['#b4612e', '#ffc21f', '#7cc242', '#e8402e', '#f3c27a'][k % 5]
            d.ellipse((cx - 18, cy - 12, cx + 18, cy + 12), fill=col, outline='#ffffff', width=2)
        for k in range(9):
            cx = 20 + k * 27 + rng.integers(-4, 5)
            cy = 198 + rng.integers(-8, 8)
            col = ['#ffc21f', '#b4612e', '#7cc242', '#f3c27a'][k % 4]
            d.ellipse((cx - 15, cy - 10, cx + 15, cy + 10), fill=col, outline='#ffffff', width=2)
        gf = gf.filter(ImageFilter.GaussianBlur(0.8))
        self.add('glass_food', gf, 0.05, 0.1, scale=0.5)
        # gauge dial: white face, ticks, green/red arc, needle, chrome rim
        gd = Image.new('RGB', (256, 256), '#d7dde4')
        d = ImageDraw.Draw(gd)
        d.ellipse((4, 4, 252, 252), fill='#aeb7c2')
        d.ellipse((20, 20, 236, 236), fill='#ffffff')
        d.arc((44, 44, 212, 212), 150, 300, fill='#36c45a', width=14)
        d.arc((44, 44, 212, 212), 300, 390, fill='#ef3b2c', width=14)
        for k in range(11):
            a = math.radians(150 + k * 24)
            r0, r1 = 92, 106 if k % 2 else 112
            d.line((128 + math.cos(a) * r0, 128 + math.sin(a) * r0, 128 + math.cos(a) * r1, 128 + math.sin(a) * r1),
                   fill='#1c2030', width=5)
        a = math.radians(330)
        d.line((128, 128, 128 + math.cos(a) * 90, 128 + math.sin(a) * 90), fill='#e5322b', width=9)
        d.ellipse((114, 114, 142, 142), fill='#1c2030')
        self.add('gauge', gd, 0.15, scale=0.5)
        # wood grain (handles)
        w = np.zeros((128, 256, 3), np.float32)
        yy, xx = np.mgrid[0:128, 0:256].astype(np.float32)
        f = np.sin(yy * 0.35 + np.sin(xx * 0.03) * 3 + np.sin(xx * 0.11 + yy * 0.05) * 0.8)
        base = np.array([176, 104, 52], np.float32)
        dark = np.array([112, 58, 26], np.float32)
        k = (f * 0.5 + 0.5)[..., None] ** 2
        w = base * (1 - k * 0.6) + dark * k * 0.6
        self.add('wood', Image.fromarray(w.clip(0, 255).astype(np.uint8)), 0.55, scale=0.5)
        # printer screen (glow): cyan UI with a burger stack icon and progress bar
        sc = Image.new('RGB', (256, 160), '#06203a')
        d = ImageDraw.Draw(sc)
        d.rectangle((0, 0, 256, 26), fill='#2ff3ff')
        for k, col in enumerate(('#ffb347', '#7b3f1d', '#ffd23f', '#6fe06a', '#ffb347')):
            d.rounded_rectangle((26, 104 - k * 16, 106, 118 - k * 16), 6, fill=col)
        d.rounded_rectangle((130, 50, 236, 66), 8, outline='#2ff3ff', width=3)
        d.rounded_rectangle((133, 53, 200, 63), 5, fill='#ff3fd2')
        for k in range(3):
            d.rounded_rectangle((130, 82 + k * 22, 236 - k * 26, 94 + k * 22), 5, fill='#1d6f8a')
        self.add('screen', sc, 0.3, scale=0.5)
        # chequer (finish banner frame / flags)
        c = Image.new('RGB', (128, 128), '#ffffff')
        d = ImageDraw.Draw(c)
        for j in range(4):
            for i in range(4):
                if (i + j) % 2:
                    d.rectangle((i * 32, j * 32, i * 32 + 31, j * 32 + 31), fill='#15171c')
        self.add('checker', c, 0.4, scale=0.5)
        # knob face: dark cap with a white pointer line and grip ring
        kn = Image.new('RGB', (128, 128), '#ffffff')
        d = ImageDraw.Draw(kn)
        d.ellipse((6, 6, 122, 122), fill='#d0d0d0')
        d.ellipse((18, 18, 110, 110), fill='#ffffff')
        d.rounded_rectangle((58, 14, 70, 64), 5, fill='#1c2030')
        self.add('knob', kn, 0.25, scale=0.5)
        # station plate decal (small white rivet-plate with a red/black warning line), tinted per use
        pl = Image.new('RGB', (192, 96), '#e9edf1')
        d = ImageDraw.Draw(pl)
        d.rounded_rectangle((4, 4, 188, 92), 12, outline='#9aa4b0', width=4)
        for x, y in ((16, 16), (176, 16), (16, 80), (176, 80)):
            d.ellipse((x - 6, y - 6, x + 6, y + 6), fill='#9aa4b0')
        for k in range(4):
            d.rounded_rectangle((36, 26 + k * 13, 156 - k * 18, 33 + k * 13), 3, fill='#6c7683')
        self.add('plate', pl, 0.35, 0.4, scale=0.5)
        _ = _text  # tick numbers not needed: keep the import for future labels
