"""Finish-counter atlas: one 1024 color texture (+ quarter-res roughness/metal map) for finish.glb.

Same layout rules as the empire atlas (surface + glow swatch cells, then packed sign/decal regions),
drawn with Pillow. Fonts: Inter Black (SIL OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license);
both allow commercial use and only rasterized text ships. The burger badge/picture is our own box
texture (see empire_tex.TexBuilder). Text is limited to short brand words (BURGERS, DINER, ORDER UP).
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .empire_tex import INTER, SERIF, TexBuilder, _canvas, _glow_text, _text


def _grad(w, h, top, bot):
    t = np.linspace(0, 1, h)[:, None, None]
    a = np.array(top, np.float32) * (1 - t) + np.array(bot, np.float32) * t
    return Image.fromarray(np.broadcast_to(a, (h, w, 3)).astype(np.uint8))


class FinishTex(TexBuilder):
    def add(self, name, img2x, rough=0.55, metal=0.0, scale=0.72):
        super().add(name, img2x, rough, metal, scale)

    def build(self):
        self.signs()
        self.menus()
        self.surfaces()
        self.props()

    # ------------------------------------------------------------------ signs (front of the pylons)
    def signs(self):
        # classic: red board, yellow BURGERS, badge
        s = _canvas(384, 160, '#ffffff')
        d = ImageDraw.Draw(s)
        d.rounded_rectangle((6, 6, 762, 314), 40, fill='#e8342a', outline='#ffffff', width=12)
        d.rounded_rectangle((26, 26, 742, 294), 30, outline='#ffc928', width=6)
        self.paste_badge(s, 150, 160, 200, ring='#ffc928')
        _text(s, 'BURGERS', 470, 162, INTER, 520, 140, '#ffd23f', 0.09, '#7a1408', shadow=(0, 9, '#7a1408'))
        self.add('cl_sign', s)
        # classic: ORDER UP header (yellow, red letters)
        o = _canvas(384, 112, '#ffc928')
        d = ImageDraw.Draw(o)
        d.rounded_rectangle((6, 6, 762, 218), 36, fill='#ffc928', outline='#e8342a', width=14)
        _text(o, 'ORDER UP', 384, 114, INTER, 640, 130, '#e8342a', 0.06, '#ffffff', shadow=(0, 7, '#b8231c'))
        self.add('cl_order', o)
        # diner: neon DINER (glow)
        n = _canvas(384, 160, '#14101c')
        d = ImageDraw.Draw(n)
        d.rounded_rectangle((10, 10, 758, 310), 50, outline='#2ff3e0', width=10)
        d.rounded_rectangle((30, 30, 738, 290), 40, outline='#0f7f86', width=4)
        n = _glow_text(n, 'DINER', 384, 150, INTER, 600, 190, '#fff0f6', '#ff2d6f', 18)
        self.add('di_neon', n, 0.5)
        # diner: ORDER UP neon (teal)
        n = _canvas(384, 112, '#14101c')
        d = ImageDraw.Draw(n)
        d.rounded_rectangle((10, 10, 758, 214), 40, outline='#ff2d6f', width=8)
        n = _glow_text(n, 'ORDER UP', 384, 112, INTER, 620, 120, '#effffd', '#19d3c0', 14)
        self.add('di_order', n, 0.5)
        # premium: dark green board, gold serif BURGERS + rule lines
        p = _canvas(384, 160, '#173f31')
        d = ImageDraw.Draw(p)
        d.rounded_rectangle((6, 6, 762, 314), 24, fill='#123528', outline='#e6b445', width=10)
        d.rounded_rectangle((26, 26, 742, 294), 16, outline='#e6b445', width=3)
        _text(p, 'BURGERS', 384, 140, SERIF, 600, 130, '#f6cf63', 0.03, '#8a5a12', shadow=(0, 6, '#06170f'))
        d = ImageDraw.Draw(p)
        for x0, x1 in ((140, 330), (438, 628)):
            d.line((x0, 238, x1, 238), fill='#e6b445', width=4)
        d.regular_polygon((384, 238, 12), 4, rotation=45, fill='#e6b445')
        self.add('pr_sign', p, 0.35)
        # premium: ORDER UP small brass plaque
        p = _canvas(384, 112, '#1e1a17')
        d = ImageDraw.Draw(p)
        d.rounded_rectangle((6, 6, 762, 218), 20, fill='#d8ab45', outline='#8a5a12', width=8)
        d.rounded_rectangle((24, 24, 744, 200), 12, fill='#1e1a17')
        _text(p, 'ORDER UP', 384, 114, SERIF, 560, 100, '#f6cf63', 0.0)
        self.add('pr_order', p, 0.3, 0.6)
        # factory: ORDER UP stencil on machine blue with hazard ends
        f = _canvas(384, 160, '#1f6fe0')
        d = ImageDraw.Draw(f)
        d.rectangle((0, 0, 768, 320), fill='#ffcc1a')
        for k in range(-4, 30):
            x = k * 48
            d.polygon([(x, 320), (x + 24, 320), (x + 104, 0), (x + 80, 0)], fill='#2b2b2b')
        d.rounded_rectangle((34, 34, 734, 286), 18, fill='#1f6fe0', outline='#0d3f8c', width=8)
        _text(f, 'ORDER UP', 384, 150, INTER, 620, 150, '#ffcc1a', 0.0, shadow=(0, 8, '#0d3f8c'))
        for cx in (70, 698):
            d = ImageDraw.Draw(f)
            d.ellipse((cx - 14, 146, cx + 14, 174), fill='#d7dee6', outline='#5b6c80', width=4)
        self.add('fa_sign', f, 0.45)
        # factory: BURGERS stencil plate
        f = _canvas(384, 112, '#3d4652')
        d = ImageDraw.Draw(f)
        d.rounded_rectangle((6, 6, 762, 218), 16, fill='#3d4652', outline='#ffcc1a', width=10)
        _text(f, 'BURGERS', 384, 114, INTER, 600, 120, '#ffcc1a', 0.0)
        self.add('fa_order', f, 0.45)
        # future: ORDER UP neon cyan on navy (glow)
        n = _canvas(384, 160, '#0a1028')
        d = ImageDraw.Draw(n)
        d.rounded_rectangle((10, 10, 758, 310), 60, outline='#ff3fd2', width=8)
        n = _glow_text(n, 'ORDER UP', 384, 150, INTER, 620, 150, '#effeff', '#2ff3ff', 18)
        self.add('fu_sign', n, 0.5)
        n = _canvas(384, 112, '#0a1028')
        d = ImageDraw.Draw(n)
        d.rounded_rectangle((10, 10, 758, 214), 50, outline='#2ff3ff', width=6)
        n = _glow_text(n, 'BURGERS', 384, 112, INTER, 600, 120, '#fff0fc', '#ff3fd2', 14)
        self.add('fu_order', n, 0.5)

    # ------------------------------------------------------------------ menu boards (pictures, no words)
    def _menu_items(self, img, x0, y0, x1, y1, card, price_col, n=3, line='#ffffff'):
        d = ImageDraw.Draw(img)
        cw = (x1 - x0) / n
        for k in range(n):
            cx = int(x0 + cw * (k + 0.5))
            d.rounded_rectangle((int(cx - cw * 0.44), y0, int(cx + cw * 0.44), y1), 22, fill=card)
            self.paste_burger(img, cx, int(y0 + (y1 - y0) * 0.42), int(cw * 0.8))
            yb = int(y0 + (y1 - y0) * 0.84)
            d.rounded_rectangle((int(cx - cw * 0.3), yb - 14, int(cx + cw * 0.3), yb + 14), 14, fill=price_col)

    def menus(self):
        m = _canvas(384, 192, '#e8342a')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((6, 6, 762, 378), 30, fill='#fff3d6', outline='#e8342a', width=14)
        d.rectangle((20, 20, 748, 70), fill='#e8342a')
        for k in range(6):
            d.ellipse((60 + k * 128, 34, 84 + k * 128, 58), fill='#ffc928')
        self._menu_items(m, 40, 96, 728, 356, '#ffffff', '#ffc928')
        self.add('cl_menu', m, 0.4)
        # diner letter-board lightbox (glow)
        m = _canvas(384, 192, '#f4fbff')
        d = ImageDraw.Draw(m)
        d.rectangle((0, 0, 768, 384), fill='#f6fffe')
        d.rectangle((0, 0, 768, 64), fill='#14b8a6')
        d.rectangle((0, 320, 768, 384), fill='#e21e3c')
        self._menu_items(m, 30, 82, 738, 312, '#ffffff', '#e21e3c')
        self.add('di_menu', m, 0.5)
        # premium framed dark menu
        m = _canvas(384, 192, '#1e1a17')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((6, 6, 762, 378), 14, fill='#1e1a17', outline='#d8ab45', width=10)
        self._menu_items(m, 40, 50, 728, 340, '#2c2520', '#d8ab45')
        self.add('pr_menu', m, 0.3)
        # factory status screen (glow): burger icon + progress bars
        m = _canvas(384, 192, '#08141f')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((6, 6, 762, 378), 20, fill='#0b1c2c', outline='#1f6fe0', width=10)
        for gy in range(40, 384, 32):
            d.line((20, gy, 748, gy), fill='#10283d', width=2)
        self._menu_items(m, 30, 40, 738, 344, '#10304a', '#3cff7a')
        self.add('fa_menu', m, 0.4)
        # future holo menu (glow): cyan gradient + cards
        m = _grad(768, 384, (10, 40, 90), (60, 10, 90))
        d = ImageDraw.Draw(m)
        for gx in range(0, 768, 48):
            d.line((gx, 0, gx, 384), fill=(40, 120, 190), width=2)
        d.rounded_rectangle((6, 6, 762, 378), 40, outline='#2ff3ff', width=8)
        self._menu_items(m, 30, 46, 738, 340, (20, 70, 130), '#ff3fd2')
        self.add('fu_menu', m, 0.4)

    # ------------------------------------------------------------------ surfaces
    def surfaces(self):
        rng = np.random.default_rng(11)
        # black marble with gold veins (premium tops)
        S = 512
        yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
        f = np.zeros_like(xx)
        for k in range(6):
            a = rng.random() * math.tau
            f += np.sin((xx * math.cos(a) + yy * math.sin(a)) * (4 + k * 3) + np.sin(yy * 7 + k) * 1.5) / (k + 1)
        vein = np.exp(-np.abs(np.sin(f * 2.2)) * 18)
        base = np.array([30, 28, 30], np.float32) + (f[..., None] * 6)
        gold = np.array([226, 182, 90], np.float32)
        col = base * (1 - vein[..., None] * 0.9) + gold * vein[..., None] * 0.9
        self.add('marble', Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)), 0.12, scale=0.4)
        # white marble (premium bay plate)
        col = np.array([238, 232, 224], np.float32) - vein[..., None] * np.array([70, 60, 40]) * 0.6 + f[..., None] * 3
        self.add('marble_w', Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)), 0.15, scale=0.4)
        # diamond tread plate (factory)
        im = Image.new('RGB', (256, 256), '#a7b0ba')
        d = ImageDraw.Draw(im)
        for j in range(0, 256 + 32, 32):
            for i in range(0, 256 + 32, 32):
                o = 16 if (j // 32) % 2 else 0
                cx, cy = i + o, j
                ang = 45 if (j // 32) % 2 else -45
                L, W = 11, 3.5
                ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
                pts = [(cx + ca * L - sa * W, cy + sa * L + ca * W), (cx + ca * L + sa * W, cy + sa * L - ca * W),
                       (cx - ca * L + sa * W, cy - sa * L - ca * W), (cx - ca * L - sa * W, cy - sa * L + ca * W)]
                d.polygon([(x + 1.5, y + 2) for x, y in pts], fill='#6f7884')
                d.polygon(pts, fill='#dfe5eb')
        self.add('diamond', im.resize((256, 256)), 0.35, 0.8, scale=0.5)
        # formica boomerang (diner tops)
        im = Image.new('RGB', (512, 512), '#e9fbf6')
        d = ImageDraw.Draw(im)
        for _ in range(70):
            x, y = rng.integers(0, 512, 2)
            a = rng.random() * 360
            c = ['#ff6b8a', '#19c4b0', '#ffc24a', '#9aa6b4'][rng.integers(0, 4)]
            d.arc((x - 26, y - 14, x + 26, y + 14), a, a + 120, fill=c, width=5)
        for _ in range(140):
            x, y = rng.integers(0, 512, 2)
            d.ellipse((x - 3, y - 3, x + 3, y + 3), fill=['#ff6b8a', '#19c4b0', '#9aa6b4'][rng.integers(0, 3)])
        self.add('formica', im, 0.2, scale=0.4)
        # hologram ring texture for the future handoff pad (glow)
        S = 256
        yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
        r = np.hypot(xx - S / 2, yy - S / 2) / (S / 2)
        a = np.arctan2(yy - S / 2, xx - S / 2)
        ring = np.exp(-((r - 0.92) / 0.04) ** 2) + np.exp(-((r - 0.7) / 0.025) ** 2) * (np.sin(a * 12) > -0.2)
        ring += np.exp(-((r - 0.5) / 0.02) ** 2) * 0.6
        ring += (r < 0.94) * 0.12
        cyan = np.array([47, 243, 255], np.float32)
        mag = np.array([255, 63, 210], np.float32)
        col = cyan * np.clip(ring, 0, 1.4)[..., None] + mag * (np.exp(-((r - 0.7) / 0.06) ** 2) * 0.3)[..., None]
        col = col + np.array([10, 16, 40], np.float32)
        self.add('fu_pad', Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)), 0.3, scale=0.5)
        # POS screens (glow): cashier view (burger tiles + total bar)
        for name, bg, acc in (('pos', '#103a5c', '#ffc928'), ('pos_fu', '#0b1a44', '#2ff3ff')):
            sc = _canvas(160, 112, bg)
            d = ImageDraw.Draw(sc)
            d.rectangle((0, 0, 320, 40), fill=acc)
            for k in range(3):
                for j in range(2):
                    x, y = 22 + k * 98, 56 + j * 80
                    d.rounded_rectangle((x, y, x + 84, y + 68), 10, fill='#ffffff')
                    self.paste_burger(sc, x + 42, y + 34, 64)
            self.add(name, sc, 0.3)
        # bell top / badge decal
        self.add('badge', self.badge.resize((320, 320), Image.LANCZOS), 0.45, scale=1.0)

    # ------------------------------------------------------------------ prop decals
    def props(self):
        # portion wrap sticker: badge on a red/white checked paper strip
        w = _canvas(128, 128, '#ffffff')
        d = ImageDraw.Draw(w)
        for i in range(0, 256, 32):
            for j in range(0, 256, 32):
                if (i // 32 + j // 32) % 2:
                    d.rectangle((i, j, i + 31, j + 31), fill='#ffe1d6')
        self.paste_badge(w, 128, 128, 200, ring='#e8342a')
        self.add('wrap', w, 0.6, scale=1.0)
        # gold coin face: rim + embossed burger silhouette
        c = _canvas(128, 128, '#c98a12')
        d = ImageDraw.Draw(c)
        d.ellipse((4, 4, 252, 252), fill='#f5b623')
        d.ellipse((22, 22, 234, 234), fill='#ffd257', outline='#d9930e', width=8)
        # burger glyph (bun dome, patty, bun) embossed
        for (y0, y1, col) in ((70, 128, '#f3a514'), (134, 158, '#d9930e'), (164, 190, '#f3a514')):
            d.rounded_rectangle((66, y0, 190, y1), 26 if y0 == 70 else 12, fill=col, outline='#b9790a', width=5)
        d.pieslice((66, 50, 190, 200), 180, 360, fill='#f3a514', outline='#b9790a', width=5)
        d.rectangle((70, 118, 186, 128), fill='#f3a514')
        for sx, sy in ((100, 92), (128, 80), (156, 92), (116, 110), (142, 110)):
            d.ellipse((sx - 5, sy - 3, sx + 5, sy + 3), fill='#fff1b8')
        self.add('coin', c, 0.3, 1.0, scale=1.0)
        # banknote
        b = _canvas(192, 96, '#5fc46a')
        d = ImageDraw.Draw(b)
        d.rounded_rectangle((4, 4, 380, 188), 14, fill='#7fd98a', outline='#2f8f45', width=8)
        d.rounded_rectangle((22, 22, 362, 170), 8, outline='#3fa856', width=4)
        d.ellipse((136, 40, 248, 152), fill='#bff0c4', outline='#2f8f45', width=6)
        self.paste_burger(b, 192, 98, 92)
        for cx in (62, 322):
            d.ellipse((cx - 22, 74, cx + 22, 118), outline='#2f8f45', width=6)
        self.add('cash', b, 0.7, scale=1.0)
        # tray liner (paper with brand pattern)
        t = _canvas(192, 128, '#fff4dc')
        d = ImageDraw.Draw(t)
        for k in range(-6, 20):
            d.line((k * 36, 0, k * 36 + 160, 256), fill='#ffe6b0', width=10)
        self.paste_badge(t, 192, 128, 150, ring='#e8342a')
        self.add('liner', t, 0.75, scale=1.0)
        # bag face: kraft with badge
        g = _canvas(128, 128, '#c98f55')
        d = ImageDraw.Draw(g)
        a = np.asarray(g, np.float32).copy()
        a += np.random.default_rng(2).normal(0, 5, a.shape)
        g = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
        self.paste_badge(g, 128, 140, 170, ring='#ffffff')
        self.add('bag', g, 0.8, scale=1.0)
