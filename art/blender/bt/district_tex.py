"""Food Empire Rush v0.3 atlases.

DistrictTex (district.glb): the town tiling patches (pavers, big tiles, checker, plate, planks, grass, water) plus the
district signage: the four fictional brands (Bun Bros, Golden Crunch, Sunny Squeeze, Holey Moly) as boards and neon
(glow) variants, the RUN header, WAREHOUSE board, stock / for-sale boards, picture-only menus, machine windows,
cardboard, roller door, chevrons and hazard stripes.

ProdTex (products.glb): a small 512 atlas of its own (the products also ship in the run): box prints and wraps.

Fonts: Inter Black (OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license), rasterised only; no font file ships.
Pictures: drawn here with Pillow, plus the burger cropped from our own box badge (empire_badge.webp).
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from . import empire_tex as ET
from . import town_tex as TT
from .empire_tex import INTER, SERIF, _canvas, _glow_text, _text

RED, RED_D, YEL, GOLD, WHITE, INK = '#e8342a', '#a81d14', '#ffd23f', '#ffc21e', '#ffffff', '#1f2430'
LEMON, LEAF, PINK, CHOC, CREAM = '#ffe14a', '#2f9a4a', '#ff79b4', '#6b3420', '#fff3df'

ET.CELLS.update({'glass_c': ('#ffffff', 0.06, 0.0)})
ET.GLOWS.update({'g_lemon': '#fff27a', 'g_amber': '#ffb347', 'g_lime': '#c8ff5a'})
TT.TILE_M.update({'checker_soft': 1.0, 'tread': 2.0})


# ====================================================================== pictograms (drawn at 2x)
def fries_glyph(img, cx, cy, s, box=RED, band=YEL):
    """Fries carton with sticks; (cx, cy) = centre, s = height px."""
    d = ImageDraw.Draw(img)
    w0, w1, h = s * 0.42, s * 0.6, s * 0.56
    for k in range(9):
        x = cx - w1 * 0.4 + k * w1 * 0.1
        top = cy - s * 0.5 + (k % 3) * s * 0.06
        d.rounded_rectangle((x - s * 0.035, top, x + s * 0.035, cy), int(s * 0.02),
                            fill=('#ffd34a', '#f6b52a', '#ffe27a')[k % 3], outline='#c98a1a', width=max(1, int(s * 0.01)))
    y0 = cy - h * 0.1
    d.polygon([(cx - w1 / 2, y0), (cx + w1 / 2, y0), (cx + w0 / 2, cy + h * 0.9), (cx - w0 / 2, cy + h * 0.9)],
              fill=box, outline='#7a1408', width=max(2, int(s * 0.025)))
    d.ellipse((cx - s * 0.12, y0 + h * 0.25, cx + s * 0.12, y0 + h * 0.25 + s * 0.24), fill=band)


def lemon_glyph(img, cx, cy, s, slice_=True):
    d = ImageDraw.Draw(img)
    r = s / 2
    if slice_:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill='#ffd21e', outline='#e0a800', width=max(2, int(s * 0.04)))
        d.ellipse((cx - r * 0.86, cy - r * 0.86, cx + r * 0.86, cy + r * 0.86), fill='#fff6c8')
        d.ellipse((cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78), fill='#ffe866')
        for k in range(8):
            a = math.tau * k / 8
            d.line((cx, cy, cx + math.cos(a) * r * 0.78, cy + math.sin(a) * r * 0.78), fill='#fff6c8',
                   width=max(2, int(s * 0.04)))
        d.ellipse((cx - r * 0.12, cy - r * 0.12, cx + r * 0.12, cy + r * 0.12), fill='#fff6c8')
    else:
        d.ellipse((cx - r, cy - r * 0.72, cx + r, cy + r * 0.72), fill='#ffd21e', outline='#e0a800',
                  width=max(2, int(s * 0.04)))
        d.ellipse((cx + r * 0.85, cy - r * 0.12, cx + r * 1.12, cy + r * 0.12), fill='#ffd21e')
        d.ellipse((cx - r * 0.5, cy - r * 0.5, cx - r * 0.1, cy - r * 0.25), fill='#fff3a8')
        d.polygon([(cx - r * 0.2, cy - r * 0.7), (cx + r * 0.3, cy - r * 1.2), (cx + r * 0.5, cy - r * 0.75)],
                  fill='#4fbf3e')


def donut_glyph(img, cx, cy, s, icing=PINK, hole='#fff3df'):
    d = ImageDraw.Draw(img)
    r = s / 2
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill='#e8a050', outline='#a8642a', width=max(2, int(s * 0.03)))
    pts = []
    for k in range(28):
        a = math.tau * k / 28
        rr = r * (0.86 + 0.07 * math.sin(k * 2.7))
        pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.polygon(pts, fill=icing)
    rh = r * 0.34
    d.ellipse((cx - rh - s * 0.04, cy - rh - s * 0.04, cx + rh + s * 0.04, cy + rh + s * 0.04), fill='#e8a050')
    d.ellipse((cx - rh, cy - rh, cx + rh, cy + rh), fill=hole)
    cols = ['#ffe14a', '#5fd3ff', '#ffffff', '#7be05a', '#ff5a3c']
    for k in range(14):
        a = math.tau * k / 14 + 0.3
        rr = r * (0.55 + 0.18 * ((k * 7) % 3) / 2)
        x, y = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        L = s * 0.05
        b = a + 1.1 * (k % 2)
        d.line((x - math.cos(b) * L, y - math.sin(b) * L, x + math.cos(b) * L, y + math.sin(b) * L),
               fill=cols[k % 5], width=max(2, int(s * 0.03)))


def box_glyph(img, cx, cy, s, col='#d9a066', tape='#f2e3c4'):
    d = ImageDraw.Draw(img)
    w = s * 0.5
    d.polygon([(cx - w, cy - s * 0.18), (cx, cy - s * 0.42), (cx + w, cy - s * 0.18), (cx, cy + s * 0.06)],
              fill='#f0c088', outline='#7a4a20', width=max(2, int(s * 0.03)))
    d.polygon([(cx - w, cy - s * 0.18), (cx, cy + s * 0.06), (cx, cy + s * 0.48), (cx - w, cy + s * 0.24)],
              fill=col, outline='#7a4a20', width=max(2, int(s * 0.03)))
    d.polygon([(cx + w, cy - s * 0.18), (cx, cy + s * 0.06), (cx, cy + s * 0.48), (cx + w, cy + s * 0.24)],
              fill='#c08850', outline='#7a4a20', width=max(2, int(s * 0.03)))
    d.line((cx - w * 0.5, cy - s * 0.3, cx + w * 0.5, cy - s * 0.06), fill=tape, width=max(3, int(s * 0.08)))


def sun_glyph(img, cx, cy, s):
    d = ImageDraw.Draw(img)
    r = s * 0.28
    for k in range(10):
        a = math.tau * k / 10
        d.polygon([(cx + math.cos(a - 0.17) * r * 1.2, cy + math.sin(a - 0.17) * r * 1.2),
                   (cx + math.cos(a) * r * 1.8, cy + math.sin(a) * r * 1.8),
                   (cx + math.cos(a + 0.17) * r * 1.2, cy + math.sin(a + 0.17) * r * 1.2)], fill='#ff9a1f')
    lemon_glyph(img, cx, cy, r * 2.2)


def arrow(d, x0, y0, x1, y1, w, col):
    """Fat right-pointing arrow inside the box."""
    h = y1 - y0
    xm = x1 - h * 0.55
    d.polygon([(x0, y0 + h * (0.5 - w / 2)), (xm, y0 + h * (0.5 - w / 2)), (xm, y0), (x1, y0 + h / 2), (xm, y1),
               (xm, y0 + h * (0.5 + w / 2)), (x0, y0 + h * (0.5 + w / 2))], fill=col)


# ====================================================================== district atlas
class DistrictTex(TT.TownTex):
    def build(self):
        self.build_tiles()
        self.build_extra_tiles()
        self.build_district()

    def build_extra_tiles(self):
        N = TT.TILE_PX
        yy, xx = np.mgrid[0:N, 0:N]
        s = N // 2
        ch = ((xx // s + yy // s) % 2).astype(np.float32)
        v = np.where(ch > 0, 252.0, 196.0) + (TT._periodic_noise(N, 2, 40) - 0.5) * 6
        g = np.minimum(np.minimum(xx % s, s - 1 - xx % s), np.minimum(yy % s, s - 1 - yy % s))
        v[g < 2] -= 26
        self.tile('checker_soft', TT._img(np.dstack([v, v, v])), 0.35)
        # light tread / concrete for the warehouse dock
        c = 214 + (TT._periodic_noise(N, 3, 21) - 0.5) * 16
        e = np.minimum(np.minimum(xx % s, s - 1 - xx % s), np.minimum(yy % s, s - 1 - yy % s))
        c[e < 1] -= 34
        self.tile('tread', TT._img(np.dstack([c, c * 1.0, c * 1.02])), 0.6)

    def board(self, name, text, w, h, bg, fg, glyph=None, font=INTER, outline=WHITE, stroke=0.0, stroke_c=None,
              scale=0.55, sub=None, sub_fg=None, radius=0.3, shadow=None):
        """Brand board: rounded panel, pictogram on the left, fitted text."""
        im = _canvas(w, h, bg)
        d = ImageDraw.Draw(im)
        W, H = w * 2, h * 2
        d.rounded_rectangle((4, 4, W - 5, H - 5), int(H * radius), fill=bg, outline=outline, width=max(8, H // 14))
        x0 = 0
        if glyph:
            glyph(im, H * 0.56, H * 0.5, H * 0.72)
            x0 = int(H * 0.98)
        cy = H * (0.42 if sub else 0.5)
        _text(im, text, x0 + (W - x0) // 2, int(cy), font, (W - x0) - H * 0.3, H * (0.52 if sub else 0.66), fg,
              stroke, stroke_c or outline, shadow=shadow)
        if sub:
            _text(im, sub, x0 + (W - x0) // 2, int(H * 0.8), font, (W - x0) * 0.8, H * 0.2, sub_fg or fg)
        self.add(name, im, 0.45, scale=scale)

    def neon(self, name, text, w, h, core, halo, glyph=None, scale=0.5):
        im = _canvas(w, h, '#140f1e')
        d = ImageDraw.Draw(im)
        W, H = w * 2, h * 2
        d.rounded_rectangle((6, 6, W - 7, H - 7), int(H * 0.3), outline=halo, width=max(8, H // 16))
        x0 = 0
        if glyph:
            glyph(im, H * 0.56, H * 0.5, H * 0.66)
            x0 = int(H * 0.95)
        im = _glow_text(im, text, x0 + (W - x0) // 2, H // 2, INTER, (W - x0) - H * 0.3, H * 0.6, core, halo,
                        max(6, H // 14))
        self.add(name, im, 0.5, scale=scale)

    def build_district(self):
        self.add('badge', self.badge.resize((256, 256), Image.LANCZOS), 0.45, scale=1.0)
        # glass (side panels of the vitrines): sky gradient + two streaks
        t = np.linspace(0, 1, 128)[:, None, None]
        a = np.broadcast_to(np.array([214, 244, 255], np.float32) * (1 - t) + np.array([120, 190, 235]) * t,
                            (128, 128, 3)).copy()
        yy, xx = np.mgrid[0:128, 0:128]
        for off, wd in ((30, 12), (64, 5)):
            band = np.abs((xx + yy * 0.8) - (90 + off)) < wd
            a[band] = a[band] * 0.4 + 255 * 0.6
        self.add('glass', Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), 0.06, scale=1.0)

        # ---- brands
        def burger_g(im, cx, cy, s):
            self.paste_badge(im, int(cx), int(cy), int(s), ring=YEL)

        self.board('sg_bunbros', 'BUN BROS', 448, 112, RED, YEL, glyph=burger_g, stroke=0.07, stroke_c=RED_D,
                   shadow=(0, 8, RED_D))
        self.board('sg_crunch', 'GOLDEN CRUNCH', 512, 112, GOLD, RED, glyph=lambda im, x, y, s: fries_glyph(
            im, x, y + s * 0.05, s * 0.95), outline=RED, stroke=0.05, stroke_c=WHITE)
        self.board('sg_squeeze', 'SUNNY SQUEEZE', 512, 112, LEMON, LEAF, glyph=sun_glyph, outline=LEAF,
                   stroke=0.05, stroke_c=WHITE)
        self.board('sg_holey', 'HOLEY MOLY', 448, 112, PINK, CHOC, glyph=lambda im, x, y, s: donut_glyph(im, x, y, s, hole=PINK), outline=WHITE, stroke=0.06,
                   stroke_c=WHITE)
        self.neon('neon_bunbros', 'BUN BROS', 448, 112, '#fff7cc', '#ff9a1f', glyph=burger_g)
        self.neon('neon_crunch', 'GOLDEN CRUNCH', 512, 112, '#fff6d0', '#ffc21e',
                  glyph=lambda im, x, y, s: fries_glyph(im, x, y, s))
        self.neon('neon_squeeze', 'FRESH!', 320, 112, '#f8ffe0', '#9cff3a', glyph=lemon_glyph)
        self.neon('neon_holey', 'DONUTS', 384, 112, '#ffe8f6', '#ff4fb0', glyph=lambda im, x, y, s: donut_glyph(im, x, y, s, hole='#140f1e'))
        # ---- RUN header (board + neon) and chevron strip
        r = _canvas(384, 112, '#2fb35a')
        d = ImageDraw.Draw(r)
        d.rounded_rectangle((4, 4, 763, 219), 60, fill='#2fb35a', outline=WHITE, width=14)
        _text(r, 'RUN', 300, 116, INTER, 330, 150, WHITE, 0.06, '#156e33', shadow=(0, 9, '#156e33'))
        for k in range(3):
            x = 520 + k * 62
            d.polygon([(x, 60), (x + 34, 60), (x + 82, 112), (x + 34, 164), (x, 164), (x + 48, 112)], fill=YEL)
        self.add('sg_run', r, 0.4, scale=0.55)
        ch = _canvas(64, 128, '#1b2430')
        d = ImageDraw.Draw(ch)
        for k in range(4):
            y = 220 - k * 64
            d.polygon([(14, y), (64, y - 40), (114, y), (114, y - 26), (64, y - 66), (14, y - 26)], fill='#ffe066')
        self.add('chevrons', ch, 0.5, scale=0.6)
        # conveyor belt (dark rubber with slats, tile along x)
        b = _canvas(128, 32, '#2c3038')
        d = ImageDraw.Draw(b)
        for k in range(8):
            x = k * 32
            d.rectangle((x + 2, 0, x + 6, 64), fill='#454b56')
            d.rectangle((x + 18, 0, x + 19, 64), fill='#3a3f48')
        self.add('belt', b, 0.7, scale=1.0)
        # ---- warehouse
        wh = _canvas(512, 112, '#2a5fae')
        d = ImageDraw.Draw(wh)
        d.rounded_rectangle((4, 4, 1019, 219), 50, fill='#2a5fae', outline=WHITE, width=14)
        box_glyph(wh, 112, 116, 150)
        _text(wh, 'WAREHOUSE', 600, 116, INTER, 720, 130, WHITE, 0.05, '#163a72', shadow=(0, 8, '#163a72'))
        self.add('sg_warehouse', wh, 0.45, scale=0.55)
        rd = _canvas(128, 128, '#c9d2dc')
        d = ImageDraw.Draw(rd)
        for k in range(0, 256, 18):
            d.rectangle((0, k, 256, k + 5), fill='#a3aebb')
        d.rectangle((0, 232, 256, 256), fill='#ffc62e')
        d.rounded_rectangle((100, 200, 156, 214), 6, fill='#59626e')
        self.add('roller', rd, 0.45, scale=0.8)
        cb = _canvas(96, 96, '#d9a066')
        d = ImageDraw.Draw(cb)
        d.rectangle((0, 80, 192, 112), fill='#f0dcb0')
        d.rectangle((6, 6, 185, 185), outline='#b47c45', width=6)
        self.paste_badge(cb, 64, 140, 58, ring='#f0dcb0')
        for k in range(3):
            d.line((110, 132 + k * 14, 168, 132 + k * 14), fill='#8a5a32', width=5)
        self.add('carton', cb, 0.75, scale=0.6)
        st = _canvas(128, 96, '#2a5fae')
        d = ImageDraw.Draw(st)
        d.rounded_rectangle((4, 4, 251, 187), 30, fill='#2a5fae', outline=WHITE, width=10)
        box_glyph(st, 70, 96, 100)
        arrow(d, 130, 56, 236, 136, 0.42, YEL)
        self.add('sg_stock', st, 0.45, scale=0.55)
        hz = _canvas(64, 32, '#ffc62e')
        d = ImageDraw.Draw(hz)
        for k in range(-2, 6):
            x = k * 32
            d.polygon([(x, 64), (x + 16, 64), (x + 48, 0), (x + 32, 0)], fill='#2b2b2b')
        self.add('hazard', hz, 0.6, scale=1.0)
        # ---- for sale + district name
        fs = _canvas(192, 128, WHITE)
        d = ImageDraw.Draw(fs)
        d.rounded_rectangle((6, 6, 377, 249), 30, fill=WHITE, outline=RED, width=16)
        _text(fs, 'FOR SALE', 192, 96, INTER, 320, 90, RED)
        d.ellipse((150, 160, 234, 244), fill='#ffc21e', outline='#e8920c', width=8)
        _text(fs, '$', 192, 203, INTER, 40, 60, '#a8640c')
        self.add('for_sale', fs, 0.5, scale=0.55)
        self.board('district_name', 'BURGER STREET', 448, 96, RED, YEL, glyph=burger_g, stroke=0.06, stroke_c=RED_D)
        # ---- picture-only menus (chalkboards) and machine windows
        def menu(name, glyph, bg='#24332c'):
            m = _canvas(192, 128, '#8a5a32')
            d = ImageDraw.Draw(m)
            d.rounded_rectangle((12, 12, 371, 243), 18, fill=bg)
            for k in range(3):
                glyph(m, 70 + k * 122, 104, 92)
                d.rounded_rectangle((32 + k * 122, 172, 108 + k * 122, 186), 7, fill='#d9e6dd')
                d.ellipse((58 + k * 122, 198, 82 + k * 122, 222), fill='#ffd23f')
            self.add(name, m, 0.8, scale=0.5)
        menu('menu_burger', lambda im, x, y, s: self.paste_burger(im, int(x), int(y), int(s * 1.1)))
        menu('menu_fries', lambda im, x, y, s: fries_glyph(im, x, y, s))
        menu('menu_lemon', lambda im, x, y, s: lemon_glyph(im, x, y, s * 0.85))
        menu('menu_donut', lambda im, x, y, s: donut_glyph(im, x, y, s * 0.85, icing=('#ff79b4', '#7a4128',
                                                                                       '#fff3df')[int(x) % 3], hole='#24332c'))
        # Auto Grill window (glow): patties over flames
        gw = _canvas(160, 96, '#2a1208')
        a = np.asarray(gw, np.float32).copy()
        t = np.linspace(0, 1, 192)[:, None, None]
        a = a * (1 - t) + np.array([255, 120, 20], np.float32) * t
        gw = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(gw)
        for k in range(7):
            x = 20 + k * 44
            d.polygon([(x, 192), (x + 22, 120 + (k % 3) * 14), (x + 44, 192)], fill='#ffd23f')
        d.rectangle((10, 112, 310, 122), fill='#555b66')
        for k in range(3):
            x = 60 + k * 100
            d.rounded_rectangle((x - 42, 78, x + 42, 112), 16, fill='#6b3a22', outline='#3d1f10', width=4)
            for j in range(3):
                d.line((x - 30 + j * 22, 84, x - 18 + j * 22, 106), fill='#2a1208', width=4)
        self.add('grill_win', gw, 0.5, scale=0.6)
        # fryer oil (glow): golden with bubbles
        oil = _canvas(96, 96, '#ffb020')
        d = ImageDraw.Draw(oil)
        rng = np.random.default_rng(7)
        for _ in range(40):
            x, y, r = rng.uniform(0, 192), rng.uniform(0, 192), rng.uniform(4, 12)
            d.ellipse((x - r, y - r, x + r, y + r), outline='#fff0a0', width=3)
        self.add('oil', oil.filter(ImageFilter.GaussianBlur(1)), 0.2, scale=0.5)


# ====================================================================== products atlas (512)
class ProdTex(ET.TexBuilder):
    """Own small atlas: SIZE 512, 16 px swatch cells."""
    SIZE = 512
    CS = 16

    def build(self):
        S = self.SIZE
        # burger box lid: Bun Bros logo (badge + arched name) on red
        lid = _canvas(128, 128, RED)
        d = ImageDraw.Draw(lid)
        d.ellipse((22, 22, 234, 234), fill=YEL, outline=WHITE, width=10)
        self.paste_burger(lid, 128, 116, 150)
        d.rounded_rectangle((34, 168, 222, 222), 24, fill=RED, outline=WHITE, width=6)
        _text(lid, 'BUN BROS', 128, 196, INTER, 170, 40, YEL)
        self.add('pb_lid', lid, 0.4, scale=1.0)
        # burger box side band: yellow wave on red
        band = _canvas(128, 32, RED)
        d = ImageDraw.Draw(band)
        pts = [(x, 30 + 10 * math.sin(x / 256 * math.tau * 2)) for x in range(0, 257, 8)]
        d.polygon(pts + [(256, 64), (0, 64)], fill=YEL)
        self.add('pb_band', band, 0.4, scale=1.0)
        # fries carton front: red with the Golden Crunch crest
        fr = _canvas(96, 112, RED)
        d = ImageDraw.Draw(fr)
        d.polygon([(0, 150), (40, 132), (96, 150), (150, 132), (192, 150), (192, 224), (0, 224)], fill=GOLD)
        d.ellipse((46, 26, 146, 126), fill=GOLD, outline=WHITE, width=8)
        _text(fr, 'GC', 96, 78, INTER, 70, 54, RED)
        d.rounded_rectangle((20, 166, 172, 204), 18, fill=WHITE)
        _text(fr, 'CRUNCH', 96, 186, INTER, 130, 28, RED)
        self.add('pf_front', fr, 0.35, scale=1.0)
        # lemonade cup wrap: white with yellow stripes + lemon + leaf
        cw = _canvas(160, 64, WHITE)
        d = ImageDraw.Draw(cw)
        for k in range(0, 320, 40):
            d.rectangle((k, 0, k + 18, 128), fill='#fff07a')
        for x in (80, 240):
            lemon_glyph(cw, x, 64, 86)
        d.rectangle((0, 0, 320, 8), fill=LEAF)
        d.rectangle((0, 120, 320, 128), fill=LEAF)
        self.add('pl_cup', cw, 0.25, scale=1.0)
        # donut tray paper: pink with white dots + HM
        tr = _canvas(160, 40, PINK)
        d = ImageDraw.Draw(tr)
        for k in range(16):
            d.ellipse((k * 20 + 3, 8 + (k % 2) * 56, k * 20 + 15, 20 + (k % 2) * 56), fill='#ffd3e8')
        _text(tr, 'HOLEY MOLY', 160, 41, INTER, 270, 46, WHITE, 0.08, CHOC)
        self.add('pd_tray', tr, 0.5, scale=1.0)

    def pack(self):
        S, CS, PAD = self.SIZE, self.CS, ET.PAD
        cells = list(ET.CELLS) + list(ET.GLOWS)
        x, y = PAD, PAD
        for name in cells:
            self.regions[name] = (x, y, CS, CS)
            x += CS + 2 * PAD
            if x + CS + PAD > S and name != cells[-1]:
                x, y = PAD, y + CS + 2 * PAD
        y0 = y + CS + PAD
        sky = np.full(S, y0, np.int32)
        for name, img, _, _ in sorted(self.items, key=lambda it: (-it[1].size[1], -it[1].size[0])):
            w, h = img.size[0] + 2 * PAD, img.size[1] + 2 * PAD
            best = None
            for x0 in range(0, S - w + 1, 2):
                top = int(sky[x0:x0 + w].max())
                if best is None or top < best[1]:
                    best = (x0, top)
            x0, top = best
            if top + h > S:
                raise RuntimeError(f'product atlas full at {name}')
            sky[x0:x0 + w] = top + h
            self.regions[name] = (x0 + PAD, top + PAD, img.size[0], img.size[1])
        return int(sky.max())

    def save(self, folder, prefix='products'):
        S, PAD = self.SIZE, ET.PAD
        os.makedirs(folder, exist_ok=True)
        used = self.pack()
        col = np.zeros((S, S, 3), np.uint8)
        orm = np.zeros((S, S, 3), np.uint8)
        orm[..., 0] = 255
        orm[..., 1] = int(0.6 * 255)

        def put(name, arr, rough, metal):
            x, y, w, h = self.regions[name]
            col[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(arr, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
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
        Image.fromarray(col).save(cp, 'WEBP', quality=90, method=6)
        Image.fromarray(orm).resize((S // 4, S // 4), Image.NEAREST).save(op, 'WEBP', quality=90, method=6)
        print(f'[{prefix}] atlas used {used}/{S} px rows, {len(self.items)} regions')
        return cp, op

    def uv(self, name, inset=1.0):
        S = self.SIZE
        x, y, w, h = self.regions[name]
        return (x + inset) / S, 1 - (y + h - inset) / S, (x + w - inset) / S, 1 - (y + inset) / S
