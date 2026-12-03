"""Food models: one entry per runtime variant (names match `Variant` in src/config/ingredients.ts).

Each builder returns (low, highs):
  low   - the runtime mesh (moderate tris, gets UVs + baked maps)
  highs - dense meshes with procedural bake materials (color / roughness / bump)
Contract: low sits on z=0 (Blender up) and its highest vertex equals `height`.

To add an ingredient: write a builder + shader below and append a Food(...) to FOODS.
"""
import math
import random

from mathutils import Matrix, Vector

from . import mesh as M
from .nodes import Shader, register

TAU = math.pi * 2

# Heights come from the game config (src/config/ingredients.ts + content.ts), see bt/config.py.
from .config import HEIGHTS  # noqa: E402

H = {
    'bunBottom': HEIGHTS['bunBottom'], 'bunTop': HEIGHTS['bunTop'], 'patty': HEIGHTS['pattyCooked'],
    'cheese': HEIGHTS['cheese'], 'lettuce': HEIGHTS['lettuce'], 'tomato': HEIGHTS['tomato'],
    'bacon': HEIGHTS['bacon'], 'pickle': HEIGHTS['pickle'], 'melt': HEIGHTS['melt'], 'sauce': HEIGHTS['sauce'],
}

HIGH_SEG = 256
HIGH_DS = 0.005


# Footprint radius ranges (checked by the build). BURGER_RADIUS = 0.78 in src/config/ingredients.ts:
# buns must match each other so any bun skin closes any stack; fillings may overhang a little.
R_BUN = (0.79, 0.87)
R_PATTY = (0.85, 1.06)
R_LAYER = (0.6, 1.16)


class Food:
    def __init__(self, name, height, build, tris, ao=0.55, extrusion=0.03, max_dist=0.1, contract=True,
                 radius=R_LAYER, min_bottom=-0.0065):
        self.name = name
        self.radius = radius          # allowed footprint radius range
        self.min_bottom = min_bottom  # lowest allowed vertex (drapes/drips may hang below the layer)
        self.height = height
        self.build = build
        self.tris = tris          # runtime triangle budget (decimation target)
        self.ao = ao              # strength of baked AO multiplied into base color
        self.extrusion = extrusion
        self.max_dist = max_dist
        self.contract = contract  # enforce top == height


# =================================================================== helpers
def lathe_pair(name, prof, seg_low, shape, detail=None, mat=None, adapt=10.0, ds_high=HIGH_DS,
               seg_high=HIGH_SEG):
    """Low + high lathes from one smoothed profile; `shape` deforms both, `detail` only the high."""
    dense = M.resample(prof, ds_high)
    hi = M.lathe(name + '_hi', dense, seg_high, mat=mat)
    lo = M.lathe(name, M.adaptive(M.resample(prof, 0.004), adapt, 0.22), seg_low)
    for o in (hi, lo):
        M.deform(o, shape)
    if detail:
        M.deform(hi, detail)
    return lo, hi


def fit(lo, highs, h):
    k = M.fit_top(lo, h)
    for o in highs:
        M.transform(o, Matrix.Diagonal((1, 1, k, 1)))


def polar(sh, co=None):
    """(r, angle) sockets from object xy."""
    x, y, _ = sh.xyz(co or sh.co())
    r = sh.vmath('LENGTH', sh.vec(x, y, 0.0))
    a = sh.m('ARCTAN2', y, x)
    return r, a


def top_mask(sh, lo=0.45, hi=0.8):
    _, _, nz = sh.xyz(sh.normal())
    return sh.smooth(lo, hi, nz)


# =================================================================== buns
BUN_BOTTOM_PROF = [(0, -0.006), (0.6, -0.006), (0.72, 0.008), (0.795, 0.07), (0.818, 0.16), (0.805, 0.262),
                   (0.775, 0.318), (0.735, 0.34), (0.66, 0.34), (0, 0.34)]

# Palettes: classic values are the approved v0.1/v0.2 sesame bun; skins only swap colours/gloss.
BUN_BOTTOM_PAL = {
    'classic': dict(crust=[(0.0, '#f7d391'), (0.1, '#efae5c'), (0.42, '#d9822f'), (0.78, '#e1913c'), (1.0, '#f0b464')],
                    blot='#b9661f', fleck='#f7cf8a', crumb=('#fadb9a', '#e2b26a', '#dcb06c'), ring='#f1b45c',
                    rough=(0.45, 0.62), crumb_rough=0.86),
}


def bun_bottom(name, h=None, pal='classic', prof_pts=None):
    h = h or H['bunBottom']
    P = BUN_BOTTOM_PAL[pal]
    pts = prof_pts or BUN_BOTTOM_PROF
    zk = h / 0.34
    prof = M.chaikin([(r, z * zk) for r, z in pts], 3)

    def shape(co, n):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + 0.012 * M.n1((math.cos(a) * 1.3, math.sin(a) * 1.3, co.z * 3), 1, 1) \
                + 0.006 * M.n1((math.cos(a) * 3, math.sin(a) * 3, co.z * 6), 1, 2)
            co.x *= k
            co.y *= k
        if co.z > h - 0.04 and r < 0.72:
            co.z -= 0.006 * (0.5 + 0.5 * M.fbm(co, 4.0, 2, 3)) * M.smoothstep(0.0, 0.2, 0.72 - r)
        return co

    def detail(co, n):
        top = co.z > h - 0.01 and n.z > 0.8
        amp = 0.0015 if top else 0.004
        return co + n * amp * M.fbm(co, 14.0, 3, 4)

    sh = Shader(f'm_{name}')
    S = sh
    _, _, z = S.xyz(S.co())
    r, _ = polar(S)
    zf = S.m('DIVIDE', z, h)
    crust = S.ramp(zf, P['crust'])
    blot = S.noise(scale=3.5, detail=3)
    crust = S.mixc(crust, P['blot'], S.mul(S.smooth(0.52, 0.72, blot), 0.45))
    fleck = S.noise(scale=40, detail=1)
    crust = S.mixc(crust, P['fleck'], S.mul(S.smooth(0.62, 0.72, fleck), 0.35))
    pores = S.voronoi(scale=70, rand=1.0)
    pores2 = S.voronoi(scale=28, rand=1.0)
    c0, c1, c2 = P['crumb']
    crumb = S.mixc(c0, c1, S.mul(S.smooth(0.22, 0.0, pores), 0.75))
    crumb = S.mixc(crumb, c2, S.mul(S.smooth(0.2, 0.0, pores2), 0.5))
    crumb = S.mixc(crumb, P['ring'], S.smooth(0.56, 0.74, r))  # toasted ring at the cut edge
    tm = S.mul(top_mask(S, 0.6, 0.85), S.smooth(h - 0.04, h - 0.005, z))
    col = S.mixc(crust, crumb, tm)
    rough = S.mixf(S.remap(blot, 0, 1, P['rough'][0], P['rough'][1]), P['crumb_rough'], tm)
    hc = S.add(S.mul(S.noise(scale=45, detail=2), 0.35), S.mul(S.noise(scale=12, detail=2), 0.65))
    hcrumb = S.add(S.mul(S.smooth(0.0, 0.25, pores), 0.8), S.mul(S.smooth(0.0, 0.2, pores2), 0.6))
    height = S.mixf(hc, hcrumb, tm)
    mat = register(sh) and sh.finish(col, rough, height, 0.006)

    lo, hi = lathe_pair(name, prof, 40, shape, detail, mat)
    fit(lo, [hi], h)
    return lo, [hi]


def _profile_eval(prof, t):
    """Point + outward normal on a dense profile at arc fraction t."""
    seg = [math.dist(a, b) for a, b in zip(prof, prof[1:])]
    total = sum(seg)
    d = t * total
    for i, s in enumerate(seg):
        if d <= s or i == len(seg) - 1:
            f = 0 if s == 0 else min(1, d / s)
            a, b = prof[i], prof[i + 1]
            p = (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f)
            dr, dz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dr, dz) or 1
            return p, (dz / L, -dr / L)
        d -= s


BUN_TOP_PROF = [(0, 0.0), (0.7, 0.0), (0.785, 0.012), (0.835, 0.05), (0.852, 0.11), (0.842, 0.19), (0.8, 0.3),
                (0.71, 0.41), (0.565, 0.51), (0.37, 0.585), (0.16, 0.616), (0, 0.62)]

BUN_TOP_PAL = {
    'classic': dict(base=[(0.0, '#f8dca2'), (0.06, '#f6cd86'), (0.16, '#f0a24a'), (0.42, '#df7f2c'),
                          (0.78, '#c9621f'), (1.0, '#c05a1c')],
                    blot_dark=('#ad4f17', 0.4), blot_light=('#f7b65e', 0.25),
                    crumb=('#fde5ad', '#e8c27f'), rough=(0.24, 0.42), base_rough=0.5,
                    seeds=34, seed_col=('#e9cf98', '#fff6dc'), seed_rough=0.38, glaze=None, split=None),
}


def bun_top(name, h=None, pal='classic', prof_pts=None):
    h = h or H['bunTop']
    P = BUN_TOP_PAL[pal]
    pts = prof_pts or BUN_TOP_PROF
    zk = h / pts[-1][1]
    prof = M.chaikin([(r, z * zk) for r, z in pts], 3)

    def shape_xyz(co):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + 0.01 * M.n1((math.cos(a) * 1.5, math.sin(a) * 1.5, co.z * 2), 1, 5)
            co.x *= k
            co.y *= k
        if co.z > 0.08:
            co.z += 0.012 * M.fbm(co, 2.2, 2, 6) * M.smoothstep(0.08, 0.3, co.z)
        return co

    def shape(co, n):
        return shape_xyz(co)

    def detail(co, n):
        if n.z < -0.5:
            return co
        return co + n * 0.0025 * M.fbm(co, 16.0, 3, 7)

    # --- dome material
    sh = Shader(f'm_{name}')
    S = sh
    _, _, z = S.xyz(S.co())
    zf = S.m('DIVIDE', z, h)
    base = S.ramp(zf, P['base'])
    blot = S.noise(scale=2.6, detail=3)
    base = S.mixc(base, P['blot_dark'][0], S.mul(S.smooth(0.5, 0.75, blot), P['blot_dark'][1]))
    base = S.mixc(base, P['blot_light'][0], S.mul(S.smooth(0.45, 0.25, blot), P['blot_light'][1]))
    rough = S.remap(S.noise(scale=6, detail=2), 0.3, 0.7, P['rough'][0], P['rough'][1])
    if P['glaze']:
        # egg-wash: soft streaks of extra gloss and a warm sheen following the dome
        gl_col, gl_rough = P['glaze']
        streak = S.noise(S.mapping(S.co(), scale=(2.5, 2.5, 9.0)), scale=4, detail=2)
        g = S.smooth(0.45, 0.7, streak)
        base = S.mixc(base, gl_col, S.mul(g, 0.12))
        rough = S.mixf(rough, gl_rough, g)
    if P['split']:
        # pale oven-spring tear around the lower side (brioche)
        sp_col, z0, z1 = P['split']
        band = S.mul(S.smooth(z0 - 0.03, z0, z), S.smooth(z1 + 0.03, z1, z))
        tear = S.mul(band, S.smooth(0.42, 0.6, S.noise(S.mapping(S.co(), scale=(1, 1, 0.3)), scale=3.5, detail=3)))
        crack = S.voronoi(S.mapping(S.co(), scale=(1, 1, 3)), scale=22, feature='DISTANCE_TO_EDGE')
        base = S.mixc(base, sp_col, S.mul(tear, 0.85))
        base = S.mixc(base, '#c07a35', S.mul(tear, S.smooth(0.06, 0.0, crack)))
        rough = S.mixf(rough, 0.7, tear)
    under = S.smooth(-0.4, -0.7, S.xyz(S.normal())[2])
    crumb = S.mixc(P['crumb'][0], P['crumb'][1], S.mul(S.smooth(0.2, 0.0, S.voronoi(scale=60)), 0.7))
    col = S.mixc(base, crumb, under)
    rough = S.mixf(rough, 0.85, under)
    rough = S.mixf(rough, P['base_rough'], S.smooth(0.2, 0.05, zf))
    height = S.add(S.mul(S.noise(scale=55, detail=2), 0.3), S.mul(S.noise(scale=14, detail=2), 0.7))
    mat = register(sh) and sh.finish(col, rough, height, 0.004)

    lo, hi = lathe_pair(name, prof, 40, shape, detail, mat)
    lows, highs = [lo], [hi]
    if P['seeds']:
        # --- seed material
        ss = Shader(f'm_seed_{pal}' if pal != 'classic' else 'm_seed')
        S2 = ss
        seed_col = S2.mixc(P['seed_col'][0], P['seed_col'][1], S2.smooth(0.2, 0.9, S2.noise(scale=80, detail=1)))
        seed_mat = register(ss) and ss.finish(seed_col, P['seed_rough'], S2.noise(scale=90), 0.001)

        # --- sesame seeds: blue-noise placement on the dome
        dense = M.resample(prof, 0.004)
        rnd = random.Random(11)
        pts_ = []
        tries = 0
        while len(pts_) < P['seeds'] and tries < 5000:
            tries += 1
            t = rnd.uniform(0.47, 0.985)
            (pr, pz), (nr, nz) = _profile_eval(dense, t)
            if pz < 0.2 or pr < 0.02:
                continue
            a = rnd.uniform(0, TAU)
            p = Vector((pr * math.cos(a), pr * math.sin(a), pz))
            if any((p - q).length < 0.125 for q, _ in pts_):
                continue
            nrm = Vector((nr * math.cos(a), nr * math.sin(a), nz)).normalized()
            pts_.append((p, nrm))
        for i, (p, nrm) in enumerate(pts_):
            p = shape_xyz(p.copy())
            spin = rnd.uniform(0, TAU)
            # low: 8-tri lens, half embedded
            ring = []
            for k in range(8):
                a = TAU * k / 8
                ex = 0.037 * (1.15 if math.cos(a) > 0 else 1.0)
                ring.append((ex * math.cos(a), 0.019 * math.sin(a), -0.004))
            sl = M.obj_from(f'{name}_s{i}', ring + [(0, 0, 0.012)], [(k, (k + 1) % 8, 8) for k in range(8)])
            M.orient(sl, p, nrm, spin)
            lows.append(sl)
            shs = M.ellipsoid(f'{name}_sh{i}', 0.037, 0.019, 0.012, 24, 12, mat=seed_mat)
            M.deform(shs, lambda co, n: Vector((co.x * (1.12 if co.x > 0 else 1.0), co.y, co.z)))
            M.orient(shs, p - nrm * 0.0005, nrm, spin)
            highs.append(shs)
    lo = M.join(lows, name)
    hi = M.join(highs, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== patties
PATTY_PROF = [(0, -0.006), (0.74, -0.006), (0.83, 0.018), (0.874, 0.075), (0.882, 0.15), (0.862, 0.208),
              (0.805, 0.244), (0.68, 0.25), (0, 0.25)]


def patty_radius_k(a, z, seed):
    return (0.022 * math.sin(5 * a + seed) + 0.014 * math.sin(11 * a + 2 * seed)
            + 0.018 * M.n1((math.cos(a) * 1.8, math.sin(a) * 1.8, z * 3), 1, seed))


def patty_shape(seed, lumpy=1.0):
    def shape(co, n):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + patty_radius_k(a, co.z, seed) * lumpy
            co.x *= k
            co.y *= k
        if co.z > 0.16:
            co.z += 0.012 * lumpy * M.fbm(co, 3.5, 2, seed + 1) * M.smoothstep(0.16, 0.24, co.z)
        return co
    return shape


def grill_mask(x, y):
    ang = 0.5
    u = x * math.cos(ang) + y * math.sin(ang)
    sp = 0.32
    d = abs(((u / sp + 0.5) % 1.0) - 0.5) * sp
    return M.smoothstep(0.045, 0.02, d) if abs(u) < 0.66 else 0.0


def grill_nodes(S, co, width=0.05):
    x, y, _ = S.xyz(co)
    w = S.noise(scale=6, detail=2)
    u = S.add(S.add(S.mul(x, math.cos(0.5)), S.mul(y, math.sin(0.5))), S.mul(S.sub(w, 0.5), 0.05))
    d = S.mul(S.absf(S.sub(S.m('FRACT', S.add(S.m('DIVIDE', u, 0.32), 0.5)), 0.5)), 0.32)
    m = S.smooth(width, width * 0.44, d)
    m = S.mul(m, S.smooth(0.7, 0.6, S.absf(u)))
    return S.mul(m, top_mask(S, 0.5, 0.8))


def burnt_cracks(S, co, scale=1.0):
    """Charred fissures: meandering iso-lines of a warped noise, broken up into fragments
    (reads as cracked crust, not as a cell network). Returns (crack, ash rim) masks."""
    warped = S.vmath('ADD', co, S.vmath('SCALE', S.noise_col(scale=2.2 * scale, detail=2), s=0.35))
    n1 = S.noise(warped, scale=2.6 * scale, detail=3, rough=0.55)
    n2 = S.noise(warped, scale=5.5 * scale, detail=2, rough=0.5)
    d1 = S.absf(S.sub(n1, 0.5))
    d2 = S.absf(S.sub(n2, 0.5))
    keep1 = S.smooth(0.5, 0.62, S.noise(scale=1.8 * scale, detail=2))
    keep2 = S.smooth(0.6, 0.7, S.noise(scale=3.1 * scale, detail=2))
    c1 = S.mul(S.smooth(0.03, 0.01, d1), keep1)
    c2 = S.mul(S.smooth(0.012, 0.004, d2), S.mul(keep2, 0.5))
    crack = S.clamp01(S.mx(c1, c2))
    rim = S.sub(S.mul(S.smooth(0.06, 0.02, d1), keep1), c1)
    return crack, rim


def patty_mat(state):
    S = Shader(f'm_patty_{state}')
    co = S.co()
    grain = S.voronoi(scale=26, rand=1.0)
    cellc = S.voronoi(scale=26, rand=1.0, out='Color')
    cell_r, _, _ = S.xyz(cellc)
    var = S.noise(scale=4, detail=3)
    tm = top_mask(S, 0.35, 0.8)
    lump = S.noise(scale=9, detail=3, distortion=0.4)   # ground-meat lumps (soft, stylized)
    if state == 'raw':
        base = S.ramp(var, [(0.3, '#cf3f4e'), (0.5, '#e0505e'), (0.72, '#ec6672')])
        base = S.mixc(base, '#f37f88', S.mul(S.smooth(0.5, 0.7, lump), 0.45))
        base = S.mixc(base, '#a52a3d', S.mul(S.smooth(0.45, 0.28, lump), 0.45))
        base = S.mixc(base, '#f58e95', S.mul(S.smooth(0.3, 0.05, grain), 0.15))
        speck = S.mul(S.smooth(0.9, 0.94, cell_r), S.smooth(0.34, 0.16, grain))
        base = S.mixc(base, '#fbd9d5', S.mul(speck, 0.85))
        base = S.mixc(base, '#b02f42', S.mul(S.inv(tm), 0.25))
        rough = S.remap(lump, 0.3, 0.7, 0.5, 0.3)
        height = S.add(S.mul(lump, 0.9), S.mul(S.smooth(0.5, 0.0, grain), 0.25))
        return register(S) and S.finish(base, rough, height, 0.007)
    if state == 'cooked':
        base = S.ramp(var, [(0.3, '#6e3314'), (0.5, '#8c4a20'), (0.72, '#a35d2b')])
        base = S.mixc(base, '#bf7a42', S.mul(S.smooth(0.52, 0.72, lump), 0.5))
        base = S.mixc(base, '#3d1909', S.mul(S.smooth(0.45, 0.25, lump), 0.6))
        base = S.mixc(base, '#c9884f', S.mul(S.smooth(0.25, 0.05, grain), 0.12))
        crisp = S.mul(S.inv(tm), S.smooth(0.5, 0.68, S.noise(scale=14, detail=2)))
        base = S.mixc(base, '#43200c', S.mul(crisp, 0.55))
        g = grill_nodes(S, co)
        halo = S.sub(grill_nodes(S, co, 0.09), g)
        base = S.mixc(base, '#b2652c', S.mul(S.clamp01(halo), 0.25))
        base = S.mixc(base, '#220c03', S.mul(g, 0.92))
        juice = S.smooth(0.55, 0.7, S.noise(scale=5, detail=2))
        rough = S.sub(S.remap(lump, 0.3, 0.7, 0.55, 0.3), S.mul(juice, 0.14))
        rough = S.mixf(rough, 0.6, g)
        height = S.add(S.mul(lump, 0.9), S.mul(S.smooth(0.5, 0.0, grain), 0.2))
        height = S.sub(height, S.mul(g, 0.8))
        return register(S) and S.finish(base, rough, height, 0.007)
    if state == 'burnt':
        base = S.ramp(var, [(0.3, '#1a100c'), (0.5, '#2a1b15'), (0.72, '#3b2a22')])
        ash = S.smooth(0.56, 0.7, S.noise(scale=4, detail=3))
        base = S.mixc(base, '#5e4e47', S.mul(ash, 0.55))
        base = S.mixc(base, '#0d0806', S.mul(S.smooth(0.45, 0.25, lump), 0.5))
        crack, rim = burnt_cracks(S, co)
        base = S.mixc(base, '#6f5d53', S.mul(S.clamp01(rim), 0.5))
        base = S.mixc(base, '#050302', crack)
        ember = S.mul(crack, S.smooth(0.58, 0.7, S.noise(scale=3)))
        base = S.mixc(base, '#7a2408', S.mul(ember, 0.55))
        g = grill_nodes(S, co)
        base = S.mixc(base, '#030202', S.mul(g, 0.9))
        rough = S.mixf(0.8, 0.95, ash)
        height = S.sub(S.add(S.mul(lump, 0.7), S.mul(S.noise(scale=15), 0.3)), S.add(S.mul(crack, 0.6), S.mul(g, 0.6)))
        return register(S) and S.finish(base, rough, height, 0.007)
    # spoiled
    base = S.ramp(var, [(0.3, '#55652e'), (0.5, '#7b8c4a'), (0.72, '#93a35a')])
    rot = S.smooth(0.58, 0.7, S.noise(scale=3, detail=3))
    base = S.mixc(base, '#3a4422', S.mul(rot, 0.7))
    moldc = S.voronoi(scale=7, rand=1.0, out='Color')
    mr, mg, _ = S.xyz(moldc)
    mdist = S.voronoi(scale=7, rand=1.0)
    fuzz = S.noise(scale=60, detail=2)
    mold = S.mul(S.smooth(0.55, 0.7, mr), S.smooth(0.42, 0.18, S.add(mdist, S.mul(fuzz, 0.12))))
    mold_col = S.mixc('#e7f3cb', '#9ed2b3', S.smooth(0.4, 0.7, mg))
    base = S.mixc(base, mold_col, mold)
    rough = S.mixf(0.75, 0.95, mold)
    height = S.add(S.mul(S.noise(scale=12), 0.5), S.mul(mold, S.add(0.6, S.mul(fuzz, 0.8))))
    return register(S) and S.finish(base, rough, height, 0.006)


def patty(state):
    def build(name):
        h = H['patty']
        seed = 2.0
        prof = M.chaikin(PATTY_PROF, 3)
        shape = patty_shape(seed)
        grill = state in ('cooked', 'burnt')

        def detail(co, n):
            co = co + n * 0.007 * M.fbm(co, 7.0, 3, 9)
            if grill and n.z > 0.5:
                co.z -= 0.009 * grill_mask(co.x, co.y)
            return co
        lo, hi = lathe_pair(name, prof, 48, shape, detail, patty_mat(state))
        fit(lo, [hi], h)
        return lo, [hi]
    return build


def spoiled(name):
    h = H['patty']
    prof = M.chaikin([(0, -0.004), (0.6, -0.004), (0.72, 0.03), (0.78, 0.1), (0.76, 0.18), (0.66, 0.24), (0.4, 0.27),
                      (0, 0.28)], 3)
    shape0 = patty_shape(5.0, lumpy=2.4)
    mat = patty_mat('spoiled')

    def shape(co, n):
        co = shape0(co, n)
        co.x *= 1.08
        co.y *= 0.92
        return co

    def detail(co, n):
        return co + n * 0.007 * M.fbm(co, 9.0, 3, 12)
    lo, hi = lathe_pair(name, prof, 32, shape, detail, mat)
    lows, highs = [lo], [hi]
    rnd = random.Random(4)
    for i in range(5):
        a = rnd.uniform(0, TAU)
        rr = rnd.uniform(0.1, 0.5)
        s = rnd.uniform(0.09, 0.15)
        p = (rr * math.cos(a) * 1.08, rr * math.sin(a) * 0.92, 0.2 + 0.07 * (1 - rr))
        for lod, seg, rings in (('lo', 10, 6), ('hi', 40, 20)):
            b = M.ellipsoid(f'{name}_b{lod}{i}', s, s * 0.85, s * 0.55, seg, rings, mat=mat if lod == 'hi' else None)
            M.transform(b, Matrix.Translation(p))
            (lows if lod == 'lo' else highs).append(b)
    lo = M.join(lows, name)
    hi = M.join(highs, name + '_hi')
    M.deform(hi, lambda co, n: co + n * 0.006 * M.fbm(co, 14.0, 2, 3))
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== cheese
def cheese(name):
    h = H['cheese']
    half = 0.81

    def surf(nu):
        def f(u, v):
            x = (u - 0.5) * 2 * half
            y = (v - 0.5) * 2 * half
            c, s = math.cos(math.pi / 4), math.sin(math.pi / 4)
            X, Y = x * c - y * s, x * s + y * c
            d = math.hypot(X, Y)
            droop = 0.62 * max(0.0, d - 0.7) ** 1.55
            z = h - droop + 0.006 * M.fbm((X, Y, 0), 2.5, 2, 3) - 0.006
            return (X, Y, z)
        return M.grid_sheet(name + ('_hi' if nu > 40 else ''), nu, nu, f)

    S = Shader('m_cheese')
    r, _ = polar(S)
    base = S.ramp(r, [(0.0, '#ffcd34'), (0.6, '#ffc226'), (1.15, '#ffa915')])
    streak = S.noise(S.mapping(S.co(), scale=(1, 5, 1), rot=(0, 0, 0.7)), scale=3, detail=2)
    base = S.mixc(base, '#ffd65a', S.mul(S.smooth(0.55, 0.75, streak), 0.35))
    holes_d = S.voronoi(scale=3.2, rand=0.9)
    holes_c = S.xyz(S.voronoi(scale=3.2, rand=0.9, out='Color'))[0]
    hole = S.mul(S.smooth(0.55, 0.7, holes_c), S.smooth(0.12, 0.05, holes_d))
    base = S.mixc(base, '#f09a0a', S.mul(hole, 0.75))
    side = S.inv(top_mask(S, 0.3, 0.7))
    base = S.mixc(base, '#ffd968', S.mul(side, 0.5))
    rough = S.mixf(S.remap(streak, 0, 1, 0.24, 0.36), 0.42, hole)
    height = S.sub(S.mul(streak, 0.25), S.mul(hole, 1.0))
    mat = register(S) and S.finish(base, rough, height, 0.006)

    def solid(o, segs):
        M.solidify(o, h + 0.004, offset=-1.0)
        b = o.modifiers.new('bev', 'BEVEL')
        b.width = 0.012
        b.segments = segs
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(50)
        M.apply_mods(o)
        o.data.shade_smooth()
        return o
    hi = solid(surf(110), 3)
    hi.data.materials.append(mat)
    lo = solid(surf(16), 1)
    M.recalc_normals(lo)
    M.recalc_normals(hi)
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== melt & sauce
def _patty_r(a, zl):
    """Patty outer radius at angle a and patty-local height zl (matches patty_shape(seed=2))."""
    prof = M.chaikin(PATTY_PROF, 3)
    best = 0.0
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        if min(z0, z1) <= zl <= max(z0, z1) and z1 != z0:
            f = (zl - z0) / (z1 - z0)
            best = max(best, r0 + (r1 - r0) * f)
    return best * (1 + patty_radius_k(a, zl, 2.0))


def melt(name):
    h = H['melt']
    ph = H['patty']
    rnd = random.Random(3)
    drips = [(TAU * k / 7 + rnd.uniform(-0.25, 0.25), rnd.uniform(0.06, 0.13)) for k in range(7)]

    def drape_len(a):
        L = 0.045 + 0.03 * (0.5 + 0.5 * math.sin(6 * a + 1.3)) + 0.015 * M.n1((math.cos(a), math.sin(a), 0), 2, 8)
        for da, dl in drips:
            d = abs((a - da + math.pi) % TAU - math.pi)
            L += dl * math.exp(-(d / 0.07) ** 2)
        return L

    def f(s, a):
        flat = 0.72
        if s <= flat:
            r = s * (_patty_r(a, ph - 0.01) - 0.06) / flat if s > 0 else 0
            return (r * math.cos(a), r * math.sin(a), h)
        t = (s - flat) / (1 - flat)
        L = drape_len(a)
        zl = h - (h + L) * (t ** 1.25)
        rp = _patty_r(a, min(ph - 0.005, ph + zl - h)) + 0.012
        r0 = _patty_r(a, ph - 0.01) - 0.06
        r = r0 + (rp - r0) * math.sin(min(1.0, t * 2.2) * math.pi / 2)
        return (r * math.cos(a), r * math.sin(a), zl)

    S = Shader('m_melt')
    _, _, z = S.xyz(S.co())
    base = S.ramp(S.remap(z, -0.2, h, 0, 1), [(0.0, '#ff8c00'), (0.6, '#ffa20c'), (1.0, '#ffb81e')])
    flow = S.noise(S.mapping(S.co(), scale=(3, 3, 0.6)), scale=6, detail=2)
    base = S.mixc(base, '#ffd456', S.mul(S.smooth(0.55, 0.72, flow), 0.45))
    rough = S.remap(flow, 0, 1, 0.14, 0.26)
    mat = register(S) and S.finish(base, rough, S.mul(flow, 0.5), 0.004)

    def build(radii, seg, sfx):
        o = M.polar_sheet(name + sfx, radii, seg, f)
        M.solidify(o, 0.03, offset=-1.0)
        o.data.shade_smooth()
        return o
    hi_r = [0] + [i / 60 for i in range(1, 61)]
    lo_r = [0, 0.4, 0.72, 0.78, 0.84, 0.9, 0.95, 1.0]
    hi = build(hi_r, 220, '_hi')
    hi.data.materials.append(mat)
    lo = build(lo_r, 56, '')
    # drip bulbs at the lowest drape points
    lows, highs = [lo], [hi]
    for i, (da, dl) in enumerate(drips):
        L = drape_len(da)
        zb = h - (h + L) - 0.005
        rp = _patty_r(da, max(0.02, ph + zb)) + 0.025
        p = Vector((rp * math.cos(da), rp * math.sin(da), zb))
        drop = [(0, -0.045), (0.022, -0.04), (0.031, -0.02), (0.028, 0.008), (0.019, 0.04), (0.014, 0.075), (0, 0.09)]
        for lod, seg in (('lo', 8), ('hi', 32)):
            prof = drop if lod == 'lo' else M.resample(M.chaikin(drop, 3), 0.004)
            b = M.lathe(f'{name}_d{lod}{i}', prof, seg, mat=mat if lod == 'hi' else None)
            M.transform(b, Matrix.Translation(p + Vector((0, 0, 0.012))) @ Matrix.Diagonal((1, 1, 1 + dl * 4, 1)))
            (lows if lod == 'lo' else highs).append(b)
    lo = M.join(lows, name)
    hi = M.join(highs, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


def sauce(name):
    h = H['sauce']
    rnd = random.Random(9)
    lobes = [(TAU * k / 6 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.6, 1.0)) for k in range(6)]

    def edge_r(a):
        r = 0.64 + 0.025 * math.sin(7 * a + 0.5) + 0.03 * M.n1((math.cos(a) * 2, math.sin(a) * 2, 0), 1, 4)
        for la, w in lobes:
            d = abs((a - la + math.pi) % TAU - math.pi)
            r += 0.13 * w * math.exp(-(d / 0.28) ** 2)
        return r

    def drop(a):
        L = 0.0
        for la, w in lobes:
            d = abs((a - la + math.pi) % TAU - math.pi)
            L += 0.1 * w * math.exp(-(d / 0.09) ** 2)
        return L

    def f(s, a):
        R = edge_r(a)
        if s < 0.82:
            r = R * s / 0.82
            z = h - 0.004 * (s / 0.82) ** 4
            return (r * math.cos(a), r * math.sin(a), z)
        t = (s - 0.82) / 0.18
        r = R + 0.035 * math.sin(t * math.pi / 2)
        z = h - 0.004 - (0.02 + drop(a)) * t ** 1.6
        return (r * math.cos(a), r * math.sin(a), z)

    S = Shader('m_sauce')
    _, _, z = S.xyz(S.co())
    base = S.ramp(S.remap(z, -0.14, h, 0, 1), [(0.0, '#a80e06'), (0.7, '#c9170c'), (1.0, '#d61f12')])
    rip = S.noise(scale=5, detail=2)
    base = S.mixc(base, '#e8341f', S.mul(S.smooth(0.58, 0.72, rip), 0.4))
    mat = register(S) and S.finish(base, S.remap(rip, 0, 1, 0.08, 0.16), S.mul(rip, 0.6), 0.003)

    def build(radii, seg, sfx):
        o = M.polar_sheet(name + sfx, radii, seg, f)
        M.solidify(o, 0.028, offset=-1.0)
        o.data.shade_smooth()
        return o
    hi = build([0] + [i / 60 for i in range(1, 61)], 220, '_hi')
    hi.data.materials.append(mat)
    lo = build([0, 0.5, 0.76, 0.84, 0.9, 0.95, 1.0], 48, '')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== lettuce
def lettuce(name):
    h = H['lettuce']

    def leaf(R, freq, z0, amp, seed, rot):
        def f(r, a):
            aa = a + rot
            edge = 1 + 0.05 * math.sin(6 * aa + seed) + 0.035 * M.n1((math.cos(aa) * 2, math.sin(aa) * 2, 0), 1, seed)
            rr = r * R * edge
            warp = 1.6 * M.n1((math.cos(aa) * 1.5, math.sin(aa) * 1.5, r), 1, seed + 3)
            ruf = math.sin(freq * aa + warp) + 0.35 * math.sin(2.3 * freq * aa + 2 * warp) * M.smoothstep(0.8, 1.0, r)
            A = amp * M.smoothstep(0.35, 1.0, r) ** 1.3
            z = z0 + A * ruf - 0.045 * M.smoothstep(0.7, 1.0, r) + 0.012 * (1 - r)
            return (rr * math.cos(a), rr * math.sin(a), z)
        return f

    S = Shader('m_lettuce')
    r, a = polar(S)
    base = S.ramp(r, [(0.0, '#dff3a0'), (0.3, '#b3e269'), (0.62, '#7fc843'), (0.88, '#5fb532'), (1.05, '#86d040')])
    warp = S.mul(S.noise(scale=3, detail=2), 2.0)
    v1 = S.smooth(0.12, 0.0, S.absf(S.m('SINE', S.add(S.mul(a, 9), warp))))
    v1 = S.mul(v1, S.smooth(0.15, 0.3, r))
    v2 = S.smooth(0.1, 0.0, S.absf(S.m('SINE', S.add(S.add(S.mul(a, 27), S.mul(r, 9)), S.mul(warp, 2)))))
    v2 = S.mul(v2, S.smooth(0.45, 0.7, r))
    base = S.mixc(base, '#e9f9be', S.add(S.mul(v1, 0.6), S.mul(v2, 0.25)))
    _, _, nz = S.xyz(S.normal())
    base = S.mixc(base, '#4a9a26', S.mul(S.smooth(0.2, -0.4, nz), 0.4))
    wr = S.noise(scale=22, detail=3)
    rough = S.remap(wr, 0, 1, 0.34, 0.5)
    height = S.add(S.add(S.mul(v1, 0.8), S.mul(v2, 0.4)), S.mul(wr, 0.35))
    mat = register(S) and S.finish(base, rough, height, 0.005)

    parts_lo, parts_hi = [], []
    leaves = [(1.03, 13, 0.05, 0.05, 1.0, 0.0), (0.8, 10, 0.068, 0.035, 4.0, 0.7)]
    for i, (R, fq, z0, amp, seed, rot) in enumerate(leaves):
        fn = leaf(R, fq, z0, amp, seed, rot)
        hi = M.polar_sheet(f'{name}_hi{i}', [0] + [k / 70 for k in range(1, 71)], 260, fn)
        lo = M.polar_sheet(f'{name}_l{i}', [0, 0.45, 0.62, 0.74, 0.84, 0.92, 1.0] if i == 0 else [0, 0.5, 0.7, 0.86, 1.0],
                           60 if i == 0 else 40, fn)
        for o in (hi, lo):
            M.solidify(o, 0.014, offset=-1.0)
            o.data.shade_smooth()
        hi.data.materials.append(mat)
        parts_hi.append(hi)
        parts_lo.append(lo)
    lo = M.join(parts_lo, name)
    hi = M.join(parts_hi, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== tomato
def tomato(name):
    h = H['tomato']
    prof = M.chaikin([(0, 0.0), (0.6, 0.0), (0.68, 0.008), (0.706, 0.04), (0.706, 0.074), (0.68, 0.103), (0.62, 0.11),
                      (0, 0.11)], 3)

    def shape(co, n):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + 0.018 * math.sin(5 * a + 0.4) + 0.01 * M.n1((math.cos(a) * 2, math.sin(a) * 2, 0), 1, 2)
            co.x *= k
            co.y *= k
        return co

    def detail(co, n):
        if co.z > h - 0.002 and n.z > 0.9:
            co.z -= 0.006 * locule_py(co.x, co.y)
        return co

    S = Shader('m_tomato')
    r, a = polar(S)
    sector = TAU / 5
    sc = S.m('DIVIDE', S.sub(a, 0.3), sector)
    da = S.mul(S.sub(sc, S.m('ROUND', sc)), sector)
    t = S.mul(da, r)
    ell = S.vmath('LENGTH', S.vec(S.m('DIVIDE', S.sub(r, 0.36), 0.17), S.m('DIVIDE', t, 0.15), 0.0))
    loc = S.smooth(1.0, 0.8, ell)
    sp = 0.055
    dt = S.sub(t, S.mul(S.m('ROUND', S.m('DIVIDE', t, sp)), sp))
    sd = S.vmath('LENGTH', S.vec(S.m('DIVIDE', dt, 1.0), S.m('DIVIDE', S.sub(r, 0.33), 1.9), 0.0))
    seeds = S.mul(S.smooth(0.03, 0.017, sd), S.smooth(0.12, 0.09, S.absf(t)))
    seeds = S.mul(seeds, loc)
    tm = top_mask(S, 0.6, 0.85)
    flesh = S.ramp(r, [(0.0, '#ffb39a'), (0.1, '#ff8f74'), (0.2, '#f45a42'), (0.5, '#ee4632'), (0.6, '#f9644b'),
                       (0.66, '#e3301f')])
    gel = S.mixc('#ff7f57', '#ffa47c', S.noise(scale=12))
    top = S.mixc(flesh, gel, loc)
    top = S.mixc(top, '#fbe7a4', seeds)
    skin = S.mixc('#d1221a', '#e8382a', S.noise(scale=8))
    col = S.mixc(skin, top, tm)
    rough = S.mixf(0.26, S.mixf(0.38, 0.1, loc), tm)
    rough = S.mixf(rough, 0.3, seeds)
    height = S.add(S.mul(S.sub(seeds, S.mul(loc, 0.5)), tm), S.mul(S.noise(scale=30), 0.15))
    mat = register(S) and S.finish(col, rough, height, 0.004)

    lo, hi = lathe_pair(name, prof, 36, shape, detail, mat)
    fit(lo, [hi], h)
    return lo, [hi]


def locule_py(x, y):
    r = math.hypot(x, y)
    a = math.atan2(y, x)
    sector = TAU / 5
    sc = (a - 0.3) / sector
    da = (sc - round(sc)) * sector
    t = da * r
    ell = math.hypot((r - 0.36) / 0.17, t / 0.15)
    return M.smoothstep(1.0, 0.8, ell) if ell < 1.0 else 0.0


# =================================================================== bacon
def bacon(name):
    h = H['bacon']
    L, W = 1.78, 0.34

    def strip(nu, nv, ph, seed):
        def f(u, v):
            x = (u - 0.5) * L
            wv = 1 + 0.1 * M.n1((u * 6, seed, 0), 1, seed)
            end = 1 - 0.25 * (M.smoothstep(0.06, 0.0, u) + M.smoothstep(0.94, 1.0, u))
            y = (v - 0.5) * W * wv * end + 0.025 * math.sin(u * 5 + seed)
            z = 0.05 + 0.028 * math.sin(TAU * u * 2.4 + ph) + (v - 0.5) * 0.04 * math.sin(u * 7 + seed) \
                + 0.006 * M.n1((u * 8, v * 3, seed), 1, seed)
            return (x, y, z)
        return f

    S = Shader('m_bacon')
    bu = S.attr('bu')
    bv = S.attr('bv')
    w = S.noise(S.vec(S.mul(bu, 7), 0.0, 0.0), scale=1.0, detail=2)
    vv = S.add(bv, S.mul(S.sub(w, 0.5), 0.22))
    band = S.ramp(vv, [(0.0, '#7f2612'), (0.08, '#a8361f'), (0.18, '#c4552f'), (0.24, '#f3cc9c'), (0.36, '#f7d9b0'),
                       (0.42, '#c0502e'), (0.6, '#a5341e'), (0.66, '#f0c293'), (0.76, '#f5d3a8'), (0.82, '#b8462a'),
                       (0.94, '#a3331d'), (1.0, '#79230f')])
    fiber = S.noise(S.vec(S.mul(bu, 60), S.mul(bv, 4), 0.0), scale=1.0, detail=3)
    band = S.mixc(band, '#e0704c', S.mul(S.smooth(0.55, 0.75, fiber), 0.25))
    crisp = S.add(S.smooth(0.06, 0.0, bu), S.smooth(0.94, 1.0, bu))
    crisp = S.add(crisp, S.mul(S.smooth(0.6, 0.75, S.noise(scale=9, detail=3)), 0.6))
    band = S.mixc(band, '#5e1a0b', S.mul(S.clamp01(crisp), 0.55))
    fat = S.add(S.mul(S.smooth(0.2, 0.25, vv), S.smooth(0.42, 0.37, vv)),
                S.mul(S.smooth(0.62, 0.67, vv), S.smooth(0.82, 0.77, vv)))
    band = S.mixc(band, '#e2a165', S.mul(fat, S.mul(S.smooth(0.5, 0.75, S.noise(scale=12, detail=2)), 0.6)))
    rough = S.mixf(0.52, 0.3, fat)
    bub = S.voronoi(scale=60)
    height = S.add(S.mul(fiber, 0.6), S.mul(S.smooth(0.25, 0.0, bub), S.mul(fat, 0.8)))
    mat = register(S) and S.finish(band, rough, height, 0.004)

    def make(sfx, nu, nv):
        objs = []
        for i, (yoff, rot, ph, zo) in enumerate([(-0.2, 0.14, 0.0, 0.0), (0.2, -0.11, 1.9, 0.008)]):
            o = M.grid_sheet(f'{name}{sfx}{i}', nu, nv, strip(nu, nv, ph, i + 1.0))
            # per-vertex strip coordinates for the shader
            bu_a = o.data.attributes.new('bu', 'FLOAT', 'POINT')
            bv_a = o.data.attributes.new('bv', 'FLOAT', 'POINT')
            for j in range(nv + 1):
                for k in range(nu + 1):
                    idx = j * (nu + 1) + k
                    bu_a.data[idx].value = k / nu
                    bv_a.data[idx].value = j / nv
            M.solidify(o, 0.032, offset=-1.0)
            o.data.shade_smooth()
            M.transform(o, Matrix.Translation((0, yoff, zo)) @ Matrix.Rotation(rot, 4, 'Z'))
            objs.append(o)
        return objs
    his = make('_hi', 300, 40)
    for o in his:
        o.data.materials.append(mat)
    los = make('_l', 36, 4)
    lo = M.join(los, name)
    hi = M.join(his, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== pickle
def pickle(name):
    h = H['pickle']
    R = 0.215
    T = 0.038
    prof = M.chaikin([(0, T), (R - 0.03, T), (R - 0.006, T - 0.004), (R, T * 0.5), (R - 0.006, 0.004), (R - 0.03, 0.0),
                      (0, 0.0)], 2)
    spots = [(0.0, 0.0, 0.0), (0.45, 0.17, 0.4), (-0.43, 0.24, 1.3), (0.16, -0.46, 2.2), (-0.31, -0.38, 3.1),
             (0.53, -0.22, 4.0), (-0.08, 0.5, 5.0)]

    def chip_shape(seed):
        def f(co, n):
            r = math.hypot(co.x, co.y)
            if r > 1e-6:
                a = math.atan2(co.y, co.x)
                k = 1 + 0.045 * math.sin(12 * a + seed) + 0.02 * M.n1((math.cos(a), math.sin(a), seed), 1.5, seed)
                co.x *= k
                co.y *= k
            co.z += 0.005 * math.sin(co.x * 60 + seed) * M.smoothstep(R, R * 0.5, r)
            return co
        return f

    S = Shader('m_pickle')
    lx = S.attr('lx')
    ly = S.attr('ly')
    rr = S.m('DIVIDE', S.vmath('LENGTH', S.vec(lx, ly, 0.0)), R)
    ang = S.m('ARCTAN2', ly, lx)
    flesh = S.ramp(rr, [(0.0, '#dfe08e'), (0.3, '#c9d57a'), (0.55, '#a6c35a'), (0.78, '#8db445'), (0.86, '#4d7d23'),
                        (0.95, '#345d17')])
    flesh = S.mixc(flesh, '#b7c24f', S.mul(S.noise(scale=25, detail=2), 0.35))
    sa = S.mul(S.sub(S.m('FRACT', S.m('DIVIDE', ang, TAU / 7)), 0.5), TAU / 7)
    sd = S.vmath('LENGTH', S.vec(S.m('DIVIDE', S.sub(rr, 0.45), 1.0), S.mul(S.mul(sa, rr), 1.6), 0.0))
    seed = S.smooth(0.11, 0.07, sd)
    flesh = S.mixc(flesh, '#eef0c0', S.mul(seed, 0.7))
    bumps = S.voronoi(scale=90)
    tm = top_mask(S, 0.4, 0.8)
    skin = S.mixc('#2c6417', '#4a8a26', S.smooth(0.0, 0.3, bumps))
    col = S.mixc(skin, flesh, tm)
    rough = S.mixf(0.36, 0.24, tm)
    height = S.add(S.mul(seed, 0.6), S.mul(S.smooth(0.3, 0.0, bumps), S.inv(tm)))
    height = S.add(height, S.mul(S.smooth(0.8, 0.95, rr), S.mul(S.smooth(0.3, 0.0, bumps), 0.6)))
    mat = register(S) and S.finish(col, rough, height, 0.003)

    los, his = [], []
    for i, (x, y, rot) in enumerate(spots):
        tilt = Matrix.Rotation(0.09 * math.sin(i * 2.1), 4, 'X') @ Matrix.Rotation(0.08 * math.cos(i * 1.7), 4, 'Y')
        place = Matrix.Translation((x, y, 0.012 + 0.012 * (i % 2))) @ tilt @ Matrix.Rotation(rot, 4, 'Z')
        lo, hi = lathe_pair(f'{name}_c{i}', prof, 24, chip_shape(i * 1.3), None, mat, adapt=14, ds_high=0.003,
                            seg_high=128)
        for o in (lo, hi):
            ax = o.data.attributes.new('lx', 'FLOAT', 'POINT')
            ay = o.data.attributes.new('ly', 'FLOAT', 'POINT')
            for v in o.data.vertices:
                ax.data[v.index].value = v.co.x
                ay.data[v.index].value = v.co.y
            M.transform(o, place)
        los.append(lo)
        his.append(hi)
    lo = M.join(los, name)
    hi = M.join(his, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


FOODS = [
    Food('bunBottom', H['bunBottom'], bun_bottom, 1100, radius=R_BUN),
    Food('bunTop', H['bunTop'], bun_top, 1900, radius=R_BUN),
    Food('pattyRaw', H['patty'], patty('raw'), 1250, radius=R_PATTY),
    Food('pattyCooked', H['patty'], patty('cooked'), 1250, radius=R_PATTY),
    Food('pattyBurnt', H['patty'], patty('burnt'), 1250, radius=R_PATTY),
    Food('cheese', H['cheese'], cheese, 900, ao=0.35, extrusion=0.015, max_dist=0.05, min_bottom=-0.2),
    Food('melt', H['melt'], melt, 1100, ao=0.3, extrusion=0.015, max_dist=0.05, min_bottom=-0.26),
    Food('lettuce', H['lettuce'], lettuce, 1500, ao=0.6, extrusion=0.025, max_dist=0.07, min_bottom=-0.1),
    Food('tomato', H['tomato'], tomato, 900, ao=0.35, extrusion=0.02),
    Food('bacon', H['bacon'], bacon, 1100, ao=0.45, extrusion=0.012, max_dist=0.04, min_bottom=-0.02),
    Food('pickle', H['pickle'], pickle, 1300, ao=0.4, extrusion=0.012, max_dist=0.04, min_bottom=-0.01),
    Food('sauce', H['sauce'], sauce, 900, ao=0.25, extrusion=0.012, max_dist=0.04, min_bottom=-0.09),
    Food('spoiled', H['patty'], spoiled, 1200, ao=0.6, contract=False),
]
