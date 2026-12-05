"""Plaza businesses atlas (biz_<z>.glb): one 1024 colour texture + quarter-res roughness/metal map, shared by all six
zone files.

Reuses the town atlas machinery (flat swatch cells, tiling patches, facades, fitted text, our burger badge) and adds
the brand signs of the 16 big businesses plus a few decals (cake window, talavera tile, lantern band, pier board).
Fonts: Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license), rasterised only; no font file ships.
"""
import math

import numpy as np
from PIL import Image, ImageDraw

from . import empire_tex as ET
from . import town_tex as TT
from .empire_tex import INTER, SERIF, _canvas, _text

ET.CELLS.update({'glass_c': ('#ffffff', 0.06, 0.0)})
TT.TILE_M.update({'checker_soft': 2.0})
ET.GLOWS.update({'g_lilac': '#c9a2ff', 'g_lime': '#c8ff5a', 'g_magenta': '#ff4fd2'})


class BizTex(TT.TownTex):
    def build(self):
        self.build_tiles()
        self.build_soft_tiles()
        self.build_facades()
        self.build_biz()

    def build_soft_tiles(self):
        """Low-contrast checker (patios read as pattern, not as a black-white board) + tiny hex tiles."""
        N = TT.TILE_PX
        yy, xx = np.mgrid[0:N, 0:N]
        s = N // 4
        ch = ((xx // s + yy // s) % 2).astype(np.float32)
        v = np.where(ch > 0, 250.0, 178.0) + (TT._periodic_noise(N, 2, 40) - 0.5) * 8
        g = np.minimum(np.minimum(xx % s, s - 1 - xx % s), np.minimum(yy % s, s - 1 - yy % s))
        v[g < 1] -= 30
        self.tile('checker_soft', TT._img(np.dstack([v, v, v])), 0.4)

    # ------------------------------------------------------------------ helpers
    def build_biz(self):
        RED, YEL, WHITE, INK = '#e8342a', '#ffd23f', '#ffffff', '#1f2430'
        self.add('badge', self.badge.resize((256, 256), Image.LANCZOS), 0.45, scale=1.0)
        # ---- zone 1
        s = _canvas(384, 96, WHITE)
        d = ImageDraw.Draw(s)
        d.rounded_rectangle((6, 6, 762, 186), 34, fill=RED, outline=WHITE, width=10)
        _text(s, 'BURGERS', 384, 98, INTER, 640, 130, YEL, 0.09, '#7a1408', shadow=(0, 8, '#7a1408'))
        self.add('sg_stand', s, scale=0.6)
        self.label('sg_truck', 'BURGER TRUCK', 512, 112, '#ff7a2f', WHITE, outline=WHITE, badge=True, stroke=0.06,
                   scale=0.55)
        self.label('sg_truck_plain', 'GOOD FOOD', 384, 96, '#e8f4f2', '#178c86', outline='#178c86', scale=0.45)
        self.label('sg_joint', 'BURGER JOINT', 512, 112, '#fff3d6', '#c8281e', outline='#ffb81e', stroke=0.0,
                   sub='HOT  ·  FRESH  ·  SINCE 1958', sub_fg='#2b2b33', radius=0.12, scale=0.55)
        self.label('neon_joint', 'BURGERS', 384, 112, '#1b1020', None, outline='#ffb020',
                   glow=('#fff4d0', '#ff5a2a'), scale=0.5)
        self.label('neon_open', 'OPEN', 256, 96, '#1a0f24', None, outline='#2fd8ff', glow=('#ffe3f4', '#ff3fa8'),
                   scale=0.4)
        # ---- zone 2
        self.label('neon_diner', 'DINER', 320, 112, '#10202a', None, outline='#2fd8ff', glow=('#e8ffff', '#2fd8ff'),
                   scale=0.5)
        self.label('sg_fastfood', 'FAST FOOD', 448, 96, WHITE, '#e23b4a', outline='#19b3a6', badge=True, scale=0.5)
        self.label('sg_cafe', 'SUNNY CAFE', 448, 112, '#ffd84a', '#7a3b1c', font=SERIF, outline=WHITE,
                   sub='COFFEE  ·  CAKE  ·  SUNSHINE', sub_fg='#7a3b1c', radius=0.2, scale=0.55)
        dt = _canvas(384, 128, '#ffcf2e')
        d = ImageDraw.Draw(dt)
        d.rounded_rectangle((6, 6, 762, 250), 40, fill='#ffcf2e', outline=RED, width=14)
        _text(dt, 'DRIVE THRU', 330, 128, INTER, 480, 110, RED, 0.0)
        d.polygon([(600, 80), (690, 80), (690, 40), (752, 128), (690, 216), (690, 176), (600, 176)], fill=RED)
        self.add('sg_dt', dt, scale=0.55)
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
        ar = _canvas(128, 128, RED)
        d = ImageDraw.Draw(ar)
        d.rounded_rectangle((6, 6, 250, 250), 36, fill=RED, outline=WHITE, width=12)
        d.polygon([(40, 100), (140, 100), (140, 50), (220, 128), (140, 206), (140, 156), (40, 156)], fill=YEL)
        self.add('sg_arrow', ar, scale=0.5)
        # ---- zone 3
        ph = _canvas(512, 128, '#1d4a3a')
        d = ImageDraw.Draw(ph)
        d.rounded_rectangle((6, 6, 1018, 250), 22, fill='#173f31', outline='#e6b445', width=10)
        d.rounded_rectangle((26, 26, 998, 230), 14, outline='#e6b445', width=4)
        _text(ph, 'BURGER HOUSE', 512, 112, SERIF, 820, 110, '#f6cf63', 0.03, '#8a5a12', shadow=(0, 6, '#0b261c'))
        _text(ph, 'PREMIUM  ·  EST. 2026', 512, 200, SERIF, 420, 34, '#e6b445')
        self.add('sg_house', ph, 0.35, scale=0.55)
        pz = _canvas(448, 112, '#1f8a3a')
        d = ImageDraw.Draw(pz)
        d.rounded_rectangle((6, 6, 890, 218), 40, fill=WHITE, outline='#1f8a3a', width=14)
        d.rectangle((40, 186, 300, 200), fill='#1f8a3a')
        d.rectangle((300, 186, 594, 200), fill=WHITE)
        d.rectangle((594, 186, 854, 200), fill=RED)
        _text(pz, 'PIZZA FORNO', 448, 100, SERIF, 760, 120, RED, 0.04, '#7a1408')
        self.add('sg_pizza', pz, scale=0.55)
        bk = _canvas(448, 112, '#ffb6d0')
        d = ImageDraw.Draw(bk)
        d.rounded_rectangle((6, 6, 890, 218), 60, fill='#ffd1e2', outline='#7a4128', width=12)
        _text(bk, 'SWEET BAKERY', 448, 96, SERIF, 760, 112, '#7a4128', 0.0)
        for k in range(14):
            x = 80 + k * 56
            d.ellipse((x - 9, 176, x + 9, 194), fill=('#ff5a8a', '#ffd23f', '#5fd3ff', '#7be05a')[k % 4])
        self.add('sg_bakery', bk, scale=0.55)
        self.add('cake_win', self._cakes(), 0.5, scale=0.6)
        # ---- zone 4
        fs = _canvas(512, 96, '#2d4a6e')
        d = ImageDraw.Draw(fs)
        for x0 in (0, 944):
            for k in range(6):
                d.polygon([(x0 + k * 32 - 40, 192), (x0 + k * 32 - 8, 192), (x0 + k * 32 + 56, 0),
                           (x0 + k * 32 + 24, 0)], fill='#ffc62e')
        d.rectangle((80, 0, 944, 192), fill='#2d4a6e')
        _text(fs, 'BURGER FACTORY', 512, 98, INTER, 800, 110, '#ffc62e', 0.0)
        self.add('sg_factory', fs, scale=0.55)
        hz = _canvas(64, 32, '#ffc62e')
        d = ImageDraw.Draw(hz)
        for k in range(-2, 6):
            x = k * 32
            d.polygon([(x, 64), (x + 16, 64), (x + 48, 0), (x + 32, 0)], fill='#2b2b2b')
        self.add('hazard', hz, 0.6, scale=1.0)
        nd = _canvas(384, 112, '#c8281e')
        d = ImageDraw.Draw(nd)
        d.rounded_rectangle((6, 6, 762, 218), 20, fill='#b8231c', outline='#f2c14e', width=12)
        for x in (60, 708):
            d.ellipse((x - 34, 78, x + 34, 146), fill='#f2c14e')
            d.ellipse((x - 20, 92, x + 20, 132), fill='#b8231c')
        _text(nd, 'NOODLES', 384, 112, INTER, 520, 120, '#ffe9a8', 0.0)
        self.add('sg_noodle', nd, scale=0.55)
        self.label('neon_ramen', 'HOT BOWLS', 320, 96, '#1a0f12', None, outline='#ff5a3c',
                   glow=('#fff0d8', '#ff5a3c'), scale=0.4)
        tc = _canvas(448, 112, '#19b3a6')
        d = ImageDraw.Draw(tc)
        d.rounded_rectangle((6, 6, 890, 218), 50, fill='#19b3a6', outline='#ff4f9a', width=14)
        cols = ['#ffd23f', '#ff4f9a', WHITE, '#ff8a2a', '#c8ff5a', '#ffd23f', '#ff4f9a', WHITE, '#ff8a2a', '#c8ff5a',
                '#ffd23f']
        txt = 'TACO FIESTA'
        f = ET._fit(txt, INTER, 760, 130)
        x = 448 - f.getlength(txt) / 2
        for ch, c in zip(txt, cols):
            d.text((x, 112), ch, font=f, fill=c, anchor='lm', stroke_width=5, stroke_fill='#0e5f58')
            x += f.getlength(ch)
        self.add('sg_taco', tc, scale=0.55)
        self.add('talavera', self._talavera(), 0.3, scale=1.0)
        # ---- zone 5 / 6
        self.label('sg_hq', 'BURGER TOWER HQ', 512, 112, '#0e1830', None, outline='#52f2ff',
                   glow=('#eaffff', '#52f2ff'), scale=0.55)
        self.label('sg_lounge', 'SKY LOUNGE', 448, 112, '#1a1030', None, outline='#c9a2ff',
                   glow=('#fff0ff', '#ff4fd2'), scale=0.55)
        pr = _canvas(512, 128, '#1d3a7a')
        d = ImageDraw.Draw(pr)
        d.rounded_rectangle((6, 6, 1018, 250), 64, fill='#1d3a7a', outline='#f2c14e', width=12)
        self.paste_badge(pr, 128, 128, 180, ring='#f2c14e')
        _text(pr, 'BURGER PIER', 600, 128, INTER, 700, 120, WHITE, 0.07, '#0b1d44')
        self.add('sg_pier', pr, scale=0.55)
        gt = _canvas(512, 112, '#5b3a9a')
        d = ImageDraw.Draw(gt)
        d.rounded_rectangle((6, 6, 1018, 218), 30, fill='#4a2f86', outline='#ffd257', width=12)
        _text(gt, 'GOLDEN BURGER', 512, 112, SERIF, 860, 120, '#ffd257', 0.03, '#7a5410')
        self.add('sg_gold', gt, 0.3, scale=0.55)
        for name, bg, stripe in (('flag_red', RED, YEL), ('flag_teal', '#19b3a6', WHITE),
                                 ('flag_lilac', '#a77bff', '#ffd257'), ('flag_navy', '#1d3a7a', '#ffd257')):
            fl = _canvas(96, 64, bg)
            d = ImageDraw.Draw(fl)
            d.rectangle((0, 100, 192, 128), fill=stripe)
            self.paste_badge(fl, 96, 56, 72, ring=stripe)
            self.add(name, fl, scale=0.5)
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

    def _cakes(self):
        """Bakery display window (glow): pastel shelves with cakes, cupcakes and macarons."""
        w = Image.new('RGB', (512, 256), '#fff3e6')
        d = ImageDraw.Draw(w)
        d.rectangle((0, 0, 512, 30), fill='#ffd1e2')
        for y in (120, 222):
            d.rectangle((10, y, 502, y + 10), fill='#e8b68a')
        rng = np.random.default_rng(3)
        for row, y in enumerate((120, 222)):
            x = 30
            while x < 470:
                kind = int(rng.integers(0, 3))
                c = ('#ff8fbd', '#ffe2a0', '#9be7d6', '#c9a2ff', '#ffb36b')[int(rng.integers(0, 5))]
                if kind == 0:  # layer cake
                    d.rounded_rectangle((x, y - 62, x + 74, y), 10, fill='#f5d0a0')
                    d.rectangle((x, y - 46, x + 74, y - 40), fill=c)
                    d.rounded_rectangle((x - 2, y - 68, x + 76, y - 54), 7, fill='#ffffff')
                    d.ellipse((x + 30, y - 84, x + 44, y - 70), fill='#e8283a')
                    x += 92
                elif kind == 1:  # cupcakes
                    for k in range(2):
                        xx = x + k * 40
                        d.polygon([(xx, y - 28), (xx + 32, y - 28), (xx + 27, y), (xx + 5, y)], fill='#ffffff')
                        d.ellipse((xx - 3, y - 52, xx + 35, y - 20), fill=c)
                    x += 90
                else:  # macaron stack
                    for k in range(3):
                        d.rounded_rectangle((x, y - 16 - k * 18, x + 40, y - 2 - k * 18), 7, fill=c)
                    x += 58
        return w

    def _talavera(self):
        """Blue-white painted tile (Taco Fiesta counter), 2 x 2 motifs."""
        im = Image.new('RGB', (256, 256), '#f7f3ea')
        d = ImageDraw.Draw(im)
        for i in range(2):
            for j in range(2):
                cx, cy = 64 + i * 128, 64 + j * 128
                d.rectangle((cx - 64, cy - 64, cx + 63, cy + 63), outline='#c9c2b2', width=3)
                for k in range(8):
                    a = math.tau * k / 8
                    x, y = cx + math.cos(a) * 34, cy + math.sin(a) * 34
                    d.ellipse((x - 14, y - 14, x + 14, y + 14), fill='#2a5fc0' if k % 2 else '#ff8a2a')
                d.ellipse((cx - 18, cy - 18, cx + 18, cy + 18), fill='#ffd23f', outline='#2a5fc0', width=6)
                for (ox, oy) in ((-60, -60), (60, -60), (-60, 60), (60, 60)):
                    d.pieslice((cx + ox - 22, cy + oy - 22, cx + ox + 22, cy + oy + 22), 0, 360, fill='#2a5fc0')
        return im
