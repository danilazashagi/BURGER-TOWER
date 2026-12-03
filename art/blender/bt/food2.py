"""v0.2 food models (names = ExtVariant in src/config/ingredients.ts, heights from bt/config.py).

Same recipe as bt/food.py: low mesh (runtime) + dense high mesh(es) with procedural bake shaders.
Readability rules for the new set (phone, gameplay camera):
  swiss vs cheddar  -> pale butter yellow + real punched holes
  chicken vs patty  -> wider wavy oval, craggy golden breading
  wagyu vs patty    -> thicker, white marbling (raw), cross-hatch grill + glossy juice (cooked)
  plant vs beef     -> dusty rose with green herb flecks (raw), smooth regular disc
  charcoal vs burnt -> bun silhouette + white sesame + gloss, burnt items are matte with ash cracks
"""
import math
import random

from mathutils import Matrix, Vector

from . import mesh as M
from .config import HEIGHTS as HC
from .food import (BUN_BOTTOM_PAL, BUN_BOTTOM_PROF, BUN_TOP_PAL, R_BUN, R_PATTY, TAU, Food, bun_bottom, bun_top,
                   burnt_cracks, fit, lathe_pair, patty_shape, polar, top_mask)
from .nodes import Shader, register

# =================================================================== bun skins
BUN_TOP_PAL['brioche'] = dict(
    base=[(0.0, '#fbe0a2'), (0.05, '#f5c070'), (0.14, '#df8a32'), (0.36, '#c2601b'), (0.7, '#a9470f'),
          (1.0, '#a0410d')],
    blot_dark=('#88330a', 0.35), blot_light=('#e59a45', 0.2),
    crumb=('#ffe6a6', '#f0c87c'), rough=(0.09, 0.2), base_rough=0.45,
    seeds=0, seed_col=None, seed_rough=0.4, glaze=('#c86a22', 0.06), split=('#f6cf8a', 0.085, 0.15))
BUN_TOP_PAL['charcoal'] = dict(
    base=[(0.0, '#4a4a50'), (0.06, '#36363c'), (0.16, '#28282d'), (0.42, '#202024'), (0.78, '#1b1b1f'),
          (1.0, '#19191d')],
    blot_dark=('#0e0e11', 0.4), blot_light=('#3c3c44', 0.3),
    crumb=('#4a4a50', '#33333a'), rough=(0.26, 0.4), base_rough=0.55,
    seeds=34, seed_col=('#ece6d6', '#fffdf6'), seed_rough=0.42, glaze=None, split=None)
BUN_BOTTOM_PAL['brioche'] = dict(
    crust=[(0.0, '#f8d996'), (0.1, '#eda650'), (0.42, '#c8661c'), (0.78, '#b9561a'), (1.0, '#d98a3a')],
    blot='#8f3a0c', fleck='#efb062', crumb=('#ffe3a0', '#efc276', '#e8b868'), ring='#f2b459',
    rough=(0.14, 0.28), crumb_rough=0.86)
BUN_BOTTOM_PAL['charcoal'] = dict(
    crust=[(0.0, '#4c4c52'), (0.1, '#36363b'), (0.42, '#222226'), (0.78, '#1e1e22'), (1.0, '#2c2c31')],
    blot='#0d0d10', fleck='#4a4a52', crumb=('#6a6a72', '#45454c', '#505058'), ring='#35353b',
    rough=(0.3, 0.45), crumb_rough=0.88)

# Brioche: taller, fuller dome (same 0.85 footprint as the sesame bun so any skin closes any stack).
BRIOCHE_TOP_PROF = [(0, 0.0), (0.7, 0.0), (0.785, 0.012), (0.838, 0.05), (0.856, 0.115), (0.85, 0.2), (0.82, 0.32),
                    (0.745, 0.44), (0.61, 0.55), (0.41, 0.625), (0.17, 0.656), (0, 0.66)]
BRIOCHE_BOTTOM_PROF = [(0, -0.006), (0.6, -0.006), (0.72, 0.008), (0.795, 0.07), (0.82, 0.16), (0.808, 0.262),
                       (0.778, 0.318), (0.738, 0.34), (0.66, 0.34), (0, 0.34)]


def brioche_top(name):
    return bun_top(name, HC['briocheTop'], 'brioche', BRIOCHE_TOP_PROF)


def brioche_bottom(name):
    return bun_bottom(name, HC['briocheBottom'], 'brioche', BRIOCHE_BOTTOM_PROF)


def charcoal_top(name):
    return bun_top(name, HC['charcoalTop'], 'charcoal')


def charcoal_bottom(name):
    return bun_bottom(name, HC['charcoalBottom'], 'charcoal', BUN_BOTTOM_PROF)


# =================================================================== club bun (middle slice)
def club_bun(name):
    h = HC['clubBun']
    prof = M.chaikin([(0, -0.005), (0.66, -0.005), (0.75, 0.006), (0.797, 0.045), (0.815, 0.11), (0.797, 0.175),
                      (0.75, 0.214), (0.66, 0.225), (0, 0.225)], 3)

    def shape(co, n):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + 0.012 * M.n1((math.cos(a) * 1.3, math.sin(a) * 1.3, co.z * 3), 1, 21) \
                + 0.006 * M.n1((math.cos(a) * 3, math.sin(a) * 3, co.z * 6), 1, 22)
            co.x *= k
            co.y *= k
        if r < 0.7 and (co.z > h - 0.02 or co.z < 0.02):  # cut faces: gentle crumb unevenness
            d = 0.004 * (0.5 + 0.5 * M.fbm(co, 4.0, 2, 23)) * M.smoothstep(0.0, 0.2, 0.7 - r)
            co.z += -d if co.z > 0.1 else d
        return co

    def detail(co, n):
        face = abs(n.z) > 0.8 and (co.z > h - 0.03 or co.z < 0.03)
        return co + n * (0.0018 if face else 0.004) * M.fbm(co, 14.0, 3, 24)

    S = Shader('m_clubBun')
    _, _, z = S.xyz(S.co())
    r, _ = polar(S)
    _, _, nz = S.xyz(S.normal())
    zf = S.m('DIVIDE', z, h)
    # side crust: golden, paler toward both cut edges
    crust = S.ramp(S.absf(S.sub(zf, 0.5)), [(0.0, '#d9822f'), (0.28, '#e3953f'), (0.45, '#f0b867'), (0.5, '#f4c87e')])
    blot = S.noise(scale=3.5, detail=3)
    crust = S.mixc(crust, '#b9661f', S.mul(S.smooth(0.52, 0.72, blot), 0.4))
    # toasted cut faces (top and bottom): golden-brown toast with darker grill-pan patches
    pores = S.voronoi(scale=70, rand=1.0)
    pores2 = S.voronoi(scale=28, rand=1.0)
    toast_n = S.noise(scale=4.5, detail=3, distortion=0.3)
    toast = S.ramp(toast_n, [(0.25, '#f4cf8c'), (0.45, '#e9a95a'), (0.62, '#cf8238'), (0.78, '#a85a20')])
    toast = S.mixc(toast, '#f1c07a', S.mul(S.smooth(0.22, 0.0, pores), 0.35))
    toast = S.mixc(toast, '#9b5320', S.mul(S.smooth(0.2, 0.0, pores2), 0.35))
    toast = S.mixc(toast, '#f6d79a', S.smooth(0.6, 0.76, r))  # untoasted crumb ring near the crust
    face = S.smooth(0.6, 0.85, S.absf(nz))
    face = S.mul(face, S.add(S.smooth(h - 0.04, h - 0.005, z), S.smooth(0.04, 0.005, z)))
    col = S.mixc(crust, toast, S.clamp01(face))
    rough = S.mixf(S.remap(blot, 0, 1, 0.42, 0.6), 0.82, face)
    hc = S.add(S.mul(S.noise(scale=45, detail=2), 0.35), S.mul(S.noise(scale=12, detail=2), 0.65))
    hcrumb = S.add(S.mul(S.smooth(0.0, 0.25, pores), 0.8), S.mul(S.smooth(0.0, 0.2, pores2), 0.6))
    height = S.mixf(hc, hcrumb, face)
    mat = register(S) and S.finish(col, rough, height, 0.006)
    lo, hi = lathe_pair(name, prof, 40, shape, detail, mat)
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== onion rings (battered)
def onion(name):
    h = HC['onion']
    # (centre x, centre y, major radius, tube radius xy, seed)
    rings = [(0.0, 0.0, 0.54, 0.15, 1.0), (0.05, -0.03, 0.27, 0.135, 2.0)]
    rz = 0.046

    def tube_prof(rx, n):
        return [(rx * math.cos(TAU * i / n), rz * math.sin(TAU * i / n)) for i in range(n)]

    S = Shader('m_onion')
    co = S.co()
    crumbs = S.voronoi(scale=38, rand=1.0)
    crumbs2 = S.voronoi(scale=90, rand=1.0)
    var = S.noise(scale=5, detail=3)
    base = S.ramp(var, [(0.3, '#d9872a'), (0.5, '#e69a35'), (0.72, '#f0b049')])
    fried = S.smooth(0.55, 0.72, S.noise(scale=7, detail=3))
    base = S.mixc(base, '#b8631c', S.mul(fried, 0.6))
    base = S.mixc(base, '#ffd77c', S.mul(S.smooth(0.3, 0.05, crumbs), 0.55))   # crumb peaks catch light
    base = S.mixc(base, '#9b5418', S.mul(S.smooth(0.12, 0.3, crumbs), S.mul(S.smooth(0.25, 0.0, crumbs2), 0.6)))
    under = S.smooth(-0.3, -0.7, S.xyz(S.normal())[2])
    base = S.mixc(base, '#d98d30', S.mul(under, 0.5))
    rough = S.mixf(0.62, 0.38, S.smooth(0.45, 0.7, S.noise(scale=4, detail=2)))  # oily sheen patches
    height = S.add(S.mul(S.smooth(0.3, 0.0, crumbs), 0.9), S.mul(S.smooth(0.2, 0.0, crumbs2), 0.4))
    height = S.add(height, S.mul(var, 0.3))
    mat = register(S) and S.finish(base, rough, height, 0.006)

    los, his = [], []
    for i, (cx, cy, R, rx, seed) in enumerate(rings):
        def shape(co, n, R=R, seed=seed):
            r = math.hypot(co.x, co.y)
            if r > 1e-6:
                a = math.atan2(co.y, co.x)
                # batter lumps: tube thickness and centre line wobble with the angle
                d = Vector((co.x / r * R, co.y / r * R, 0))
                off = co - d
                k = 1 + 0.12 * M.n1((math.cos(a) * 2.2, math.sin(a) * 2.2, seed), 1, seed) \
                    + 0.06 * math.sin(7 * a + seed)
                ck = 1 + 0.03 * math.sin(2 * a + seed) + 0.02 * M.n1((math.cos(a), math.sin(a), seed), 1.5, seed + 4)
                co = d * ck + off * k
            return co

        def detail(co, n, seed=seed):
            return co + n * 0.008 * (M.fbm(co, 11.0, 3, seed + 7) + 0.4 * abs(M.n1(co, 30.0, seed + 9)))
        lo = M.lathe(f'{name}_l{i}', [(R + x, rz + z) for x, z in tube_prof(rx, 10)], 44, closed=True)
        hi = M.lathe(f'{name}_h{i}', [(R + x, rz + z) for x, z in tube_prof(rx, 56)], 300, mat=mat, closed=True)
        for o in (lo, hi):
            M.deform(o, shape)
        M.deform(hi, detail)
        for o in (lo, hi):
            M.transform(o, Matrix.Translation((cx, cy, 0)))
        los.append(lo)
        his.append(hi)
    lo = M.join(los, name)
    hi = M.join(his, name + '_hi')
    # sit on the layer floor
    zmin = min(v.co.z for v in lo.data.vertices)
    for o in (lo, hi):
        M.transform(o, Matrix.Translation((0, 0, -zmin - 0.004)))
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== crispy chicken
R_CHICKEN = (0.95, 1.12)  # wider than a patty on purpose (fillet overhang reads as 'chicken')
CHICKEN_PROF = [(0, -0.006), (0.66, -0.006), (0.79, 0.02), (0.855, 0.075), (0.872, 0.125), (0.852, 0.18),
                (0.79, 0.225), (0.64, 0.24), (0, 0.24)]


def chicken_shape(co, n):
    r = math.hypot(co.x, co.y)
    if r > 1e-6:
        a = math.atan2(co.y, co.x)
        k = 1 + 0.05 * math.sin(3 * a + 0.8) + 0.035 * math.sin(5 * a + 2.1) + 0.02 * math.sin(9 * a + 0.3) \
            + 0.03 * M.n1((math.cos(a) * 1.6, math.sin(a) * 1.6, co.z * 2), 1, 31)
        co.x *= k * 1.13
        co.y *= k * 0.9
    if co.z > 0.12:
        co.z += 0.022 * M.smoothstep(0.7, 0.0, r) * M.smoothstep(0.12, 0.23, co.z)  # plump middle
        co.z += 0.01 * M.fbm(co, 3.0, 2, 32) * M.smoothstep(0.12, 0.23, co.z)
    return co


def chicken_mat(state):
    S = Shader(f'm_chicken_{state}')
    flakes = S.voronoi(scale=17, rand=1.0)
    flakes2 = S.voronoi(scale=48, rand=1.0)
    var = S.noise(scale=4, detail=3)
    clus = S.noise(scale=9, detail=4, rough=0.65, distortion=0.5)
    peaks = S.mul(S.smooth(0.3, 0.04, flakes), S.smooth(0.42, 0.58, clus))
    pits = S.clamp01(S.add(S.mul(S.smooth(0.1, 0.32, flakes), S.smooth(0.22, 0.0, flakes2)),
                           S.mul(S.smooth(0.45, 0.3, clus), 0.7)))
    tm = top_mask(S, 0.3, 0.8)
    if state == 'raw':
        base = S.ramp(var, [(0.3, '#e4cc9a'), (0.5, '#ecd8ac'), (0.72, '#f3e4c2')])
        base = S.mixc(base, '#efc2ad', S.mul(S.smooth(0.55, 0.72, S.noise(scale=3, detail=2)), 0.35))  # meat shows
        base = S.mixc(base, '#fffaf0', S.mul(peaks, 0.6))  # flour dust
        base = S.mixc(base, '#b8945c', S.mul(pits, 0.8))
        rough = S.remap(var, 0, 1, 0.72, 0.88)
    elif state == 'cooked':
        base = S.ramp(var, [(0.3, '#d9862a'), (0.5, '#e69a36'), (0.72, '#f0b04a')])
        base = S.mixc(base, '#bf6a1d', S.mul(S.smooth(0.55, 0.72, S.noise(scale=6, detail=3)), 0.5))
        base = S.mixc(base, '#ffdb80', S.mul(peaks, 0.75))
        base = S.mixc(base, '#7a3508', S.mul(pits, 0.9))
        base = S.mixc(base, '#d58430', S.mul(S.inv(tm), 0.3))
        rough = S.mixf(0.55, 0.32, S.smooth(0.45, 0.7, S.noise(scale=5, detail=2)))  # oily glints
    else:
        base = S.ramp(var, [(0.3, '#2e1a0e'), (0.5, '#3d2413'), (0.72, '#4f301a')])
        base = S.mixc(base, '#120904', S.mul(S.smooth(0.5, 0.68, S.noise(scale=5, detail=3)), 0.7))
        base = S.mixc(base, '#6e4424', S.mul(peaks, 0.45))
        base = S.mixc(base, '#070302', S.mul(pits, 0.8))
        ash = S.smooth(0.6, 0.72, S.noise(scale=4, detail=3))
        base = S.mixc(base, '#5b4b42', S.mul(ash, 0.4))
        rough = S.mixf(0.8, 0.95, ash)
    height = S.add(S.mul(peaks, 0.9), S.sub(S.mul(clus, 0.6), S.mul(pits, 0.7)))
    return register(S) and S.finish(base, rough, height, 0.016)


def chicken(state):
    def build(name):
        h = HC['chickenCooked']
        prof = M.chaikin(CHICKEN_PROF, 3)

        def detail(co, n):
            # craggy breading: soft lumps + sharp ridged flakes
            k = 0.016 * M.fbm(co, 7.0, 3, 33) + 0.013 * (1 - abs(M.n1(co, 16.0, 34))) ** 2 \
                + 0.007 * abs(M.n1(co, 38.0, 35))
            return co + n * k * (0.3 if n.z < -0.5 else 1.0)
        def crunch(co, n):  # coarse breading clusters also in the low mesh (silhouette)
            if n.z < -0.5:
                return co
            return co + n * 0.012 * M.fbm(co, 6.0, 2, 36) * M.smoothstep(0.0, 0.05, co.z)
        lo, hi = lathe_pair(name, prof, 52, chicken_shape, detail, chicken_mat(state))
        M.deform(lo, crunch)
        M.deform(hi, crunch)
        fit(lo, [hi], h)
        return lo, [hi]
    return build


# =================================================================== wagyu
WAGYU_PROF = [(0, -0.006), (0.72, -0.006), (0.81, 0.016), (0.858, 0.07), (0.866, 0.15), (0.86, 0.215),
              (0.815, 0.258), (0.7, 0.27), (0, 0.27)]


def grill_nodes_dir(S, co, ang, sp=0.3, width=0.045):
    x, y, _ = S.xyz(co)
    w = S.noise(scale=6, detail=2)
    u = S.add(S.add(S.mul(x, math.cos(ang)), S.mul(y, math.sin(ang))), S.mul(S.sub(w, 0.5), 0.04))
    d = S.mul(S.absf(S.sub(S.m('FRACT', S.add(S.m('DIVIDE', u, sp), 0.5)), 0.5)), sp)
    m = S.smooth(width, width * 0.44, d)
    m = S.mul(m, S.smooth(0.72, 0.6, S.absf(u)))
    return S.mul(m, top_mask(S, 0.5, 0.8))


def grill_mask_dir(x, y, ang, sp=0.3):
    u = x * math.cos(ang) + y * math.sin(ang)
    d = abs(((u / sp + 0.5) % 1.0) - 0.5) * sp
    return M.smoothstep(0.042, 0.018, d) if abs(u) < 0.66 else 0.0


def marbling(S, co, scale=7.0):
    """White fat network for wagyu: warped voronoi edges with varying width + fat specks."""
    warped = S.vmath('ADD', co, S.vmath('SCALE', S.noise_col(scale=2.5, detail=3), s=0.3))
    edge = S.voronoi(warped, scale=scale, feature='DISTANCE_TO_EDGE')
    width = S.remap(S.noise(scale=3.5, detail=2), 0.3, 0.7, 0.004, 0.03)
    lines = S.smooth(1.0, 0.3, S.m('DIVIDE', edge, width))
    lines = S.mul(lines, S.smooth(0.3, 0.5, S.noise(scale=2.2, detail=2)))
    spk = S.voronoi(scale=24, rand=1.0)
    spk_c = S.xyz(S.voronoi(scale=24, rand=1.0, out='Color'))[0]
    specks = S.mul(S.smooth(0.16, 0.08, spk), S.smooth(0.6, 0.7, spk_c))
    return S.clamp01(S.mx(lines, specks))


def wagyu_mat(state):
    S = Shader(f'm_wagyu_{state}')
    co = S.co()
    var = S.noise(scale=4, detail=3)
    lump = S.noise(scale=8, detail=3, distortion=0.3)
    tm = top_mask(S, 0.35, 0.8)
    fat = marbling(S, co)
    if state == 'raw':
        base = S.ramp(var, [(0.3, '#a5142a'), (0.5, '#b81c32'), (0.72, '#c92a3e')])
        base = S.mixc(base, '#d63e50', S.mul(S.smooth(0.5, 0.7, lump), 0.35))
        base = S.mixc(base, '#7e0e20', S.mul(S.smooth(0.42, 0.25, lump), 0.4))
        base = S.mixc(base, '#fbe5de', S.mul(fat, 0.92))
        base = S.mixc(base, '#8e1426', S.mul(S.inv(tm), 0.25))
        rough = S.mixf(S.remap(lump, 0.3, 0.7, 0.42, 0.28), 0.36, fat)
        height = S.add(S.mul(lump, 0.8), S.mul(fat, 0.35))
        return register(S) and S.finish(base, rough, height, 0.006)
    g = S.mx(grill_nodes_dir(S, co, 0.62), grill_nodes_dir(S, co, 0.62 + math.pi / 2))
    halo = S.sub(S.mx(grill_nodes_dir(S, co, 0.62, width=0.08), grill_nodes_dir(S, co, 0.62 + math.pi / 2, width=0.08)), g)
    if state == 'cooked':
        base = S.ramp(var, [(0.3, '#4f200c'), (0.5, '#632a12'), (0.72, '#7a381a')])
        base = S.mixc(base, '#9b5428', S.mul(S.smooth(0.52, 0.72, lump), 0.45))
        base = S.mixc(base, '#2c0f04', S.mul(S.smooth(0.45, 0.25, lump), 0.55))
        base = S.mixc(base, '#c98a48', S.mul(fat, 0.55))  # rendered fat: golden glistening lines
        crisp = S.mul(S.inv(tm), S.smooth(0.45, 0.65, S.noise(scale=14, detail=2)))
        base = S.mixc(base, '#2a1005', S.mul(crisp, 0.6))
        base = S.mixc(base, '#a8622c', S.mul(S.clamp01(halo), 0.3))
        base = S.mixc(base, '#1a0802', S.mul(g, 0.94))
        salt = S.mul(S.smooth(0.07, 0.03, S.voronoi(scale=55, rand=1.0)),
                     S.smooth(0.8, 0.86, S.xyz(S.voronoi(scale=55, rand=1.0, out='Color'))[1]))
        base = S.mixc(base, '#fff1d8', S.mul(S.mul(salt, tm), 0.8))  # flaky salt on top
        juice = S.smooth(0.5, 0.68, S.noise(scale=5, detail=2))
        rough = S.sub(S.remap(lump, 0.3, 0.7, 0.4, 0.22), S.mul(juice, 0.1))
        rough = S.mixf(rough, 0.16, fat)
        rough = S.mixf(rough, 0.6, g)
        height = S.add(S.mul(lump, 0.85), S.mul(fat, 0.2))
        height = S.sub(height, S.mul(g, 0.8))
        return register(S) and S.finish(base, rough, height, 0.007)
    # burnt
    base = S.ramp(var, [(0.3, '#170d09'), (0.5, '#24160f'), (0.72, '#33231b')])
    ash = S.smooth(0.56, 0.7, S.noise(scale=4, detail=3))
    base = S.mixc(base, '#5e4e47', S.mul(ash, 0.5))
    base = S.mixc(base, '#4f433d', S.mul(fat, 0.6))  # ashy marbling
    crack, rim = burnt_cracks(S, co, 1.1)
    base = S.mixc(base, '#6f5d53', S.mul(S.clamp01(rim), 0.45))
    base = S.mixc(base, '#050302', crack)
    ember = S.mul(crack, S.smooth(0.58, 0.7, S.noise(scale=3)))
    base = S.mixc(base, '#7a2408', S.mul(ember, 0.55))
    base = S.mixc(base, '#030202', S.mul(g, 0.9))
    rough = S.mixf(0.8, 0.95, ash)
    height = S.sub(S.add(S.mul(lump, 0.7), S.mul(S.noise(scale=15), 0.3)), S.add(S.mul(crack, 0.6), S.mul(g, 0.6)))
    return register(S) and S.finish(base, rough, height, 0.007)


def wagyu(state):
    def build(name):
        h = HC['wagyuCooked']
        prof = M.chaikin(WAGYU_PROF, 3)
        shape = patty_shape(7.0, lumpy=0.6)
        grill = state in ('cooked', 'burnt')

        def detail(co, n):
            co = co + n * 0.006 * M.fbm(co, 7.0, 3, 41)
            if grill and n.z > 0.5:
                co.z -= 0.009 * max(grill_mask_dir(co.x, co.y, 0.62), grill_mask_dir(co.x, co.y, 0.62 + math.pi / 2))
            return co
        lo, hi = lathe_pair(name, prof, 48, shape, detail, wagyu_mat(state))
        fit(lo, [hi], h)
        return lo, [hi]
    return build


# =================================================================== plant patty
def plant_mat(state):
    S = Shader(f'm_plant_{state}')
    co = S.co()
    var = S.noise(scale=4, detail=3)
    fine = S.noise(scale=22, detail=2)
    tm = top_mask(S, 0.35, 0.8)
    hco = S.mapping(S.co(), scale=(1.0, 1.0, 1.0), rot=(0, 0, 0.3))
    herb_d = S.voronoi(S.vmath('ADD', hco, S.vmath('SCALE', S.noise_col(scale=8), s=0.03)), scale=13, rand=1.0)
    herb_c = S.voronoi(S.vmath('ADD', hco, S.vmath('SCALE', S.noise_col(scale=8), s=0.03)), scale=13, rand=1.0,
                       out='Color')
    hr, hg, _ = S.xyz(herb_c)
    herbs = S.mul(S.smooth(0.36, 0.24, herb_d), S.smooth(0.3, 0.4, hr))
    herb_col = S.mixc('#2f7a1c', '#62b032', hg)
    oats = S.mul(S.smooth(0.12, 0.06, S.voronoi(scale=50, rand=1.0)),
                 S.smooth(0.82, 0.88, S.xyz(S.voronoi(scale=50, rand=1.0, out='Color'))[2]))
    if state == 'raw':
        base = S.ramp(var, [(0.3, '#c2847a'), (0.5, '#cc9184'), (0.72, '#d49d8e')])
        base = S.mixc(base, '#9aa868', S.mul(S.smooth(0.4, 0.7, S.noise(scale=2.5, detail=2)), 0.5))  # green tint
        base = S.mixc(base, '#e5b0a4', S.mul(S.smooth(0.5, 0.7, fine), 0.25))
        base = S.mixc(base, herb_col, S.mul(herbs, 0.95))
        base = S.mixc(base, '#f2e3c4', S.mul(oats, 0.7))
        base = S.mixc(base, '#8d9a5c', S.mul(S.inv(tm), 0.35))
        rough = S.remap(fine, 0.3, 0.7, 0.56, 0.42)
        height = S.add(S.mul(var, 0.5), S.add(S.mul(fine, 0.25), S.mul(herbs, 0.3)))
        return register(S) and S.finish(base, rough, height, 0.005)
    g = grill_nodes_dir(S, co, -0.45, sp=0.26, width=0.04)
    halo = S.sub(grill_nodes_dir(S, co, -0.45, sp=0.26, width=0.075), g)
    if state == 'cooked':
        base = S.ramp(var, [(0.3, '#6e4422'), (0.5, '#80522c'), (0.72, '#946336')])
        base = S.mixc(base, '#a8743f', S.mul(S.smooth(0.5, 0.7, fine), 0.35))
        crisp = S.mul(S.inv(tm), S.smooth(0.5, 0.68, S.noise(scale=14, detail=2)))
        base = S.mixc(base, '#45280f', S.mul(crisp, 0.5))
        base = S.mixc(base, S.mixc('#2f5a18', '#4e8a26', hg), S.mul(herbs, 0.9))
        base = S.mixc(base, '#e8cf9a', S.mul(oats, 0.5))
        base = S.mixc(base, '#b9823f', S.mul(S.clamp01(halo), 0.3))
        base = S.mixc(base, '#26150a', S.mul(g, 0.9))
        rough = S.mixf(S.remap(fine, 0.3, 0.7, 0.55, 0.38), 0.6, g)
        height = S.sub(S.add(S.mul(var, 0.5), S.add(S.mul(fine, 0.3), S.mul(herbs, 0.3))), S.mul(g, 0.8))
        return register(S) and S.finish(base, rough, height, 0.006)
    # warm charcoal browns, neutral ash: must not drift olive (green-grey reads as 'spoiled')
    base = S.ramp(var, [(0.3, '#1b130e'), (0.5, '#271b13'), (0.72, '#33241a')])
    ash = S.smooth(0.56, 0.7, S.noise(scale=4, detail=3))
    base = S.mixc(base, '#5c5450', S.mul(ash, 0.45))
    base = S.mixc(base, '#0c0a06', S.mul(herbs, 0.6))
    crack, rim = burnt_cracks(S, co, 0.9)
    base = S.mixc(base, '#6e5e54', S.mul(S.clamp01(rim), 0.45))
    base = S.mixc(base, '#050403', crack)
    base = S.mixc(base, '#7a2408', S.mul(S.mul(crack, S.smooth(0.58, 0.7, S.noise(scale=3))), 0.5))
    base = S.mixc(base, '#030202', S.mul(g, 0.9))
    rough = S.mixf(0.82, 0.95, ash)
    height = S.sub(S.add(S.mul(var, 0.6), S.mul(fine, 0.3)), S.add(S.mul(crack, 0.6), S.mul(g, 0.6)))
    return register(S) and S.finish(base, rough, height, 0.006)


def plant(state):
    def build(name):
        h = HC['plantCooked']
        prof = M.chaikin([(0, -0.006), (0.74, -0.006), (0.82, 0.016), (0.862, 0.07), (0.868, 0.15), (0.855, 0.2),
                          (0.81, 0.24), (0.7, 0.25), (0, 0.25)], 3)
        shape = patty_shape(9.0, lumpy=0.4)
        grill = state in ('cooked', 'burnt')

        def detail(co, n):
            co = co + n * 0.004 * M.fbm(co, 10.0, 3, 51)
            if grill and n.z > 0.5:
                co.z -= 0.008 * grill_mask_dir(co.x, co.y, -0.45, 0.26)
            return co
        lo, hi = lathe_pair(name, prof, 48, shape, detail, plant_mat(state))
        fit(lo, [hi], h)
        return lo, [hi]
    return build


# =================================================================== fried egg
def egg(name):
    h = HC['egg']
    yc = Vector((0.1, 0.06, 0))
    prof = M.chaikin([(0, -0.004), (0.58, -0.004), (0.67, 0.0), (0.705, 0.01), (0.695, 0.02), (0.64, 0.028),
                      (0.45, 0.034), (0.2, 0.037), (0, 0.038)], 3)

    def white_shape(co, n):
        r = math.hypot(co.x, co.y)
        if r > 1e-6:
            a = math.atan2(co.y, co.x)
            k = 1 + 0.09 * math.sin(2 * a + 0.7) + 0.06 * math.sin(3 * a + 2.0) + 0.025 * math.sin(8 * a + 1.0) \
                + 0.05 * M.n1((math.cos(a) * 2, math.sin(a) * 2, 0), 1, 61)
            co.x *= k
            co.y *= k
        d = math.hypot(co.x - yc.x, co.y - yc.y)
        if co.z > 0.005:
            co.z += 0.012 * math.exp(-(d / 0.32) ** 2)  # thick white around the yolk
        return co

    def white_detail(co, n):
        r = math.hypot(co.x, co.y)
        edge = M.smoothstep(0.5, 0.68, r)
        return co + n * (0.002 + 0.006 * edge) * M.fbm(co, 18.0, 3, 62)

    yolk_prof = M.chaikin([(0, 0.022), (0.22, 0.022), (0.24, 0.032), (0.235, 0.05), (0.195, 0.066), (0.11, 0.077),
                           (0, 0.08)], 3)

    Sw = Shader('m_eggwhite')
    r, _ = polar(Sw)
    rk = Sw.remap(r, 0.45, 0.75, 0.0, 1.0)
    lace_n = Sw.noise(scale=9, detail=4, distortion=0.4)
    lace = Sw.mul(Sw.smooth(0.25, 0.85, rk), Sw.smooth(0.38, 0.62, lace_n))
    base = Sw.mixc('#fffdf5', '#f6f0e0', Sw.smooth(0.4, 0.7, Sw.noise(scale=5, detail=2)))
    base = Sw.mixc(base, '#f3d79a', Sw.mul(lace, 0.7))
    base = Sw.mixc(base, '#d79a48', Sw.mul(Sw.mul(lace, Sw.smooth(0.55, 1.0, rk)), 0.85))
    bub = Sw.voronoi(scale=40, rand=1.0)
    base = Sw.mixc(base, '#e9c27a', Sw.mul(Sw.mul(Sw.smooth(0.12, 0.04, bub), lace), 0.6))
    under = Sw.smooth(-0.3, -0.7, Sw.xyz(Sw.normal())[2])
    base = Sw.mixc(base, '#e7c58a', Sw.mul(under, 0.6))
    rough = Sw.mixf(0.22, 0.55, lace)
    height = Sw.add(Sw.mul(lace_n, Sw.mul(rk, 0.8)), Sw.mul(Sw.smooth(0.1, 0.0, bub), 0.3))
    mat_w = register(Sw) and Sw.finish(base, rough, height, 0.004)

    Sy = Shader('m_yolk')
    x, y, z = Sy.xyz(Sy.co())
    d = Sy.vmath('LENGTH', Sy.vec(Sy.sub(x, yc.x), Sy.sub(y, yc.y), 0.0))
    ycol = Sy.ramp(d, [(0.0, '#ffc21c'), (0.14, '#ffb008'), (0.24, '#ff9800')])
    ycol = Sy.mixc(ycol, '#ffd35a', Sy.mul(Sy.smooth(0.5, 0.75, Sy.noise(scale=6, detail=2)), 0.25))
    mat_y = register(Sy) and Sy.finish(ycol, 0.07, Sy.mul(Sy.noise(scale=10), 0.2), 0.002)

    lo, hi = lathe_pair(name, prof, 44, white_shape, white_detail, mat_w)
    ylo = M.lathe(name + '_y', M.adaptive(M.resample(yolk_prof, 0.004), 10.0, 0.2), 28)
    yhi = M.lathe(name + '_yh', M.resample(yolk_prof, 0.002), 128, mat=mat_y)
    for o in (ylo, yhi):
        M.transform(o, Matrix.Translation(yc) @ Matrix.Diagonal((1.0, 0.93, 1.0, 1)))
    lo = M.join([lo, ylo], name)
    hi = M.join([hi, yhi], name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== swiss cheese
SWISS_HOLES = [(0.18, 0.12, 0.085), (-0.25, 0.3, 0.06), (-0.1, -0.28, 0.1), (0.38, -0.22, 0.055),
               (-0.42, -0.05, 0.07), (0.05, 0.47, 0.05), (0.33, 0.42, 0.04), (-0.05, 0.02, 0.035),
               (0.8, 0.05, 0.1), (-0.35, -0.8, 0.09), (-0.8, 0.45, 0.07)]  # last three bite the edges


def swiss(name):
    import bpy
    h = HC['swiss']
    half = 0.79

    def surf(nu):
        def f(u, v):
            x = (u - 0.5) * 2 * half
            y = (v - 0.5) * 2 * half
            c, s = math.cos(math.pi / 4), math.sin(math.pi / 4)
            X, Y = x * c - y * s, x * s + y * c
            d = math.hypot(X, Y)
            droop = 0.55 * max(0.0, d - 0.72) ** 1.5
            z = h - droop + 0.005 * M.fbm((X, Y, 0), 2.5, 2, 71) - 0.006
            return (X, Y, z)
        return M.grid_sheet(name + ('_hi' if nu > 40 else ''), nu, nu, f)

    S = Shader('m_swiss')
    r, _ = polar(S)
    base = S.ramp(r, [(0.0, '#fff0b2'), (0.6, '#fbe79a'), (1.15, '#f6d878')])
    streak = S.noise(S.mapping(S.co(), scale=(1, 5, 1), rot=(0, 0, 0.7)), scale=3, detail=2)
    base = S.mixc(base, '#fff6cc', S.mul(S.smooth(0.55, 0.75, streak), 0.3))
    side = S.inv(top_mask(S, 0.3, 0.7))
    base = S.mixc(base, '#f0c95c', S.mul(side, 0.6))  # hole walls / cut edges: deeper, saturated
    rough = S.mixf(S.remap(streak, 0, 1, 0.3, 0.42), 0.36, side)
    height = S.mul(streak, 0.25)
    mat = register(S) and S.finish(base, rough, height, 0.005)

    def holes(seg, sfx):
        cyl = []
        for i, (x, y, rr) in enumerate(SWISS_HOLES):
            c, s = math.cos(math.pi / 4), math.sin(math.pi / 4)
            X, Y = x * c - y * s, x * s + y * c
            prof = [(0, -0.6), (rr, -0.6), (rr, 0.6), (0, 0.6)]
            o = M.lathe(f'{name}{sfx}c{i}', prof, seg)
            k = 1 + 0.15 * math.sin(i * 1.7)  # slightly oval holes
            M.transform(o, Matrix.Translation((X, Y, 0)) @ Matrix.Rotation(i * 0.9, 4, 'Z') @ Matrix.Diagonal((k, 1 / k, 1, 1)))
            cyl.append(o)
        return M.join(cyl, f'{name}{sfx}holes')

    def solid(o, segs, hseg, sfx):
        M.solidify(o, h + 0.004, offset=-1.0)
        cutter = holes(hseg, sfx)
        b = o.modifiers.new('holes', 'BOOLEAN')
        b.operation = 'DIFFERENCE'
        b.solver = 'EXACT'
        b.object = cutter
        M.apply_mods(o)
        M.delete_obj(cutter)
        bv = o.modifiers.new('bev', 'BEVEL')
        bv.width = 0.01
        bv.segments = segs
        bv.limit_method = 'ANGLE'
        bv.angle_limit = math.radians(50)
        M.apply_mods(o)
        o.data.shade_smooth()
        return o
    hi = solid(surf(110), 3, 48, '_h')
    hi.data.materials.clear()
    hi.data.materials.append(mat)
    lo = solid(surf(18), 1, 14, '_l')
    lo.data.materials.clear()
    M.recalc_normals(lo)
    M.recalc_normals(hi)
    _ = bpy
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== jalapeno rings
JAL_SPOTS = [(0.0, 0.02, 0.15, 0.0), (0.33, 0.2, 0.135, 0.6), (-0.32, 0.27, 0.14, 1.5), (0.12, -0.37, 0.145, 2.4),
             (-0.27, -0.27, 0.13, 3.3), (0.45, -0.15, 0.125, 4.1), (-0.02, 0.45, 0.13, 5.0), (-0.5, 0.0, 0.12, 5.8),
             (0.27, 0.48, 0.115, 0.9)]


def jalapeno(name):
    h = HC['jalapeno']
    T = 0.03

    def lobe(a, seed):
        return 1 + 0.07 * math.sin(3 * a + seed) + 0.03 * math.sin(5 * a + 2 * seed) \
            + 0.025 * M.n1((math.cos(a), math.sin(a), seed), 1.5, seed)

    S = Shader('m_jalapeno')
    rn = S.attr('rn')
    lx = S.attr('lx')
    ly = S.attr('ly')
    ang = S.m('ARCTAN2', ly, lx)
    tm = top_mask(S, 0.4, 0.8)
    flesh = S.ramp(rn, [(0.0, '#dfe6a8'), (0.5, '#d7e39a'), (0.6, '#a9d34e'), (0.7, '#62b52a'), (0.86, '#3f9a1c'),
                        (0.93, '#1f5e0c'), (1.0, '#184d09')])
    flesh = S.mixc(flesh, '#7ccc3a', S.mul(S.smooth(0.55, 0.75, S.noise(scale=20, detail=2)), 0.25))
    # seeds around the pith ring
    sa = S.mul(S.sub(S.m('FRACT', S.m('DIVIDE', S.add(ang, S.mul(S.noise(scale=3), 1.5)), TAU / 6)), 0.5), TAU / 6)
    sd = S.vmath('LENGTH', S.vec(S.m('DIVIDE', S.sub(rn, 0.47), 1.0), S.mul(S.mul(sa, rn), 1.2), 0.0))
    seed = S.smooth(0.1, 0.06, sd)
    flesh = S.mixc(flesh, '#fbf1c6', S.mul(seed, 0.95))
    skin = S.mixc('#1c5a0b', '#2f7d15', S.smooth(0.4, 0.7, S.noise(scale=12)))
    col = S.mixc(skin, flesh, tm)
    rough = S.mixf(0.2, 0.32, tm)  # waxy glossy skin
    height = S.add(S.mul(seed, 0.8), S.mul(S.noise(scale=40), 0.15))
    mat = register(S) and S.finish(col, rough, height, 0.003)

    los, his = [], []
    for i, (x, y, R, rot) in enumerate(JAL_SPOTS):
        ri = 0.3 * R
        prof = [(ri, 0.004), (ri + 0.01, 0.0), (R - 0.012, 0.0), (R, T * 0.5), (R - 0.012, T), (ri + 0.01, T),
                (ri, T - 0.006)]
        prof_d = M.chaikin_closed(prof, 2)

        def shape(co, n, seed=i * 1.9, R=R):
            r = math.hypot(co.x, co.y)
            if r > 1e-6:
                k = lobe(math.atan2(co.y, co.x), seed)
                co.x *= k
                co.y *= k
            return co
        tilt = Matrix.Rotation(0.1 * math.sin(i * 2.3), 4, 'X') @ Matrix.Rotation(0.09 * math.cos(i * 1.3), 4, 'Y')
        place = Matrix.Translation((x, y, 0.008 + 0.012 * (i % 3 == 1))) @ tilt @ Matrix.Rotation(rot, 4, 'Z')
        lo = M.lathe(f'{name}_l{i}', prof_d, 22, closed=True)
        hi = M.lathe(f'{name}_h{i}', M.resample_closed(prof_d, 0.0025), 120, mat=mat, closed=True)
        for o in (lo, hi):
            M.deform(o, shape)
            a_rn = o.data.attributes.new('rn', 'FLOAT', 'POINT')
            ax = o.data.attributes.new('lx', 'FLOAT', 'POINT')
            ay = o.data.attributes.new('ly', 'FLOAT', 'POINT')
            for v in o.data.vertices:
                rr = math.hypot(v.co.x, v.co.y)
                a = math.atan2(v.co.y, v.co.x)
                a_rn.data[v.index].value = rr / (R * lobe(a, i * 1.9))
                ax.data[v.index].value = v.co.x
                ay.data[v.index].value = v.co.y
            M.transform(o, place)
        los.append(lo)
        his.append(hi)
    lo = M.join(los, name)
    hi = M.join(his, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== mushroom slices
def _mushroom_outline():
    """Cross-section of a mushroom slice (cap + gills + stem), centred near the cap base."""
    pts = []
    for k in range(13):  # cap dome
        t = math.pi * k / 12
        pts.append((0.165 * math.cos(t), 0.035 + 0.13 * math.sin(t) ** 0.9))
    pts += [(-0.16, 0.02), (-0.13, 0.0), (-0.07, -0.005), (-0.055, -0.03), (-0.052, -0.11), (-0.062, -0.145),
            (0.0, -0.15), (0.062, -0.145), (0.052, -0.11), (0.055, -0.03), (0.07, -0.005), (0.13, 0.0), (0.16, 0.02)]
    pts = M.chaikin_closed(pts, 2)
    return [(x, y - 0.035) for x, y in pts]  # origin at the cap base centre: star-shaped for ray casts


def _ray_poly(poly, a):
    dx, dy = math.cos(a), math.sin(a)
    best = None
    for (x1, y1), (x2, y2) in zip(poly, poly[1:] + poly[:1]):
        ex, ey = x2 - x1, y2 - y1
        den = dx * ey - dy * ex
        if abs(den) < 1e-12:
            continue
        t = (x1 * ey - y1 * ex) / den
        u = (x1 * dy - y1 * dx) / den
        if t > 0 and 0 <= u <= 1 and (best is None or t < best):
            best = t
    return best or 0.05


MUSH_SPOTS = [(-0.05, 0.02, 0.3, 0.95), (0.36, 0.24, 2.2, 0.9), (-0.38, 0.26, 4.2, 0.92), (0.24, -0.34, 1.0, 0.92),
              (-0.3, -0.33, 5.6, 0.9), (0.52, -0.08, 3.3, 0.82), (0.0, 0.5, 0.9, 0.85)]


def mushroom(name):
    h = HC['mushroom']
    T = 0.034
    outline = _mushroom_outline()
    ROUT = [_ray_poly(outline, TAU * i / 360) for i in range(360)]

    def rout(a):
        f = (a % TAU) / TAU * 360
        i = int(f)
        t = f - i
        return ROUT[i % 360] * (1 - t) + ROUT[(i + 1) % 360] * t

    prof = M.chaikin([(0, 0.0), (0.86, 0.0), (0.97, 0.12 * T), (1.0, 0.5 * T), (0.97, T - 0.004), (0.86, T),
                      (0, T)], 2)
    # profile in (fraction of outline radius, z); lathed then scaled per angle

    S = Shader('m_mushroom')
    rn = S.attr('rn')
    lx = S.attr('lx')
    ly = S.attr('ly')
    tm = top_mask(S, 0.4, 0.8)
    cap = S.smooth(-0.045, -0.015, ly)
    stem = S.mul(S.smooth(-0.065, -0.085, ly), S.smooth(0.07, 0.05, S.absf(lx)))
    flesh = S.mixc('#d9b07a', '#c99a62', S.noise(scale=18, detail=2))
    flesh = S.mixc(flesh, '#e4c08c', S.mul(stem, 0.5))
    # gills: fine radiating dark lines under the cap
    gz = S.mul(S.smooth(0.0, -0.025, ly), S.smooth(-0.06, -0.045, ly))
    gz = S.mul(gz, S.smooth(0.05, 0.075, S.absf(lx)))
    gl = S.smooth(0.25, 0.0, S.absf(S.m('SINE', S.mul(lx, 160))))
    flesh = S.mixc(flesh, '#8a5c34', S.mul(gz, S.add(0.35, S.mul(gl, 0.4))))
    # sautéed browning: caramel patches and darker rim
    br = S.smooth(0.38, 0.68, S.noise(scale=6, detail=3))
    flesh = S.mixc(flesh, '#9e6030', S.mul(br, 0.75))
    rimc = S.mul(S.smooth(0.8, 0.93, rn), S.add(cap, S.mul(S.inv(cap), 0.35)))
    flesh = S.mixc(flesh, '#5e3418', S.mul(rimc, 0.92))
    skin = S.mixc('#6b3e1c', '#8a5428', S.noise(scale=10))
    col = S.mixc(skin, flesh, tm)
    rough = S.mixf(0.36, 0.24, S.smooth(0.5, 0.7, S.noise(scale=5, detail=2)))  # buttery sheen
    height = S.add(S.mul(S.noise(scale=30, detail=2), 0.3), S.mul(gz, S.mul(gl, 0.4)))
    mat = register(S) and S.finish(col, rough, height, 0.003)

    los, his = [], []
    for i, (x, y, rot, sc) in enumerate(MUSH_SPOTS):
        def shape(co, n, sc=sc, seed=i):
            r = math.hypot(co.x, co.y)
            if r > 1e-6:
                a = math.atan2(co.y, co.x)
                k = rout(a) * sc * (1 + 0.03 * M.n1((math.cos(a) * 2, math.sin(a) * 2, seed), 1, seed))
                co.x *= k
                co.y *= k
            return co
        tilt = Matrix.Rotation(0.07 * math.sin(i * 2.1), 4, 'X') @ Matrix.Rotation(0.06 * math.cos(i * 1.7), 4, 'Y')
        place = Matrix.Translation((x, y, 0.02 + 0.03 * (i % 2))) @ tilt @ Matrix.Rotation(rot, 4, 'Z') \
            @ Matrix.Diagonal((2.5, 2.5, 1.0, 1))
        lo_prof = [(0, 0.0), (0.45, 0.0), (0.8, 0.0)] + [p for p in M.adaptive(M.resample(prof, 0.01), 14, 0.3)
                                                         if 0.8 < p[0] < 0.999 or abs(p[0] - 1.0) < 1e-3] \
            + [(0.8, T), (0.45, T), (0, T)]
        lo = M.lathe(f'{name}_l{i}', lo_prof, 28)
        hi = M.lathe(f'{name}_h{i}', M.resample(prof, 0.01), 160, mat=mat)
        for o in (lo, hi):
            rn_a = o.data.attributes.new('rn', 'FLOAT', 'POINT')
            for v in o.data.vertices:
                rn_a.data[v.index].value = math.hypot(v.co.x, v.co.y)
            M.deform(o, shape)
            ax = o.data.attributes.new('lx', 'FLOAT', 'POINT')
            ay = o.data.attributes.new('ly', 'FLOAT', 'POINT')
            for v in o.data.vertices:
                ax.data[v.index].value = v.co.x
                ay.data[v.index].value = v.co.y
        M.deform(hi, lambda co, n, s=i: co + n * 0.0015 * M.fbm(co, 40.0, 2, s + 80))
        for o in (lo, hi):
            M.transform(o, place)
        los.append(lo)
        his.append(hi)
    lo = M.join(los, name)
    hi = M.join(his, name + '_hi')
    fit(lo, [hi], h)
    return lo, [hi]


# =================================================================== BBQ sauce
def bbq(name):
    h = HC['bbq']
    rnd = random.Random(21)
    lobes = [(TAU * k / 6 + rnd.uniform(-0.3, 0.3), rnd.uniform(0.6, 1.0)) for k in range(6)]

    def edge_r(a):
        r = 0.62 + 0.03 * math.sin(6 * a + 1.5) + 0.03 * M.n1((math.cos(a) * 2, math.sin(a) * 2, 0), 1, 22)
        for la, w in lobes:
            d = abs((a - la + math.pi) % TAU - math.pi)
            r += 0.14 * w * math.exp(-(d / 0.26) ** 2)
        return r

    def drop(a):
        L = 0.0
        for la, w in lobes:
            d = abs((a - la + math.pi) % TAU - math.pi)
            L += 0.13 * w * math.exp(-(d / 0.085) ** 2)
        return L

    def f(s, a):
        R = edge_r(a)
        if s < 0.82:
            r = R * s / 0.82
            z = h - 0.005 * (s / 0.82) ** 4
            return (r * math.cos(a), r * math.sin(a), z)
        t = (s - 0.82) / 0.18
        r = R + 0.04 * math.sin(t * math.pi / 2)
        z = h - 0.005 - (0.024 + drop(a)) * t ** 1.5
        return (r * math.cos(a), r * math.sin(a), z)

    def drizzle(x, y):
        """Zig-zag drizzle ridges on top of the puddle (the smoker's squeeze bottle)."""
        u = x * math.cos(0.4) + y * math.sin(0.4)
        v = -x * math.sin(0.4) + y * math.cos(0.4)
        zig = abs(((u * 2.2 + 0.25) % 1.0) - 0.5) * 2 * 0.36 - 0.18
        d = abs(v - zig * 1.4 - 0.0)
        return M.smoothstep(0.05, 0.015, d) * M.smoothstep(0.62, 0.45, math.hypot(x, y))

    S = Shader('m_bbq')
    x, y, z = S.xyz(S.co())
    base = S.ramp(S.remap(z, -0.16, h, 0, 1), [(0.0, '#2e0904'), (0.7, '#4a1206'), (1.0, '#5c1a09')])
    rip = S.noise(scale=5, detail=2)
    base = S.mixc(base, '#7a2810', S.mul(S.smooth(0.58, 0.74, rip), 0.45))
    smoke = S.noise(S.mapping(S.co(), scale=(1, 3, 1), rot=(0, 0, 0.4)), scale=4, detail=3)
    base = S.mixc(base, '#24070a', S.mul(S.smooth(0.55, 0.75, smoke), 0.4))
    mat = register(S) and S.finish(base, S.remap(rip, 0, 1, 0.06, 0.14), S.mul(rip, 0.6), 0.003)

    def build(radii, seg, sfx):
        o = M.polar_sheet(name + sfx, radii, seg, f)
        M.solidify(o, 0.032, offset=-1.0)
        o.data.shade_smooth()
        return o
    hi = build([0] + [i / 70 for i in range(1, 71)], 240, '_hi')
    M.deform(hi, lambda co, n: co + Vector((0, 0, 0.012 * drizzle(co.x, co.y))) if n.z > 0.5 else co)
    hi.data.materials.append(mat)
    lo = build([0, 0.5, 0.76, 0.84, 0.9, 0.95, 1.0], 48, '')
    fit(lo, [hi], h)
    return lo, [hi]


FOODS2 = [
    Food('onion', HC['onion'], onion, 1300, ao=0.5, extrusion=0.02, max_dist=0.06),
    Food('chickenRaw', HC['chickenRaw'], chicken('raw'), 1350, radius=R_CHICKEN, ao=0.7),
    Food('chickenCooked', HC['chickenCooked'], chicken('cooked'), 1350, radius=R_CHICKEN, ao=0.8),
    Food('chickenBurnt', HC['chickenBurnt'], chicken('burnt'), 1350, radius=R_CHICKEN, ao=0.7),
    Food('egg', HC['egg'], egg, 1100, ao=0.35, extrusion=0.015, max_dist=0.05),
    Food('swiss', HC['swiss'], swiss, 1200, ao=0.35, extrusion=0.015, max_dist=0.05, min_bottom=-0.2),
    Food('jalapeno', HC['jalapeno'], jalapeno, 1300, ao=0.4, extrusion=0.012, max_dist=0.04, min_bottom=-0.01),
    Food('briocheBottom', HC['briocheBottom'], brioche_bottom, 1100, radius=R_BUN),
    Food('briocheTop', HC['briocheTop'], brioche_top, 1300, radius=R_BUN),
    Food('wagyuRaw', HC['wagyuRaw'], wagyu('raw'), 1250, radius=R_PATTY),
    Food('wagyuCooked', HC['wagyuCooked'], wagyu('cooked'), 1250, radius=R_PATTY),
    Food('wagyuBurnt', HC['wagyuBurnt'], wagyu('burnt'), 1250, radius=R_PATTY),
    Food('mushroom', HC['mushroom'], mushroom, 1300, ao=0.45, extrusion=0.012, max_dist=0.04, min_bottom=-0.012),
    Food('bbq', HC['bbq'], bbq, 900, ao=0.25, extrusion=0.012, max_dist=0.04, min_bottom=-0.2),
    Food('clubBun', HC['clubBun'], club_bun, 1000, radius=R_BUN),
    Food('plantRaw', HC['plantRaw'], plant('raw'), 1250, radius=R_PATTY),
    Food('plantCooked', HC['plantCooked'], plant('cooked'), 1250, radius=R_PATTY),
    Food('plantBurnt', HC['plantBurnt'], plant('burnt'), 1250, radius=R_PATTY),
    Food('charcoalBottom', HC['charcoalBottom'], charcoal_bottom, 1100, radius=R_BUN),
    Food('charcoalTop', HC['charcoalTop'], charcoal_top, 1900, radius=R_BUN),
]
