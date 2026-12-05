"""Burger Plaza atlas (plaza.glb + mini.glb share it): the town tiles and facades plus plaza signage.

Signs: zone lock boards (zone name on a coloured header, blank lower band for the UI's projected "OPENS AT LEVEL N"
tag), the PLAY stop, the scaffold banner, a chalk menu and one brand sign per mini business (neon variants for the
glow material). Fonts: Inter Black (OFL 1.1), DejaVu Serif Bold (Bitstream Vera license); rasterised only.
"""
from PIL import Image, ImageDraw

from . import town_tex as TT
from .empire_tex import INTER, SERIF, _canvas, _text
from .plaza_layout import ZONES

RED, YEL, WHITE, INK = '#e8342a', '#ffd23f', '#ffffff', '#1f2430'

# mini brand signs: key -> (text, bg, fg, font, neon)
MINI_SIGNS = {
    'soda': ('SODA', '#e8342a', WHITE, INTER, False),
    'hotdog': ('HOT DOGS', '#ffc928', '#d62a1e', INTER, False),
    'popcorn': ('POPCORN', '#e8342a', '#fff3c2', INTER, False),
    'icecream': ('ICE CREAM', '#ff8fbd', WHITE, INTER, False),
    'coffee': ('COFFEE', '#6b3a22', '#ffe3b5', SERIF, False),
    'shake': ('SHAKES', '#1a1030', None, INTER, ('#ffe6f6', '#ff4fb0')),
    'donut': ('DONUTS', '#ff79b4', WHITE, INTER, False),
    'cotton': ('COTTON CANDY', '#b98cff', WHITE, INTER, False),
    'juice': ('FRESH JUICE', '#ff9a1f', WHITE, INTER, False),
    'gelato': ('GELATO', '#2fae5a', WHITE, SERIF, False),
    'pretzel': ('PRETZELS', '#7a4128', '#ffd27a', SERIF, False),
    'fries': ('FRIES', '#e8342a', '#ffd23f', INTER, False),
    'smoothie': ('SMOOTHIES', '#7bd650', WHITE, INTER, False),
    'churro': ('CHURROS', '#e2513a', '#ffe08a', INTER, False),
    'bubbletea': ('BUBBLE TEA', '#14102a', None, INTER, ('#f0fff8', '#3dffc0')),
    'roboVend': ('ROBO SNACKS', '#0e1830', None, INTER, ('#eaffff', '#52f2ff')),
    'froyo': ('FROYO', '#ffffff', '#ff5fa8', INTER, False),
    'waffle': ('WAFFLES', '#ffc54a', '#7a4128', INTER, False),
    'candyApple': ('CANDY APPLES', '#d6233a', WHITE, INTER, False),
    'lemonade': ('LEMONADE', '#ffe14a', '#2f9a4a', INTER, False),
}


class PlazaTex(TT.TownTex):
    def build(self):
        self.build_tiles()
        self.build_facades()
        self.build_plaza_signs()

    def build_plaza_signs(self):
        self.add('badge', self.badge.resize((256, 256), Image.LANCZOS), 0.45, scale=1.0)
        for key, (txt, bg, fg, font, neon) in MINI_SIGNS.items():
            if neon:
                self.label('sign_' + key, txt, 320, 80, bg, None, font=font, outline=neon[1], glow=neon,
                           radius=0.22)
            else:
                self.label('sign_' + key, txt, 320, 80, bg, fg, font=font, outline=fg, radius=0.22, stroke=0.03)
        # zone lock boards: coloured header with the zone name, white lower band (UI tag projects there)
        for n, Z in ZONES.items():
            c = Z['col']
            b = _canvas(256, 128, WHITE)
            d = ImageDraw.Draw(b)
            d.rounded_rectangle((6, 6, 506, 250), 34, fill=WHITE, outline=c['wall_d'], width=12)
            d.rounded_rectangle((18, 18, 494, 120), 24, fill=c['wall'] if n != 5 else '#18233d')
            _text(b, Z['name'], 256, 70, INTER, 440, 70, WHITE if n != 5 else '#52f2ff', 0.04,
                  c['wall_d'] if n != 5 else '#0b1426')
            # dotted divider + small lock glyph hint
            for k in range(14):
                d.ellipse((60 + k * 28, 150, 68 + k * 28, 158), fill='#d8dbe2')
            self.add(f'board_z{n}', b, 0.5, scale=0.75)
        self.label('play', 'PLAY', 256, 112, '#2fb35a', WHITE, outline=WHITE, stroke=0.05)
        self.label('plaza_name', 'BURGER PLAZA', 512, 112, RED, YEL, outline=WHITE, badge=True, stroke=0.05)
        # scaffold banner
        bn = _canvas(256, 96, RED)
        d = ImageDraw.Draw(bn)
        d.rectangle((0, 0, 512, 16), fill=YEL)
        d.rectangle((0, 176, 512, 192), fill=YEL)
        self.paste_badge(bn, 72, 96, 120, ring=YEL)
        _text(bn, 'BUILDING!', 300, 96, INTER, 330, 74, WHITE, 0.05, '#7a1408')
        self.add('banner', bn, scale=0.5)
        # chalk menu (generic)
        m = _canvas(96, 128, '#8a5a32')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((10, 10, 182, 246), 14, fill='#24332c')
        _text(m, 'MENU', 96, 50, INTER, 150, 44, WHITE)
        for k, col in enumerate((YEL, '#ff9a3a', '#7fe0ff')):
            y = 110 + k * 46
            d.ellipse((28, y - 14, 56, y + 14), fill=col)
            d.line((70, y, 160, y), fill='#d9e6dd', width=6)
        self.add('menu_chalk', m, 0.8, scale=0.5)
        # holo menu (robo vending, glow)
        h = _canvas(128, 96, '#06202e')
        d = ImageDraw.Draw(h)
        d.rounded_rectangle((6, 6, 250, 186), 18, outline='#52f2ff', width=6)
        for k, col in enumerate(('#ff4fd2', '#ffd23f', '#7dff6a')):
            y = 50 + k * 46
            d.ellipse((24, y - 16, 56, y + 16), fill=col)
            d.rounded_rectangle((72, y - 8, 224, y + 8), 8, fill='#52f2ff')
        self.add('holo_menu', h, 0.5, scale=0.5)
        # robot face (visor display)
        f = _canvas(96, 64, '#0a1222')
        d = ImageDraw.Draw(f)
        for cx in (60, 132):
            d.rounded_rectangle((cx - 20, 34, cx + 20, 80), 14, fill='#52f2ff')
        d.arc((70, 70, 122, 110), 20, 160, fill='#52f2ff', width=8)
        self.add('robot_face', f, 0.4, scale=0.5)
        # papel / pennant strip (bunting)
        bt = _canvas(128, 32, WHITE)
        d = ImageDraw.Draw(bt)
        cols = ['#ff4d6d', '#ffd23f', '#3ad1ff', '#7be05a', '#ff8a2a', '#b46bff']
        for k in range(8):
            x = k * 32
            d.polygon([(x + 2, 0), (x + 30, 0), (x + 16, 60)], fill=cols[k % 6])
        self.add('bunting', bt, 0.6, scale=1.0)
