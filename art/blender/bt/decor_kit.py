"""Decor kit: atlas builder + modelling helpers for the kitchen environment sets (decor_<kitchen>.glb).

Builds on the empire toy-diorama kit (empire_geo.Part: game-space verts, bevels, weighted normals,
contact-darkened vertex colors, lit + glow material slots). This module only ADDS helpers; the shared
modules are used unchanged.

Atlas: one 1024 color texture (+ quarter-res roughness/metal map) per kitchen. Surface cells come in
more finishes than the empire set (chrome, brushed steel, brass, glass, ceramic, rubber) and the
textured regions are drawn here with numpy/Pillow (wood grain, tiles, labels, posters, clock faces,
screens). Fonts: Inter Black (SIL OFL 1.1) and DejaVu Serif Bold (Bitstream Vera license), rasterized
only. Pictures of burgers reuse our own box badge (empire_tex.TexBuilder).
"""
import math
import os

import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFilter

from . import empire_geo as G
from .empire_geo import Part, lin, mix, rot
from .empire_tex import INTER, PAD, SERIF, SIZE, TexBuilder, _canvas, _glow_text, _rgb, _text

TAU = math.pi * 2

# finish cells: (swatch, roughness, metal)
CELLS = {
    'matte': ('#ffffff', 0.72, 0.0),
    'satin': ('#ffffff', 0.42, 0.0),
    'gloss': ('#ffffff', 0.18, 0.0),
    'metal': ('#ffffff', 0.32, 0.72),
    'chrome': ('#ffffff', 0.16, 0.85),
    'brushed': ('#ffffff', 0.36, 0.62),
    'brass': ('#ffffff', 0.26, 0.82),
    'glass': ('#ffffff', 0.06, 0.15),
    'ceramic': ('#ffffff', 0.14, 0.0),
    'rubber': ('#ffffff', 0.88, 0.0),
    'wood': ('#ffffff', 0.58, 0.0),
}
GLOWS = {
    'g_warm': '#ffc94a', 'g_bulb': '#fff0a8', 'g_red': '#ff3b30', 'g_pink': '#ff4fb0', 'g_cyan': '#52f2ff',
    'g_green': '#7dff6a', 'g_white': '#ffffff', 'g_orange': '#ff9226', 'g_gold': '#ffd257', 'g_blue': '#5fb0ff',
    'g_magenta': '#ff3fd2', 'g_lime': '#b6ff3a', 'g_teal': '#2ff3e0', 'g_amber': '#ffb347',
}


def _noise(h, w, seed, scale):
    """Cheap smooth value noise (bilinear upsampled random grid)."""
    rng = np.random.default_rng(seed)
    gh, gw = max(2, h // scale + 2), max(2, w // scale + 2)
    g = rng.random((gh, gw)).astype(np.float32)
    im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    return np.asarray(im, np.float32) / 255.0


def _blend(a, b, t):
    a, b = np.array(_rgb(a), np.float32), np.array(_rgb(b), np.float32)
    return a * (1 - t[..., None]) + b * t[..., None]


class DecorTex(TexBuilder):
    """Per-kitchen atlas. Call the drawing helpers, then save()."""

    def __init__(self, root, kitchen):
        super().__init__(root)
        self.kitchen = kitchen

    def add(self, name, img2x, rough=0.55, metal=0.0, scale=1.0):
        super().add(name, img2x, rough, metal, scale)

    # ------------------------------------------------------------------ procedural surfaces
    def wood(self, name, base, dark, w=256, h=512, seed=1, rough=0.55, planks=0, vertical=True):
        """Wood grain (grain runs along the image height when vertical). Drawn at 2x."""
        W, H = w * 2, h * 2
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        n = _noise(H, W, seed, 64)
        across = xx if vertical else yy
        along = yy if vertical else xx
        rings = np.sin((across / W * 9.0 + n * 3.2 + np.sin(along / H * 3.1 + seed) * 0.35) * TAU) * 0.5 + 0.5
        fine = _noise(H, W, seed + 7, 6)
        t = np.clip(rings ** 3 * 0.75 + fine * 0.25, 0, 1)
        a = _blend(base, dark, t)
        if planks:
            pw = W // planks if vertical else H // planks
            for k in range(1, planks):
                if vertical:
                    a[:, k * pw - 2:k * pw + 2] *= 0.55
                else:
                    a[k * pw - 2:k * pw + 2, :] *= 0.55
        self.add(name, Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), rough)

    def brushed(self, name, base, w=256, h=256, seed=3, rough=0.34, metal=0.5, vertical=False):
        W, H = w * 2, h * 2
        rng = np.random.default_rng(seed)
        streak = rng.random(H if not vertical else W).astype(np.float32)
        streak = np.convolve(streak, np.ones(5) / 5, mode='same')
        s = (streak[:, None] if not vertical else streak[None, :]) * np.ones((H, W), np.float32)
        t = (s - 0.5) * 0.18
        a = np.array(_rgb(base), np.float32)[None, None, :] * (1 + t[..., None])
        self.add(name, Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), rough, metal)

    def tiles(self, name, cols, rows, colors, grout, w=256, h=256, gap=5, rough=0.18, bevel=True, offset=False):
        im = _canvas(w, h, grout)
        d = ImageDraw.Draw(im)
        W, H = w * 2, h * 2
        tw, th = W / cols, H / rows
        for j in range(rows):
            for i in range(-1, cols + 1):
                ox = tw / 2 if offset and j % 2 else 0
                x0, y0 = i * tw + ox + gap / 2, j * th + gap / 2
                x1, y1 = x0 + tw - gap, y0 + th - gap
                c = colors(i % cols, j) if callable(colors) else colors[(i + j) % len(colors)]
                d.rounded_rectangle((x0, y0, x1, y1), gap, fill=c)
                if bevel:
                    hl = tuple(min(255, int(v * 1.12) + 10) for v in _rgb(c))
                    d.line((x0 + gap, y0 + gap * 0.8, x1 - gap, y0 + gap * 0.8), fill=hl, width=max(2, gap // 2))
        self.add(name, im, rough)

    def marble(self, name, base, vein, vein2=None, w=256, h=256, seed=5, rough=0.12):
        W, H = w * 2, h * 2
        n = _noise(H, W, seed, 48) * 2 + _noise(H, W, seed + 1, 12) * 0.6
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        v = np.abs(np.sin((xx * 0.006 + yy * 0.004 + n) * TAU * 1.3))
        t = np.clip(1 - v * 9, 0, 1)
        a = _blend(base, vein, t * 0.9)
        if vein2:
            v2 = np.abs(np.sin((xx * 0.003 - yy * 0.007 + n * 1.3 + 0.4) * TAU))
            a = a * (1 - np.clip(1 - v2 * 14, 0, 1)[..., None] * 0.8) + np.array(_rgb(vein2), np.float32) * (
                np.clip(1 - v2 * 14, 0, 1)[..., None] * 0.8)
        self.add(name, Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)), rough, 0.05)

    # ------------------------------------------------------------------ printed things
    def label(self, name, bg, fg, text, sub=None, w=160, h=96, band=None, font=INTER, rough=0.3, burger=False):
        """Wrap-around label (bottles, cans, jars): text centred twice so it shows from any side."""
        im = _canvas(w, h, bg)
        d = ImageDraw.Draw(im)
        W, H = w * 2, h * 2
        if band:
            d.rectangle((0, 0, W, H * 0.14), fill=band)
            d.rectangle((0, H * 0.86, W, H), fill=band)
        for cx in (W * 0.25, W * 0.75):
            if burger:
                self.paste_burger(im, int(cx), int(H * 0.36), int(W * 0.32))
                _text(im, text, cx, H * 0.76, font, W * 0.42, H * 0.22, fg, 0.0)
            elif sub:
                _text(im, text, cx, H * 0.42, font, W * 0.44, H * 0.38, fg, 0.0)
                _text(im, sub, cx, H * 0.74, font, W * 0.4, H * 0.16, fg, 0.0)
            else:
                _text(im, text, cx, H * 0.5, font, W * 0.44, H * 0.44, fg, 0.0)
        self.add(name, im, rough)

    def poster(self, name, w, h, draw, rough=0.5):
        im = _canvas(w, h, '#ffffff')
        draw(im, ImageDraw.Draw(im), w * 2, h * 2)
        self.add(name, im, rough)

    def glow_panel(self, name, w, h, draw):
        im = _canvas(w, h, '#000000')
        out = draw(im, ImageDraw.Draw(im), w * 2, h * 2)
        self.add(name, out or im, 0.5)

    def clock(self, name, face='#ffffff', ink='#202020', rim=None, d=128, roman=False):
        im = _canvas(d, d, rim or face)
        dr = ImageDraw.Draw(im)
        D = d * 2
        dr.ellipse((4, 4, D - 4, D - 4), fill=face)
        c = D / 2
        for k in range(12):
            a = TAU * k / 12
            r0, r1 = D * 0.4, D * (0.46 if k % 3 else 0.47)
            wdt = 6 if k % 3 == 0 else 3
            dr.line((c + r0 * math.sin(a), c - r0 * math.cos(a), c + r1 * math.sin(a), c - r1 * math.cos(a)),
                    fill=ink, width=wdt)
        dr.line((c, c, c + D * 0.2 * math.sin(5.3), c - D * 0.2 * math.cos(5.3)), fill=ink, width=10)
        dr.line((c, c, c + D * 0.32 * math.sin(1.1), c - D * 0.32 * math.cos(1.1)), fill=ink, width=6)
        dr.line((c, c, c + D * 0.35 * math.sin(3.6), c - D * 0.35 * math.cos(3.6)), fill='#e8302a', width=3)
        dr.ellipse((c - 9, c - 9, c + 9, c + 9), fill=ink)
        self.add(name, im, 0.15)

    # ------------------------------------------------------------------ packing / saving (own cell table)
    def pack(self):
        cells = list(CELLS) + list(GLOWS)
        x = PAD
        y = PAD
        cs = 32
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
            for x0 in range(0, SIZE - w + 1, 4):
                top = int(sky[x0:x0 + w].max())
                if best is None or top < best[1]:
                    best = (x0, top)
            x0, top = best
            if top + h > SIZE:
                raise RuntimeError(f'decor atlas ({self.kitchen}) full at {name}')
            sky[x0:x0 + w] = top + h
            self.regions[name] = (x0 + PAD, top + PAD, img.size[0], img.size[1])
        return int(sky.max())

    def save(self, folder, prefix='decor'):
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
            put(name, np.full((32, 32, 3), _rgb(hexc), np.uint8), rough, metal)
        for name, hexc in GLOWS.items():
            put(name, np.full((32, 32, 3), _rgb(hexc), np.uint8), 0.5, 0.0)
        for name, img, rough, metal in self.items:
            put(name, np.asarray(img, np.uint8), rough, metal)
        cp = os.path.join(folder, f'{prefix}_color.webp')
        op = os.path.join(folder, f'{prefix}_orm.webp')
        Image.fromarray(col).save(cp, 'WEBP', quality=86, method=6)
        Image.fromarray(orm).resize((SIZE // 4, SIZE // 4), Image.NEAREST).save(op, 'WEBP', quality=90, method=6)
        print(f'[{prefix}] atlas used {used}/{SIZE} px rows', flush=True)
        return cp, op


# ====================================================================== part with per-primitive shading
class DPart(Part):
    """Part whose contact shading is baked per primitive (like src/render/kit.ts): each add() darkens toward
    its own bottom, down-facing faces darker, up-facing faces a touch brighter. Works for modules built in
    absolute kitchen coordinates (the empire Part shades from y = 0, the ground of a plot)."""

    AO = 0.3

    def add(self, verts, faces, color, *a, ao=True, **kw):
        before = set(self.bm.faces)
        made = super().add(verts, faces, color, *a, ao=ao, **kw)
        if not ao:
            return made
        new = [f for f in self.bm.faces if f not in before]
        if not new:
            return made
        ys = [v.co.z for f in new for v in f.verts]
        y0, y1 = min(ys), max(ys)
        hy = max(1e-4, y1 - y0)
        k_ao = self.AO
        for f in new:
            if f.material_index == 1:
                continue
            f.normal_update()
            nz = f.normal.z
            for lp in f.loops:
                t = (lp.vert.co.z - y0) / hy
                k = 1 - k_ao * (1 - t) * (1 - t)
                if nz < -0.5:
                    k *= 1 - k_ao * 0.8
                elif nz > 0.7:
                    k *= 1 + k_ao * 0.15
                c = lp[self.lc]
                lp[self.lc] = (min(1.0, c[0] * k), min(1.0, c[1] * k), min(1.0, c[2] * k), 1.0)
        return made

    def finish(self, ao_height=0.5, ao_min=1.0):
        return super().finish(ao_height, ao_min)


Part = DPart  # noqa: F811  (builders in this package use the per-primitive shading)


# ====================================================================== modelling helpers
def uvq(p, corners, region, mat=0, color='#ffffff', flip_u=False):
    """Textured quad from 4 game-space corners (bottom-left, bottom-right, top-right, top-left)."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    if flip_u:
        u0, u1 = u1, u0
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    return p.add(list(corners), [(0, 1, 2, 3)], color, uv=lambda fi, ci, v: uvs[ci], mat=mat, ao=False)


def panel(p, cx, y, cz, w, h, region, face='+z', mat=0, color='#ffffff', off=0.004):
    """Textured upright quad centred at (cx, cz), bottom at y, facing an axis direction."""
    hw = w / 2
    if face == '+z':
        z = cz + off
        C = [(cx - hw, y, z), (cx + hw, y, z), (cx + hw, y + h, z), (cx - hw, y + h, z)]
    elif face == '-z':
        z = cz - off
        C = [(cx + hw, y, z), (cx - hw, y, z), (cx - hw, y + h, z), (cx + hw, y + h, z)]
    elif face == '-x':
        x = cx - off
        C = [(x, y, cz - hw), (x, y, cz + hw), (x, y + h, cz + hw), (x, y + h, cz - hw)]
    else:  # '+x'
        x = cx + off
        C = [(x, y, cz + hw), (x, y, cz - hw), (x, y + h, cz - hw), (x, y + h, cz + hw)]
    return uvq(p, C, region, mat=mat, color=color)


def top_decal(p, cx, y, cz, w, d, region, yaw=0.0, mat=0, color='#ffffff'):
    """Horizontal textured quad facing +y (image top toward -z before yaw)."""
    R = rot(yaw)
    hw, hd = w / 2, d / 2
    C = [R @ Vector(v) + Vector((cx, y, cz)) for v in ((-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd))]
    return uvq(p, [tuple(c) for c in C], region, mat=mat, color=color)


def band(p, x, y, z, r, h, region, seg=10, arc=1.0, phase=0.0, mat=0, color='#ffffff', r2=None):
    """Cylindrical label band (u wraps around, v up), slightly proud of a body of radius r."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    r2 = r if r2 is None else r2
    V, F, UV = [], [], []
    n = max(3, int(round(seg * arc)))
    for i in range(n + 1):
        a = phase + TAU * arc * i / n
        for rr, yy in ((r, 0), (r2, h)):
            V.append((rr * math.cos(a), yy, -rr * math.sin(a)))
            UV.append((u0 + (u1 - u0) * i / n, v0 if yy == 0 else v1))
    for i in range(n):
        a, b = 2 * i, 2 * i + 2
        F.append((a, b, b + 1, a + 1))
    uvl = {}
    for fi, f in enumerate(F):
        for ci, vi in enumerate(f):
            uvl[(fi, ci)] = UV[vi]
    return p.add(V, F, color, uv=lambda fi, ci, v: uvl[(fi, ci)], pos=(x, y, z), mat=mat, ao=False)


def disc(p, x, y, z, r, region, seg=16, R=None, mat=0, color='#ffffff'):
    """Round textured decal (clock faces, gauges, records) facing +z in frame R, centred at (x, y, z)."""
    u0, v0, u1, v1 = G.TEX.uv(region)
    cu, cv, ru, rv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2
    V = [(0, 0, 0)] + [(r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), 0) for i in range(seg)]
    F = [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]
    return p.add(V, F, color, uv=lambda fi, ci, v: (cu + v[0] / r * ru, cv + v[1] / r * rv), pos=(x, y, z),
                 R=R if R is not None else rot(), mat=mat, ao=False)


def bolt(p, x, y, z, r, color, face='+z', cell='metal', seg=6):
    """Hex bolt head (r) sitting on a surface facing `face`."""
    R = {'+z': rot(0, 90), '-z': rot(0, -90), '+x': rot(0, 0, -90), '-x': rot(0, 0, 90), '+y': rot(), '-y': rot(0, 180)}[face]
    return p.cyl(0, 0, 0, r, r * 0.55, color, seg=seg, cell=cell, pos=(x, y, z), R=R, ao=False)


def rivet(p, x, y, z, r, color, face='+z', cell='metal'):
    R = {'+z': rot(0, 90), '-z': rot(0, -90), '+x': rot(0, 0, -90), '-x': rot(0, 0, 90), '+y': rot()}[face]
    return p.lathe([(r, 0), (r * 0.7, r * 0.45), (0, r * 0.55)], 0, 0, 0, color, seg=5, cell=cell, pos=(x, y, z),
                   R=R, ao=False)


def bar(p, a, b, r, color, seg=8, cell='chrome', caps=True, ao=False):
    """Round bar between game-space points a and b."""
    A, B = Vector(a), Vector(b)
    d = B - A
    L = d.length
    q = Vector((0, 1, 0)).rotation_difference(d.normalized())
    return p.cyl(0, 0, 0, r, L, color, seg=seg, cell=cell, caps=caps, pos=tuple(A), R=q.to_matrix(), ao=ao)


def handle(p, x, y, z, length, color, axis='y', face='+z', r=0.04, stand=0.12, cell='chrome'):
    """Bar handle on two standoffs, centred at (x, y, z) on a surface facing `face`."""
    n = {'+z': Vector((0, 0, 1)), '-z': Vector((0, 0, -1)), '+x': Vector((1, 0, 0)), '-x': Vector((-1, 0, 0))}[face]
    ax = {'x': Vector((1, 0, 0)), 'y': Vector((0, 1, 0)), 'z': Vector((0, 0, 1))}[axis]
    c = Vector((x, y, z))
    e0, e1 = c - ax * length / 2, c + ax * length / 2
    bar(p, tuple(e0 + n * stand), tuple(e1 + n * stand), r, color, cell=cell)
    for e in (e0 + ax * r * 1.5, e1 - ax * r * 1.5):
        bar(p, tuple(e), tuple(e + n * stand), r * 0.8, color, seg=6, cell=cell, caps=False)


def foot(p, x, y, z, color='#3a3f47', r=0.12, h=0.18):
    """Adjustable levelling foot (stem + rubber pad), top at y + h."""
    p.cyl(x, y, z, r * 1.3, h * 0.28, '#24262b', seg=8, cell='rubber')
    p.cyl(x, y + h * 0.28, z, r * 0.45, h * 0.72, color, seg=6, cell='metal')


def rbox(p, x, y, z, w, h, d, color, bev=0.06, seg=2, cell='satin', **kw):
    """Bevelled box (bevel clamped to the smallest dimension)."""
    b = min(bev, w * 0.45, h * 0.45, d * 0.45)
    return p.box(x, y, z, w, h, d, color, bevel=b, seg=seg, cell=cell, **kw)


# ---------------------------------------------------------------------- small props (origin at base centre)
# Budgets: these are instanced dozens of times per frame, so silhouettes come from few lathe rings and the
# detail from atlas labels (bottle/can/jar labels wrap around as one band).
def squeeze_bottle(p, x, y, z, body, cap, region=None, s=1.0, seg=8):
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    p.lathe(S([(0, 0), (0.29, 0), (0.31, 0.1), (0.31, 0.84), (0.2, 1.06), (0.15, 1.14)]), x, y, z, body, seg=seg,
            cell='gloss')
    if region:
        band(p, x, y + 0.24 * s, z, 0.318 * s, 0.46 * s, region, seg=seg)
    p.lathe(S([(0.17, 1.12), (0.17, 1.27), (0.05, 1.5), (0, 1.6)]), x, y, z, cap, seg=6, cell='satin')


def glass_bottle(p, x, y, z, glass, cap, region=None, s=1.0, seg=8, shape='wine'):
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    if shape == 'wine':
        prof = [(0, 0), (0.24, 0), (0.25, 1.05), (0.12, 1.42), (0.085, 1.9), (0, 1.95)]
        lab, cap_y, nr = (0.3, 0.5), 1.62, 0.085
    elif shape == 'squat':  # sauce / oil
        prof = [(0, 0), (0.26, 0), (0.27, 0.62), (0.1, 0.86), (0.07, 1.06), (0, 1.06)]
        lab, cap_y, nr = (0.14, 0.4), 0.9, 0.07
    else:  # 'tall' (syrup, soda)
        prof = [(0, 0), (0.18, 0), (0.19, 0.9), (0.08, 1.14), (0.06, 1.38), (0, 1.38)]
        lab, cap_y, nr = (0.25, 0.4), 1.2, 0.06
    p.lathe(S(prof), x, y, z, glass, seg=seg, cell='glass')
    if region:
        band(p, x, y + lab[0] * s, z, prof[2][0] * s + 0.006, lab[1] * s, region, seg=seg)
    p.cyl(x, y + cap_y * s, z, nr * s + 0.012, (prof[-1][1] - cap_y) * s + 0.01, cap, seg=6,
          cell='brass' if shape == 'wine' else 'satin', caps=False)


def jar(p, x, y, z, body, lid, region=None, r=0.3, h=0.62, seg=10, fill=None):
    p.lathe([(0, 0), (r, 0), (r, h * 0.86), (r * 0.82, h * 0.93), (0, h * 0.93)], x, y, z, fill or body, seg=seg,
            cell='glass')
    if region:
        band(p, x, y + h * 0.28, z, r + 0.005, h * 0.38, region, seg=seg)
    p.cyl(x, y + h * 0.9, z, r * 0.86, h * 0.12, lid, seg=seg, cell='metal')


def can(p, x, y, z, region, r=0.26, h=0.5, rim='#c9d3de', seg=8):
    p.lathe([(0, 0), (r * 0.94, 0), (r, 0.04), (r, h - 0.04), (r * 0.94, h), (0, h)], x, y, z, rim, seg=seg,
            cell='metal')
    band(p, x, y + 0.05, z, r + 0.004, h - 0.1, region, seg=seg)


def plate_stack(p, x, y, z, n=5, r=0.42, color='#ffffff', rim=None, seg=12):
    """One lathe: the stack's rim ridges, a dished top plate."""
    prof = [(0, 0), (r * 0.6, 0)]
    for i in range(n):
        yy = i * 0.055
        prof += [(r, yy + 0.035), (r * 0.96, yy + 0.055)]
    top = (n - 1) * 0.055
    prof += [(r * 0.62, top + 0.025), (0, top + 0.025)]
    p.lathe(prof, x, y, z, color, seg=seg, cell='ceramic')
    if rim:
        p.torus(x, y + top + 0.05, z, r * 0.92, 0.012, rim, seg=seg, seg2=3, cell='ceramic', ao=False)


def bowl(p, x, y, z, r=0.36, h=0.26, color='#ffffff', inner=None, seg=10, cell='ceramic', n=1):
    """A bowl (or a stack of n nested bowls, one lathe)."""
    hh = h + (n - 1) * 0.08
    prof = [(0, 0), (r * 0.52, 0), (r * 0.9, h * 0.6)]
    for i in range(1, n):
        prof += [(r * 0.96, h * 0.6 + i * 0.08 - 0.03)]
    prof += [(r, hh), (r * 0.9, hh), (r * 0.45, hh - h * 0.75), (0, hh - h * 0.78)]
    cols = [color] * (len(prof) - 3) + [inner or color] * 2
    p.lathe(prof, x, y, z, cols, seg=seg, cell=cell)


def tumbler(p, x, y, z, r=0.16, h=0.34, color='#dff3ff', fill=None, seg=8):
    p.lathe([(0, 0.0), (r * 0.85, 0), (r, h), (r * 0.88, h), (0, 0.06)], x, y, z, color, seg=seg, cell='glass')
    if fill:
        p.cyl(x, y + 0.06, z, r * 0.8, h * 0.6, fill, seg=seg, r2=r * 0.9, cell='gloss')


def glass_stack(p, x, y, z, n=3, r=0.16, h=0.3, color='#dff3ff'):
    hh = h + (n - 1) * 0.08
    p.lathe([(0, 0), (r * 0.85, 0)] + [(r * 0.98, h * 0.5 + i * 0.08) for i in range(n - 1)] +
            [(r, hh), (r * 0.88, hh), (0, hh - h + 0.06)], x, y, z, color, seg=8, cell='glass')


def mug(p, x, y, z, color, r=0.17, h=0.32, inner='#5a2c14', R=0.0):
    p.lathe([(0, 0), (r, 0), (r * 1.04, h), (r * 0.92, h), (0, h * 0.75)], x, y, z, [color, color, color, inner],
            seg=8, cell='ceramic')
    p.torus(0, 0, 0, h * 0.27, 0.035, color, seg=6, seg2=3, pos=(x + r * 1.15 * math.cos(R), y + h * 0.5,
            z - r * 1.15 * math.sin(R)), R=rot(math.degrees(R), 0, 90) @ rot(0, 90), cell='ceramic')


def cutlery_cup(p, x, y, z, cup='#c9d3de', handles=('#2b2f36', '#2b2f36', '#2b2f36')):
    p.lathe([(0, 0), (0.17, 0), (0.19, 0.42), (0.17, 0.42), (0.15, 0.04), (0, 0.04)], x, y, z, cup, seg=10,
            cell='brushed')
    for i, (dx, dz, tilt) in enumerate(((-0.06, 0.03, 12), (0.05, -0.04, -10), (0.0, 0.06, 4))):
        h = handles[i % len(handles)]
        p.box(0, 0, 0, 0.05, 0.36, 0.025, h, cell='satin', pos=(x + dx, y + 0.2, z + dz), R=rot(i * 50, 0, tilt))
        p.box(0, 0, 0, 0.06, 0.2, 0.012, '#e6ebf0', cell='chrome', pos=(x + dx + math.sin(math.radians(tilt)) * -0.36,
              y + 0.55, z + dz), R=rot(i * 50, 0, tilt))


def napkin_holder(p, x, y, z, frame='#e6ebf0', yaw=0.0):
    R = rot(yaw)
    p.box(0, 0, 0, 0.62, 0.05, 0.34, frame, cell='chrome', pos=(x, y, z), R=R)
    for s in (-1, 1):
        p.box(0, 0, 0, 0.6, 0.42, 0.03, frame, cell='chrome', pos=tuple(Vector((x, y + 0.05, z)) + R @ Vector((0, 0, s * 0.13))), R=R)
    p.box(0, 0, 0, 0.5, 0.4, 0.22, '#ffffff', cell='matte', pos=(x, y + 0.05, z), R=R)


def salt_pepper(p, x, y, z, cap='#d8dde4', a='#ffffff', b='#3a2a22'):
    for dx, c in ((-0.12, a), (0.12, b)):
        p.lathe([(0, 0), (0.09, 0), (0.1, 0.24), (0.08, 0.27), (0.05, 0.33), (0, 0.34)], x + dx, y, z,
                [c, c, cap, cap, cap], seg=6, cell='glass')


def pan(p, x, y, z, r=0.5, color='#2c2f35', handle_c='#2b2f36', yaw=0.0, food=None):
    R = rot(yaw)
    p.lathe([(0, 0), (r * 0.85, 0), (r, 0.13), (r * 0.94, 0.14), (0, 0.04)], x, y, z, color, seg=12, cell='metal')
    hp = Vector((x, y + 0.1, z)) + R @ Vector((r + 0.02, 0, 0))
    he = Vector((x, y + 0.16, z)) + R @ Vector((r + 0.7, 0, 0))
    bar(p, tuple(hp), tuple(he), 0.045, handle_c, seg=5, cell='satin')
    if food:
        p.lathe([(0, 0.04), (r * 0.58, 0.04), (r * 0.5, 0.14), (0, 0.14)], x, y, z, food, seg=8, cell='matte')


def pot(p, x, y, z, r=0.5, h=0.6, body='#d7dee6', lid='#c4ccd6', knob='#2a2d33', seg=12):
    p.lathe([(0, 0), (r * 0.94, 0), (r, 0.05), (r, h), (r * 1.05, h + 0.03), (0, h + 0.02)], x, y, z, body, seg=seg,
            cell='brushed')
    p.lathe([(r * 1.0, h + 0.03), (r * 0.9, h + 0.12), (r * 0.3, h + 0.18), (0, h + 0.19)], x, y, z, lid, seg=seg,
            cell='chrome')
    p.lathe([(0.07, 0), (0.08, 0.06), (0, 0.11)], x, y + h + 0.18, z, knob, seg=6, cell='satin')
    for s in (-1, 1):
        p.torus(0, 0, 0, 0.1, 0.03, knob, seg=6, seg2=3, pos=(x + s * (r + 0.07), y + h * 0.82, z), R=rot(0, 90),
                cell='satin')


def herb_pot(p, x, y, z, pot_c='#c8643a', green=('#2f8f46', '#4fb85a', '#3fa34d'), r=0.24, seed=0):
    p.lathe([(0, 0), (r * 0.75, 0), (r, r * 1.1), (r * 1.1, r * 1.12), (r * 1.1, r * 1.3), (0, r * 1.25)], x, y, z,
            pot_c, seg=8, cell='matte')
    rng = np.random.default_rng(seed)
    for k in range(4):
        a = TAU * k / 4 + rng.random()
        rr = r * (0.2 + 0.45 * rng.random()) if k else 0
        p.sphere(x + rr * math.cos(a), y + r * 1.5 + rng.random() * r * 0.5 + (0.12 if k == 0 else 0), z - rr * math.sin(a),
                 r * 0.5, green[k % len(green)], seg=6, rings=3, sy=0.85, cell='satin')


def condiment_caddy(p, x, y, z, body='#2b2f36', yaw=0.0, regions=None, cols=('#e8302a', '#ffc21c', '#ffffff')):
    R = rot(yaw)
    p.box(0, 0, 0, 0.9, 0.08, 0.42, body, bevel=0.02, cell='satin', pos=(x, y, z), R=R)
    p.box(0, 0, 0, 0.06, 0.62, 0.06, body, cell='satin', pos=(x, y + 0.08, z), R=R)
    p.box(0, 0, 0, 0.3, 0.06, 0.08, body, cell='satin', pos=(x, y + 0.66, z), R=R)
    for i, c in enumerate(cols):
        o = Vector((x, y + 0.08, z)) + R @ Vector(((i - 1) * 0.28, 0, 0.06))
        squeeze_bottle(p, o.x, o.y, o.z, c, '#ffffff' if c != '#ffffff' else '#e8302a',
                       region=regions[i] if regions else None, s=0.42, seg=8)


def wall_clock(p, x, y, z, region, r=0.7, rim='#e8302a', face='-x', depth=0.12, seg=16):
    R = {'-x': rot(-90), '+x': rot(90), '+z': rot(), '-z': rot(180)}[face]
    # rim ring with a recessed face (the dial sits in the recess, in front of the closed back)
    p.lathe([(0, 0), (r, 0), (r * 1.02, depth * 0.65), (r * 0.92, depth), (r * 0.86, depth * 0.5), (0, depth * 0.5)],
            0, 0, 0, rim, seg=seg, cell='gloss', pos=(x, y, z), R=R @ rot(0, 90), caps=False)
    n = R @ Vector((0, 0, 1))
    c = Vector((x, y, z)) + n * (depth * 0.5 + 0.006)
    disc(p, c.x, c.y, c.z, r * 0.88, region, seg=seg, R=R)


def frame_picture(p, x, y, z, w, h, region, frame='#2b2522', face='-x', depth=0.1, border=0.12, cell='satin', mat=0):
    """Framed picture on a wall, centre (x, y, z), picture facing `face` (bevelled frame slab + inset print)."""
    R = {'-x': rot(-90), '+x': rot(90), '+z': rot(), '-z': rot(180)}[face]
    n = R @ Vector((0, 0, 1))
    ex = R @ Vector((1, 0, 0))
    c = Vector((x, y, z))
    o = c + Vector((0, -h / 2 - border, 0))
    p.box(0, 0, 0, w + 2 * border, h + 2 * border, depth, frame, bevel=min(0.04, border * 0.4), seg=1, cell=cell,
          pos=tuple(o + n * depth / 2), R=R)
    q = c + n * (depth + 0.004)
    corners = [q + ex * (-w / 2) + Vector((0, -h / 2, 0)), q + ex * (w / 2) + Vector((0, -h / 2, 0)),
               q + ex * (w / 2) + Vector((0, h / 2, 0)), q + ex * (-w / 2) + Vector((0, h / 2, 0))]
    uvq(p, [tuple(v) for v in corners], region, mat=mat)


__all__ = ['DecorTex', 'Part', 'lin', 'mix', 'rot', 'G', 'TAU', 'INTER', 'SERIF', '_canvas', '_text', '_glow_text']
