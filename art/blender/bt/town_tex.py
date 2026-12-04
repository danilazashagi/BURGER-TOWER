"""Burger Town atlas: one 1024 colour texture (+ quarter-res roughness/metal map) for town.glb.

Reuses the empire atlas machinery (packing, fitted text, badge) and adds:
- seamless tiling patches ('tile' items, wrap-padded): one patch covers `TILE_M` metres of floor, so a floor is a grid
  of 2-triangle quads that each show the whole patch (pavers, asphalt, cobbles, checker, plate, grass, water, ...).
  Patches are drawn near-white where they are meant to be tinted by vertex colour.
- town signage: district boards ("OPENS AT LEVEL N"), barrier banners, shop signs for background buildings, the brand
  signs of the 7 businesses, the PLAY stop.
Fonts: Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license), rasterised only.
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import empire_tex as ET
from .empire_tex import INTER, SERIF, _canvas, _glow_text, _text

SIZE = ET.SIZE
PAD = ET.PAD
TILE_PX = 128
TILE_M = {'pave': 2.0, 'asphalt': 4.0, 'cobble': 2.0, 'checker': 2.0, 'plate': 2.0, 'bigtile': 2.0, 'grass': 4.0,
          'water': 4.0, 'roof': 2.0, 'planks': 2.0, 'herring': 2.0, 'brick': 2.0,}

# surface cells: (colour, roughness, metal)
ET.CELLS.update({
    'matte': ('#ffffff', 0.78, 0.0),
    'satin': ('#ffffff', 0.45, 0.0),
    'gloss': ('#ffffff', 0.18, 0.0),
    'metal': ('#ffffff', 0.32, 1.0),
    'chrome': ('#ffffff', 0.12, 1.0),
    'leaf': ('#ffffff', 0.62, 0.0),
})


def _periodic_noise(n, sigma, seed):
    """Seamless (periodic) gaussian-blurred noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    a = rng.standard_normal((n, n))
    f = np.fft.fftfreq(n)
    k = np.exp(-(f[:, None] ** 2 + f[None, :] ** 2) * (2 * math.pi * sigma) ** 2 / 2)
    b = np.real(np.fft.ifft2(np.fft.fft2(a) * k))
    b -= b.min()
    return b / max(1e-6, b.max())


def _img(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


class TownTex(ET.TexBuilder):
    def __init__(self, root):
        super().__init__(root)
        self.tiles = set()

    def tile(self, name, img, rough=0.7, metal=0.0):
        assert img.size == (TILE_PX, TILE_PX), name
        self.items.append((name, img, rough, metal))
        self.tiles.add(name)

    def label(self, name, text, w, h, bg, fg, font=INTER, outline=None, glow=None, radius=0.18, sub=None, sub_fg=None,
              stroke=0.0, rough=0.5, badge=False, scale=0.5):
        """Rounded sign board. glow=(core, halo) draws neon text on a dark board (use with the glow material)."""
        im = _canvas(w, h, bg)
        d = ImageDraw.Draw(im)
        W, Hh = w * 2, h * 2
        r = int(min(W, Hh) * radius)
        if outline:
            d.rounded_rectangle((4, 4, W - 5, Hh - 5), r, fill=bg, outline=outline, width=max(6, Hh // 18))
        x0 = 0
        if badge:
            dd = int(Hh * 0.72)
            self.paste_badge(im, Hh // 2 + 6, Hh // 2, dd, ring=outline or '#ffffff')
            x0 = Hh
        tw = W - x0 - Hh * 0.25
        cy = Hh * (0.4 if sub else 0.5)
        if glow:
            im = _glow_text(im, text, x0 + (W - x0) // 2, int(cy), font, tw, Hh * (0.5 if sub else 0.62), glow[0],
                            glow[1], max(6, Hh // 14))
        else:
            _text(im, text, x0 + (W - x0) // 2, int(cy), font, tw, Hh * (0.5 if sub else 0.62), fg, stroke,
                  outline or bg)
        if sub:
            _text(im, sub, x0 + (W - x0) // 2, int(Hh * 0.78), font, tw * 0.9, Hh * 0.24, sub_fg or fg)
        self.add(name, im, rough, scale=scale)

    # ------------------------------------------------------------------ content
    def build(self):
        self.build_tiles()
        self.build_facades()
        self.build_signs()

    def build_tiles(self):
        N = TILE_PX
        yy, xx = np.mgrid[0:N, 0:N]
        # pavers: 4 x 4 square slabs (0.5 m) with bevelled edges, light, tinted per district
        n1 = _periodic_noise(N, 1.5, 1)
        a = np.full((N, N), 236.0)
        s = N // 4
        rng = np.random.default_rng(4)
        for i in range(4):
            for j in range(4):
                a[j * s:(j + 1) * s, i * s:(i + 1) * s] += rng.uniform(-12, 10)
        gx, gy = xx % s, yy % s
        edge = np.minimum(np.minimum(gx, s - 1 - gx), np.minimum(gy, s - 1 - gy))
        a = a + (n1 - 0.5) * 14
        a[edge < 2] = 170
        a[(edge >= 2) & (edge < 4)] -= 14
        a[(gy == 2) | (gx == 2)] += 10
        self.tile('pave', _img(np.dstack([a, a * 0.985, a * 0.96])), 0.72)
        # big tiles (skyline): 2 x 2 large slabs, crisp joints
        b = np.full((N, N), 240.0) + (_periodic_noise(N, 3, 2) - 0.5) * 8
        s2 = N // 2
        e2 = np.minimum(np.minimum(xx % s2, s2 - 1 - xx % s2), np.minimum(yy % s2, s2 - 1 - yy % s2))
        b[e2 < 1] = 190
        self.tile('bigtile', _img(np.dstack([b * 0.98, b * 0.99, b])), 0.3)
        # asphalt: soft mottling + fine aggregate speckles
        n2 = _periodic_noise(N, 6, 3)
        n3 = _periodic_noise(N, 0.6, 5)
        c = 200 + (n2 - 0.5) * 26 + (n3 - 0.5) * 30
        sp = np.random.default_rng(6).random((N, N))
        c[sp > 0.985] += 26
        c[sp < 0.01] -= 30
        self.tile('asphalt', _img(np.dstack([c, c, c * 1.02])), 0.86)
        # cobbles: jittered voronoi-ish rounded stones (periodic)
        self.tile('cobble', self._cobble(N, 7, 9), 0.75)
        # checker: black/white 4 x 4 (0.5 m), slightly glossy
        ch = ((xx // s + yy // s) % 2).astype(np.float32)
        v = np.where(ch > 0, 244.0, 46.0) + (_periodic_noise(N, 2, 10) - 0.5) * 10
        e = np.minimum(np.minimum(gx, s - 1 - gx), np.minimum(gy, s - 1 - gy))
        v[e < 1] = 120
        self.tile('checker', _img(np.dstack([v, v, v])), 0.32)
        # diamond tread plate
        p = np.full((N, N), 196.0) + (_periodic_noise(N, 4, 11) - 0.5) * 18
        q = 16
        for oy in range(0, N, q):
            for ox in range(0, N, q):
                for (cx, cy, ang) in ((ox + 4, oy + 4, 1), (ox + 12, oy + 12, -1)):
                    d = np.abs((xx - cx) * 0.7 + ang * (yy - cy) * 0.7)
                    m = (np.abs((xx - cx) - ang * (yy - cy)) < 1.6) & (d < 5)
                    p[m] = 236
                    sh = (np.abs((xx - cx) - ang * (yy - cy) - 1.6) < 1.0) & (d < 5)
                    p[sh] = 150
        self.tile('plate', _img(np.dstack([p, p * 1.01, p * 1.03])), 0.38, 0.85)
        # grass: blotchy greens with blade speckles (tinted by vertex colour)
        gr = 215 + (_periodic_noise(N, 7, 12) - 0.5) * 50 + (_periodic_noise(N, 0.7, 13) - 0.5) * 34
        self.tile('grass', _img(np.dstack([gr * 0.96, gr, gr * 0.9])), 0.9)
        # water: base blue + wavy highlight lines (periodic)
        w1 = np.sin((xx / N) * 2 * math.pi * 3 + np.sin((yy / N) * 2 * math.pi * 2) * 1.6)
        w2 = np.sin((yy / N) * 2 * math.pi * 4 + np.sin((xx / N) * 2 * math.pi * 3) * 1.3)
        hl = np.clip((w1 * w2 - 0.55) * 5, 0, 1)
        nn = _periodic_noise(N, 5, 14)
        base = np.dstack([60 + nn * 30, 190 + nn * 30, 222 + nn * 20])
        base = base * (1 - hl[..., None] * 0.6) + 255 * hl[..., None] * 0.6
        self.tile('water', _img(base), 0.06)
        # roof tiles: overlapping rows of rounded shingles (tinted)
        r = np.full((N, N), 225.0)
        rows = 8
        rh = N // rows
        for k in range(rows):
            y0 = k * rh
            off = (k % 2) * (N // 16)
            band = (yy >= y0) & (yy < y0 + rh)
            t = (yy - y0) / rh
            r[band] = 236 - t[band] * 60
            seam = band & (((xx + off) % (N // 8)) < 2)
            r[seam] = 150
        r += (_periodic_noise(N, 2, 15) - 0.5) * 16
        self.tile('roof', _img(np.dstack([r, r, r])), 0.6)
        # planks (deck / wood floors), tinted
        pl = np.full((N, N), 222.0) + (_periodic_noise(N, 1.0, 16) - 0.5) * 10
        grain = np.sin(xx / N * 2 * math.pi * 23 + (_periodic_noise(N, 3, 17) - 0.5) * 9) * 10
        pl += grain
        pw = N // 8
        for k in range(8):
            pl[:, k * pw:k * pw + 2] = 140
            pl[:, k * pw + 2:(k + 1) * pw] += np.random.default_rng(k).uniform(-14, 10)
            cut = (k * 37) % N
            pl[cut:cut + 2, k * pw:(k + 1) * pw] = 150
        self.tile('planks', _img(np.dstack([pl, pl * 0.97, pl * 0.93])), 0.62)
        # herringbone (premium plaza), tinted
        hb = np.full((N, N), 225.0)
        u, v = (xx + yy) % 32, (xx - yy) % 32
        hb += np.where(((xx // 16) + (yy // 16)) % 2 == 0, 8, -8)
        hb[(u < 1) | (v < 1)] = 160
        hb += (_periodic_noise(N, 1.2, 18) - 0.5) * 18
        self.tile('herring', _img(np.dstack([hb, hb * 0.98, hb * 0.95])), 0.6)
        # brick wall (tinted): running bond, 8 courses per patch
        bk = np.full((N, N), 200.0)
        ch_ = N // 16
        bw = N // 4
        rng = np.random.default_rng(20)
        for k in range(16):
            off = (k % 2) * bw // 2
            for c_ in range(-1, 5):
                x0 = (c_ * bw + off) % N
                val = 232 + rng.uniform(-22, 12)
                xs = (np.arange(x0 + 1, x0 + bw - 1) % N)
                bk[k * ch_ + 1:(k + 1) * ch_ - 1, xs] = val
        bk += (_periodic_noise(N, 0.8, 21) - 0.5) * 16
        self.tile('brick', _img(np.dstack([bk, bk, bk])), 0.8)

    def _cobble(self, N, cells, seed):
        rng = np.random.default_rng(seed)
        pts = []
        for i in range(cells):
            for j in range(cells):
                pts.append(((i + 0.5 + rng.uniform(-0.3, 0.3)) * N / cells, (j + 0.5 + rng.uniform(-0.3, 0.3)) * N / cells))
        pts = np.array(pts)
        yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
        d1 = np.full((N, N), 1e9, np.float32)
        d2 = np.full((N, N), 1e9, np.float32)
        idx = np.zeros((N, N), np.int32)
        for k, (px, py) in enumerate(pts):
            for ox in (-N, 0, N):
                for oy in (-N, 0, N):
                    d = np.hypot(xx - px - ox, yy - py - oy)
                    closer = d < d1
                    d2 = np.where(closer, d1, np.minimum(d2, d))
                    idx = np.where(closer, k, idx)
                    d1 = np.where(closer, d, d1)
        edge = d2 - d1
        tone = rng.uniform(-18, 14, len(pts))[idx]
        a = 228 + tone - np.clip(4 - edge, 0, 4) * 18 - (d1 / (N / cells)) * 30
        return _img(np.dstack([a, a * 0.97, a * 0.92]))

    def build_facades(self):
        # glass (sky reflection)
        t = np.linspace(0, 1, 128)[:, None, None]
        top, bot = np.array([200, 238, 255], np.float32), np.array([80, 150, 210], np.float32)
        a = np.broadcast_to(top * (1 - t) + bot * t, (128, 128, 3)).copy()
        yy, xx = np.mgrid[0:128, 0:128]
        for off, wd in ((30, 12), (62, 5)):
            band = np.abs((xx + yy * 0.8) - (90 + off)) < wd
            a[band] = a[band] * 0.45 + 255 * 0.55
        self.add('glass', _img(a), 0.06, scale=1.0)
        # curtain wall panel (2 x 4 panes), lit pattern for towers
        c = Image.new('RGB', (256, 512), '#2a4a7a')
        d = ImageDraw.Draw(c)
        for j in range(8):
            for i in range(4):
                x0, y0 = 8 + i * 62, 8 + j * 63
                f = 0.15 + 0.85 * ((i * 5 + j * 3) % 7) / 6
                col = tuple(int(v) for v in np.array([120, 200, 255]) * (0.55 + 0.45 * f))
                d.rectangle((x0, y0, x0 + 54, y0 + 54), fill=col)
                d.polygon([(x0, y0 + 54), (x0 + 30, y0), (x0 + 44, y0), (x0 + 14, y0 + 54)], fill=(215, 240, 255))
        self.add('curtain', c, 0.1, scale=0.75)
        # lit interior: warm room, ceiling lamps, diners at tables (glow)
        self.add('win_lit', self._interior('#ffc96b', '#b4552f', '#7a3b22', people=True), 0.5, scale=0.75)
        # shop interior: shelves with goods (glow)
        self.add('shop_int', self._shop(), 0.5, scale=0.75)
        # residential window: curtains + soft room (lit)
        rw = _canvas(64, 96, '#ffe1a6')
        d = ImageDraw.Draw(rw)
        d.rectangle((0, 140, 128, 192), fill='#e9b878')
        d.polygon([(0, 0), (44, 0), (30, 192), (0, 192)], fill='#f05a4a')
        d.polygon([(128, 0), (84, 0), (98, 192), (128, 192)], fill='#f05a4a')
        d.rectangle((0, 0, 128, 14), fill='#c43c30')
        self.add('win_home', rw, 0.5, scale=0.75)
        # garage roller door
        rd = _canvas(96, 96, '#c9d0d8')
        d = ImageDraw.Draw(rd)
        for k in range(0, 192, 14):
            d.rectangle((0, k, 192, k + 4), fill='#97a3b0')
        d.rectangle((0, 176, 192, 192), fill='#ffc62e')
        self.add('roller', rd, 0.45, 0.3, scale=0.66)
        # globe (franchise)
        self.add('globe', self.globe(128, 64), 0.35, scale=1.0)

    def _interior(self, wall, floor, sil, people=True):
        w = Image.new('RGB', (512, 256), wall)
        a = np.asarray(w, np.float32).copy()
        t = np.linspace(0, 1, 256)[:, None, None]
        w = _img(a * (1.05 - 0.35 * t))
        d = ImageDraw.Draw(w)
        for lx in (110, 400):
            d.polygon([(lx - 30, 40), (lx + 30, 40), (lx + 16, 10), (lx - 16, 10)], fill='#3a2a22')
            d.ellipse((lx - 22, 34, lx + 22, 54), fill='#fff6d0')
        d.rectangle((0, 190, 512, 256), fill=floor)
        d.rectangle((0, 90, 512, 104), fill='#ffffff')
        if people:
            for px, s in ((80, 1.0), (190, 0.9), (330, 1.05), (440, 0.95)):
                hh = int(120 * s)
                d.ellipse((px - 22, 180 - hh - 20, px + 22, 180 - hh + 24), fill=sil)
                d.rounded_rectangle((px - 34, 180 - hh + 20, px + 34, 230), 24, fill=sil)
            d.rectangle((130, 170, 270, 186), fill='#5a2a16')
            d.rectangle((360, 170, 500, 186), fill='#5a2a16')
        return w

    def _shop(self):
        w = Image.new('RGB', (512, 256), '#fff0d0')
        d = ImageDraw.Draw(w)
        rng = np.random.default_rng(30)
        for row in range(3):
            y = 40 + row * 62
            d.rectangle((20, y + 44, 492, y + 52), fill='#8a5a32')
            x = 26
            while x < 480:
                ww = int(rng.uniform(16, 34))
                hh = int(rng.uniform(22, 42))
                col = tuple(int(c) for c in rng.choice([[232, 72, 60], [255, 196, 64], [80, 170, 230], [90, 190, 110],
                                                        [255, 140, 60], [240, 240, 240]]))
                d.rounded_rectangle((x, y + 44 - hh, x + ww, y + 44), 4, fill=col)
                x += ww + 4
        d.rectangle((0, 226, 512, 256), fill='#c98b4a')
        return w

    def build_signs(self):
        RED, YEL, WHITE, DARK = '#e8342a', '#ffd23f', '#ffffff', '#1f2430'
        self.add('badge', self.badge.resize((256, 256), Image.LANCZOS), 0.45, scale=1.0)
        # ---- business brand signs
        self.label('stand_sign', 'BURGERS', 384, 96, RED, YEL, outline=WHITE, stroke=0.06)
        self.label('truck_side', 'BURGER TRUCK', 512, 128, '#ff7a2f', WHITE, outline=WHITE, badge=True, stroke=0.06)
        self.label('fascia', 'BURGER TOWER', 512, 96, WHITE, RED, outline=RED, badge=True, radius=0.08)
        self.label('neon_open', 'OPEN', 256, 96, '#1a0f24', None, outline='#2fd8ff', glow=('#ffe3f4', '#ff3fa8'))
        self.label('neon_brand', 'BURGER TOWER', 512, 128, '#1b1430', None, outline=RED, glow=('#fff7cc', '#ffb020'))
        self.label('neon_diner', 'DINER', 320, 112, '#10202a', None, outline='#2fd8ff', glow=('#e8ffff', '#2fd8ff'))
        self.label('neon_shakes', 'SHAKES', 320, 112, '#22101e', None, outline='#ff6ad0', glow=('#ffe6f6', '#ff4fb0'))
        self.label('dt_sign', 'DRIVE THRU', 384, 128, '#ffcf2e', RED, outline=RED)
        self.label('ph_sign', 'BURGER HOUSE', 512, 128, '#173f31', '#f6cf63', font=SERIF, outline='#e6b445',
                   sub='PREMIUM  ·  EST. 2026', sub_fg='#e6b445', radius=0.1)
        self.label('factory_sign', 'BURGER FACTORY', 512, 96, '#2d4a6e', '#ffc62e', outline='#ffc62e', radius=0.06)
        self.label('hq_sign', 'BURGER TOWER HQ', 512, 112, '#0e1830', None, outline='#52f2ff',
                   glow=('#eaffff', '#52f2ff'))
        self.label('blimp', 'EAT BIG!', 384, 96, YEL, RED, badge=True, outline=RED)
        self.label('coming', 'COMING SOON', 384, 160, WHITE, RED, outline=RED, sub='BUILD ON THE PAD',
                   sub_fg='#2fb35a', radius=0.1)
        self.label('play', 'PLAY', 256, 112, '#2fb35a', WHITE, outline=WHITE, stroke=0.05)
        self.label('welcome', 'BURGER TOWN', 512, 128, RED, YEL, outline=WHITE, badge=True, stroke=0.05,
                   sub='EST. 2026  ·  POP. HUNGRY', sub_fg=WHITE)
        # pole sign + menus (drawn)
        p = _canvas(160, 224, RED)
        d = ImageDraw.Draw(p)
        d.rounded_rectangle((8, 8, 312, 440), 36, fill=RED, outline=WHITE, width=10)
        self.paste_badge(p, 160, 150, 220)
        d.rounded_rectangle((30, 290, 290, 360), 20, fill=YEL)
        _text(p, 'BURGERS', 160, 326, INTER, 230, 50, '#c41e14')
        _text(p, 'OPEN 24/7', 160, 400, INTER, 230, 44, WHITE)
        self.add('pole_sign', p, scale=0.5)
        m = _canvas(160, 160, '#8a5a32')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((12, 12, 308, 308), 16, fill='#24332c')
        _text(m, 'MENU', 160, 62, INTER, 220, 60, WHITE)
        for k, (price, col) in enumerate((('$5', YEL), ('$3', '#ff9a3a'), ('$2', '#7fe0ff'))):
            y = 130 + k * 58
            d.ellipse((40, y - 20, 80, y + 20), fill=col)
            d.line((98, y, 210, y), fill='#d9e6dd', width=7)
            _text(m, price, 252, y, INTER, 80, 42, WHITE)
        self.add('menu_chalk', m, 0.8, scale=0.5)
        dm = _canvas(256, 160, '#2a1a12')
        d = ImageDraw.Draw(dm)
        d.rectangle((0, 0, 512, 70), fill=RED)
        _text(dm, 'COMBO MENU', 256, 36, INTER, 440, 50, WHITE)
        for k in range(3):
            x = 90 + k * 166
            d.rounded_rectangle((x - 74, 88, x + 74, 300), 18, fill='#fff3d6')
            self.paste_burger(dm, x, 170, 130)
            _text(dm, ('$5', '$7', '$9')[k], x, 260, INTER, 110, 50, RED)
        self.add('dt_menu', dm, 0.5, scale=0.5)
        bb = _canvas(320, 160, '#57c3ff')
        a = np.asarray(bb, np.float32).copy()
        t = np.linspace(0, 1, 320)[:, None, None]
        a = a * (1 - t) + np.array([255, 214, 90], np.float32) * t
        bb = _img(a)
        self.paste_burger(bb, 190, 170, 300)
        _text(bb, 'SO BIG!', 480, 110, INTER, 270, 90, WHITE, 0.09, '#c41e14')
        _text(bb, 'BURGER TOWER', 480, 210, INTER, 270, 44, '#c41e14')
        self.add('billboard', bb, scale=0.5)
        hz = _canvas(64, 32, '#ffc62e')
        d = ImageDraw.Draw(hz)
        for k in range(-2, 6):
            x = k * 32
            d.polygon([(x, 64), (x + 16, 64), (x + 48, 0), (x + 32, 0)], fill='#2b2b2b')
        self.add('hazard', hz, 0.6, scale=1.0)
        for name, bg, stripe in (('flag_red', RED, YEL), ('flag_yellow', YEL, RED), ('flag_teal', '#19b3a6', WHITE)):
            fl = _canvas(96, 64, bg)
            d = ImageDraw.Draw(fl)
            d.rectangle((0, 100, 192, 128), fill=stripe)
            self.paste_badge(fl, 96, 56, 72, ring=stripe)
            self.add(name, fl, scale=0.5)
        # barrier banner (brand, used on the construction barriers)
        bn = _canvas(256, 96, RED)
        d = ImageDraw.Draw(bn)
        d.rectangle((0, 0, 512, 16), fill=YEL)
        d.rectangle((0, 176, 512, 192), fill=YEL)
        self.paste_badge(bn, 72, 96, 120, ring=YEL)
        _text(bn, 'COMING SOON', 300, 96, INTER, 330, 70, WHITE, 0.05, '#7a1408')
        self.add('banner', bn, scale=0.5)
        # ---- district boards
        for key, title, sub, bg, fg, sf in (
                ('d2', 'DINER BOULEVARD', 'OPENS AT LEVEL 21', '#e23b4a', WHITE, YEL),
                ('d3', 'RIVERSIDE', 'OPENS AT LEVEL 41', '#1f5e48', '#f6cf63', WHITE),
                ('d4', 'THE DOCKS', 'OPENS AT LEVEL 61', '#2d4a6e', '#ffc62e', WHITE),
                ('d5', 'SKYLINE', 'OPENS AT LEVEL 81', '#18233d', '#52f2ff', WHITE)):
            self.label(f'board_{key}', title, 512, 176, bg, fg, outline=WHITE, sub=sub, sub_fg=sf, radius=0.12,
                       badge=True)
        # ---- shop signs for background buildings (name, bg, fg, font)
        shops = [('BAKERY', '#f6e6c4', '#b8231c', SERIF), ('FLOWERS', '#2f8f6a', WHITE, SERIF),
                 ('CAFE', '#3b2418', '#ffd9a0', SERIF), ('BOOKS', '#1f3d5a', '#ffe9c7', SERIF),
                 ('TOYS', '#ffc928', '#e8342a', INTER), ('JUKEBOX', '#19b3a6', WHITE, INTER),
                 ('RECORDS', '#1b1430', '#ff7ab8', INTER), ('BISTRO', '#1f2a44', '#e6b445', SERIF),
                 ('WINE BAR', '#5a1e2a', '#f6cf63', SERIF), ('GALLERY', '#f4f0e6', '#1f2430', SERIF),
                 ('DOCK 7', '#ffc62e', '#1f2430', INTER), ('CARGO', '#2f6fc0', WHITE, INTER),
                 ('TECH', '#0e1830', '#52f2ff', INTER), ('HOTEL', '#18233d', '#ffffff', SERIF),
                 ('ICE CREAM', '#ff9cc8', WHITE, INTER), ('PIZZA', '#e8342a', WHITE, INTER)]
        self.shop_names = []
        for name, bg, fg, font in shops:
            key = 'shop_' + name.lower().replace(' ', '')
            self.shop_names.append(key)
            self.label(key, name, 256, 64, bg, fg, font=font, outline=fg, radius=0.2)
        for key, txt, core, halo in (('neon_open24', 'OPEN 24/7', '#fff0fa', '#ff4fb0'),
                                     ('neon_cafe', 'CAFE', '#fff6d8', '#ffb020'),
                                     ('neon_tech', 'FUTURE', '#eaffff', '#52f2ff')):
            self.label(key, txt, 256, 80, '#141022', None, outline=halo, glow=(core, halo))

    # ------------------------------------------------------------------ packing / output
    CS = 32  # flat swatch cells (vertex-coloured surfaces, glow colours)

    def pack(self):
        cells = list(ET.CELLS) + list(ET.GLOWS)
        cs, x, y = self.CS, PAD, PAD
        for name in cells:
            self.regions[name] = (x, y, cs, cs)
            x += cs + 2 * PAD
            if x + cs + PAD > SIZE and name != cells[-1]:
                x, y = PAD, y + cs + 2 * PAD
        y0 = y + cs + PAD
        sky = np.full(SIZE, y0, np.int32)
        items = sorted(self.items, key=lambda it: (-it[1].size[1], -it[1].size[0]))
        for name, img, _, _ in items:
            w, h = img.size[0] + 2 * PAD, img.size[1] + 2 * PAD
            best = None
            for x0 in range(0, SIZE - w + 1, 2):
                top = int(sky[x0:x0 + w].max())
                if best is None or top < best[1]:
                    best = (x0, top)
            x0, top = best
            if top + h > SIZE:
                raise RuntimeError(f'town atlas full at {name}')
            sky[x0:x0 + w] = top + h
            self.regions[name] = (x0 + PAD, top + PAD, img.size[0], img.size[1])
        return int(sky.max())

    # wrap padding for tiles
    def save(self, folder, prefix='town'):
        os.makedirs(folder, exist_ok=True)
        used = self.pack()
        col = np.zeros((SIZE, SIZE, 3), np.uint8)
        orm = np.zeros((SIZE, SIZE, 3), np.uint8)
        orm[..., 0] = 255
        orm[..., 1] = int(0.6 * 255)

        def put(name, arr, rough, metal):
            x, y, w, h = self.regions[name]
            mode = 'wrap' if name in self.tiles else 'edge'
            padded = np.pad(arr, ((PAD, PAD), (PAD, PAD), (0, 0)), mode=mode)
            col[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = padded
            orm[y - PAD:y + h + PAD, x - PAD:x + w + PAD, 1] = int(rough * 255)
            orm[y - PAD:y + h + PAD, x - PAD:x + w + PAD, 2] = int(metal * 255)

        for name, (hexc, rough, metal) in ET.CELLS.items():
            put(name, np.full((self.CS, self.CS, 3), ET._rgb(hexc), np.uint8), rough, metal)
        for name, hexc in ET.GLOWS.items():
            put(name, np.full((self.CS, self.CS, 3), ET._rgb(hexc), np.uint8), 0.5, 0.0)
        for name, img, rough, metal in self.items:
            put(name, np.asarray(img, np.uint8), rough, metal)
        cp = os.path.join(folder, f'{prefix}_color.webp')
        op = os.path.join(folder, f'{prefix}_orm.webp')
        Image.fromarray(col).save(cp, 'WEBP', quality=88, method=6)
        Image.fromarray(orm).resize((SIZE // 4, SIZE // 4), Image.NEAREST).save(op, 'WEBP', quality=90, method=6)
        Image.fromarray(col).save(os.path.join(folder, f'{prefix}_color_preview.png'))
        print(f'[{prefix}] atlas used {used}/{SIZE} px rows, {len(self.items)} regions')
        return cp, op

    def uv(self, name, inset=None):
        if inset is None:
            inset = 0.0 if name in self.tiles else 1.5
        return super().uv(name, inset)
