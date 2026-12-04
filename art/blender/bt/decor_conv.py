"""Conveyor modules and side work counters (shared builders, per-kitchen palettes).

Same footprints as the v0.2 procedural sets (src/render/EnvKitchens.ts) so layout, the belt end
(Environment.beltEndAfter) and the finish deck (FEEL.finish.deckFront) are unchanged:
  conveyor: CONV_M = 6 long, centred on z = 0, both sides; belt plane y = 0, |x| < 3.6;
            side rail x 3.6..4.0 (top cap 0.47), outer panel x 3.67..4.53 (y -1.36..-0.26),
            legs at |x| 3.2 down to the kitchen floor (y = -7).
  counter:  right side only (mirrored by a 180 deg turn), x 5.1..10.9, CTR_M = 8 long,
            worktop top at COUNTER_Y = -0.87, carcass down to -3.17.
Nothing rises above the rail cap or enters |x| < 3.6.
"""
import math

from mathutils import Vector

from .decor_kit import (G, TAU, Part, band, bar, bolt, foot, handle, mix, panel, rbox, rivet, rot, top_decal,
                        uvq)

CONV_M = 6.0
CTR_M = 8.0
COUNTER_Y = -0.87
FLOOR_Y = -7.0


class ConvPal:
    def __init__(self, rail, cap, panel_c, slot, hub, bolt_c, leg, rail_cell='metal', cap_cell='satin',
                 panel_cell='satin', cap_stripes=None, cap_glow=None, hub_glow=None, wear='#eef1f4', motor=None,
                 motor_cell='satin', accent=None):
        self.rail, self.cap, self.panel, self.slot, self.hub, self.bolt, self.leg = rail, cap, panel_c, slot, hub, bolt_c, leg
        self.rail_cell, self.cap_cell, self.panel_cell = rail_cell, cap_cell, panel_cell
        self.cap_stripes = cap_stripes      # (c1, c2) diagonal stripes on the cap
        self.cap_glow = cap_glow            # glow cell for a light strip in the cap
        self.hub_glow = hub_glow
        self.wear = wear
        self.motor = motor or panel_c
        self.motor_cell = motor_cell
        self.accent = accent or cap


def _cap(p, s, P, M, z0=None, z1=None):
    """Top cap of a side rail (x 3.58..4.02, top 0.47)."""
    z0 = -M / 2 if z0 is None else z0
    z1 = M / 2 if z1 is None else z1
    L, zc = z1 - z0, (z0 + z1) / 2
    if isinstance(P.cap_stripes, str):  # textured stripes: one cap + a decal on top (cheap, also for the LOD)
        rbox(p, s * 3.8, 0.4, zc, 0.44, 0.075, L, P.cap, bev=0.025, seg=1, cell=P.cap_cell)
        top_decal(p, s * 3.8, 0.478, zc, L - 0.02, 0.4, P.cap_stripes, yaw=90)
    elif P.cap_stripes:
        n = int(round(L / 0.5))
        w = L / n
        for i in range(n):
            c = P.cap_stripes[i % 2]
            rbox(p, s * 3.8, 0.4, z0 + (i + 0.5) * w, 0.44, 0.075, w, c, bev=0.012, seg=1, cell=P.cap_cell)
    else:
        rbox(p, s * 3.8, 0.4, zc, 0.44, 0.075, L, P.cap, bev=0.025, seg=2, cell=P.cap_cell)


def conveyor(P, lite=False, name='conv'):
    """Both side frames of one CONV_M module (+ belt body); `lite` = distant LOD.
    From the run camera only the cap, the rail's inner face, the wear strip and the panel top in the gap toward
    the counter are visible; the outer faces and the legs show in side views only (kept cheap)."""
    p = Part(name)
    M = CONV_M
    for s in (-1, 1):
        # main rail: rolled steel channel (chamfered), white UHMW wear strip on the inner top edge
        rbox(p, s * 3.8, -0.24, 0, 0.4, 0.645, M, P.rail, bev=0.05 if not lite else 0.0, seg=1, cell=P.rail_cell)
        _cap(p, s, P, M)
        # outer side panel with a recessed slot (bearings)
        rbox(p, s * 4.1, -1.36, 0, 0.86, 1.1, M, P.panel, bev=0.05 if not lite else 0.0, seg=1, cell=P.panel_cell)
        p.box(s * 3.2, FLOOR_Y + 0.1, 0, 0.34, 5.6, 0.34, P.leg, cell='metal')
        if P.cap_glow:  # light strip set into the outer face of the cap (kept on the LOD too)
            p.box(s * 4.025, 0.41, 0, 0.02, 0.04, M - 0.3, '#ffffff', cell=P.cap_glow, mat=1, ao=False)
        if lite:
            continue
        p.box(s * 3.63, 0.3, 0, 0.06, 0.12, M - 0.04, P.wear, cell='satin')               # wear strip (inner lip)
        p.box(s * 3.605, 0.0, 0, 0.03, 0.05, M - 0.04, '#2a2d33', cell='rubber', ao=False)  # belt skirt seal
        # module splice: dark seam across the cap + a bolt each end on top, splice plate on the outer face
        p.box(s * 3.8, 0.472, M / 2 - 0.02, 0.4, 0.006, 0.035, '#22252b', cell='matte', ao=False)
        for zz in (-M / 2 + 0.22, M / 2 - 0.22):
            bolt(p, s * 3.86, 0.475, zz, 0.05, P.bolt, face='+y')
        # panel top (seen in the gap): a raised cable duct with clips
        p.box(s * 4.33, -0.26, 0, 0.26, 0.07, M - 0.2, mix(P.panel, '#000000', 0.22), cell='metal')
        for zz in (-2.0, 0.0, 2.0):
            p.box(s * 4.33, -0.19, zz, 0.3, 0.03, 0.12, P.bolt, cell='metal', ao=False)
        p.box(s * 4.545, -1.2, M / 2 - 0.25, 0.03, 0.86, 0.5, mix(P.panel, '#000000', 0.18), cell='metal')
        p.box(s * 4.545, -1.2, -M / 2 + 0.25, 0.03, 0.86, 0.5, mix(P.panel, '#000000', 0.18), cell='metal')
        # roller slot with bearing hubs
        p.box(s * 4.54, -0.95, 0, 0.03, 0.42, M - 1.1, P.slot, cell='matte', ao=False)
        for z in (-1.5, 1.5):
            p.box(s * 4.56, -0.92, z, 0.04, 0.36, 0.36, P.hub if not P.hub_glow else P.panel, cell='metal')
            p.cyl(0, 0, 0, 0.12, 0.06, P.hub, seg=6, cell='chrome' if not P.hub_glow else 'satin',
                  pos=(s * 4.58, -0.74, z), R=rot(0, 0, -90 * s))
            if P.hub_glow:
                p.cyl(0, 0, 0, 0.07, 0.02, '#ffffff', seg=6, cell=P.hub_glow, mat=1, pos=(s * 4.64, -0.74, z),
                      R=rot(0, 0, -90 * s), ao=False)
        p.box(s * 3.2, FLOOR_Y, 0, 0.7, 0.1, 0.7, '#3a3f47', cell='metal')   # foot plate
    if lite:
        return p
    # cross member, belt body (seen only through the gaps)
    p.box(0, -1.92, 0, 6.4, 0.28, 0.28, P.leg, cell='metal')
    p.box(0, -0.62, 0, 7.4, 0.6, M, P.slot, cell='matte', ao=False)
    return p


def drive_housing(p, P, z=1.6):
    """Gear motor bolted to the right outer panel (sticks out into the gap before the counter, top visible)."""
    x0 = 4.53
    p.box(x0 + 0.08, -1.1, z, 0.16, 0.72, 1.0, mix(P.panel, '#000000', 0.2), cell='metal')   # flange
    for zz in (z - 0.38, z + 0.38):
        bolt(p, x0 + 0.17, -0.5, zz, 0.04, P.bolt, face='+x')
    # gearbox block + motor can with cooling fins + junction box
    rbox(p, x0 + 0.36, -1.16, z, 0.4, 0.66, 0.72, P.motor, bev=0.06, seg=1, cell=P.motor_cell)
    p.cyl(0, 0, 0, 0.27, 0.9, P.motor, seg=10, cell=P.motor_cell, pos=(x0 + 0.38, -0.86, z - 0.32), R=rot(0, -90))
    for k in range(3):
        p.cyl(0, 0, 0, 0.3, 0.04, mix(P.motor, '#000000', 0.12), seg=10, cell=P.motor_cell, caps=False,
              pos=(x0 + 0.38, -0.86, z - 0.46 - k * 0.22), R=rot(0, -90))
    p.cyl(0, 0, 0, 0.2, 0.06, '#2a2d33', seg=8, cell='satin', pos=(x0 + 0.38, -0.86, z - 1.22), R=rot(0, -90))
    p.box(x0 + 0.38, -0.66, z + 0.12, 0.3, 0.16, 0.28, mix(P.motor, '#ffffff', 0.15), cell=P.motor_cell)
    bar(p, (x0 + 0.38, -0.5, z + 0.12), (x0 + 0.2, -0.3, z + 0.5), 0.025, '#24262b', seg=4, cell='rubber')
    p.box(x0 + 0.57, -1.0, z + 0.05, 0.01, 0.16, 0.26, '#ffcc1a', cell='satin', ao=False)  # rating plate


def conveyor_drive(P, name='conv'):
    """Full module + a gear motor on the right side (the layout alternates the module's turn so drives
    alternate sides)."""
    p = conveyor(P, False, name)
    drive_housing(p, P)
    return p


# ====================================================================== side work counters
class CtrPal:
    def __init__(self, body, top, nose, door, handle_c, kick, back, body_cell='satin', top_cell='brushed',
                 nose_cell='gloss', door_cell='gloss', top_region=None, door_region=None, nose_glow=None,
                 back_region=None, plain_top=False):
        self.body, self.top, self.nose, self.door, self.handle, self.kick, self.back = body, top, nose, door, handle_c, kick, back
        self.body_cell, self.top_cell, self.nose_cell, self.door_cell = body_cell, top_cell, nose_cell, door_cell
        self.top_region = top_region        # textured worktop (drawn when the kitchen has no top strip)
        self.door_region = door_region      # textured door fronts (wood etc.)
        self.nose_glow = nose_glow
        self.back_region = back_region      # textured backsplash panel (tiles)
        self.plain_top = plain_top          # the kitchen draws its own top strip (Environment)


X0, X1 = 5.1, 10.9
YB = COUNTER_Y - 2.3


def counter(P, lite=False, name='ctr', backsplash=True):
    p = Part(name)
    M = CTR_M
    cx, w = (X0 + X1) / 2, X1 - X0
    # carcass, recessed plinth
    rbox(p, cx + 0.1, YB + 0.3, 0, w - 0.2, 1.8, M, P.body, bev=0.06 if not lite else 0.03, seg=2 if not lite else 1,
         cell=P.body_cell)
    p.box(cx + 0.16, YB, 0, w - 0.1, 0.3, M, P.kick if isinstance(P.kick, str) else P.kick[0], cell='satin', ao=False)
    # worktop slab with a rounded front nose and the back upstand
    rbox(p, cx, COUNTER_Y - 0.2, 0, w + 0.2, 0.2, M, P.top, bev=0.04, seg=2 if not lite else 1, cell=P.top_cell)
    lite_glow = lite and P.nose_glow  # the distant LOD keeps the glowing nose as its only light line
    p.cyl(0, 0, 0, 0.12, M, '#ffffff' if lite_glow else P.nose, seg=10 if not lite else 6,
          cell=P.nose_glow if lite_glow else (P.nose_cell if not P.nose_glow else 'satin'), mat=1 if lite_glow else 0,
          pos=(X0 - 0.04, COUNTER_Y - 0.11, -M / 2), R=rot(0, 90), ao=not lite_glow)
    if P.nose_glow and not lite:
        p.cyl(0, 0, 0, 0.05, M - 0.1, '#ffffff', seg=6, cell=P.nose_glow, mat=1,
              pos=(X0 - 0.13, COUNTER_Y - 0.11, -M / 2 + 0.05), R=rot(0, 90), ao=False)
    rbox(p, X1 + 0.05, COUNTER_Y - 0.05, 0, 0.2, 0.5, M, P.back, bev=0.04, seg=1, cell='satin')
    if P.top_region and not P.plain_top:
        top_decal(p, cx, COUNTER_Y + 0.003, 0, w - 0.1, M - 0.04, P.top_region, yaw=90)
    if lite:
        return p
    # doors + drawer row on the belt side (mostly hidden behind the rail from the run camera: kept cheap)
    for i in range(2):
        z = -M / 2 + (i + 0.5) * (M / 2)
        dz = M / 2 - 0.3
        p.box(X0 + 0.02, YB + 0.42, z, 0.08, 1.12, dz, P.door, cell=P.door_cell)
        if P.door_region:
            panel(p, X0 - 0.03, YB + 0.5, z, dz - 0.2, 0.96, P.door_region, face='-x')
        p.box(X0 + 0.02, YB + 1.62, z, 0.08, 0.4, dz, P.door, cell=P.door_cell)  # drawer
        bar(p, (X0 - 0.06, YB + 1.82, z - dz * 0.25), (X0 - 0.06, YB + 1.82, z + dz * 0.25), 0.035, P.handle, seg=6)
    # back splash: textured panel + a small shelf strip on the upstand
    if backsplash and P.back_region:
        panel(p, X1 - 0.06, COUNTER_Y, 0, M - 0.1, 0.42, P.back_region, face='-x')
    return p


def counter_lite(P, name='ctrLite'):
    return counter(P, True, name)
