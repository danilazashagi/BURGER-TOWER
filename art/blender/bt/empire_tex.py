"""Empire atlas: one 1024 color texture (+ small roughness/metal map) shared by every empire model.

Layout: a strip of flat swatch cells (white surface cells for vertex-colored geometry in different
gloss levels, plus saturated glow swatches for the emissive material) and packed sign/decal regions
drawn with Pillow (fonts: Inter Black, OFL 1.1; DejaVu Serif Bold, Bitstream Vera license; both allow
commercial use, only rasterized text ships). The burger badge is cropped from our own box texture.

Pixel coords are PIL (top-left origin); `uv()` converts to Blender UV (bottom-left origin).
"""
import math
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SIZE = 1024
PAD = 4
INTER = '/usr/share/fonts/opentype/inter/Inter-Black.otf'
SERIF = '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'

# roughness / metal per surface cell (G = roughness, B = metallic in the ORM map)
CELLS = {
    'matte': ('#ffffff', 0.72, 0.0),
    'satin': ('#ffffff', 0.42, 0.0),
    'gloss': ('#ffffff', 0.16, 0.0),
    'metal': ('#ffffff', 0.32, 1.0),
}
GLOWS = {
    'g_warm': '#ffc94a', 'g_bulb': '#fff0a8', 'g_red': '#ff3b30', 'g_pink': '#ff4fb0', 'g_cyan': '#52f2ff',
    'g_green': '#7dff6a', 'g_white': '#ffffff', 'g_orange': '#ff9226', 'g_gold': '#ffd257', 'g_blue': '#5fb0ff',
}


def _font(path, px):
    return ImageFont.truetype(path, int(px))


def _fit(text, path, max_w, max_h, stroke=0):
    lo, hi = 4, int(max_h * 1.6)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        f = _font(path, mid)
        x0, y0, x1, y1 = f.getbbox(text, stroke_width=int(stroke * mid))
        if x1 - x0 <= max_w and y1 - y0 <= max_h:
            lo = mid
        else:
            hi = mid - 1
    return _font(path, lo)


def _text(img, text, cx, cy, path, max_w, max_h, fill, stroke=0.0, stroke_fill=None, shadow=None):
    """Centered text fitted to a box; stroke is a fraction of the font size."""
    d = ImageDraw.Draw(img)
    f = _fit(text, path, max_w, max_h, stroke)
    sw = int(round(stroke * f.size))
    if shadow:
        d.text((cx + shadow[0], cy + shadow[1]), text, font=f, fill=shadow[2], anchor='mm', stroke_width=sw,
               stroke_fill=shadow[2])
    d.text((cx, cy), text, font=f, fill=fill, anchor='mm', stroke_width=sw, stroke_fill=stroke_fill or fill)
    return f


def _glow_text(img, text, cx, cy, path, max_w, max_h, core, halo, blur):
    layer = Image.new('RGB', img.size, (0, 0, 0))
    _text(layer, text, cx, cy, path, max_w, max_h, halo, stroke=0.08)
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    base = np.asarray(img, np.float32) + np.asarray(layer, np.float32) * 1.6
    out = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))
    _text(out, text, cx, cy, path, max_w, max_h, core, stroke=0.035, stroke_fill=halo)
    return out


def _canvas(w, h, color):
    return Image.new('RGB', (w * 2, h * 2), color)  # drawn at 2x, downsampled at the end


class TexBuilder:
    def __init__(self, root):
        self.root = root
        self.regions = {}      # name -> (x, y, w, h) in atlas px
        self.items = []        # (name, image at final size, roughness, metal)
        tex = os.path.join(root, 'art', 'source', 'textures')
        own = os.path.join(tex, 'empire_badge.webp')
        if not os.path.exists(own):  # one-time snapshot of the box badge (bottom-right quadrant of box_color)
            box = Image.open(os.path.join(tex, 'box_color.webp')).convert('RGB')
            box.crop((512, 512, 1024, 1024)).save(own, 'WEBP', quality=95)
        self.badge = Image.open(own).convert('RGB')
        self.burger = self.badge.crop((118, 150, 394, 372))

    # ------------------------------------------------------------------ helpers
    def add(self, name, img2x, rough=0.55, metal=0.0, scale=0.86):
        w, h = int(img2x.size[0] / 2 * scale), int(img2x.size[1] / 2 * scale)
        self.items.append((name, img2x.resize((w, h), Image.LANCZOS), rough, metal))

    def badge_img(self, d, ring=None):
        """Round badge (alpha-masked) of diameter d px."""
        b = self.badge.resize((d, d), Image.LANCZOS)
        m = Image.new('L', (d * 4, d * 4), 0)
        ImageDraw.Draw(m).ellipse((6, 6, d * 4 - 6, d * 4 - 6), fill=255)
        return b, m.resize((d, d), Image.LANCZOS)

    def paste_badge(self, img, cx, cy, d, ring='#ffffff'):
        dr = ImageDraw.Draw(img)
        e = int(d * 0.06)
        dr.ellipse((cx - d // 2 - e, cy - d // 2 - e, cx + d // 2 + e, cy + d // 2 + e), fill=ring)
        b, m = self.badge_img(d)
        img.paste(b, (cx - d // 2, cy - d // 2), m)

    def paste_burger(self, img, cx, cy, w):
        h = int(w * self.burger.size[1] / self.burger.size[0])
        b = self.burger.resize((w, h), Image.LANCZOS)
        # soft mask: drop the yellow badge background around the burger
        a = np.asarray(b, np.float32)
        bg = np.array([255, 196, 64], np.float32)
        dist = np.linalg.norm(a - bg, axis=2)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        k = w / self.burger.size[0]
        circ = np.clip((158 * k - np.hypot(xx - 138 * k, yy - 106 * k)) / (3 * k), 0, 1)
        mask = np.clip((dist - 40) / 50, 0, 1) * circ * 255
        img.paste(b, (cx - w // 2, cy - h // 2), Image.fromarray(mask.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1)))

    # ------------------------------------------------------------------ content
    def build(self):
        # glass: sky gradient + streaks
        t = np.linspace(0, 1, 256)[:, None, None]
        top, bot = np.array([190, 236, 255], np.float32), np.array([70, 150, 215], np.float32)
        a = np.broadcast_to(top * (1 - t) + bot * t, (256, 256, 3)).copy()
        yy, xx = np.mgrid[0:256, 0:256]
        for off, wd in ((60, 26), (120, 10)):
            band = np.abs((xx + yy * 0.8) - (180 + off)) < wd
            a[band] = a[band] * 0.45 + 255 * 0.55
        g = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        self.add('glass', g, 0.08, scale=0.5)
        # curtain wall: glass panes with mullions (HQ tower)
        c = Image.new('RGB', (256, 512), '#2d4b7a')
        d = ImageDraw.Draw(c)
        for j in range(8):
            for i in range(4):
                x0, y0 = 8 + i * 62, 8 + j * 63
                f = 0.15 + 0.85 * ((i + j * 3) % 5) / 4
                col = tuple(int(v) for v in np.array([120, 200, 255]) * (0.55 + 0.45 * f))
                d.rectangle((x0, y0, x0 + 54, y0 + 54), fill=col)
                d.polygon([(x0, y0 + 54), (x0 + 30, y0), (x0 + 44, y0), (x0 + 14, y0 + 54)], fill=(215, 240, 255))
        self.add('curtain', c, 0.1, scale=0.75)
        # lit window interior with silhouettes (glow material)
        w = Image.new('RGB', (512, 256), '#ffc96b')
        a = np.asarray(w, np.float32).copy()
        t = np.linspace(0, 1, 256)[:, None, None]
        a = a * (1.05 - 0.35 * t)
        w = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(w)
        for lx in (110, 400):
            d.ellipse((lx - 26, 10, lx + 26, 40), fill='#fff6d0')
        d.rectangle((0, 190, 512, 256), fill='#b4552f')
        sil = '#7a3b22'
        for px, s in ((80, 1.0), (190, 0.9), (330, 1.05), (440, 0.95)):
            hh = int(120 * s)
            d.ellipse((px - 22, 180 - hh - 20, px + 22, 180 - hh + 24), fill=sil)
            d.rounded_rectangle((px - 34, 180 - hh + 20, px + 34, 230), 24, fill=sil)
        d.rectangle((130, 170, 270, 186), fill='#5a2a16')
        d.rectangle((360, 170, 500, 186), fill='#5a2a16')
        self.add('win_lit', w, 0.5)
        # badge
        self.add('badge', self.badge.resize((512, 512), Image.LANCZOS), 0.45, scale=0.8)
        # stand sign
        s = _canvas(384, 96, '#ffffff')
        d = ImageDraw.Draw(s)
        d.rounded_rectangle((6, 6, 762, 186), 34, fill='#e8342a', outline='#ffffff', width=10)
        _text(s, 'BURGERS', 384, 98, INTER, 640, 130, '#ffd23f', 0.09, '#7a1408', shadow=(0, 8, '#7a1408'))
        self.add('stand_sign', s)
        # chalk menu
        m = _canvas(192, 192, '#8a5a32')
        d = ImageDraw.Draw(m)
        d.rounded_rectangle((14, 14, 370, 370), 18, fill='#24332c')
        _text(m, 'MENU', 192, 70, INTER, 260, 70, '#ffffff')
        for k, (price, col) in enumerate((('$5', '#ffd23f'), ('$3', '#ff9a3a'), ('$2', '#7fe0ff'))):
            y = 150 + k * 70
            d.ellipse((50, y - 24, 98, y + 24), fill=col)
            d.line((118, y, 250, y), fill='#d9e6dd', width=8)
            _text(m, price, 300, y, INTER, 90, 50, '#ffffff')
        self.add('menu_chalk', m, 0.8)
        # neon OPEN (glow)
        n = _canvas(256, 96, '#1a0f24')
        d = ImageDraw.Draw(n)
        d.rounded_rectangle((10, 10, 502, 182), 40, outline='#2fd8ff', width=8)
        n = _glow_text(n, 'OPEN', 256, 98, INTER, 360, 110, '#ffe3f4', '#ff3fa8', 14)
        self.add('neon_open', n, 0.5)
        # truck side panel
        tp = _canvas(512, 128, '#ffffff')
        d = ImageDraw.Draw(tp)
        d.rounded_rectangle((6, 6, 1018, 250), 60, fill='#ff7a2f', outline='#ffffff', width=12)
        self.paste_badge(tp, 128, 128, 196)
        _text(tp, 'BURGER TRUCK', 600, 128, INTER, 700, 120, '#ffffff', 0.08, '#0d6e74', shadow=(0, 8, '#0d6e74'))
        self.add('truck_side', tp)
        # fast food fascia
        f = _canvas(512, 96, '#ffffff')
        d = ImageDraw.Draw(f)
        d.rectangle((0, 0, 1024, 18), fill='#e8342a')
        d.rectangle((0, 174, 1024, 192), fill='#e8342a')
        self.paste_badge(f, 92, 96, 136, ring='#e8342a')
        _text(f, 'BURGER TOWER', 590, 98, INTER, 760, 104, '#e8342a', 0.0)
        self.add('fascia', f)
        # pole sign
        p = _canvas(160, 224, '#e8342a')
        d = ImageDraw.Draw(p)
        d.rounded_rectangle((8, 8, 312, 440), 36, fill='#e8342a', outline='#ffffff', width=10)
        self.paste_badge(p, 160, 150, 220)
        d.rounded_rectangle((30, 290, 290, 360), 20, fill='#ffd23f')
        _text(p, 'BURGERS', 160, 326, INTER, 230, 50, '#c41e14')
        _text(p, 'OPEN 24/7', 160, 400, INTER, 230, 44, '#ffffff')
        self.add('pole_sign', p)
        # neon brand sign (glow)
        nb = _canvas(512, 128, '#1b1430')
        d = ImageDraw.Draw(nb)
        d.rounded_rectangle((8, 8, 1016, 248), 50, outline='#ff3b30', width=10)
        nb = _glow_text(nb, 'BURGER TOWER', 512, 130, INTER, 880, 130, '#fff7cc', '#ffb020', 16)
        self.add('neon_brand', nb, 0.5)
        # drive-thru sign with arrow
        dt = _canvas(384, 128, '#ffcf2e')
        d = ImageDraw.Draw(dt)
        d.rounded_rectangle((6, 6, 762, 250), 40, fill='#ffcf2e', outline='#e8342a', width=14)
        _text(dt, 'DRIVE THRU', 330, 128, INTER, 480, 110, '#e8342a', 0.0)
        d.polygon([(600, 80), (690, 80), (690, 40), (752, 128), (690, 216), (690, 176), (600, 176)], fill='#e8342a')
        self.add('dt_sign', dt)
        # drive-thru illuminated menu (glow)
        dm = _canvas(256, 160, '#2a1a12')
        d = ImageDraw.Draw(dm)
        d.rectangle((0, 0, 512, 70), fill='#e8342a')
        _text(dm, 'COMBO MENU', 256, 36, INTER, 440, 50, '#ffffff')
        for k in range(3):
            x = 90 + k * 166
            d.rounded_rectangle((x - 74, 88, x + 74, 300), 18, fill='#fff3d6')
            self.paste_burger(dm, x, 170, 130)
            _text(dm, ('$5', '$7', '$9')[k], x, 260, INTER, 110, 50, '#e8342a')
        self.add('dt_menu', dm, 0.5)
        # premium brass sign
        ph = _canvas(512, 128, '#1d4a3a')
        d = ImageDraw.Draw(ph)
        d.rounded_rectangle((6, 6, 1018, 250), 22, fill='#173f31', outline='#e6b445', width=10)
        d.rounded_rectangle((26, 26, 998, 230), 14, outline='#e6b445', width=4)
        _text(ph, 'BURGER HOUSE', 512, 112, SERIF, 820, 110, '#f6cf63', 0.03, '#8a5a12', shadow=(0, 6, '#0b261c'))
        _text(ph, 'PREMIUM  •  EST. 2026', 512, 200, SERIF, 420, 34, '#e6b445')
        self.add('ph_sign', ph, 0.35, 0.0)
        # factory sign
        fs = _canvas(512, 96, '#2d4a6e')
        d = ImageDraw.Draw(fs)
        for x0 in (0, 944):
            for k in range(6):
                d.polygon([(x0 + k * 32 - 40, 192), (x0 + k * 32 - 8, 192), (x0 + k * 32 + 56, 0), (x0 + k * 32 + 24, 0)],
                          fill='#ffc62e')
        d.rectangle((80, 0, 944, 192), fill='#2d4a6e')
        _text(fs, 'BURGER FACTORY', 512, 98, INTER, 800, 110, '#ffc62e', 0.0)
        self.add('factory_sign', fs)
        # hazard stripes
        hz = _canvas(128, 64, '#ffc62e')
        d = ImageDraw.Draw(hz)
        for k in range(-2, 10):
            x = k * 64
            d.polygon([(x, 128), (x + 32, 128), (x + 96, 0), (x + 64, 0)], fill='#2b2b2b')
        self.add('hazard', hz, 0.6)
        # blimp banner
        bl = _canvas(384, 96, '#ffd23f')
        d = ImageDraw.Draw(bl)
        self.paste_badge(bl, 96, 96, 150, ring='#e8342a')
        _text(bl, 'EAT BIG!', 470, 100, INTER, 520, 120, '#e8342a', 0.0)
        self.add('blimp', bl)
        # billboard
        bb = _canvas(320, 160, '#57c3ff')
        a = np.asarray(bb, np.float32).copy()
        t = np.linspace(0, 1, 320)[:, None, None]
        a = a * (1 - t) + np.array([255, 214, 90], np.float32) * t
        bb = Image.fromarray(a.astype(np.uint8))
        self.paste_burger(bb, 190, 170, 300)
        _text(bb, 'SO BIG!', 480, 110, INTER, 270, 90, '#ffffff', 0.09, '#c41e14')
        _text(bb, 'BURGER TOWER', 480, 210, INTER, 270, 44, '#c41e14')
        self.add('billboard', bb)
        # globe: stylized equirect map
        gl = self.globe(256, 128)
        self.add('globe', gl, 0.35)
        # for sale
        fsale = _canvas(256, 160, '#ffffff')
        d = ImageDraw.Draw(fsale)
        d.rounded_rectangle((6, 6, 506, 314), 24, fill='#ffffff', outline='#e8342a', width=16)
        _text(fsale, 'FOR SALE', 256, 120, INTER, 420, 110, '#e8342a')
        d.rounded_rectangle((120, 190, 392, 270), 30, fill='#2fb35a')
        _text(fsale, 'BUY NOW', 256, 230, INTER, 230, 50, '#ffffff')
        self.add('for_sale', fsale)
        # brand flags
        for name, bg, stripe in (('flag_red', '#e8342a', '#ffd23f'), ('flag_yellow', '#ffd23f', '#e8342a'),
                                 ('flag_teal', '#19b3a6', '#ffffff')):
            fl = _canvas(96, 64, bg)
            d = ImageDraw.Draw(fl)
            d.rectangle((0, 100, 192, 128), fill=stripe)
            self.paste_badge(fl, 96, 56, 72, ring=stripe)
            self.add(name, fl)
        # roller door
        rd = _canvas(128, 128, '#b9c3cf')
        d = ImageDraw.Draw(rd)
        for k in range(0, 256, 20):
            d.rectangle((0, k, 256, k + 5), fill='#8e9aa8')
        d.rectangle((0, 236, 256, 256), fill='#ffc62e')
        self.add('roller', rd, 0.45, 0.3)
        # brick (premium facade)
        self.add('brick', self.brick(192, 192), 0.8)

    def globe(self, w, h):
        rng = np.random.default_rng(5)
        yy, xx = np.mgrid[0:h * 2, 0:w * 2].astype(np.float32)
        lon = xx / (w * 2) * math.tau
        lat = (yy / (h * 2) - 0.5) * math.pi
        f = np.zeros_like(lon)
        for _ in range(10):
            k = rng.integers(1, 5)
            ph = rng.random() * math.tau
            f += np.sin(lon * k + ph + np.sin(lat * rng.integers(1, 4) + rng.random() * 6) * 1.2) * rng.random()
            f += np.cos(lat * rng.integers(1, 5) + rng.random() * 6) * rng.random() * 0.7
        f -= np.abs(lat) * 0.5
        land = f > np.percentile(f, 62)
        col = np.zeros((h * 2, w * 2, 3), np.float32)
        t = (np.abs(lat) / (math.pi / 2))[..., None]
        col[:] = np.array([40, 140, 230]) * (1 - t * 0.3)
        green = np.array([110, 214, 90]) * (1 - t * 0.2) + np.array([60, 40, 0]) * t * 0.4
        col[land] = green[land]
        ice = np.abs(lat) > 1.25
        col[ice] = [235, 248, 255]
        return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))

    def brick(self, w, h):
        img = Image.new('RGB', (w * 2, h * 2), '#e6d3b8')
        d = ImageDraw.Draw(img)
        rng = np.random.default_rng(3)
        bh, bw = 24, 56
        for r in range(0, h * 2 // bh + 1):
            off = (r % 2) * bw // 2
            for c in range(-1, w * 2 // bw + 1):
                x0, y0 = c * bw + off + 3, r * bh + 3
                v = rng.uniform(-14, 14)
                base = np.array([178, 84, 58]) + v + rng.uniform(-6, 6, 3)
                d.rounded_rectangle((x0, y0, x0 + bw - 6, y0 + bh - 6), 4, fill=tuple(int(x) for x in base))
        return img

    # ------------------------------------------------------------------ packing / output
    def pack(self):
        cells = list(CELLS) + list(GLOWS)
        x = PAD
        y = PAD
        cs = 64
        for name in cells:
            self.regions[name] = (x, y, cs, cs)
            x += cs + 2 * PAD
            if x + cs + PAD > SIZE and name != cells[-1]:
                x, y = PAD, y + cs + 2 * PAD
        y0 = y + cs + PAD
        # skyline pack the rest (tallest first): each item goes where the skyline under it is lowest
        sky = np.full(SIZE, y0, np.int32)
        items = sorted(self.items, key=lambda it: (-it[1].size[1], -it[1].size[0]))
        for name, img, _, _ in items:
            w, h = img.size[0] + 2 * PAD, img.size[1] + 2 * PAD
            best = None
            for x0 in range(0, SIZE - w + 1, 4):
                top = int(sky[x0:x0 + w].max())
                if best is None or top < best[1]:
                    best = (x0, top)
            x0, top = best
            if top + h > SIZE:
                raise RuntimeError(f'empire atlas full at {name}')
            sky[x0:x0 + w] = top + h
            self.regions[name] = (x0 + PAD, top + PAD, img.size[0], img.size[1])
        return int(sky.max())

    def save(self, folder, prefix='empire'):
        os.makedirs(folder, exist_ok=True)
        used = self.pack()
        col = np.zeros((SIZE, SIZE, 3), np.uint8)
        orm = np.zeros((SIZE, SIZE, 3), np.uint8)
        orm[..., 0] = 255
        orm[..., 1] = int(0.6 * 255)

        def put(name, arr, rough, metal):
            x, y, w, h = self.regions[name]
            padded = np.pad(arr, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')
            col[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = padded
            orm[y - PAD:y + h + PAD, x - PAD:x + w + PAD, 1] = int(rough * 255)
            orm[y - PAD:y + h + PAD, x - PAD:x + w + PAD, 2] = int(metal * 255)

        for name, (hexc, rough, metal) in CELLS.items():
            put(name, np.full((64, 64, 3), _rgb(hexc), np.uint8), rough, metal)
        for name, hexc in GLOWS.items():
            put(name, np.full((64, 64, 3), _rgb(hexc), np.uint8), 0.5, 0.0)
        for name, img, rough, metal in self.items:
            put(name, np.asarray(img, np.uint8), rough, metal)
        cp = os.path.join(folder, f'{prefix}_color.webp')
        op = os.path.join(folder, f'{prefix}_orm.webp')
        Image.fromarray(col).save(cp, 'WEBP', quality=90, method=6)
        # roughness/metal are flat per region: quarter resolution is plenty
        Image.fromarray(orm).resize((SIZE // 4, SIZE // 4), Image.NEAREST).save(op, 'WEBP', quality=90, method=6)
        print(f'[{prefix}] atlas used {used}/{SIZE} px rows')
        return cp, op

    def uv(self, name, inset=1.5):
        """(u0, v0, u1, v1) in Blender UV space for a region (v0 = bottom)."""
        x, y, w, h = self.regions[name]
        u0, u1 = (x + inset) / SIZE, (x + w - inset) / SIZE
        v1, v0 = 1 - (y + inset) / SIZE, 1 - (y + h - inset) / SIZE
        return u0, v0, u1, v1

    def center(self, name):
        u0, v0, u1, v1 = self.uv(name)
        return (u0 + u1) / 2, (v0 + v1) / 2


def _rgb(h):
    h = h.lstrip('#')
    return [int(h[i:i + 2], 16) for i in (0, 2, 4)]
