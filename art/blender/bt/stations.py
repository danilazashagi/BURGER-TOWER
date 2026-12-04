"""Burger Tower stations, gates, telescopic arches, finish arch and lane dividers (stations.glb).

Built with the empire kit (`empire_geo.Part`: bevelled primitives, per-corner linear vertex colours,
one UV layer into the stations atlas, two material slots: 0 = 'stations' lit, 1 = 'stations_glow').
All coordinates are GAME space (x right, y up, z toward the camera).

Runtime assembly (src/render/StationModels.ts) places, tints and slices these parts per station size:
  * extras `sx` / `sz` = [half extent, rigid margin]: the part was authored at that reference size and is
    "9-sliced" along x / z at runtime (vertices within `margin` of each end move rigidly, the middle stretches).
    Repeated details (grate bars, bulbs, lamps, louvres) are separate parts placed by code, so they never stretch.
  * parts authored white ('tint' in the docstrings) are multiplied by a runtime colour (station identity).
  * `unit` parts are 1 u long along one axis and scaled by code (chrome rods, strips).
Node contract: docs/ART_DIRECTION.md "Stations, gates & arches".
"""
import math

from . import empire_geo as G
from .empire_geo import Part as _Part, rot


class Part(_Part):
    """Empire kit part with single-segment chamfers by default (budget); pass seg=2 for big visible edges."""
    def box(self, *a, **kw):
        kw.setdefault('seg', 1)
        return super().box(*a, **kw)

TAU = math.pi * 2
CHROME = '#eef2f6'
STEEL = '#c9d3de'
DARK = '#2b2f37'
IRON = '#2a2d33'
GUN = '#3a3f48'
WHITE = '#ffffff'


# ---------------------------------------------------------------------- helpers
def ruv(region, fu, fv):
    u0, v0, u1, v1 = G.TEX.uv(region)
    fu = min(1.0, max(0.0, fu))
    fv = min(1.0, max(0.0, fv))
    return (u0 + (u1 - u0) * fu, v0 + (v1 - v0) * fv)


def box_uv(region, w, h, d, ku=1.0, kv=1.0):
    """Planar per-face mapping of a bottom-centred box onto an atlas region (ku/kv crop the region)."""
    def f(fi, ci, v):
        x, y, z = v
        if fi in (0, 1):
            a, b = x / w + 0.5, y / h
        elif fi in (2, 3):
            a, b = z / d + 0.5, y / h
        else:
            a, b = x / w + 0.5, z / d + 0.5
        return ruv(region, a * ku, b * kv)
    return f


def bar(p, axis, x, y, z, r, L, color, seg=10, cell='chrome', **kw):
    """Cylinder centred at (x, y, z) along an axis."""
    R = {'x': rot(roll=-90), 'y': None, 'z': rot(pitch=90)}[axis]
    if R is not None:
        kw['R'] = R
    return p.lathe([(r, -L / 2), (r, L / 2)], x, y, z, color, seg=seg, cell=cell, **kw)


def bolt(p, x, y, z, r=0.05, face='z', color=STEEL, cell='metal'):
    """Hex bolt head (20 tris) facing +z / +y / +x / -x / -z."""
    R = {'z': rot(pitch=90), 'y': None, 'x': rot(roll=-90), '-x': rot(roll=90), '-z': rot(pitch=-90)}[face]
    kw = {'R': R} if R is not None else {}
    p.lathe([(r, 0), (r, r * 0.6)], x, y, z, color, seg=6, cell=cell, ao=False, **kw)


def wrap_cyl(p, x, y, z, r, h, color, region, seg=16, r2=None, bands=1, caps=True, **kw):
    """Cylinder whose side maps the atlas region once around and once per band (seamless stripes)."""
    r2 = r if r2 is None else r2
    V, UV, F = [], [], []
    rows = bands + 1
    for k in range(rows):
        t = k / bands
        rr = r + (r2 - r) * t
        for i in range(seg + 1):
            a = TAU * i / seg
            V.append((rr * math.cos(a), h * t, -rr * math.sin(a)))
    for k in range(bands):
        for i in range(seg):
            a, b = k * (seg + 1) + i, k * (seg + 1) + i + 1
            F.append((a, b, b + seg + 1, a + seg + 1))
            UV.append([(i / seg, 0), ((i + 1) / seg, 0), ((i + 1) / seg, 1), (i / seg, 1)])
    cols = [color] * len(F)
    nside = len(F)
    if caps:
        F.append(tuple((rows - 1) * (seg + 1) + i for i in range(seg)))
        cols.append(color)
        F.append(tuple(reversed(range(seg))))
        cols.append(color)
    cc = G.TEX.center('satin')

    def uvf(fi, ci, v):
        if fi < nside:
            fu, fv = UV[fi][ci]
            return ruv(region, fu, fv)
        return cc
    kw.setdefault('pos', (x, y, z))
    return p.add(V, F, cols, uv=uvf, **kw)


def gauge_dial(p, x, y, z, r=0.13, R=None):
    """Round dial (atlas 'gauge') with a chrome bezel, facing +z before R."""
    kw = {'R': R if R is not None else rot(pitch=90)}
    p.cyl(x, y, z, r + 0.03, 0.06, CHROME, seg=16, cell='chrome', ao=False, **kw)
    u0, v0, u1, v1 = G.TEX.uv('gauge')
    n = 16
    V = [(0, 0.062, 0)] + [(r * math.cos(TAU * i / n), 0.062, -r * math.sin(i * TAU / n)) for i in range(n)]
    F = [(0, i + 1, (i + 1) % n + 1) for i in range(n)]
    p.add(V, F, WHITE, pos=(x, y, z), ao=False, **kw,
          uv=lambda fi, ci, v: (u0 + (u1 - u0) * (0.5 + v[0] / (2.08 * r)), v0 + (v1 - v0) * (0.5 - v[2] / (2.08 * r))))


def socket_bulb(p, x, y, z, face, glow=WHITE, r=0.075, socket=True):
    """Chrome lamp cup (optional) + glowing bulb; face = direction the bulb points ('z', 'x', '-x', 'y', '-y')."""
    R = {'z': rot(pitch=90), 'x': rot(roll=-90), '-x': rot(roll=90), 'y': None, '-y': rot(pitch=180)}[face]
    kw = {'R': R} if R is not None else {}
    if socket:
        p.lathe([(r * 1.5, 0), (r * 1.5, r * 0.45), (0, r * 0.45)], x, y, z, CHROME, seg=6, cell='chrome', ao=False,
                caps=False, **kw)
    b = r * 0.45 if socket else -r
    p.lathe([(0.0, b), (r, b + r * 0.6), (r * 0.85, b + r * 1.5), (0.0, b + r * 2.0)], x, y, z, glow, seg=6,
            caps=False, mat=1, cell='glow_w', ao=False, **kw)


# ====================================================================== arch
def arch_parts():
    out = []
    # foot: plinth with pad, bolts + washers, base collar, top guide bushing (around the sliding pole)
    p = Part('arch_foot')
    p.box(0, 0, 0, 0.95, 0.1, 0.95, DARK, bevel=0.035, cell='metal')
    p.box(0, 0.1, 0, 0.74, 0.05, 0.74, '#3a404b', cell='metal')
    for bx in (-0.36, 0.36):  # front bolts only: the back pair is never seen from the chase camera
        bolt(p, bx, 0.1, 0.36, 0.045, 'y', '#c9d3de')
    p.box(0, 0.15, 0, 0.66, 0.09, 0.66, '#3a404b', bevel=0.03, cell='metal')
    p.box(0, 2.38, 0, 0.66, 0.08, 0.66, CHROME, bevel=0.028, cell='chrome')
    p.cyl(0, 2.46, 0, 0.21, 0.07, '#22252b', seg=10, cell='rubber')
    out.append((p, {}, (0.5, 0.72)))
    # sleeve (tint): enamel square tube with two bands, a seam groove and a screwed access plate
    p = Part('arch_sleeve')
    p.box(0, 0.24, 0, 0.56, 2.14, 0.56, WHITE, bevel=0.06, cell='enamel')
    for y in (0.46, 2.12):
        p.box(0, y, 0, 0.585, 0.05, 0.585, '#8f959c', bevel=0.018, cell='satin')
    for s in (-1, 1):
        p.box(s * 0.281, 0.6, 0, 0.012, 1.5, 0.03, '#b9bec4', cell='satin', ao=False)
    p.box(0, 0.62, 0.281, 0.3, 0.52, 0.02, '#e9ecef', bevel=0.012, cell='plate',
          uv=box_uv('plate', 0.3, 0.52, 0.02))
    for bx in (-0.11, 0.11):
        for by in (0.66, 1.1):
            bolt(p, bx, by, 0.291, 0.022, 'z', CHROME, cell='chrome')
    out.append((p, {}, (0.5, 0.72)))
    # collar (tint): glossy band with two grooves
    p = Part('arch_collar')
    p.box(0, 1.5, 0, 0.64, 0.34, 0.64, WHITE, bevel=0.07, cell='gloss')
    for y in (1.56, 1.76):
        p.box(0, y, 0, 0.652, 0.022, 0.652, '#b8b8b8', cell='gloss', ao=False)
    out.append((p, {}, None))
    # pole (unit height, chrome) + clamp collar under the header
    p = Part('arch_pole')
    p.cyl(0, 0, 0, 0.15, 1.0, CHROME, seg=14, caps=False, cell='chrome', ao=False)
    out.append((p, {'unit': 'y'}, None))
    p = Part('arch_pole_top')
    p.cyl(0, -0.2, 0, 0.2, 0.2, CHROME, seg=10, cell='chrome', ao=False)
    p.cyl(0, -0.235, 0, 0.215, 0.035, '#5a616b', seg=10, cell='metal', ao=False)
    bolt(p, 0, -0.1, 0.2, 0.035, 'z', '#5a616b')
    out.append((p, {}, None))
    # header beam (tint), ref width 4.4 (w 3.3 + 1.1), sliced along x; bottom at y 0
    p = Part('arch_beam')
    p.box(0, 0, 0, 4.4, 0.72, 0.86, WHITE, bevel=0.1, seg=2, cell='gloss')
    p.box(0, 0.13, 0.428, 3.86, 0.46, 0.03, '#dcdfe4', bevel=0.012, cell='gloss')  # raised front panel
    p.box(0, 0.13, -0.428, 3.86, 0.46, 0.03, '#dcdfe4', bevel=0.012, cell='gloss')
    p.box(0, 0.7, 0, 4.0, 0.04, 0.5, '#c4c8ce', bevel=0.01, cell='gloss')  # roof seam strip
    out.append((p, {'sx': [2.2, 0.36]}, None))
    # chrome trims: two rods along the front panel edges (unit x)
    p = Part('arch_trim')
    for y in (0.07, 0.65):
        bar(p, 'x', 0, y, 0.44, 0.045, 1.0, CHROME, seg=8, ao=False)
    out.append((p, {'unit': 'x'}, None))
    # end cap (tint = trim colour), right side; mirrored by code for the left
    p = Part('arch_cap')
    p.box(0, -0.06, 0, 0.3, 0.84, 0.96, WHITE, bevel=0.08, cell='gloss')
    p.box(0, 0.12, 0.481, 0.18, 0.4, 0.02, '#5a5d63', cell='louvre', ao=False, uv=box_uv('louvre', 0.18, 0.4, 0.02))
    bolt(p, 0.151, 0.36, 0.0, 0.05, 'x', CHROME, cell='chrome')
    p.box(0, -0.1, 0, 0.34, 0.06, 1.0, '#9aa0a8', bevel=0.02, cell='metal')
    out.append((p, {}, None))
    # light channel under the beam (unit x, dark) + its diffuser strip (glow, tint = light colour)
    p = Part('arch_light_housing')
    p.box(0, -0.07, 0, 1.0, 0.07, 0.5, '#24272d', cell='metal', ao=False)
    out.append((p, {'unit': 'x'}, None))
    p = Part('arch_light')
    p.box(0, -0.085, 0, 1.0, 0.02, 0.38, WHITE, mat=1, cell='glow_w', ao=False)
    out.append((p, {'unit': 'x'}, None))
    # sign board (ref sign 2.64 x 1.32; code scales x/y by sw / 2.64): back box, chrome bezel around the sign,
    # L brackets onto the beam and two goose-neck sign lamps on top. Origin: bottom centre (= beam top).
    sw, sh = 2.64, 1.32
    p = Part('arch_board')
    p.box(0, 0.0, -0.02, sw + 0.3, sh + 0.3, 0.18, '#232836', bevel=0.09, cell='satin')
    fr, dz = 0.085, 0.11
    p.box(0, 0.05, dz, sw + 0.22, fr, 0.08, CHROME, bevel=0.025, cell='chrome', ao=False)
    p.box(0, 0.15 + sh + 0.0, dz, sw + 0.22, fr, 0.08, CHROME, bevel=0.025, cell='chrome', ao=False)
    for s in (-1, 1):
        p.box(s * (sw / 2 + 0.065), 0.1, dz, fr, sh + 0.1, 0.08, CHROME, bevel=0.025, cell='chrome', ao=False)
        p.box(s * sw * 0.3, -0.12, -0.16, 0.2, 0.36, 0.06, '#3a404b', bevel=0.02, cell='metal', ao=False)
        bolt(p, s * sw * 0.3, 0.12, -0.19, 0.03, '-z', STEEL)
        # goose-neck lamp: arm + shade with a glowing lens facing down onto the sign
        bar(p, 'z', s * 0.95, sh + 0.33, 0.05, 0.025, 0.4, '#3a404b', seg=5, cell='metal', ao=False)
        p.lathe([(0.04, 0), (0.12, -0.02), (0.14, -0.1), (0, -0.1)], s * 0.95, sh + 0.42, 0.27, '#3a404b',
                seg=7, cell='metal', ao=False, R=rot(pitch=-35))
        p.cyl(s * 0.95, sh + 0.31, 0.3, 0.11, 0.012, '#fff1cf', seg=7, mat=1, cell='glow_w', ao=False, R=rot(pitch=-35))
    out.append((p, {}, None))
    return out


# ====================================================================== generic small parts
def small_parts():
    out = []
    p = Part('rod')  # unit chrome rod along x, radius 1 (code scales (L, r, r))
    bar(p, 'x', 0, 0, 0, 1.0, 1.0, CHROME, seg=10, ao=False)
    out.append((p, {'unit': 'x'}, None))
    p = Part('rod_dark')
    bar(p, 'x', 0, 0, 0, 1.0, 1.0, '#3a404b', seg=10, cell='metal', ao=False)
    out.append((p, {'unit': 'x'}, None))
    p = Part('bulb_socket')  # faces +z
    socket_bulb(p, 0, 0, 0, 'z')
    out.append((p, {}, None))
    p = Part('lamp_dome')  # signal lamp: chrome bezel + glow dome, facing +z (glow tint)
    p.cyl(0, 0, 0, 0.13, 0.05, CHROME, seg=12, cell='chrome', ao=False, R=rot(pitch=90))
    p.lathe([(0.1, 0), (0.095, 0.04), (0.07, 0.08), (0, 0.1)], 0, 0, 0.05, WHITE, seg=10, mat=1, cell='glow_w',
            ao=False, R=rot(pitch=90))
    out.append((p, {}, None))
    p = Part('knob')  # control knob facing +z (tint body), chrome skirt
    p.cyl(0, 0, 0, 0.15, 0.03, CHROME, seg=10, cell='chrome', ao=False, R=rot(pitch=90))
    p.lathe([(0.12, 0.03), (0.12, 0.1), (0.1, 0.14), (0, 0.14)], 0, 0, 0, WHITE, seg=10, cell='gloss', ao=False,
            R=rot(pitch=90))
    p.box(0, -0.02, 0.15, 0.03, 0.1, 0.02, '#ffffff', cell='gloss', ao=False)
    out.append((p, {}, None))
    p = Part('gauge')  # round dial facing +z with chrome bezel (r 0.13)
    gauge_dial(p, 0, 0, 0)
    out.append((p, {}, None))
    p = Part('flame')  # glow tongue (tint)
    p.lathe([(0, 0), (0.16, 0.06), (0.15, 0.18), (0.08, 0.34), (0, 0.46)], 0, 0, 0, WHITE, seg=5, mat=1,
            cell='glow_w', ao=False)
    out.append((p, {}, None))
    p = Part('flame_core')
    p.lathe([(0, 0), (0.08, 0.05), (0.06, 0.18), (0, 0.3)], 0, 0, 0, WHITE, seg=5, mat=1, cell='glow_w', ao=False)
    out.append((p, {}, None))
    p = Part('vent')  # unit x louvre strip facing +z (tint), 0.34 tall; slots stretch along x only
    p.box(0, 0, 0, 1.0, 0.34, 0.04, WHITE, cell='louvre', ao=False, uv=box_uv('louvre', 1.0, 0.34, 0.04, ku=0.999))
    out.append((p, {'unit': 'x'}, None))
    p = Part('stripe_panel')  # yellow/black hazard decal plate 1 x 1 facing +z
    p.box(0, -0.5, 0, 1.0, 1.0, 0.03, WHITE, bevel=0.012, cell='stripe_hz', ao=False,
          uv=box_uv('stripe_hz', 1.0, 1.0, 0.03))
    out.append((p, {}, None))
    return out


# ====================================================================== stations
def grill_parts():
    out = []
    # bed: ref w 3.3 / len 4 (pan 3.5 x 4.3), centred on z; coal plane (runtime) at y 0.1 shows inside the pan
    W, D = 3.5, 4.3
    p = Part('grill_bed')
    p.box(0, 0, 0, W, 0.06, D, IRON, bevel=0.02, cell='metal')
    for s in (-1, 1):
        p.box(0, 0, s * (D / 2 - 0.06), W - 0.4, 0.15, 0.12, '#33363d', bevel=0.03, cell='metal')  # front/back lips
        # side channel rails with a top cap, end plates and corner brackets
        x = s * (W / 2 - 0.12)
        p.box(x, 0, 0, 0.27, 0.3, D, GUN, bevel=0.05, cell='brushed', uv=box_uv('brushed', 0.27, 0.3, D))
        p.box(x, 0.3, 0, 0.3, 0.035, D + 0.02, '#8d96a2', bevel=0.012, cell='metal')
        for zz in (-1, 1):
            p.box(x, 0, zz * (D / 2 - 0.05), 0.33, 0.34, 0.12, '#1f2126', bevel=0.03, cell='metal')
            bolt(p, x + s * 0.165, 0.2, zz * (D / 2 - 0.05), 0.035, 'x' if s > 0 else '-x')
        # burner manifold pipe along the inside of each rail
        bar(p, 'z', s * (W / 2 - 0.3), 0.08, 0, 0.045, D - 0.3, '#6b4a2e', seg=8, cell='metal')
    out.append((p, {'sx': [W / 2, 0.5], 'sz': [D / 2, 0.45]}, (0.3, 0.8)))
    # accent strip on the rails' outer faces (tint: station colour)
    p = Part('grill_accent')
    for s in (-1, 1):
        p.box(s * (W / 2 + 0.017), 0.1, 0, 0.012, 0.09, D - 0.4, WHITE, cell='gloss', ao=False)
    out.append((p, {'sx': [W / 2, 0.5], 'sz': [D / 2, 0.45]}, None))
    # grate bar (unit x): cast-iron bar with a hot highlighted top edge
    p = Part('grill_bar')
    bar(p, 'x', 0, 0, 0, 0.055, 1.0, '#33363d', seg=6, cell='metal', ao=False, phase=math.pi / 6)
    p.box(0, 0.038, 0, 1.0, 0.018, 0.05, '#8a909a', cell='metal', ao=False)
    out.append((p, {'unit': 'x'}, None))
    # longitudinal grate support (unit z)
    p = Part('grill_support')
    p.box(0, 0, 0, 0.1, 0.08, 1.0, '#25282e', cell='metal', ao=False)
    out.append((p, {'unit': 'z'}, None))
    return out


def melter_parts():
    out = []
    # salamander housing, ref width 3.6 (w 3.3 + 0.3), depth 1.7; bottom at y 0
    W, D = 3.6, 1.7
    p = Part('melter')
    p.box(0, 0, 0, W, 0.55, D, '#ffc21f', bevel=0.11, seg=2, cell='gloss')
    p.box(0, 0.38, D / 2 - 0.01, W - 0.3, 0.08, 0.04, CHROME, bevel=0.02, cell='chrome', ao=False)
    p.box(0, -0.04, 0, W - 0.1, 0.07, D - 0.1, '#9aa3ad', bevel=0.025, cell='brushed',
          uv=box_uv('brushed', W, 0.07, D))
    for s in (-1, 1):
        # end plates with louvres and a chrome carry handle
        p.box(s * (W / 2 + 0.005), 0.08, 0, 0.03, 0.38, 1.2, '#e0a412', bevel=0.01, cell='louvre',
              uv=box_uv('louvre', 0.03, 0.38, 1.2))
        bar(p, 'z', s * (W / 2 + 0.16), 0.3, 0, 0.035, 0.8, CHROME, seg=8)
        for zz in (-0.4, 0.4):
            bar(p, 'x', s * (W / 2 + 0.08), 0.3, zz, 0.03, 0.16, CHROME, seg=6)
    # control corner: dial + red indicator
    p.box(1.42, 0.08, D / 2 + 0.005, 0.34, 0.26, 0.03, '#2b2f37', bevel=0.02, cell='satin', ao=False)
    p.cyl(1.36, 0.21, D / 2 + 0.02, 0.07, 0.05, '#1c2030', seg=12, cell='gloss', R=rot(pitch=90))
    p.cyl(1.52, 0.21, D / 2 + 0.02, 0.035, 0.03, '#ff3b30', seg=8, mat=1, cell='glow_w', ao=False, R=rot(pitch=90))
    out.append((p, {'sx': [W / 2, 0.45]}, None))
    # heat lamp: reflector + ribbed rim + glowing element (origin = housing bottom)
    p = Part('melter_lamp')
    p.lathe([(0.26, -0.2), (0.34, -0.02), (0.3, 0.0), (0, 0.0)], 0, 0, 0, '#3a3f48', seg=10, cell='metal', ao=False)
    p.lathe([(0.35, -0.03), (0.35, 0.0)], 0, 0, 0, CHROME, seg=10, cell='chrome', ao=False)
    p.lathe([(0, -0.23), (0.22, -0.2), (0.25, -0.18)], 0, 0, 0, '#ff9a3a', seg=12, mat=1, cell='glow_w', ao=False)
    p.lathe([(0, -0.215), (0.12, -0.2)], 0, 0, 0, '#ffe2a6', seg=10, mat=1, cell='glow_w', ao=False)
    out.append((p, {}, None))
    p = Part('cheese_drip')  # teardrop of melted cheese (origin top)
    p.lathe([(0.0, 0.0), (0.07, -0.02), (0.06, -0.2), (0.075, -0.3), (0.06, -0.38), (0, -0.42)], 0, 0, 0,
            '#ffcf33', seg=8, cell='gloss', ao=False)
    out.append((p, {}, None))
    # cheese wedge mascot with punched holes (origin: base centre)
    p = Part('cheese_wedge')
    D2 = 0.9
    V = [(-0.8, 0, -D2 / 2), (0.8, 0, -D2 / 2), (0.8, 0.55, -D2 / 2), (-0.8, 0, D2 / 2), (0.8, 0, D2 / 2), (0.8, 0.55, D2 / 2)]
    F = [(3, 4, 5), (1, 0, 2), (0, 3, 5, 2), (4, 1, 2, 5), (0, 1, 4, 3)]
    cols = ['#ffcc2e', '#ffcc2e', '#ffd84a', '#f2b51a', '#e2a512']
    p.add(V, F, cols, cell='gloss', bevel=0.05, seg=2)
    for x, y, r in ((0.32, 0.2, 0.09), (0.58, 0.12, 0.07), (0.05, 0.07, 0.06), (0.62, 0.36, 0.05)):
        p.cyl(x, y, D2 / 2 - 0.02, r, 0.04, '#d38a0c', seg=10, cell='satin', ao=False, R=rot(pitch=90))
    for x, z in ((0.1, -0.1), (-0.35, 0.15), (0.45, 0.05)):
        p.cyl(x, 0.55 * (x + 0.8) / 1.6 - 0.02, z, 0.06, 0.04, '#d38a0c', seg=8, cell='satin', ao=False,
              R=rot(roll=math.degrees(math.atan2(0.55, 1.6))))
    out.append((p, {}, None))
    return out


def ketchup_parts():
    out = []
    # upside-down squeeze bottle, origin = nozzle tip (stream origin); header bottom at +1.0
    p = Part('ketchup_bottle')
    p.lathe([(0.0, 0.0), (0.05, 0.0), (0.07, 0.04), (0.1, 0.26), (0.15, 0.4)], 0, 0, 0, '#fff6ee', seg=12,
            cell='gloss')
    p.lathe([(0.065, 0.02), (0.075, 0.08)], 0, 0, 0, '#e3261b', seg=10, cell='gloss', caps=False)
    # flip cap: ribbed skirt + hinge
    p.lathe([(0.15, 0.38), (0.36, 0.42), (0.41, 0.5), (0.41, 0.7), (0.43, 0.74)], 0, 0, 0, '#ffffff', seg=18,
            cell='gloss')
    for i in range(8):
        a = TAU * i / 8
        p.box(0.405 * math.cos(a), 0.5, -0.405 * math.sin(a), 0.04, 0.18, 0.04, '#e9e2da', cell='gloss', ao=False)
    p.box(0, 0.62, -0.42, 0.24, 0.12, 0.08, '#ece6de', bevel=0.03, cell='gloss')
    # body: shoulder, grip waist, shoulder bead, dome
    prof = [(0.42, 0.74), (0.62, 0.86), (0.82, 1.08), (0.88, 1.4), (0.86, 1.75), (0.82, 2.0), (0.86, 2.25),
            (0.89, 2.6), (0.88, 3.2), (0.82, 3.5), (0.62, 3.66), (0.3, 3.72), (0.0, 3.73)]
    p.lathe(prof, 0, 0, 0, '#e3261b', seg=20, cell='gloss')
    # chrome clamp bands under and over the header, with bolt tabs
    for y in (0.86, 1.74):
        r = 0.885 if y > 1 else 0.86
        p.lathe([(r, y), (r + 0.04, y + 0.02), (r + 0.04, y + 0.12), (r, y + 0.14)], 0, 0, 0, CHROME, seg=20,
                cell='chrome', caps=False)
        for s in (-1, 1):
            p.box(s * (r + 0.07), y + 0.01, 0, 0.1, 0.12, 0.14, CHROME, bevel=0.02, cell='chrome')
            bolt(p, s * (r + 0.12), y + 0.07, 0, 0.03, 'x' if s > 0 else '-x', '#9aa4b0')
    out.append((p, {}, None))
    return out


def dispenser_parts():
    out = []
    BW, D = 2.8, 1.6
    # body (tint): rounded box with a tapered lower funnel; local origin = hopper group origin
    p = Part('hopper_body')
    p.box(0, -0.1, 0, BW, 0.9, D, WHITE, bevel=0.2, seg=2, cell='enamel')
    p.box(0, -0.45, 0, BW - 0.2, 0.42, D - 0.2, WHITE, bevel=0.1, seg=2, cell='enamel')
    out.append((p, {'sx': [BW / 2, 0.38]}, None))
    # band (tint: station colour) + lid rim
    p = Part('hopper_band')
    p.box(0, -0.52, 0, BW + 0.06, 0.2, D + 0.06, WHITE, bevel=0.06, cell='gloss')
    p.box(0, 0.78, 0, BW + 0.08, 0.1, D + 0.08, WHITE, bevel=0.04, cell='gloss')
    out.append((p, {'sx': [BW / 2, 0.38]}, None))
    # trims: chrome lid with hinge + handle, corner rivets, gasket line
    p = Part('hopper_trim')
    p.box(0, 0.88, 0, BW - 0.1, 0.07, D - 0.08, '#dfe5ec', bevel=0.03, cell='brushed', uv=box_uv('brushed', BW, 0.07, D))
    bar(p, 'x', 0, 0.94, -D / 2 + 0.1, 0.05, BW - 0.6, CHROME, seg=8)
    bar(p, 'x', 0, 1.02, D / 2 - 0.12, 0.035, BW * 0.4, CHROME, seg=8)
    for s in (-1, 1):
        p.box(s * BW * 0.2, 0.9, D / 2 - 0.12, 0.05, 0.12, 0.05, CHROME, cell='chrome')
        for y in (-0.25, 0.55):
            bolt(p, s * (BW / 2 - 0.16), y, D / 2 + 0.0, 0.03, 'z', CHROME, cell='chrome')
    p.box(0, -0.43, 0, BW + 0.005, 0.02, D + 0.005, '#24262b', cell='rubber', ao=False)
    out.append((p, {'sx': [BW / 2, 0.38]}, None))
    # window: chrome bezel + glass with food inside (fixed size, faces +z, centred at its origin)
    p = Part('hopper_window')
    ww, wh = 1.06, 0.92
    p.box(0, -wh / 2 - 0.06, 0, ww + 0.12, wh + 0.12, 0.06, CHROME, bevel=0.04, seg=2, cell='chrome')
    u0, v0, u1, v1 = G.TEX.uv('glass_food')
    V = [(-ww / 2, -wh / 2, 0.035), (ww / 2, -wh / 2, 0.035), (ww / 2, wh / 2, 0.035), (-ww / 2, wh / 2, 0.035)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    p.add(V, [(0, 1, 2, 3)], WHITE, uv=lambda fi, ci, v: uvs[ci], ao=False)
    for s in (-1, 1):
        for t in (-1, 1):
            bolt(p, s * (ww / 2 + 0.02), t * (wh / 2 + 0.02), 0.03, 0.022, 'z', '#9aa4b0')
    out.append((p, {}, None))
    # chute: steel funnel, flange with bolts, valve body, glass drop tube (origin = hopper origin, x 0)
    p = Part('hopper_chute')
    p.lathe([(0.24, -1.0), (0.42, -0.45)], 0, 0, 0, STEEL, seg=12, cell='brushed', caps=False)
    p.cyl(0, -1.08, 0, 0.3, 0.09, '#3a404b', seg=12, cell='metal')
    for i in range(4):
        a = TAU * i / 4 + 0.4
        bolt(p, 0.26 * math.cos(a), -0.99, -0.26 * math.sin(a), 0.022, 'y', CHROME, cell='chrome')
    p.box(0.27, -1.08, 0, 0.12, 0.09, 0.1, '#e5322b', bevel=0.02, cell='gloss')  # valve lever
    p.lathe([(0.24, -1.5), (0.24, -1.1)], 0, 0, 0, WHITE, seg=14, cell='glass', caps=False,
            uv=None)
    out.append((p, {}, None))
    p = Part('hopper_ring')  # tint: station colour
    p.torus(0, -1.48, 0, 0.255, 0.045, WHITE, seg=14, seg2=6, cell='gloss')
    out.append((p, {}, None))
    return out


def dgrill_parts():
    out = []
    W, D = 3.2, 4.0  # lid ref (w - 0.1, len); local origin = lid group origin
    p = Part('dg_lid')
    p.box(0, -0.42, 0, W, 0.44, D, '#3a3f48', bevel=0.16, seg=2, cell='brushed', uv=box_uv('brushed', W, 0.44, D))
    for k in range(5):
        z = -D / 2 + 0.55 + k * (D - 1.1) / 4
        p.box(0, 0.02, z, W - 0.7, 0.06, 0.12, '#565d68', bevel=0.025, cell='metal')
    for s in (-1, 1):  # hinge knuckles at the back
        bar(p, 'x', s * (W / 2 - 0.45), 0.0, -D / 2 - 0.02, 0.09, 0.4, '#24262b', seg=10, cell='metal')
    out.append((p, {'sx': [W / 2, 0.45], 'sz': [D / 2, 0.45]}, None))
    p = Part('dg_panel')  # tint orange
    p.box(0, 0.02, 0, W - 0.3, 0.12, D - 0.3, WHITE, bevel=0.05, cell='gloss')
    out.append((p, {'sx': [W / 2, 0.45], 'sz': [D / 2, 0.45]}, None))
    p = Part('dg_glow')
    p.box(0, -0.45, 0, W - 0.5, 0.03, D - 0.4, WHITE, mat=1, cell='glow_w', ao=False)
    out.append((p, {'sx': [W / 2, 0.45], 'sz': [D / 2, 0.45]}, None))
    p = Part('dg_bracket')  # handle bracket at the lid front (origin on the lid front edge)
    p.box(0, -0.18, 0.09, 0.1, 0.26, 0.18, CHROME, bevel=0.03, cell='chrome')
    p.box(0, -0.06, 0.0, 0.16, 0.12, 0.04, '#3a3f48', bevel=0.01, cell='metal')
    out.append((p, {}, None))
    return out


def toaster_parts():
    out = []
    W, D = 3.7, 4.3  # tunnel ref (w + 0.4, len + 0.3); bottom at y 0
    p = Part('toaster_tunnel')
    p.box(0, 0, 0, W, 1.1, D, '#e9eef3', bevel=0.4, seg=2, cell='chrome')
    p.box(0, 0.22, 0, W + 0.04, 0.17, D + 0.04, '#e21e3c', bevel=0.06, cell='gloss')
    for s in (-1, 1):  # bread slots: chrome lip + dark well
        p.box(s * 0.66, 1.07, 0, 1.12, 0.045, D - 0.5, '#c8d0d8', bevel=0.02, cell='chrome', ao=False)
        p.box(s * 0.66, 1.09, 0, 1.0, 0.04, D - 0.64, '#17181c', cell='rubber', ao=False)
    # browning dial + crumb tray handle on the front face
    p.cyl(1.25, 0.6, D / 2 - 0.02, 0.17, 0.08, '#24262b', seg=16, cell='gloss', R=rot(pitch=90))
    p.cyl(1.25, 0.6, D / 2 + 0.06, 0.1, 0.06, '#e21e3c', seg=12, cell='gloss', R=rot(pitch=90))
    p.box(-1.1, 0.5, D / 2 - 0.05, 0.6, 0.1, 0.14, '#24262b', bevel=0.04, cell='gloss')
    for s in (-1, 1):  # feet / mounting brackets toward the arch posts
        p.box(s * (W / 2 - 0.3), -0.08, 0, 0.3, 0.12, D - 0.4, '#24262b', bevel=0.04, cell='rubber')
    out.append((p, {'sx': [W / 2, 0.5], 'sz': [D / 2, 0.5]}, None))
    p = Part('toaster_coil')  # unit x: glowing zig-zag element under the tunnel
    n = 8
    for i in range(n):
        x0 = -0.5 + i / n
        p.box(x0 + 0.5 / n, 0.0, 0, 1.0 / n * 0.62, 0.04, 0.09, WHITE, mat=1, cell='glow_w', ao=False,
              R=rot(yaw=35 if i % 2 else -35))
    out.append((p, {'unit': 'x'}, None))
    p = Part('toaster_lever')  # side lever (origin at the tunnel side face, pointing +x)
    p.box(0.03, -0.35, 0, 0.06, 0.7, 0.16, '#17181c', bevel=0.02, cell='rubber')
    p.box(0.14, -0.05, 0, 0.2, 0.08, 0.08, CHROME, bevel=0.02, cell='chrome')
    p.box(0.3, -0.14, 0, 0.18, 0.26, 0.3, '#24262b', bevel=0.08, cell='gloss')
    out.append((p, {}, None))
    p = Part('toaster_base')  # floor heat plate ref (3.4, 4.3)
    p.box(0, 0, 0, 3.4, 0.07, 4.3, '#3a3f48', bevel=0.025, cell='brushed', uv=box_uv('brushed', 3.4, 0.07, 4.3))
    for s in (-1, 1):
        p.box(s * 1.62, 0, 0, 0.16, 0.12, 4.3, '#24262b', bevel=0.03, cell='metal')
    out.append((p, {'sx': [1.7, 0.4], 'sz': [2.15, 0.3]}, (0.2, 0.85)))
    return out


def slicer_parts():
    out = []
    W, D = 3.6, 3.2  # box ref (w + 0.3, len * 0.8); bottom at y 0
    p = Part('slicer_box')
    p.box(0, 0, 0, W, 1.55, D, '#f4f7fa', bevel=0.3, seg=3, cell='enamel')
    p.box(0, -0.03, 0, W + 0.04, 0.24, D + 0.04, '#22a447', bevel=0.08, cell='gloss')
    p.box(0, 1.43, 0, W - 0.8, 0.14, D - 0.8, '#dfe6ec', bevel=0.05, cell='gloss')  # top service lid
    for s in (-1, 1):
        p.box(s * (W / 2 + 0.005), 0.45, 0, 0.03, 0.6, 1.4, '#cfd8e0', bevel=0.01, cell='louvre',
              uv=box_uv('louvre', 0.03, 0.6, 1.4))
        # green status lamps on the front corners
        p.lathe([(0, 0), (0.1, 0.0), (0.1, 0.05), (0.07, 0.12), (0, 0.14)], s * (W / 2 - 0.2), 1.55, D / 2 - 0.2,
                '#43ff7a', seg=8, mat=1, cell='glow_w', ao=False)
    # control strip (right front): two green buttons + a red stop
    p.box(1.25, 0.32, D / 2 + 0.005, 0.6, 0.3, 0.04, '#2b2f37', bevel=0.02, cell='satin', ao=False)
    for i, c in enumerate(('#43ff7a', '#43ff7a', '#ff3b30')):
        p.cyl(1.07 + i * 0.18, 0.47, D / 2 + 0.03, 0.055, 0.04, c, seg=10, mat=1, cell='glow_w', ao=False,
              R=rot(pitch=90))
    out.append((p, {'sx': [W / 2, 0.55], 'sz': [D / 2, 0.45]}, None))
    # porthole: chrome bezel + rubber gasket + dark drum cavity (origin = window centre on the box front)
    p = Part('slicer_port')
    p.torus(0, 0, 0.02, 0.6, 0.07, CHROME, seg=20, seg2=4, cell='chrome', R=rot(pitch=90))
    p.torus(0, 0, 0.0, 0.52, 0.035, '#1b1d22', seg=16, seg2=3, cell='rubber', R=rot(pitch=90))
    p.lathe([(0.52, 0.0), (0.5, -0.3), (0.0, -0.3)], 0, 0, 0, '#3d434c', seg=16, cell='metal', caps=False,
            R=rot(pitch=90))
    for i in range(6):
        a = TAU * i / 6 + 0.2
        bolt(p, 0.6 * math.cos(a), 0.6 * math.sin(a), 0.07, 0.025, 'z', '#9aa4b0')
    out.append((p, {}, None))
    # veggie cutting disc (animated, rotates about z): slotted plate + green hub, no blades sticking out
    p = Part('slicer_disc')
    p.cyl(0, 0, -0.025, 0.44, 0.05, '#e9eef3', seg=20, cell='chrome', R=rot(pitch=90))
    for i in range(3):
        a = TAU * i / 3
        p.box(0.25 * math.cos(a), 0.25 * math.sin(a) - 0.02, 0.026, 0.26, 0.04, 0.01, '#2a2d33', cell='rubber',
              ao=False, R=rot(roll=math.degrees(a)))
    p.cyl(0, 0, 0.0, 0.13, 0.08, '#22a447', seg=12, cell='gloss', R=rot(pitch=90))
    p.cyl(0, 0, 0.08, 0.05, 0.03, CHROME, seg=8, cell='chrome', R=rot(pitch=90))
    out.append((p, {}, None))
    # feed chute (top, origin at the box top)
    p = Part('slicer_chute')
    p.cyl(0, 0, 0, 0.32, 0.12, '#22a447', seg=16, cell='gloss')
    p.lathe([(0.26, 0.12), (0.28, 0.55), (0.34, 0.6), (0.3, 0.6), (0.2, 0.2)], 0, 0, 0, '#f4f7fa', seg=16,
            cell='enamel', caps=False)
    p.cyl(0, 0.62, 0, 0.27, 0.12, '#22a447', seg=16, cell='gloss')
    out.append((p, {}, None))
    return out


def bbq_parts():
    out = []
    dw = 3.4  # drum length; origin at (0, H, z); code scales x by dw / 3.4
    p = Part('bbq_smoker')
    cy = -0.45
    # drum along x
    bar(p, 'x', 0, cy, 0, 0.92, dw, '#1e1f22', seg=20, cell='metal')
    for s in (-1, 1):
        bar(p, 'x', s * dw / 2, cy, 0, 0.97, 0.13, '#7a3218', seg=20, cell='gloss')  # end rings (enamel)
        bar(p, 'x', s * (dw / 2 + 0.07), cy, 0, 0.6, 0.03, '#2a2b2f', seg=20, cell='metal')
        bar(p, 'x', s * dw * 0.3, cy, 0, 0.935, 0.06, '#5a5d63', seg=20, cell='metal')
    # lid seam + hinges at the back top
    bar(p, 'x', 0, cy + 0.2, 0.9, 0.025, dw - 0.3, '#0f1012', seg=6, cell='rubber', ao=False)
    for s in (-1, 1):
        bar(p, 'x', s * 0.9, cy + 0.6, -0.72, 0.08, 0.3, '#5a5d63', seg=10, cell='metal')
    # handle: standoffs + wooden grip
    for s in (-1, 1):
        bar(p, 'y', s * dw * 0.27, 0.53, 0.5, 0.035, 0.24, CHROME, seg=8)
    wrap_cyl(p, -dw * 0.3, 0.65, 0.5, 0.07, dw * 0.6, '#ffffff', 'wood', seg=10, R=rot(roll=-90))
    # chimney: flange, stack with a band, damper + rain cap on legs
    p.cyl(-0.8, 0.02, 0, 0.36, 0.1, '#2a2b2f', seg=16, cell='metal')
    p.cyl(-0.8, 0.1, 0, 0.25, 1.22, '#1e1f22', seg=16, r2=0.24, cell='metal')
    p.cyl(-0.8, 0.85, 0, 0.27, 0.08, '#7a3218', seg=16, cell='gloss')
    bar(p, 'z', -0.8, 0.6, 0.22, 0.02, 0.22, CHROME, seg=6)
    p.box(-0.8, 0.56, 0.33, 0.14, 0.08, 0.04, '#e5322b', bevel=0.015, cell='gloss')
    for i in range(3):
        a = TAU * i / 3
        bar(p, 'y', -0.8 + 0.2 * math.cos(a), 1.4, -0.2 * math.sin(a), 0.02, 0.16, '#3a3d43', seg=5, cell='metal')
    p.lathe([(0.0, 1.62), (0.42, 1.48), (0.4, 1.45), (0.0, 1.5)], -0.8, 0, 0, '#2a2b2f', seg=16, cell='metal')
    # thermometer on top (pitched toward the camera, clear of the sign)
    p.cyl(1.0, 0.42, 0.2, 0.05, 0.12, CHROME, seg=8, cell='chrome', R=rot(pitch=40))
    gauge_dial(p, 1.0, 0.5, 0.3, r=0.15, R=rot(pitch=40))
    # nozzle + valve under the drum; firebox glow slit
    p.lathe([(0.06, -1.38), (0.22, -0.95), (0.28, -0.88)], 0, 0, 0, '#3a3f48', seg=14, cell='metal')
    p.cyl(0, -1.0, 0, 0.12, 0.12, '#7a3218', seg=10, cell='gloss', r2=0.1)
    p.box(0.2, -1.0, 0, 0.18, 0.06, 0.06, CHROME, cell='chrome')
    p.box(0, -1.3, 0, dw * 0.7, 0.04, 0.5, '#ff5a1a', mat=1, cell='glow_w', ao=False)
    # side firebox (offset smoker silhouette) with a draft wheel
    p.box(-dw / 2 - 0.42, -1.05, 0, 0.7, 0.78, 0.86, '#1e1f22', bevel=0.06, cell='metal')
    p.box(-dw / 2 - 0.42, -0.92, 0.435, 0.5, 0.36, 0.02, '#ff6a1a', mat=1, cell='glow_w', ao=False)
    p.box(-dw / 2 - 0.42, -0.94, 0.44, 0.56, 0.4, 0.02, '#2a2b2f', bevel=0.01, cell='metal')
    for k in range(2):
        p.box(-dw / 2 - 0.42, -0.86 + k * 0.17, 0.455, 0.48, 0.03, 0.02, '#3a3d43', cell='metal', ao=False)
    out.append((p, {}, None))
    return out


def printer_parts():
    out = []
    p = Part('printer_head')  # origin (0, H, z); hangs under the header
    p.lathe([(0.0, -0.55), (0.74, -0.55), (0.72, -0.4), (0.6, -0.1), (0.4, 0.0), (0.0, 0.02)], 0, 0, 0, '#eef3fb',
            seg=18, cell='gloss')
    p.lathe([(0.735, -0.5), (0.735, -0.44)], 0, 0, 0, '#16224a', seg=18, cell='gloss', caps=False)
    p.lathe([(0.6, -0.58), (0.62, -0.55), (0.62, -0.6)], 0, 0, 0, '#2ff3ff', seg=18, mat=1, cell='glow_w', ao=False)
    p.lathe([(0.0, -0.95), (0.08, -0.9), (0.2, -0.62), (0.4, -0.55), (0.0, -0.55)], 0, 0, 0, '#c9d3de', seg=16,
            cell='chrome')
    p.lathe([(0.0, -1.02), (0.06, -0.95), (0.0, -0.95)], 0, 0, 0, '#ff3fd2', seg=10, mat=1, cell='glow_w', ao=False)
    p.torus(0, -0.75, 0, 0.32, 0.03, '#2ff3ff', seg=18, seg2=4, mat=1, cell='glow_w', ao=False)
    # front screen
    u0, v0, u1, v1 = G.TEX.uv('screen')
    V = [(-0.3, -0.42, 0.66), (0.3, -0.42, 0.66), (0.3, -0.12, 0.52), (-0.3, -0.12, 0.52)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    p.add(V, [(0, 1, 2, 3)], WHITE, uv=lambda fi, ci, v: uvs[ci], mat=1, ao=False)
    # gantry rails to the header + cable loop
    for s in (-1, 1):
        p.box(s * 0.55, -0.12, 0, 0.12, 0.2, 0.6, '#c9d3de', bevel=0.03, cell='chrome')
    p.torus(0.62, -0.25, -0.3, 0.22, 0.03, '#16224a', seg=12, seg2=4, cell='rubber', R=rot(roll=90))
    out.append((p, {}, None))
    p = Part('printer_pad')  # floor glow rings (station identity, origin on the belt)
    for r0, r1, c in ((0.7, 0.86, '#2ff3ff'), (0.3, 0.38, '#ff3fd2')):
        n = 40
        V = []
        for i in range(n):
            a = TAU * i / n
            V += [(r0 * math.cos(a), 0, -r0 * math.sin(a)), (r1 * math.cos(a), 0, -r1 * math.sin(a))]
        F = [(2 * i, 2 * ((i + 1) % n), 2 * ((i + 1) % n) + 1, 2 * i + 1) for i in range(n)]
        p.add(V, F, c, pos=(0, 0.02, 0), mat=1, cell='glow_w', ao=False)
    out.append((p, {}, None))
    p = Part('printer_led')  # post LED strip (2.0 tall, glow) in a chrome channel
    p.box(0, 0, 0, 0.1, 2.0, 0.08, CHROME, bevel=0.02, cell='chrome')
    p.box(0, 0.04, 0.04, 0.05, 1.92, 0.02, '#2ff3ff', mat=1, cell='glow_w', ao=False)
    out.append((p, {}, None))
    return out


# ====================================================================== gates
def gate_parts():
    out = []
    h = 3.3
    p = Part('gate_foot')
    p.box(0, 0, 0, 0.72, 0.1, 0.82, DARK, bevel=0.035, cell='metal')
    p.box(0, 0.1, 0, 0.52, 0.05, 0.64, '#3a404b', bevel=0.02, cell='metal')
    for bx in (-0.26, 0.26):
        for bz in (-0.31, 0.31):
            bolt(p, bx, 0.1, bz, 0.035, 'y')
    out.append((p, {}, (0.4, 0.7)))
    for good in (True, False):
        p = Part('gate_post_good' if good else 'gate_post_bad')
        pw, pd = 0.38, 0.5
        if good:
            p.box(0, 0.12, 0, pw, h - 0.24, pd, WHITE, bevel=0.1, seg=2, cell='gloss')
        else:
            p.box(0, 0.12, 0, pw, h - 0.24, pd, WHITE, bevel=0.1, seg=2, cell='stripe_rk',
                  uv=box_uv('stripe_rk', pw, (h - 0.24) / 3.2, pd))
        # chrome edge rails on the camera side + top cap + base shoe
        for s in (-1, 1):
            bar(p, 'y', s * (pw / 2 - 0.02), h / 2, pd / 2 - 0.02, 0.035, h - 0.5, CHROME, seg=8)
        p.box(0, h - 0.13, 0, pw + 0.07, 0.15, pd + 0.07, CHROME, bevel=0.05, cell='chrome')
        p.box(0, 0.1, 0, pw + 0.08, 0.14, pd + 0.08, '#2b2f37', bevel=0.04, cell='metal')
        # marquee bulbs in chrome sockets on the inner face (-x); glow tint at runtime
        y = 0.5
        while y < h - 0.3:
            socket_bulb(p, -pw / 2, y, 0.05, '-x')
            y += 0.45
        out.append((p, {}, (0.4, 0.75)))
    p = Part('gate_beam')  # tint; ref width 3.5 (w + 0.1); bottom at y 0
    p.box(0, 0, 0, 3.5, 0.42, 0.56, WHITE, bevel=0.13, seg=2, cell='gloss')
    p.box(0, 0.06, 0.275, 3.1, 0.3, 0.02, '#e4e6ea', bevel=0.01, cell='gloss', ao=False)
    p.box(0, -0.04, 0, 3.0, 0.05, 0.44, '#2b2f37', cell='metal', ao=False)
    out.append((p, {'sx': [1.75, 0.32]}, None))
    return out


# ====================================================================== finish arch + divider
def finish_parts():
    out = []
    p = Part('fin_foot')
    p.box(0, 0, 0, 1.3, 0.14, 1.3, DARK, bevel=0.04, cell='metal')
    p.box(0, 0.14, 0, 1.06, 0.11, 1.06, '#3a404b', bevel=0.03, cell='metal')
    for bx in (-0.5, 0.5):
        for bz in (-0.5, 0.5):
            bolt(p, bx, 0.14, bz, 0.05, 'y')
    p.cyl(0, 0.25, 0, 0.5, 0.1, CHROME, seg=16, cell='chrome')
    out.append((p, {}, (0.5, 0.7)))
    p = Part('fin_pillar')
    wrap_cyl(p, 0, 0.35, 0, 0.42, 2.85, '#ffffff', 'stripe_rw', seg=16, r2=0.38, bands=1, caps=False)
    p.cyl(0, 3.2, 0, 0.47, 0.18, '#ffcc1a', seg=16, cell='gloss')
    p.cyl(0, 3.38, 0, 0.36, 0.1, CHROME, seg=16, cell='chrome')
    p.lathe([(0.43, 0.33), (0.47, 0.35), (0.47, 0.41), (0.43, 0.43)], 0, 0, 0, CHROME, seg=16, cell='chrome',
            caps=False)
    out.append((p, {}, (0.5, 0.75)))
    # banner frame + marquee + flags (absolute heights, H = 5.5; W = 7.2)
    H, bw = 5.5, 7.2 + 2.4
    p = Part('fin_top')
    p.box(0, H - 0.5, -0.05, bw, 1.9, 0.5, '#e5322b', bevel=0.22, seg=2, cell='gloss')
    p.box(0, H - 0.52, -0.05, bw - 0.1, 0.12, 0.56, '#ffcc1a', bevel=0.05, cell='gloss')
    p.box(0, H + 1.3, -0.05, bw - 0.1, 0.12, 0.56, '#ffcc1a', bevel=0.05, cell='gloss')
    for s in (-1, 1):
        p.box(s * (bw / 2 - 0.12), H - 0.45, -0.05, 0.26, 1.8, 0.56, '#ffcc1a', bevel=0.06, cell='gloss')
        # flag pole + waving pennant
        x = s * (bw / 2 - 0.3)
        bar(p, 'y', x, H + 2.1, 0, 0.05, 1.4, CHROME, seg=8)
        p.sphere(x, H + 2.84, 0, 0.09, '#ffcc1a', seg=10, rings=6, cell='gloss')
        cols = '#ffcc1a' if s > 0 else '#22c55e'
        V, F = [], []
        n = 6
        for i in range(n + 1):
            t = i / n
            xx = x + s * (0.06 + t * 0.95)
            zz = math.sin(t * 3.0) * 0.12
            V += [(xx, H + 2.75 - t * 0.12, zz), (xx, H + 2.2 + t * 0.12, zz)]
        for i in range(n):
            F.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) if s > 0 else (2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        p.add(V, F, cols, cell='satin', ao=False)
        V2 = [(vx, vy, vz - 0.004) for vx, vy, vz in V]
        p.add(V2, [tuple(reversed(f)) for f in F], cols, cell='satin', ao=False)
    x = -bw / 2 + 0.4
    while x <= bw / 2 - 0.4:
        for y in (H - 0.34, H + 1.24):
            socket_bulb(p, x, y, 0.2, 'z', '#fff4c8', r=0.07, socket=False)
        x += 0.42
    out.append((p, {}, None))
    return out


def divider_parts():
    out = []
    L = 3.0  # module length along -z; origin at the module front, z from 0 to -3 (code scales z to fit)
    p = Part('div_module')
    p.box(0, 0.05, -L / 2, 0.52, 0.55, L - 0.06, WHITE, bevel=0.1, cell='stripe_rw',
          uv=box_uv('stripe_rw', 0.52 * 2.2, 0.55, L - 0.06, ku=1.0, kv=0.5))
    p.box(0, 0, -L / 2, 0.6, 0.07, L - 0.02, '#2a2c31', bevel=0.025, cell='rubber')
    bar(p, 'z', 0, 0.68, -L / 2, 0.065, L, CHROME, seg=8)
    p.box(0, 0.6, -0.05, 0.1, 0.1, 0.1, CHROME, cell='chrome')
    for s_ in (-1, 1):
        for zz in (-L * 0.3, -L * 0.7):
            p.box(s_ * 0.266, 0.24, zz, 0.02, 0.18, 0.3, '#ffcc1a', mat=1, cell='glow_w', ao=False)
    p.box(0, 0.1, -0.03, 0.57, 0.4, 0.06, '#3a3d43', cell='metal', ao=False)
    out.append((p, {'unit': 'z3'}, (0.3, 0.8)))
    p = Part('div_nose')  # rounded front end with a chevron plate and an amber beacon
    p.lathe([(0.28, 0), (0.28, 0.6)], 0, 0.0, 0.0, '#e5322b', seg=14, cell='gloss')
    p.box(0, 0.6, 0, 0.6, 0.05, 0.6, '#d0d4d9', bevel=0.02, cell='metal')
    p.box(0, 0.12, 0.27, 0.42, 0.36, 0.03, WHITE, bevel=0.01, cell='stripe_hz', uv=box_uv('stripe_hz', 0.42, 0.36, 0.03),
          R=rot(pitch=-8))
    bar(p, 'y', 0, 0.68, 0.0, 0.05, 0.18, '#2a2c31', seg=8, cell='metal')
    p.lathe([(0.0, 0.0), (0.14, 0.02), (0.15, 0.12), (0.1, 0.2), (0.0, 0.22)], 0, 0.75, 0.0, '#ffcc1a', seg=12,
            mat=1, cell='glow_w', ao=False)
    out.append((p, {}, (0.3, 0.8)))
    return out


# ====================================================================== open-top (TALL tower mode, experimental)
# Nothing crosses the belt: every station is built from side units that stand OUTSIDE the belt edge
# (|x| >= 3.9), beside the conveyor. Authored for side +1 (unit at +x, the belt toward -x); the runtime
# mirrors for side -1. The side units stand on `open_pedestal` (the belt rail ends at |x| ~ 4.0 and the
# counters start at 5.1, so the pedestal drops below the belt top and is bolted to the conveyor frame).
from mathutils import Matrix  # noqa: E402


def open_parts():
    out = []
    p = Part('open_pedestal')  # origin: unit centre on the belt-top plane
    p.box(0, -1.9, 0, 0.9, 1.9, 0.9, '#2b2f37', bevel=0.05, cell='metal')
    p.box(0, -0.34, 0, 0.94, 0.3, 0.94, WHITE, bevel=0.04, cell='stripe_hz', uv=box_uv('stripe_hz', 0.94, 0.3, 0.94))
    p.box(-0.55, -0.62, 0, 0.22, 0.5, 0.7, '#3a404b', bevel=0.03, cell='metal')
    for bz in (-0.22, 0.22):
        bolt(p, -0.66, -0.4, bz, 0.04, '-x', STEEL)
    p.box(0.0, -1.6, 0.455, 0.5, 0.9, 0.02, '#e9ecef', bevel=0.01, cell='plate', uv=box_uv('plate', 0.5, 0.9, 0.02))
    out.append((p, {}, (0.4, 0.7)))
    p = Part('open_beacon')  # glow dome (glow tint = station light), origin at its base
    p.cyl(0, 0, 0, 0.17, 0.06, '#2b2f37', seg=10, cell='metal', ao=False)
    p.lathe([(0.13, 0.06), (0.13, 0.16), (0.09, 0.26), (0, 0.29)], 0, 0, 0, WHITE, seg=10, mat=1, cell='glow_w', ao=False)
    out.append((p, {}, None))
    # side burner cabinet (grills): stainless, ref depth 4.0 (sliced along z), top grate at 0.96 over the belt,
    # 1.9 below it; heat window on the inner face (-x); flames on the grate are placed by code
    D = 4.0
    p = Part('open_burner')
    p.box(0, -1.9, 0, 0.9, 2.82, D, '#c9d3de', bevel=0.08, seg=2, cell='brushed', uv=box_uv('brushed', 0.9, 2.82, D))
    p.box(0, 0.84, 0, 0.96, 0.08, D + 0.06, '#8d96a2', bevel=0.03, cell='metal')
    p.box(0, 0.92, 0, 0.7, 0.05, D - 0.3, '#1c1e22', cell='metal', ao=False)
    for xx in (-0.2, 0.0, 0.2):
        p.box(xx, 0.96, 0, 0.06, 0.06, D - 0.4, '#3a3d43', cell='metal', ao=False)
    p.box(-0.455, 0.12, 0, 0.03, 0.56, D - 0.5, '#24272d', bevel=0.01, cell='metal', ao=False)
    p.box(0.455, -0.4, 0, 0.02, 0.6, D - 0.9, '#cfd8e0', cell='louvre', ao=False, uv=box_uv('louvre', 0.02, 0.6, D - 0.9))
    p.box(0, -1.6, D / 2 + 0.005, 0.6, 1.1, 0.02, '#e9ecef', bevel=0.01, cell='plate', uv=box_uv('plate', 0.6, 1.1, 0.02))
    out.append((p, {'sz': [D / 2, 0.45]}, (0.4, 0.75)))
    p = Part('open_burner_band')  # tint: station accent band
    p.box(0, 0.5, 0, 0.93, 0.18, D + 0.03, WHITE, bevel=0.03, cell='gloss')
    out.append((p, {'sz': [D / 2, 0.45]}, None))
    p = Part('open_burner_glow')  # glow tint: heat window on the inner face
    p.box(-0.475, 0.18, 0, 0.02, 0.44, D - 0.7, WHITE, mat=1, cell='glow_w', ao=False)
    out.append((p, {'sz': [D / 2, 0.45]}, None))
    # side heater panel (toaster): chrome tower 2.5 high with red bands; coils (toaster_coil) placed by code on
    # the inner face (-x); ref depth 4.0 (sliced along z)
    p = Part('open_heater')
    p.box(0, -1.9, 0, 0.7, 4.4, D, '#dfe5ec', bevel=0.16, seg=2, cell='enamel')
    p.box(0, 1.9, 0, 0.74, 0.22, D + 0.04, '#e21e3c', bevel=0.06, cell='gloss')
    p.box(0, -0.25, 0, 0.74, 0.14, D + 0.04, '#e21e3c', bevel=0.05, cell='gloss')
    p.box(-0.355, 0.05, 0, 0.03, 1.7, D - 0.6, '#17181c', bevel=0.02, cell='rubber', ao=False)
    p.box(0, 2.5, 0, 0.5, 0.06, D - 0.5, '#c8d0d8', bevel=0.02, cell='chrome', ao=False)
    p.cyl(0.36, 1.2, D / 2 - 0.5, 0.15, 0.08, '#24262b', seg=12, cell='gloss', R=rot(roll=-90))
    out.append((p, {'sz': [D / 2, 0.5]}, (0.4, 0.8)))
    # round disc housing (slicer): drum facing +z, green ring; slicer_port + slicer_disc sit on its front (z 0.26)
    p = Part('open_disc_head')
    bar(p, 'z', 0, 0, -0.05, 0.72, 0.62, '#f4f7fa', seg=20, cell='enamel')
    bar(p, 'z', 0, 0, -0.05, 0.75, 0.16, '#22a447', seg=20, cell='gloss')
    p.box(0.45, -0.2, -0.05, 0.6, 0.4, 0.5, '#f4f7fa', bevel=0.1, cell='enamel')
    out.append((p, {}, None))
    # melter heat-lamp head on a telescopic side post (origin = pole top): yoke + a yellow hood tilted 35 deg
    # toward the belt (-x), two glowing lamps in its mouth, cheese drips on the inner lip
    p = Part('open_lamp_head')
    p.box(0, -0.05, 0, 0.36, 0.42, 0.42, '#2b2f37', bevel=0.06, cell='metal')
    bar(p, 'z', 0, 0.42, 0, 0.1, 0.62, CHROME, seg=10)
    p.xf = Matrix.Translation((-0.42, 0.42, 0)) @ rot(roll=-35).to_4x4()
    p.box(0, -0.1, 0, 1.1, 0.42, 1.3, '#ffc21f', bevel=0.1, seg=2, cell='gloss')
    p.box(0, 0.2, 0.655, 0.9, 0.06, 0.03, CHROME, bevel=0.015, cell='chrome', ao=False)
    p.box(0, 0.33, 0, 0.7, 0.03, 0.9, '#e0a412', cell='louvre', ao=False, uv=box_uv('louvre', 0.7, 0.03, 0.9))
    for zz in (-0.3, 0.3):
        p.lathe([(0.24, -0.12), (0.3, 0.0), (0, 0.0)], 0, -0.1, zz, '#3a3f48', seg=10, cell='metal', ao=False)
        p.lathe([(0, -0.14), (0.2, -0.12), (0.23, -0.1)], 0, -0.1, zz, '#ff9a3a', seg=10, mat=1, cell='glow_w', ao=False)
    for zz, k in ((-0.45, 1.0), (-0.1, 1.35), (0.3, 1.1)):
        p.lathe([(0.0, 0.0), (0.06, -0.02), (0.05, -0.16 * k), (0.06, -0.24 * k), (0, -0.32 * k)], -0.5, -0.06, zz,
                '#ffcf33', seg=7, cell='gloss', ao=False)
    p.xf = None
    out.append((p, {}, None))
    # finish pylon head (no crossbar): yellow collar, checker block with marquee bulbs, flag (origin = pillar top)
    p = Part('open_fin_head')
    p.cyl(0, -0.2, 0, 0.5, 0.22, '#ffcc1a', seg=16, cell='gloss')
    hw, hh, hd = 1.15, 2.3, 0.9
    p.box(0, 0.02, 0, hw, hh, hd, WHITE, bevel=0.12, seg=2, cell='checker', uv=box_uv('checker', hw, hh, hd, ku=0.5, kv=1.0))
    p.box(0, hh + 0.02, 0, hw + 0.14, 0.16, hd + 0.14, '#e5322b', bevel=0.05, cell='gloss')
    p.box(0, -0.02, 0, hw + 0.14, 0.12, hd + 0.14, '#e5322b', bevel=0.04, cell='gloss')
    for s_ in (-1, 1):
        y = 0.25
        while y < hh - 0.1:
            socket_bulb(p, s_ * (hw / 2 + 0.01), y, hd / 2 - 0.12, 'x' if s_ > 0 else '-x', '#fff4c8', r=0.06)
            y += 0.34
    bar(p, 'y', 0, hh + 0.9, 0, 0.05, 1.5, CHROME, seg=8)
    p.sphere(0, hh + 1.7, 0, 0.09, '#ffcc1a', seg=10, rings=6, cell='gloss')
    V = []
    n = 6
    for i in range(n + 1):
        t = i / n
        xx = 0.06 + t * 1.05
        zz = math.sin(t * 3.0) * 0.12
        V += [(xx, hh + 1.62 - t * 0.12, zz), (xx, hh + 1.02 + t * 0.12, zz)]
    F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n)]
    p.add(V, F, '#22c55e', cell='satin', ao=False)
    p.add([(vx, vy, vz - 0.004) for vx, vy, vz in V], [tuple(reversed(f)) for f in F], '#22c55e', cell='satin', ao=False)
    out.append((p, {}, None))
    return out

def all_parts():
    out = []
    for fn in (arch_parts, small_parts, grill_parts, melter_parts, ketchup_parts, dispenser_parts, dgrill_parts,
               toaster_parts, slicer_parts, bbq_parts, printer_parts, gate_parts, finish_parts, divider_parts, open_parts):
        out += fn()
    return out
