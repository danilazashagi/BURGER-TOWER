"""Burger Tower obstacles (hazards.glb): knife, hot plate, spoiled-food marker, press, swinging spatula,
hungry hands, flambe burner, robot claw, laser gate.

Game space (three.js): x right, y up, +z toward the gameplay camera; see empire_geo.Part.
Every hazard is a root empty `hz_<type>` whose children are PARTS: meshes built around their own pivot
(the runtime reads each part's geometry in its local frame and composes / animates it; the node location
is only the rest pose used for previews). Contract and per-part pivots: docs/ART_DIRECTION.md "Hazard models".

Sizes follow the procedural builders (src/render/PropsCore.ts, PropsKitchen.ts) so gameplay is unchanged:
knife rotor plane at 2.6, posts at |x| 4.15-4.45 (outside the 3.6 belt half width), press ram contract
(block bottom at -0.5, crush plate to -0.62 below the ram origin), claw rail at 6.6, hands counter at 4.85.
Two materials: 0 = 'hazard' (atlas x vertex colour, ORM), 1 = 'hazard_glow' (emissive atlas).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import empire_geo as G
from .empire_geo import Part, mix, rot
from .hazards_tex import STRIPE_SU, STRIPE_SV

TAU = math.pi * 2
DARK, IRON, CHROME, STEEL = '#2b2f37', '#3a404b', '#eef2f6', '#c9d3de'
YEL, BLK, RED, ORANGE = '#ffcc1a', '#24262b', '#e5322b', '#ff6d00'
WHITE = '#ffffff'
POST_X = 4.15
KNIFE_H = 2.6
PRESS_COL = 4.45   # |x| of the press column (outside the belt)
CLAW_H = 6.6
SIGN_DARK = '#1c2030'

AX = {'y': rot(), '-y': rot(0, 180), 'z': rot(0, 90), '-z': rot(0, -90), 'x': rot(0, 0, -90), '-x': rot(0, 0, 90)}


# ====================================================================== helpers
def suv(region='stripes', oy=0.0, ou=0.0, k=1.0):
    """Planar stripe UVs: u from (x + z), v from y of the LOCAL verts (diagonal stripes on every side)."""
    u0, v0, u1, v1 = G.TEX.uv(region)

    def f(fi, ci, v):
        su = min(1.0, max(0.0, (v[0] * k + v[2] * k + ou) / STRIPE_SU + 0.5))
        sv = min(1.0, max(0.0, (v[1] * k + oy) / STRIPE_SV))
        return (u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv)
    return f


def region_uv(region, ax_u, ax_v, u_rng, v_rng):
    """Planar mapping of local verts onto a region: u along axis ax_u (0/1/2) over u_rng, v along ax_v."""
    u0, v0, u1, v1 = G.TEX.uv(region)

    def f(fi, ci, v):
        su = min(1.0, max(0.0, (v[ax_u] - u_rng[0]) / (u_rng[1] - u_rng[0])))
        sv = min(1.0, max(0.0, (v[ax_v] - v_rng[0]) / (v_rng[1] - v_rng[0])))
        return (u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv)
    return f


def solid(p, V, F, color, **kw):
    faces = p.add(V, F, color, **kw)
    p._fix_normals(faces)
    return faces


def at(R, x, y, z):
    v = R @ Vector((x, y, z))
    return (v.x, v.y, v.z)


def flip(p, faces):
    if faces:
        bmesh.ops.reverse_faces(p.bm, faces=faces)


def bolt(p, x, y, z, r=0.05, axis='z', color=STEEL, cell='steel', washer=False):
    R = AX[axis]
    if washer:
        p.cyl(0, 0, 0, r * 1.45, r * 0.22, mix(color, '#000000', 0.25), seg=8, cell=cell, R=R, pos=(x, y, z), ao=False,
              caps=False)
        o = R @ Vector((0, r * 0.22, 0))
        x, y, z = x + o.x, y + o.y, z + o.z
    p.cyl(0, 0, 0, r, r * 0.6, color, seg=6, cell=cell, R=R, pos=(x, y, z), ao=False)


def rod(p, a, b, r, color, seg=10, cell='satin', caps=True, **kw):
    """Cylinder from point a to point b (game coords)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    q = Vector((0, 1, 0)).rotation_difference(d.normalized())
    return p.cyl(0, 0, 0, r, L, color, seg=seg, cell=cell, caps=caps, R=q.to_matrix(), pos=tuple(a), **kw)


def sweep(p, pts, radii, colors, seg=8, cell='satin', up=(0, 0, 1), caps=True, **kw):
    """Tube through pts (game coords) with per-point radius; colors per segment (len(pts) - 1) or one colour."""
    pts = [Vector(q) for q in pts]
    n = len(pts)
    V, F, C = [], [], []
    upv = Vector(up)
    for i, q in enumerate(pts):
        t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        nx = t.cross(upv)
        if nx.length < 1e-4:
            nx = t.cross(Vector((1, 0, 0)))
        nx.normalize()
        ny = nx.cross(t).normalized()
        for k in range(seg):
            a = TAU * k / seg
            V.append(tuple(q + (nx * math.cos(a) + ny * math.sin(a)) * radii[i]))
    for i in range(n - 1):
        col = colors[i] if isinstance(colors, list) else colors
        for k in range(seg):
            j = (k + 1) % seg
            F.append((i * seg + k, i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k))
            C.append(col)
    if caps:
        F.append(tuple(reversed(range(seg))))
        C.append(colors[0] if isinstance(colors, list) else colors)
        F.append(tuple((n - 1) * seg + k for k in range(seg)))
        C.append(colors[-1] if isinstance(colors, list) else colors)
    faces = p.add(V, F, C, cell=cell, **kw)
    p._fix_normals(faces)
    return faces


def capsule(p, a, b, r, color, seg=10, rings=3, cell='satin', grow=0.0, outline=None, **kw):
    """Capsule between points a and b; with outline: an inverted dark hull (toon outline) of +grow."""
    a, b = Vector(a), Vector(b)
    d = b - a
    L = d.length
    q = Vector((0, 1, 0)).rotation_difference(d.normalized()).to_matrix()

    def prof(rr):
        pr = []
        for k in range(rings + 1):
            t = -math.pi / 2 + (math.pi / 2) * k / rings
            pr.append((rr * math.cos(t), rr * math.sin(t)))
        top = []
        for k in range(rings + 1):
            t = (math.pi / 2) * k / rings
            top.append((rr * math.cos(t), L + rr * math.sin(t)))
        out = pr + top
        out[0] = (0, out[0][1])
        out[-1] = (0, out[-1][1])
        return out
    made = p.lathe(prof(r), 0, 0, 0, color, seg=seg, caps=False, cell=cell, R=q, pos=tuple(a), **kw)
    if outline:
        sh = p.lathe(prof(r + grow), 0, 0, 0, outline, seg=seg, caps=False, cell='matte', R=q, pos=tuple(a), ao=False)
        flip(p, sh)
    return made


def ellipsoid(p, c, rad, color, seg=14, rings=8, cell='satin', outline=None, grow=0.0, **kw):
    R0 = 1.0
    made = p.sphere(0, 0, 0, R0, color, seg=seg, rings=rings, cell=cell, pos=tuple(c), scale=rad, **kw)
    if outline:
        sh = p.sphere(0, 0, 0, R0, outline, seg=seg, rings=rings, cell='matte', pos=tuple(c), ao=False,
                      scale=tuple(r_ + grow for r_ in rad), R=kw.get('R'))
        flip(p, sh)
    return made


def stripe_panel(p, x0, x1, y0, y1, z, face=1, w=0.25, c1=YEL, c2=BLK, slant=1.0):
    """Diagonal stripes as vertex-coloured parallelograms on a vertical plane at z (long beams)."""
    n = int(math.ceil((x1 - x0) / w)) + int(math.ceil((y1 - y0) * slant / w)) + 1
    sk = (y1 - y0) * slant
    for i in range(-int(math.ceil(sk / w)) - 1, n):
        a = x0 + i * w
        quad = [(a, y0), (a + w, y0), (a + w + sk, y1), (a + sk, y1)]
        # clip the parallelogram to [x0, x1] (convex polygon clip against two vertical lines)
        poly = clip(quad, x0, x1)
        if len(poly) < 3:
            continue
        V = [(px, py, z) for px, py in poly]
        Fc = [tuple(range(len(V)))] if face > 0 else [tuple(reversed(range(len(V))))]
        p.add(V, Fc, c1 if i % 2 == 0 else c2, ao=False, cell='satin')


def clip(poly, x0, x1):
    def cut(pl, xc, keep_ge):
        out = []
        for i in range(len(pl)):
            a, b = pl[i], pl[(i + 1) % len(pl)]
            ina = a[0] >= xc if keep_ge else a[0] <= xc
            inb = b[0] >= xc if keep_ge else b[0] <= xc
            if ina:
                out.append(a)
            if ina != inb:
                t = (xc - a[0]) / (b[0] - a[0])
                out.append((xc, a[1] + (b[1] - a[1]) * t))
        return out
    return cut(cut(poly, x0, True), x1, False)


def beacon(p, x, y, z, r=0.14, glow='g_red'):
    """Warning beacon: black base, chrome ring, glowing dome."""
    p.cyl(x, y, z, r * 1.15, 0.1, BLK, seg=12, cell='rubber')
    p.lathe([(r, 0), (r * 0.98, r * 0.5), (r * 0.8, r * 1.05), (r * 0.45, r * 1.35), (0, r * 1.45)], x, y + 0.1, z,
            WHITE, seg=12, cell=glow, mat=1, ao=False)


def board(p, x, y, z, w, h):
    """Dark backing board behind a sign quad (sign plane at z, board just behind it)."""
    p.box(x, y - h * 0.45, z - 0.045, w * 0.94, h * 0.9, 0.05, SIGN_DARK, bevel=0.02, seg=1, cell='satin', ao=False)


def node(part, parent, loc=(0, 0, 0), floor=True):
    o = part.finish(ao_height=0.5, ao_min=0.72) if floor else part.finish(ao_height=0.5, ao_min=1.0)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    return o


def empty(name, parent=None, loc=(0, 0, 0), size=0.3):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.empty_display_size = size
    return o


def signpost(p, sign_y, sign_w, pole_r=0.06, z_pole=-0.04, stripes=True):
    """Short warning post (base + pole + clamp) holding a 2:1 sign centred at sign_y (sign plane z = 0)."""
    sh = sign_w / 2
    top = sign_y - sh * 0.45
    p.box(0, 0, z_pole, 0.5, 0.08, 0.5, DARK, bevel=0.025, seg=1, cell='steel')
    p.cyl(0, 0.08, z_pole, 0.12, 0.06, BLK, seg=12, cell='rubber')
    for bx, bz in ((-0.17, -0.17), (0.17, -0.17), (-0.17, 0.17), (0.17, 0.17)):
        bolt(p, bx, 0.08, z_pole + bz, 0.03, axis='y', washer=False)
    if stripes:
        p.cyl(0, 0.14, z_pole, pole_r, top - 0.14, WHITE, seg=10, cell='satin', uv=suv('stripes', 0.14, 0.0, 2.0))
    else:
        p.cyl(0, 0.14, z_pole, pole_r, top - 0.14, STEEL, seg=10, cell='steel')
    p.box(0, top - 0.12, z_pole - 0.005, 0.22, 0.2, 0.1, CHROME, bevel=0.015, seg=1, cell='chrome', ao=False)
    board(p, 0, sign_y, 0, sign_w, sign_w / 2)


# ====================================================================== knife
def knife(root):
    h = KNIFE_H
    # post (origin = floor at the post; the arm leaves toward -x = the belt for a post at +x)
    p = Part('hz_knife_post')
    p.box(0, 0, 0, 1.1, 0.12, 1.1, DARK, bevel=0.04, seg=1, cell='steel')
    for bx, bz in ((-0.4, -0.4), (0.4, -0.4), (-0.4, 0.4), (0.4, 0.4)):
        bolt(p, bx, 0.12, bz, 0.055, axis='y')
    for a in range(4):  # gussets
        R = rot(a * 90)
        solid(p, [(0.28, 0, -0.04), (0.5, 0, -0.04), (0.28, 0.42, -0.04), (0.28, 0, 0.04), (0.5, 0, 0.04),
                  (0.28, 0.42, 0.04)], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], IRON,
              cell='satin', R=R, pos=(0, 0.12, 0))
    p.cyl(0, 0.12, 0, 0.29, 1.7, WHITE, seg=18, uv=suv('stripes', 0.12, 0.0, 1.0))
    p.cyl(0, 1.8, 0, 0.32, 0.1, CHROME, seg=18, cell='chrome', ao=False)
    p.cyl(0, 1.9, 0, 0.26, h + 0.3 - 1.9, IRON, seg=18, cell='satin')
    # cable conduit on the outer side + clips
    p.cyl(0.3, 0.14, 0.05, 0.045, h + 0.3 - 0.14, BLK, seg=6, cell='rubber')
    for yy in (0.6, 1.3, 2.1, 2.7):
        p.box(0.29, yy, 0.05, 0.1, 0.06, 0.13, STEEL, cell='steel', ao=False)
    # junction box with a status lamp facing the camera
    p.box(0, 1.05, 0.27, 0.36, 0.44, 0.14, '#e9edf2', bevel=0.03, seg=1, cell='enamel')
    p.plane_uv(0, 1.12, 0.345, 0.26, 0.23, 'warn_tri')
    p.sphere(0.12, 1.42, 0.35, 0.035, WHITE, seg=8, rings=4, cell='g_green', mat=1, ao=False)
    # shoulder that carries the arm, beacon on top
    p.box(0, h + 0.3, 0, 0.66, 0.58, 0.66, IRON, bevel=0.06, cell='satin')
    p.box(-0.36, h + 0.36, 0, 0.08, 0.46, 0.56, STEEL, bevel=0.02, seg=1, cell='steel')
    for by in (h + 0.45, h + 0.75):
        for bz in (-0.18, 0.18):
            bolt(p, -0.4, by, bz, 0.04, axis='-x')
    beacon(p, 0, h + 0.88, 0, 0.15)
    node(p, root, (POST_X, 0, 0))

    # arm: unit length along +x (0 = hub, 1 = post), bottom at the arm height; stretch-safe profile
    p = Part('hz_knife_arm')
    p.box(0.5, 0, 0, 1.0, 0.34, 0.42, IRON, bevel=0.04, seg=1, cell='satin')
    for s in (-1, 1):
        p.box(0.5, 0.11, s * 0.212, 1.0, 0.1, 0.012, YEL, cell='satin', ao=False)
    p.box(0.5, 0.34, 0, 1.0, 0.05, 0.2, BLK, cell='rubber', ao=False)
    node(p, root, (0, h + 0.42, 0), floor=False)

    # head: motor housing over the hub (origin = blade plane at the hub)
    p = Part('hz_knife_head')
    p.cyl(0, 0.03, 0, 0.17, 0.3, STEEL, seg=14, cell='steel')
    p.lathe([(0.34, 0.28), (0.44, 0.33), (0.46, 0.42), (0.49, 0.44), (0.49, 0.5), (0.46, 0.52), (0.46, 0.6),
             (0.49, 0.62), (0.49, 0.68), (0.46, 0.7), (0.46, 0.8), (0.42, 0.86)], 0, 0, 0, RED, seg=18,
            cell='gloss')
    p.cyl(0, 0.86, 0, 0.45, 0.06, CHROME, seg=18, cell='chrome', ao=False)
    p.lathe([(0.3, 0.92), (0.28, 1.0), (0.12, 1.06), (0, 1.07)], 0, 0, 0, BLK, seg=16, cell='satin')
    for i in range(6):
        a = i * TAU / 6 + 0.26
        bolt(p, math.cos(a) * 0.36, 0.92, -math.sin(a) * 0.36, 0.035, axis='y', washer=False)
    p.plane_uv(0, 0.47, 0.485, 0.3, 0.27, 'warn_tri')
    node(p, root, (0, h, 0), floor=False)

    # rotor: three curved blades (built for r = 1.7; the runtime scales x/z by r / 1.7)
    p = Part('hz_knife_rotor')
    L = 1.7 * 0.98
    p.cyl(0, -0.3, 0, 0.24, 0.33, DARK, seg=16, cell='steel')
    p.cyl(0, -0.38, 0, 0.12, 0.08, STEEL, seg=6, cell='steel')
    p.cyl(0, 0.0, 0, 0.3, 0.05, CHROME, seg=18, cell='chrome', ao=False)

    def quad_pts(a, c, b, n=6):
        return [((1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
                 (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]) for t in (k / n for k in range(1, n + 1))]
    outline = [(0.15, -0.16), (L * 0.7, -0.24)] + quad_pts((L * 0.7, -0.24), (L * 0.98, -0.2), (L, 0.0)) + \
        quad_pts((L, 0.0), (L * 0.8, 0.1), (L * 0.45, 0.14)) + [(0.15, 0.14)]
    for i in range(3):
        a = i * 120.0
        R = rot(a)
        # outline in (x, z) seen from above, CCW
        ol = [(x, -zz) for x, zz in outline]
        V = [(x, -0.018, z) for x, z in ol] + [(x, 0.018, z) for x, z in ol]
        n = len(ol)
        Fc, C = [], []
        for k in range(n):
            j = (k + 1) % n
            Fc.append((k, j, n + j, n + k))
            C.append('#b9c4cf')
        Fc.append(tuple(n + k for k in range(n)))
        C.append(WHITE)
        Fc.append(tuple(reversed(range(n))))
        C.append(WHITE)
        f = p.add(V, Fc, C, uv=region_uv('brushed', 0, 2, (0.1, L), (-0.3, 0.3)), R=R, pos=(0, 0, 0), ao=False)
        p._fix_normals(f)
        # bevelled cutting edge: a bright chrome lip along the leading curve
        lip = quad_pts((L * 0.7, -0.24), (L * 0.98, -0.2), (L, 0.0))
        sweep(p, [Vector((x, 0, -z)) for x, z in [(L * 0.42, -0.235)] + lip], [0.014] * (len(lip) + 1), CHROME,
              seg=4, cell='chrome', R=R, ao=False)
        p.box(0, 0, 0, 0.5, 0.07, 0.32, RED, bevel=0.02, seg=1, cell='gloss', R=R, pos=at(R, 0.48, -0.035, 0), ao=False)
        for bx in (0.36, 0.6):
            v = R @ Vector((bx, 0.035, 0))
            bolt(p, v.x, v.y, v.z, 0.035, axis='y', washer=False)
    node(p, root, (0, h, 0), floor=False)


# ====================================================================== hot plate
def hotplate(root):
    w, ln = 3.4, 3.5
    p = Part('hz_hotplate_body')
    z = -ln / 2
    p.box(0, 0, z, w - 0.05, 0.075, ln - 0.05, '#1a1416', cell='gloss')
    # stainless frame (4 rails) + chrome corner caps
    for s in (-1, 1):
        p.box(s * (w / 2 - 0.02), 0, z, 0.16, 0.12, ln + 0.12, '#cfd6de', bevel=0.03, seg=1, cell='steel')
        p.box(0, 0, z + s * (ln / 2 - 0.02), w - 0.1, 0.12, 0.16, '#cfd6de', bevel=0.03, seg=1, cell='steel')
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.box(sx * (w / 2 - 0.02), 0, z + sz * (ln / 2 - 0.02), 0.26, 0.135, 0.26, '#8d97a3', bevel=0.04, seg=1,
                  cell='steel')
            bolt(p, sx * (w / 2 - 0.02), 0.135, z + sz * (ln / 2 - 0.02), 0.04, axis='y', washer=False)
    # glowing coil on black ceramic (glow material, the procedural coil texture's look)
    u0, v0, u1, v1 = G.TEX.uv('coil')
    hw, hd = (w - 0.3) / 2, (ln - 0.3) / 2
    V = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd)]
    uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    p.add(V, [(0, 1, 2, 3)], WHITE, uv=lambda fi, ci, v: uvs[ci], pos=(0, 0.078, z), mat=1, ao=False)
    node(p, root)

    # control strip at the outer belt edge (built for the +x side; mirrored on the other side)
    p = Part('hz_hotplate_ctrl')
    p.box(0, 0, z, 0.32, 0.2, 1.5, '#3a3f48', bevel=0.04, seg=1, cell='satin')
    p.box(0, 0.2, z, 0.26, 0.02, 1.38, BLK, cell='gloss', ao=False)
    for k, zz in enumerate((z + 0.42, z - 0.05)):
        p.cyl(0, 0.21, zz, 0.1, 0.07, RED, seg=14, cell='gloss', ao=False)
        p.box(0, 0.28, zz, 0.03, 0.025, 0.16, WHITE, cell='satin', ao=False, R=rot(30 + 40 * k))
    p.sphere(0, 0.24, z - 0.45, 0.05, WHITE, seg=10, rings=5, cell='g_orange', mat=1, ao=False)
    p.plane_uv(0, 0.205 - 0.11, z + 0.62, 0.22, 0.22, 'ico_flame', pitch=-90)
    node(p, root, (w / 2 + 0.24, 0, 0))

    p = Part('hz_signpost')  # shared by the hot plate and the flambe (sign plane at z = 0)
    signpost(p, 2.1, 2.1, z_pole=-0.06)
    node(p, root, (w / 2 + 0.05, 0, 0.27))

    p = Part('hz_board')  # backing board for any 2:1 sign of width 1 (scaled to the sign width)
    board(p, 0, 0, 0, 1.0, 0.5)
    node(p, root, (0, 3.5, 0), floor=False)


# ====================================================================== spoiled marker
def spoiled(root):
    p = Part('hz_signpost_s')
    signpost(p, 1.45, 1.3, pole_r=0.045, z_pole=-0.09)
    # three cartoon flies buzzing around the top of the post (static)
    for k, (fx, fy, fz) in enumerate(((-0.55, 1.95, 0.12), (0.62, 1.88, 0.05), (0.15, 2.12, 0.1))):
        p.sphere(fx, fy, fz, 0.055, '#1b1d22', seg=8, rings=4, cell='gloss', ao=False)
        p.sphere(fx + 0.07 * (1 if k % 2 else -1), fy - 0.01, fz, 0.035, '#1b1d22', seg=6, rings=3, cell='gloss', ao=False)
        for s in (-1, 1):
            ellipsoid(p, (fx + s * 0.035, fy + 0.06, fz - 0.02), (0.05, 0.02, 0.08), '#e6f4ff', seg=8, rings=4,
                      cell='gloss', R=rot(s * 25), ao=False)
    node(p, root, (0, 0, 0))


# ====================================================================== press (side-mounted)
def press(root):
    # frame: column outside the belt (origin = floor at the column; the belt is toward -x)
    p = Part('hz_press_frame')
    # pedestal clamped to the conveyor side frame (the belt-top floor ends at the rail; this fills the gap down
    # to the side panel so the column never floats over the counter gap)
    p.box(0.0, -1.3, 0, 1.1, 1.3, 1.5, IRON, bevel=0.05, seg=1, cell='satin')
    for bz in (-0.55, 0.55):
        bolt(p, -0.56, -0.35, bz, 0.06, axis='-x')
        bolt(p, -0.56, -0.95, bz, 0.06, axis='-x')
    p.box(0.05, 0, 0, 1.6, 0.16, 1.9, DARK, bevel=0.05, seg=1, cell='steel')
    for bx in (-0.6, 0.0, 0.65):
        for bz in (-0.75, 0.75):
            bolt(p, bx, 0.16, bz, 0.06, axis='y')
    for s in (-1, 1):  # gussets
        solid(p, [(0.0, 0, s * 0.45), (0.75, 0, s * 0.45), (0.35, 1.1, s * 0.45), (0.0, 1.1, s * 0.45),
                  (0.0, 0, s * 0.52), (0.75, 0, s * 0.52), (0.35, 1.1, s * 0.52), (0.0, 1.1, s * 0.52)],
              [(0, 1, 2, 3), (7, 6, 5, 4), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], IRON, cell='satin',
              pos=(0, 0.16, 0))
    p.box(0.12, 0.16, 0, 0.56, 2.6, 0.92, WHITE, bevel=0.05, seg=1, uv=suv('stripes', 0.16))
    p.box(0.12, 2.76, 0, 0.56, 4.0, 0.92, IRON, bevel=0.05, seg=1, cell='satin')
    p.box(0.12, 2.7, 0, 0.6, 0.08, 0.96, CHROME, cell='chrome', ao=False)
    # chrome guide rails (the carriage rolls on them) with mounts
    for s in (-1, 1):
        p.cyl(-0.26, 0.2, s * 0.36, 0.07, 6.55, CHROME, seg=10, cell='chrome', ao=False)
        for yy in (0.25, 3.4, 6.55):
            p.box(-0.08, yy, s * 0.36, 0.3, 0.14, 0.16, STEEL, bevel=0.02, seg=1, cell='steel')
    p.box(-0.32, 0.16, 0, 0.3, 0.2, 0.5, BLK, bevel=0.04, seg=1, cell='rubber')  # bottom stop
    # power cable festoon down the spine
    p.cyl(0.43, 0.3, 0.3, 0.05, 6.2, BLK, seg=6, cell='rubber')
    # top: motor house, warning label, twin beacons
    p.box(0.0, 6.76, 0, 1.0, 0.8, 1.25, IRON, bevel=0.08, cell='satin')
    p.box(0.0, 6.76, 0, 1.04, 0.16, 1.29, WHITE, uv=suv('stripes', 6.76), ao=False)
    p.plane_uv(0.12, 3.3, 0.465, 0.48, 0.42, 'warn_tri')
    for s in (-1, 1):
        beacon(p, 0.0, 7.56, s * 0.34, 0.15)
    for bx in (-0.38, 0.38):
        for bz in (-0.5, 0.5):
            bolt(p, bx, 7.56, bz, 0.035, axis='y', washer=False)
    node(p, root, (PRESS_COL, 0, 0))

    p = Part('hz_press_lbl')  # text label (never mirrored; placed on the motor house front)
    p.plane_uv(0, -0.13, 0, 0.78, 0.26, 'lbl_crush')
    node(p, root, (PRESS_COL, 7.13, 0.632), floor=False)

    # carriage (moving with the ram; origin = ram origin height at the column)
    p = Part('hz_press_carriage')
    p.box(-0.26, -0.6, 0, 0.44, 1.25, 1.0, '#5a6470', bevel=0.06, cell='steel')
    p.box(-0.5, -0.5, 0, 0.12, 1.0, 0.9, IRON, bevel=0.03, seg=1, cell='satin')
    for s in (-1, 1):
        for yy in (-0.42, 0.45):
            p.cyl(0, 0, 0, 0.1, 0.12, BLK, seg=12, cell='rubber', R=AX['z'], pos=(-0.26, yy, s * 0.42 - 0.06))
            p.cyl(0, 0, 0, 0.045, 0.16, CHROME, seg=8, cell='chrome', R=AX['z'], pos=(-0.26, yy, s * 0.42 - 0.08),
                  ao=False)
        solid(p, [(-0.5, -0.05, s * 0.3), (-0.5, -0.5, s * 0.3), (-1.0, -0.05, s * 0.3),
               (-0.5, -0.05, s * 0.36), (-0.5, -0.5, s * 0.36), (-1.0, -0.05, s * 0.36)],
              [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], IRON, cell='satin')
    for by in (-0.3, 0.3):
        for bz in (-0.3, 0.3):
            bolt(p, -0.56, by, bz, 0.04, axis='-x', washer=False)
    p.box(-0.26, 0.66, 0, 0.3, 0.12, 0.5, BLK, cell='rubber', ao=False)
    node(p, root, (PRESS_COL, 1.0, 0), floor=False)

    # beam: unit length along +x (0 = ram centre, 1 = column); stretch-safe
    p = Part('hz_press_beam')
    p.box(0.5, -0.05, 0, 1.0, 0.5, 0.62, IRON, bevel=0.04, seg=1, cell='satin')
    for s in (-1, 1):
        p.box(0.5, 0.33, s * 0.312, 1.0, 0.08, 0.012, YEL, cell='satin', ao=False)
    node(p, root, (0, 1.0, 0), floor=False)

    # head: the crushing block (built for w = 3.8, the side-press footprint; block bottom at -0.5, crush plate to
    # -0.62). The runtime 9-slices x for other widths: the outer 0.3 (end caps) stays rigid.
    p = Part('hz_press_head')
    w = 3.8
    p.box(0, -0.47, 0, w - 0.28, 0.94, 1.7, '#9aa6b4', bevel=0.08, cell='steel')
    for s in (-1, 1):
        p.box(s * (w / 2 - 0.1), -0.5, 0, 0.2, 1.0, 1.74, RED, bevel=0.06, cell='gloss')
        p.box(0, -0.3, s * 0.86, w - 0.5, 0.5, 0.025, WHITE, uv=suv('stripes', 1.0), ao=False)
        for bx in (-1.3, -0.45, 0.45, 1.3):
            for by in (-0.38, 0.28):
                bolt(p, bx, by, s * 0.85, 0.045, axis='z' if s > 0 else '-z', washer=False)
        p.box(s * (w / 2 - 0.1), 0.16, 0.885, 0.12, 0.16, 0.03, WHITE, cell='g_amber', mat=1, ao=False)
    p.box(0, 0.45, 0, w - 0.5, 0.1, 1.4, IRON, bevel=0.03, seg=1, cell='satin')
    p.box(0, -0.58, 0, w - 0.4, 0.1, 1.5, DARK, bevel=0.02, seg=1, cell='steel')
    for k in range(9):
        p.box(-(w - 0.6) / 2 + k * (w - 0.6) / 8, -0.62, 0, 0.12, 0.06, 1.4, '#5a6470', cell='steel', ao=False)
    node(p, root, (0, 1.0, 0), floor=False)


# ====================================================================== hungry hands
def hands(root):
    # diner counter (origin at the counter centre on the floor of the belt; belt toward -x)
    p = Part('hz_hands_counter')
    teal, cherry = '#14b8a6', '#e21e3c'
    p.box(0, -0.45, 0, 1.5, 1.4, 2.6, teal, bevel=0.06, cell='satin')
    p.box(0, -0.45, 0, 1.56, 0.3, 2.66, cherry, bevel=0.03, seg=1, cell='gloss')
    for i in range(3):
        p.cyl(0, 0, 0, 0.035, 2.5, CHROME, seg=8, cell='chrome', R=AX['z'], pos=(-0.77, 0.12 + i * 0.25, -1.25),
              ao=False)
    for s in (-1, 1):  # chrome corner guards
        p.box(-0.72, -0.15, s * 1.27, 0.1, 1.1, 0.1, CHROME, cell='chrome')
    p.box(0, 0.93, 0, 1.7, 0.06, 2.8, CHROME, cell='chrome', ao=False)
    p.box(0, 0.99, 0, 1.66, 0.12, 2.76, '#f6f7f4', bevel=0.03, seg=1, cell='gloss')
    # service hatch: cherry side walls with chrome edges, dark back, striped header, lamp
    for s in (-1, 1):
        p.box(0.1, 1.11, s * 0.92, 0.9, 1.04, 0.14, cherry, bevel=0.04, seg=1, cell='gloss')
        p.box(-0.37, 1.11, s * 0.92, 0.05, 1.04, 0.18, CHROME, cell='chrome', ao=False)
    p.box(0.52, 1.11, 0, 0.08, 1.0, 1.72, '#1a1d22', cell='matte', ao=False)
    p.box(0.1, 2.13, 0, 1.0, 0.26, 2.04, WHITE, bevel=0.04, seg=1, uv=suv('stripes', 2.13))
    p.cyl(0, 0, 0, 0.03, 1.7, CHROME, seg=8, cell='chrome', R=AX['z'], pos=(-0.32, 1.98, -0.85), ao=False)
    for k, zz in enumerate((-0.45, 0.0, 0.42)):  # order tickets on the rail
        p.box(-0.33, 1.68, zz, 0.012, 0.3, 0.22, '#fffbe8', cell='matte', ao=False, R=rot(0, 0, 4 - 3 * k))
    beacon(p, 0.1, 2.39, 0, 0.16)
    # counter dressing: napkin box + squeeze bottles
    p.box(0.25, 1.11, 1.22, 0.3, 0.24, 0.2, CHROME, bevel=0.03, seg=1, cell='chrome')
    for k, c in enumerate(('#e5322b', '#ffcc1a')):
        p.lathe([(0, 0), (0.08, 0), (0.085, 0.24), (0.05, 0.3), (0.02, 0.36), (0, 0.37)], 0.3 + k * 0.2, 1.11,
                -1.22, c, seg=8, cell='gloss')
    node(p, root, (4.85, 0, 0))

    p = Part('hz_hands_sign')  # board + posts for the sign above one counter (same origin as the counter)
    for bx in (-0.35, 0.55):
        p.cyl(bx, 2.27, -0.06, 0.03, 0.27, CHROME, seg=6, cell='chrome', ao=False)
    board(p, 0, 3.05, 0, 2.2, 1.1)
    node(p, root, (4.85, 0, 0), floor=False)

    # sleeve: unit length along y (-0.5..0.5), World stretches scale.y and lays it along x
    p = Part('hz_hands_sleeve')
    seg = 16
    cols = []
    for k in range(seg):
        cols.append('#ffffff' if k % 8 in (0,) else '#e21e3c')
    V, F, C = [], [], []
    for yy in (-0.5, 0.5):
        for k in range(seg):
            a = TAU * k / seg
            V.append((0.26 * math.cos(a), yy, -0.26 * math.sin(a)))
    for k in range(seg):
        j = (k + 1) % seg
        F.append((k, j, seg + j, seg + k))
        C.append(cols[k])
    f = p.add(V, F, C, cell='satin', ao=False)
    p._fix_normals(f)
    node(p, root, (4.3, 1.5, 0), floor=False)

    # glove (built for the +x side: fingers toward -x), saturated nitrile blue with a dark toon outline,
    # red/yellow striped cuff. Origin = palm centre (World positions it at the arm tip).
    p = Part('hz_hands_glove')
    blue, line = '#2a6cff', '#0d1640'
    t = 0.034
    ellipsoid(p, (0, 0, 0), (0.38, 0.2, 0.36), blue, seg=14, rings=7, cell='satin', outline=line, grow=t)
    for f_ in range(4):
        zz = (f_ - 1.5) * 0.175
        Lf = 0.34 - abs(f_ - 1.5) * 0.05
        capsule(p, (-0.3, -0.01, zz), (-0.3 - Lf, -0.03, zz * 1.08), 0.092, blue, seg=8, rings=2, outline=line,
                grow=t)
    capsule(p, (-0.08, -0.04, 0.3), (-0.3, -0.06, 0.5), 0.088, blue, seg=8, rings=2, outline=line, grow=t)
    for i in (-1, 0, 1):  # back stitching
        p.box(0.02, 0.19, i * 0.12, 0.26, 0.02, 0.03, line, cell='matte', ao=False, R=rot(0, 0, -8))
    # striped cuff (flared ring toward the sleeve)
    p.lathe([(0.25, 0), (0.29, 0.06), (0.31, 0.2), (0.3, 0.24), (0.27, 0.24)], 0, 0, 0, WHITE, seg=18,
            cell='satin', uv=suv('stripes_ry', 0.0, 0.0, 2.6), R=AX['x'], pos=(0.24, 0, 0), ao=False)
    sh = p.lathe([(0.25 + t, -0.02), (0.29 + t, 0.06), (0.31 + t, 0.2), (0.3 + t, 0.26)], 0, 0, 0, line, seg=18,
                 caps=False, cell='matte', R=AX['x'], pos=(0.24, 0, 0), ao=False)
    flip(p, sh)
    node(p, root, (1.4, 1.5, 0), floor=False)


# ====================================================================== flambe
def flambe(root):
    w, ln = 3.2, 3.0
    p = Part('hz_flambe_tray')
    p.box(0, 0, -ln / 2, w, 0.08, ln, '#1c1d21', bevel=0.03, seg=1, cell='steel')
    for s in (-1, 1):
        p.box(s * (w / 2 - 0.04), 0, -ln / 2, 0.08, 0.11, ln, '#9aa4b0', bevel=0.02, seg=1, cell='steel')
        p.box(0, 0, -ln / 2 + s * (ln / 2 - 0.04), w, 0.11, 0.08, '#9aa4b0', bevel=0.02, seg=1, cell='steel')
    node(p, root)

    p = Part('hz_flambe_burner')  # origin = burner centre on the tray
    p.torus(0, 0.12, 0, 0.44, 0.09, '#c8743a', seg=20, seg2=6, cell='steel')
    p.cyl(0, 0.07, 0, 0.37, 0.06, '#2a1a12', seg=16, cell='steel', caps=False)
    p.lathe([(0.37, 0.06), (0.2, 0.06), (0.18, 0.11), (0.1, 0.14), (0, 0.145)], 0, 0.07, 0, BLK, seg=12, cell='satin',
            caps=False)
    for i in range(8):
        a = i * TAU / 8
        p.box(math.cos(a) * 0.44, 0.2, -math.sin(a) * 0.44, 0.06, 0.035, 0.06, WHITE, cell='g_blue', mat=1,
              ao=False, R=rot(math.degrees(a)))
    for i in range(4):  # cast-iron pan support fingers
        a = i * 90 + 45
        p.box(0, 0, 0, 0.36, 0.1, 0.07, '#24262b', cell='satin', R=rot(a), pos=at(rot(a), 0.66, 0.08, 0))
    node(p, root, (-0.8, 0, -0.75))

    p = Part('hz_flambe_pipe')  # gas manifold along the outer edge, unit length along -z (stretch-safe)
    p.cyl(0, 0, 0, 0.07, 1.0, '#c8743a', seg=10, cell='steel', R=AX['-z'], pos=(0, 0.1, 0))
    p.box(0, 0, -0.5, 0.12, 0.05, 1.0, IRON, cell='satin')
    node(p, root, (w / 2 + 0.3, 0, 0))

    p = Part('hz_flambe_valve')  # valve wheel + gauge at the front of the manifold
    p.cyl(0, 0.1, -0.2, 0.09, 0.18, '#c8743a', seg=10, cell='steel')
    p.torus(0, 0.34, -0.2, 0.17, 0.035, RED, seg=16, seg2=6, cell='gloss')
    for a in (0, 60, 120):
        p.box(0, 0.32, -0.2, 0.34, 0.03, 0.03, RED, cell='gloss', R=rot(a), pos=(0, 0.32, -0.2))
    p.cyl(0, 0.3, -0.2, 0.045, 0.08, CHROME, seg=8, cell='chrome')
    p.cyl(0, 0.1, 0.12, 0.05, 0.3, '#c8743a', seg=8, cell='steel')
    p.cyl(0, 0, 0, 0.13, 0.06, CHROME, seg=16, cell='chrome', R=AX['z'], pos=(0, 0.46, 0.08))
    p.plane_uv(0, 0.35, 0.145, 0.22, 0.22, 'gauge')
    node(p, root, (w / 2 + 0.3, 0, 0))



# ====================================================================== robot claw
def claw(root):
    H = CLAW_H
    p = Part('hz_claw_base')
    for s in (-1, 1):
        x = s * POST_X
        p.box(x, 0, 0, 1.0, 0.18, 1.0, DARK, bevel=0.05, seg=1, cell='steel')
        for bx, bz in ((-0.36, -0.36), (0.36, -0.36), (-0.36, 0.36), (0.36, 0.36)):
            bolt(p, x + bx, 0.18, bz, 0.05, axis='y')
        p.box(x, 0.18, 0, 0.62, 2.6, 0.62, WHITE, bevel=0.07, uv=suv('stripes', 0.18))
        p.box(x, 2.74, 0, 0.7, 0.16, 0.7, CHROME, bevel=0.04, seg=1, cell='chrome', ao=False)
    # sign board in front of the right post
    p.box(POST_X, 2.86, 0.22, 0.36, 0.06, 0.2, CHROME, cell='chrome', ao=False)
    board(p, POST_X, 3.55, 0.34, 2.8, 1.4)
    node(p, root)

    p = Part('hz_claw_top')  # lifts with the overhead (telescopic poles slide out of the fixed sleeves)
    for s in (-1, 1):
        p.cyl(s * POST_X, H - 70, 0, 0.2, 70, '#3a404b', seg=12, cell='steel', caps=False)
    L = POST_X * 2 + 0.9
    p.box(0, H - 0.3, 0, L, 0.62, 0.8, '#30353d', bevel=0.08, cell='satin')
    for s in (-1, 1):
        stripe_panel(p, -L / 2 + 0.1, L / 2 - 0.1, H - 0.22, H + 0.24, s * 0.405, face=s, w=0.3)
        p.cyl(0, 0, 0, 0.06, POST_X * 2, CHROME, seg=8, cell='chrome', R=AX['x'], pos=(-POST_X, H - 0.36, s * 0.42),
              ao=False)
        x = s * POST_X
        p.box(x, H - 0.45, 0, 0.56, 0.95, 0.96, ORANGE, bevel=0.1, cell='gloss')
        p.box(x + s * 0.3, H - 0.25, 0, 0.12, 0.5, 0.6, IRON, bevel=0.03, seg=1, cell='satin')
        for bz in (-0.3, 0.3):
            bolt(p, x, H + 0.5, bz, 0.04, axis='y', washer=False)
    # drag chain on top of the rail
    for k in range(13):
        p.box(-POST_X + 0.6 + k * 0.6, H + 0.32, -0.18, 0.5, 0.12, 0.22, BLK, cell='rubber', ao=False)
    node(p, root, floor=False)

    # TALL tower mode (experimental): one-sided jib on the +x post, open far end (end stop at x -3.3, past the
    # carriage sweep -2.4); lifts with the overhead like hz_claw_top (built at the same H)
    p = Part('hz_claw_jib')
    p.cyl(POST_X, H - 70, 0, 0.2, 70, '#3a404b', seg=12, cell='steel', caps=False)
    x0, x1 = -3.3, POST_X + 0.45
    L, cx = x1 - x0, (x0 + x1) / 2
    p.box(cx, H - 0.3, 0, L, 0.62, 0.8, '#30353d', bevel=0.08, cell='satin')
    for s in (-1, 1):
        stripe_panel(p, x0 + 0.1, x1 - 0.1, H - 0.22, H + 0.24, s * 0.405, face=s, w=0.3)
        p.cyl(0, 0, 0, 0.06, L - 0.6, CHROME, seg=8, cell='chrome', R=AX['x'], pos=(x0 + 0.3, H - 0.36, s * 0.42), ao=False)
    p.box(POST_X, H - 0.45, 0, 0.56, 0.95, 0.96, ORANGE, bevel=0.1, cell='gloss')
    p.box(POST_X + 0.3, H - 0.25, 0, 0.12, 0.5, 0.6, IRON, bevel=0.03, seg=1, cell='satin')
    # diagonal brace under the jib root + red end stop with a beacon at the open end
    rod(p, (POST_X - 0.1, H - 2.2, 0), (POST_X - 2.2, H - 0.32, 0), 0.09, '#3a404b', seg=8, cell='steel')
    p.box(x0 + 0.12, H - 0.55, 0, 0.3, 1.1, 0.96, '#e5322b', bevel=0.08, cell='gloss')
    # lit red dome (no glow primitive: the jib stays one draw call like hz_claw_top)
    r = 0.14
    p.cyl(x0 + 0.12, H + 0.55, 0, r * 1.15, 0.1, BLK, seg=12, cell='rubber')
    p.lathe([(r, 0), (r * 0.98, r * 0.5), (r * 0.8, r * 1.05), (r * 0.45, r * 1.35), (0, r * 1.45)], x0 + 0.12, H + 0.65, 0,
            '#ff3b30', seg=12, cell='gloss', ao=False)
    for k in range(10):
        p.box(x0 + 0.9 + k * 0.6, H + 0.32, -0.18, 0.5, 0.12, 0.22, BLK, cell='rubber', ao=False)
    node(p, root, floor=False)
    # TALL: telescopic extension pole (unit height 0..1, scaled by code) for masts that ride up (press, spatula, hands)
    p = Part('hz_mast_pole')
    p.cyl(0, 0, 0, 0.16, 1.0, '#3a404b', seg=12, cell='steel', caps=False)
    p.box(0, 0, 0.15, 0.06, 1.0, 0.04, YEL, cell='satin', ao=False)
    node(p, root, floor=False)

    p = Part('hz_claw_carriage')  # origin at the carriage (H - 0.5), moves along x
    p.box(0, -0.42, 0, 1.3, 0.7, 1.16, ORANGE, bevel=0.16, cell='gloss')
    stripe_panel(p, -0.5, 0.5, -0.32, -0.12, 0.585, face=1, w=0.16)
    for sx in (-1, 1):
        for sz in (-1, 1):
            p.cyl(0, 0, 0, 0.14, 0.1, BLK, seg=12, cell='rubber', R=AX['z'], pos=(sx * 0.42, 0.14, sz * 0.42 - 0.05))
    p.cyl(0, 0, 0, 0.28, 0.6, '#3a404b', seg=14, cell='steel', R=AX['z'], pos=(0, 0.12, -0.3))
    p.cyl(0, 0, 0, 0.3, 0.05, YEL, seg=14, cell='satin', R=AX['z'], pos=(0, 0.12, 0.3))
    p.sphere(0, -0.1, 0.6, 0.1, WHITE, seg=10, rings=5, cell='g_red', mat=1, ao=False)
    node(p, root, (0, H - 0.5, 0), floor=False)

    p = Part('hz_claw_rod')  # unit length along y (-0.5..0.5); World stretches it
    p.cyl(0, -0.5, 0, 0.12, 1.0, CHROME, seg=12, cell='chrome', caps=False, ao=False)
    p.cyl(0.18, -0.5, 0, 0.035, 1.0, BLK, seg=6, cell='rubber', caps=False, ao=False)
    node(p, root, (0, H - 2.0, 0), floor=False)

    p = Part('hz_claw_head')  # bold orange motor head (origin = head position set by World)
    p.cyl(0, 0.32, 0, 0.2, 0.3, CHROME, seg=12, cell='chrome', ao=False)
    p.lathe([(0.4, -0.3), (0.56, -0.22), (0.64, -0.05), (0.64, 0.3), (0.56, 0.4)], 0, 0, 0, ORANGE, seg=24,
            cell='gloss')
    p.lathe([(0.655, -0.02), (0.655, 0.16)], 0, 0, 0, WHITE, seg=24, caps=False, uv=suv('stripes', 1.0, 0.0, 2.0),
            ao=False)
    p.cyl(0, 0.38, 0, 0.6, 0.12, BLK, seg=24, cell='satin')
    p.lathe([(0.4, -0.3), (0.3, -0.42), (0, -0.46)], 0, 0, 0, '#3a404b', seg=16, cell='steel')
    p.sphere(0, 0.12, 0.6, 0.12, WHITE, seg=12, rings=6, cell='g_red', mat=1, ao=False)
    p.cyl(0, 0, 0, 0.16, 0.06, CHROME, seg=14, cell='chrome', R=AX['z'], pos=(0, 0.12, 0.56), ao=False)
    for i in range(6):
        a = i * TAU / 6 + 0.5
        bolt(p, math.cos(a) * 0.46, 0.5, -math.sin(a) * 0.46, 0.04, axis='y', washer=False)
    node(p, root, (0, 3.2, 0), floor=False)

    p = Part('hz_claw_fingers')  # three chunky fingers (rotate about y under the head)
    for i in range(3):
        a = i * 120.0
        R = rot(a)

        def W(x, y, z=0.0):
            v = R @ Vector((x, y, z))
            return (v.x, v.y, v.z)
        p.box(0, 0, 0, 0.3, 0.2, 0.3, '#3a404b', bevel=0.04, seg=1, cell='steel', R=R, pos=W(0.3, -0.52))
        rod(p, W(0.2, -0.45), W(0.5, -0.86), 0.06, CHROME, seg=8, cell='chrome', ao=False)
        p.box(0, 0, 0, 0.24, 0.62, 0.26, '#4a525e', bevel=0.05, seg=1, cell='steel', R=R @ rot(0, 0, 28),
              pos=W(0.33, -0.98))
        p.cyl(0, 0, 0, 0.16, 0.34, BLK, seg=12, cell='satin', R=R @ AX['z'], pos=W(0.6, -0.98, -0.17))
        pts = [(0.62, -1.02), (0.82, -1.16), (0.93, -1.38), (0.9, -1.6), (0.76, -1.78), (0.58, -1.88)]
        sweep(p, [W(x, y) for x, y in pts], [0.15, 0.15, 0.135, 0.115, 0.085, 0.03],
              [ORANGE, ORANGE, ORANGE, ORANGE, '#d8dde4'], seg=8, cell='gloss', up=tuple(R @ Vector((0, 0, 1))))
    node(p, root, (0, 3.2, 0), floor=False)


# ====================================================================== laser
def laser(root):
    h = 2.0
    p = Part('hz_laser_base')
    p.box(0, 0, 0, 0.8, 0.14, 0.8, '#eef3fb', bevel=0.06, cell='gloss')
    p.cyl(0, 0.14, 0, 0.24, 0.08, '#1d2550', seg=16, cell='gloss')
    for bx, bz in ((-0.28, -0.28), (0.28, -0.28), (-0.28, 0.28), (0.28, 0.28)):
        bolt(p, bx, 0.14, bz, 0.035, axis='y', washer=False, color=CHROME, cell='chrome')
    p.box(0, 0.06, 0.4, 0.5, 0.04, 0.012, WHITE, cell='g_cyan', mat=1, ao=False)
    node(p, root, (2.45, 0, 0))

    p = Part('hz_laser_column')  # unit height (0..1) chrome column + cyan LED strip; World/runtime scales y
    p.cyl(0, 0, 0, 0.15, 1.0, '#e6edf5', seg=14, cell='chrome', caps=False, ao=False)
    p.box(0, 0, 0.15, 0.06, 1.0, 0.04, WHITE, cell='g_cyan', mat=1, ao=False)
    node(p, root, (2.45, 0.22, 0), floor=False)

    p = Part('hz_laser_head')  # emitter at the beam axis of the +x post (lens toward -x)
    p.box(0, -0.33, 0, 0.6, 0.66, 0.6, '#1d2550', bevel=0.12, cell='gloss')
    for s in (-1, 1):
        p.box(0.04, -0.26, s * 0.3, 0.42, 0.52, 0.03, '#eef3fb', bevel=0.012, seg=1, cell='gloss', ao=False)
    for k in range(4):
        p.box(0.31, -0.25 + k * 0.14, 0, 0.06, 0.06, 0.46, '#c9d3de', cell='steel', ao=False)
    p.cyl(0, 0, 0, 0.17, 0.16, CHROME, seg=16, cell='chrome', R=AX['-x'], pos=(-0.29, 0, 0), ao=False)
    p.cyl(0, 0, 0, 0.12, 0.02, WHITE, seg=16, cell='g_mag', mat=1, R=AX['-x'], pos=(-0.45, 0, 0), ao=False)
    p.torus(0, 0, 0, 0.17, 0.035, CHROME, seg=16, seg2=6, cell='chrome', R=AX['-x'], pos=(-0.45, 0, 0), ao=False)
    # magenta beacon on the emitter top (clear of the sign above)
    p.cyl(0, 0.3, 0.08, 0.09, 0.08, CHROME, seg=12, cell='chrome', ao=False)
    p.sphere(0, 0.5, 0.08, 0.12, WHITE, seg=12, rings=6, cell='g_mag', mat=1, ao=False)
    node(p, root, (2.45, h, 0), floor=False)

    p = Part('hz_laser_mast')  # sign mast behind the sign plane (sign + hz_board at h + 1.75 over one post)
    p.cyl(0, 0.3, -0.12, 0.04, 1.03, '#e6edf5', seg=8, cell='chrome', ao=False)
    p.box(0, 1.1, -0.1, 0.24, 0.16, 0.08, CHROME, bevel=0.015, seg=1, cell='chrome', ao=False)
    node(p, root, (2.45, h, 0), floor=False)

    p = Part('hz_laser_lbl')  # text label on the emitter's camera face (never mirrored)
    p.plane_uv(0, -0.065, 0, 0.38, 0.13, 'lbl_laser')
    node(p, root, (2.49, h - 0.2 + 0.065, 0.317), floor=False)


# ====================================================================== spatula (barrier arm)
# Contract of PropsKitchen.spatula: built for side -1 (post on the left, arm pointing +x over the belt when
# down); the hinge axis runs along z, the arm swings in the x-y plane. Pivot at (0, HY, 0); rotation.z = 0 lays
# the arm flat, PI/2 = up. The blade lies IN the swing plane (its face looks at the gameplay camera in every
# pose). Blade part origin on the handle axis at x = L - BL (pivot space); the blade hangs from the cranked
# shank: bottom edge SP_HY - 0.08 below the axis (just above the belt when flat), tip at x = L.
SP_HY, SP_L, SP_BL = 0.95, 4.35, 1.7
SP_BOT = -(SP_HY - 0.08)          # blade bottom edge below the handle axis (-0.87)
SP_TOP = 0.02                     # blade top edge
SP_H0 = 0.3                       # grip starts here (pivot space)
SP_H1 = 2.15                      # ferrule end of the grip; the cranked shank runs SP_H1 .. L - BL


def spatula(root):
    """hz_spatula (post; origin = belt-top plane at the hinge x/z) > hz_spatula_pivot (hinge empty) > parts
    hz_spatula_hub, hz_spatula_handle (origin x = SP_H0, length SP_H1 - SP_H0 along +x), hz_spatula_blade
    (origin on the handle axis at x = L - BL; cranked shank + slotted blade, squashed as one by World) and the
    empty hz_spatula_tip at the blade tip's bottom corner (the impact point)."""
    HY = SP_HY
    zp = -0.55                    # post centre (behind the arm plane)
    p = Part('hz_spatula')
    p.box(0, 0, zp, 1.15, 0.14, 1.15, DARK, bevel=0.045, seg=1, cell='steel')
    for bx, bz in ((-0.42, -0.42), (0.42, -0.42), (-0.42, 0.42), (0.42, 0.42)):
        bolt(p, bx, 0.14, zp + bz, 0.05, axis='y')
    p.box(0, 0.14, zp, 0.54, HY + 0.4, 0.54, WHITE, bevel=0.06, uv=suv('stripes', 0.14))
    p.box(0, HY + 0.54, zp, 0.62, 0.1, 0.62, CHROME, bevel=0.03, seg=1, cell='chrome', ao=False)
    beacon(p, 0, HY + 0.64, zp, 0.15)
    # bearing block on the post front + axle stub; the hub turns on it
    p.box(0, HY - 0.36, zp + 0.3, 0.72, 0.72, 0.12, IRON, bevel=0.05, seg=1, cell='satin')
    for bx in (-0.26, 0.26):
        for by in (-0.26, 0.26):
            bolt(p, bx, HY + by, zp + 0.36, 0.04, axis='z', washer=False)
    p.cyl(0, 0, 0, 0.2, 0.12, CHROME, seg=18, cell='chrome', R=AX['z'], pos=(0, HY, zp + 0.36), ao=False)
    # gas-spring damper on the post side (static)
    p.cyl(-0.33, 0.14, zp, 0.07, 0.62, BLK, seg=10, cell='rubber')
    p.cyl(-0.33, 0.76, zp, 0.035, 0.36, CHROME, seg=8, cell='chrome', ao=False)
    p.box(-0.33, 1.1, zp, 0.14, 0.1, 0.16, IRON, cell='satin')
    p.plane_uv(0, 0.42, zp + 0.275, 0.4, 0.35, 'warn_tri')
    o = node(p, root, (0, 0, 0))
    pivot = empty('hz_spatula_pivot', o, (0, HY, 0), 0.4)

    # hub on the axle + counterweight behind the hinge (-x), clamp collar holding the grip end
    p = Part('hz_spatula_hub')
    p.cyl(0, 0, 0, 0.29, 0.46, '#5a6470', seg=20, cell='steel', R=AX['z'], pos=(0, 0, -0.2))
    p.cyl(0, 0, 0, 0.14, 0.06, CHROME, seg=12, cell='chrome', R=AX['z'], pos=(0, 0, 0.26), ao=False)
    bolt(p, 0, 0, 0.32, 0.07, axis='z', washer=False)
    p.box(0, -0.15, 0, 0.6, 0.3, 0.3, '#5a6470', bevel=0.04, seg=1, cell='steel', pos=(0.2, -0.15, 0))
    p.box(-0.54, -0.25, 0, 0.48, 0.5, 0.5, YEL, bevel=0.09, cell='gloss')
    stripe_panel(p, -0.74, -0.34, -0.19, 0.19, 0.256, face=1, w=0.12)
    stripe_panel(p, -0.74, -0.34, -0.19, 0.19, -0.256, face=-1, w=0.12)
    p.box(-0.3, -0.12, 0, 0.18, 0.24, 0.3, '#5a6470', bevel=0.03, seg=1, cell='steel')
    p.cyl(0, 0, 0, 0.15, 0.2, CHROME, seg=16, cell='chrome', R=AX['x'], pos=(SP_H0 - 0.12, 0, 0), ao=False)
    for s_ in (-1, 1):
        bolt(p, SP_H0 - 0.02, 0, s_ * 0.15, 0.035, axis='z' if s_ > 0 else '-z', washer=False)
    node(p, pivot, (0, 0, 0), floor=False)

    # grip: oval red enamel handle with black rubber grip rings, rivets through the steel tang
    p = Part('hz_spatula_handle')
    gl = SP_H1 - SP_H0
    p.lathe([(0.0, 0), (0.12, 0.0), (0.135, 0.12), (0.125, gl * 0.45), (0.135, gl - 0.25), (0.13, gl - 0.12),
             (0.12, gl), (0.0, gl)], 0, 0, 0, [RED] * 7, seg=16, cell='gloss', R=AX['x'], scale=(1.12, 1, 0.92),
            pos=(0, 0, 0))
    for k in range(4):
        xx = 0.18 + k * 0.13
        p.lathe([(0.141, 0), (0.141, 0.06)], 0, 0, 0, BLK, seg=16, caps=False, cell='rubber', R=AX['x'],
                scale=(1.12, 1, 0.92), pos=(xx, 0, 0), ao=False)
    for k in range(3):
        xx = gl * 0.42 + k * gl * 0.16
        for s_ in (-1, 1):
            p.cyl(0, 0, 0, 0.04, 0.02, CHROME, seg=10, cell='chrome', R=AX['z' if s_ > 0 else '-z'],
                  pos=(xx, 0, s_ * 0.118), ao=False)
    # chrome ferrule at the blade end
    p.lathe([(0.0, 0), (0.14, 0.0), (0.15, 0.04), (0.15, 0.16), (0.11, 0.24), (0.0, 0.24)], 0, 0, 0, CHROME,
            seg=16, cell='chrome', R=AX['x'], pos=(gl - 0.1, 0, 0), ao=False)
    node(p, pivot, (SP_H0, 0, 0), floor=False)

    # blade group (origin on the handle axis at x = L - BL): cranked steel shank from the ferrule down to the
    # blade heel, then a wide slotted stainless turner in the swing plane. Slight bow toward the camera along
    # its length, single-bevel working edge at the bottom, rounded tip corners, riveted heel plate, red safety
    # edge on the tip (glow).
    p = Part('hz_spatula_blade')
    BL, TH = SP_BL, 0.056
    Y0, Y1 = SP_BOT, SP_TOP
    yc = (Y0 + Y1) / 2
    x0 = SP_H1 - (SP_L - SP_BL)   # shank start in blade space (-0.5)
    sp = [(x0 + 0.0, 0.0), (x0 + 0.14, -0.01), (x0 + 0.27, -0.12), (x0 + 0.38, -0.3), (x0 + 0.5, yc + 0.02),
          (0.22, yc)]
    sweep(p, [(x, y, 0) for x, y in sp], [0.095, 0.09, 0.085, 0.082, 0.08, 0.078], "#d3dbe4", seg=8,
          cell='steel', up=(0, 0, 1))
    xs = [0.0, 0.13, 0.36, 0.45, 0.6, 0.69, 0.84, 0.93, 1.08, 1.17, 1.32, 1.41, 1.57, BL]
    ys = [Y0, Y0 + 0.07, Y0 + 0.17, Y1 - 0.15, Y1]
    slots = (2, 4, 6, 8, 10)

    def is_hole(i, j):
        return i in slots and j == 2

    def bow(x):
        t = x / BL
        return 0.07 * t * t

    def corner(i, j, x, y):
        # rounded tip corners and softened heel corners (pull the outer corner verts in)
        if i == len(xs) - 1 and j in (0, len(ys) - 1):
            return x - 0.1, y + (0.1 if j == 0 else -0.1)
        if i == 0 and j in (0, len(ys) - 1):
            return x + 0.06, y + (0.06 if j == 0 else -0.06)
        return x, y
    nx, ny = len(xs), len(ys)
    V, Fc, C = [], [], []

    def vid(i, j, front):
        return (i * ny + j) * 2 + (1 if front else 0)
    for i, x in enumerate(xs):
        for j, y in enumerate(ys):
            cx, cy = corner(i, j, x, y)
            zb = bow(x)
            # single-bevel working edge: the front face drops to a thin edge along the bottom row
            front = zb + (TH / 2 if j > 0 else -TH / 2 + 0.014)
            V.append((cx, cy, zb - TH / 2))
            V.append((cx, cy, front))
    for i in range(nx - 1):
        for j in range(ny - 1):
            if is_hole(i, j):
                continue
            a, b, c, d = (i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)
            Fc.append(tuple(vid(*q, True) for q in (a, b, c, d)))
            C.append('#ffffff' if j > 0 else '#f4f8fc')
            Fc.append(tuple(vid(*q, False) for q in (a, d, c, b)))
            C.append('#dfe5eb')
            for (n0, n1, ni, nj) in ((a, b, i, j - 1), (b, c, i + 1, j), (c, d, i, j + 1), (d, a, i - 1, j)):
                outside = ni < 0 or nj < 0 or ni >= nx - 1 or nj >= ny - 1
                if outside or is_hole(ni, nj):
                    Fc.append((vid(*n0, False), vid(*n1, False), vid(*n1, True), vid(*n0, True)))
                    C.append('#6f7b88' if not outside else '#b9c4cf')
    f = p.add(V, Fc, C, uv=region_uv('brushed_satin', 0, 1, (0.0, BL), (Y0, Y1)), ao=False)
    p._fix_normals(f)
    # heel plate + rivets where the shank lands (both faces)
    for s_ in (-1, 1):
        p.box(0.2, yc - 0.17, s_ * (TH / 2 + 0.008), 0.3, 0.34, 0.016, '#c9d3de', cell='steel', ao=False)
        for yy in (yc - 0.08, yc + 0.08):
            p.cyl(0, 0, 0, 0.032, 0.02, CHROME, seg=8, cell='chrome', R=AX['z' if s_ > 0 else '-z'],
                  pos=(0.2, yy, s_ * (TH / 2 + 0.016)), ao=False)
    # red safety edge on the tip (glow) so the end of the blade reads at a glance
    p.box(BL - 0.03, Y0 + 0.16, bow(BL), 0.05, (Y1 - Y0) - 0.32, TH + 0.024, WHITE, cell='g_red', mat=1, ao=False)
    node(p, pivot, (SP_L - SP_BL, 0, 0), floor=False)
    empty('hz_spatula_tip', pivot, (SP_L, SP_BOT, 0), 0.2)


ALL = ['knife', 'hotplate', 'spoiled', 'press', 'hands', 'flambe', 'claw', 'laser', 'spatula']
