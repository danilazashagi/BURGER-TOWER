"""Hazard atlas: one 1024 color texture (+ quarter-res roughness/metal map) for hazards.glb.

Same layout rules as the empire / finish atlases (surface + glow swatch cells, then packed decal
regions), drawn with Pillow. Fonts: Inter Black (SIL OFL 1.1); only rasterized text ships.
Extra surface cells (flat swatches with their own roughness/metal): chrome, steel, rubber.
Decals: diagonal hazard stripes (yellow/black, red/white), brushed steel (blades), the hot-plate coil
(glow), a pressure gauge face, warning triangle, DANGER / HOT / LASER labels.
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .empire_tex import INTER, TexBuilder, _canvas, _text

# stripe regions: a period of PERIOD game units, mapped over SU x SV units (see hazards.stripe_uv)
STRIPE_SU, STRIPE_SV, STRIPE_PERIOD = 2.0, 4.0, 0.5


class HazTex(TexBuilder):
    def add(self, name, img2x, rough=0.55, metal=0.0, scale=1.0):
        super().add(name, img2x, rough, metal, scale)

    def flat(self, name, rough, metal, color='#ffffff'):
        self.add(name, Image.new('RGB', (64, 64), color), rough, metal)

    def build(self):
        self.flat('chrome', 0.1, 1.0)
        self.flat('steel', 0.3, 0.85)
        self.flat('rubber', 0.88, 0.0)
        self.flat('enamel', 0.22, 0.0)
        self.flat('g_mag', 0.5, 0.0, '#ff4dff')
        self.flat('g_amber', 0.5, 0.0, '#ffb020')
        self.stripes('stripes', '#ffcc1a', '#24262b')
        self.stripes('stripes_ry', '#ffcc1a', '#e5322b')
        self.brushed()
        self.coil()
        self.gauge()
        self.labels()

    # ------------------------------------------------------------------ decals
    def stripes(self, name, a, b):
        """Diagonal 45 deg stripes; the region covers STRIPE_SU x STRIPE_SV game units."""
        ppu = 64
        W, H = int(STRIPE_SU * ppu), int(STRIPE_SV * ppu)
        im = Image.new('RGB', (W * 2, H * 2), a)
        d = ImageDraw.Draw(im)
        p = STRIPE_PERIOD * ppu * 2
        for k in range(-int(H * 2 / p) - 2, int(W * 2 / p) + 4):
            x0 = k * p
            d.polygon([(x0, H * 2), (x0 + p / 2, H * 2), (x0 + p / 2 + H * 2, 0), (x0 + H * 2, 0)], fill=b)
        # soft painted look: tiny edge blur + subtle grime toward the bottom
        a_ = np.asarray(im.filter(ImageFilter.GaussianBlur(1.2)), np.float32)
        t = np.linspace(0, 1, H * 2)[:, None, None]
        a_ *= 0.93 + 0.07 * (1 - t) ** 0.5
        self.add(name, Image.fromarray(np.clip(a_, 0, 255).astype(np.uint8)), 0.4, 0.0)

    def brushed(self):
        rng = np.random.default_rng(5)
        W, H = 512, 256
        base = np.full((H, W), 214.0, np.float32)
        streak = rng.normal(0, 1, (H, 1)) * 9 + rng.normal(0, 1, (H, W)) * 3
        streak = np.asarray(Image.fromarray(np.clip(streak + 128, 0, 255).astype(np.uint8)).filter(
            ImageFilter.BoxBlur(2)), np.float32) - 128
        v = base + streak
        # soft sheen band
        y = np.linspace(-1, 1, H)[:, None]
        v += 26 * np.exp(-((y - 0.25) / 0.35) ** 2)
        col = np.stack([v * 0.97, v, v * 1.04], -1)
        self.add('brushed', Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)), 0.22, 1.0)
        # satin variant for upright faces (the spatula blade faces the camera; a mirror finish would pick up
        # the dark lower half of the environment and read black)
        self.add('brushed_satin', Image.fromarray(np.clip(col * 1.02, 0, 255).astype(np.uint8)), 0.42, 0.45)

    def coil(self):
        """Black ceramic cooktop with one big glowing spiral element (used with the glow material)."""
        S = 512
        im = Image.new('RGB', (S, S), (8, 4, 4))
        d = ImageDraw.Draw(im)
        pts = []
        a = 0.0
        while a < math.pi * 9:
            r = 14 + a * 8.2
            pts.append((S / 2 + math.cos(a) * r, S / 2 + math.sin(a) * r))
            a += 0.05
        halo = Image.new('RGB', (S, S), (0, 0, 0))
        dh = ImageDraw.Draw(halo)
        dh.line(pts, fill=(255, 70, 10), width=40, joint='curve')
        halo = halo.filter(ImageFilter.GaussianBlur(14))
        d.line(pts, fill=(150, 26, 8), width=26, joint='curve')
        d.line(pts, fill=(255, 92, 22), width=15, joint='curve')
        d.line(pts, fill=(255, 214, 120), width=5, joint='curve')
        out = np.asarray(im, np.float32) + np.asarray(halo, np.float32) * 0.55
        # outer heat ring + rim
        yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
        r = np.hypot(xx - S / 2, yy - S / 2) / (S / 2)
        out += (np.exp(-((r - 0.97) / 0.025) ** 2) * 0.5)[..., None] * np.array([255, 60, 10], np.float32)
        self.add('coil', Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)), 0.4, 0.0)

    def gauge(self):
        im = _canvas(96, 96, '#1c1f26')
        d = ImageDraw.Draw(im)
        d.ellipse((6, 6, 186, 186), fill='#f6f7f2', outline='#c9d3de', width=8)
        d.pieslice((22, 22, 170, 170), -60, 30, fill='#ff5a4a')
        d.ellipse((40, 40, 152, 152), fill='#f6f7f2')
        for k in range(11):
            a = math.radians(-225 + k * 27)
            r0, r1 = 62, 74 if k % 2 == 0 else 69
            d.line((96 + math.cos(a) * r0, 96 + math.sin(a) * r0, 96 + math.cos(a) * r1, 96 + math.sin(a) * r1),
                   fill='#24262b', width=5)
        a = math.radians(-20)
        d.line((96, 96, 96 + math.cos(a) * 66, 96 + math.sin(a) * 66), fill='#e5322b', width=8)
        d.ellipse((84, 84, 108, 108), fill='#24262b')
        self.add('gauge', im, 0.15, 0.0)

    def labels(self):
        # flame icon (left-right symmetric, safe on mirrored parts)
        im = _canvas(80, 80, '#24262b')
        d = ImageDraw.Draw(im)
        d.ellipse((6, 6, 154, 154), fill='#ff6a00', outline='#ffffff', width=8)

        def flame(cx, by, w, h, col):
            # teardrop x = sin(t) sin(t/2), y = cos(t): pointed top, round bottom (bottom at by)
            pts = [(cx + w * math.sin(t) * math.sin(t / 2), by - h / 2 - h / 2 * math.cos(t))
                   for t in (math.tau * k / 48 for k in range(48))]
            d.polygon(pts, fill=col)
        flame(80, 128, 44, 96, '#ffffff')
        flame(80, 128, 22, 52, '#ffcc1a')
        self.add('ico_flame', im, 0.35, 0.0)
        # warning triangle (yellow, black rim, !)
        im = _canvas(96, 84, '#ffcc1a')
        d = ImageDraw.Draw(im)
        im.paste((36, 38, 43), (0, 0, 192, 168))
        d.polygon([(96, 8), (186, 160), (6, 160)], fill='#24262b')
        d.polygon([(96, 32), (164, 148), (28, 148)], fill='#ffcc1a')
        d.rounded_rectangle((86, 64, 106, 118), 6, fill='#24262b')
        d.ellipse((85, 124, 107, 146), fill='#24262b')
        self.add('warn_tri', im, 0.35, 0.0)
        for name, word, bg, fg, sub in (('lbl_danger', 'DANGER', '#e5322b', '#ffffff', None),
                                        ('lbl_hot', 'HOT', '#ff6a00', '#ffffff', None),
                                        ('lbl_laser', 'LASER', '#6a1b9a', '#ffd6ff', None),
                                        ('lbl_crush', 'CRUSH', '#24262b', '#ffcc1a', None)):
            im = _canvas(192, 64, '#ffffff')
            d = ImageDraw.Draw(im)
            d.rounded_rectangle((4, 4, 380, 124), 18, fill=bg, outline='#ffffff', width=6)
            _text(im, word, 192, 66, INTER, 320, 84, fg, 0.0)
            self.add(name, im, 0.35, 0.0)
