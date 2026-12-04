"""Finish characters: skinned chunky toy figures (customers + kitchen workers).

All geometry is built in Blender armature space around the shared skeleton (people_rig), with
per-vertex bone weights. Joints use the toy-figure trick: a ball centred on every joint pivot
(shoulder, elbow, hip, knee) rides with the child bone, so rotating a limb never opens a gap; the
limb tubes blend their weights across elbows/knees and the torso blends hips -> spine -> chest.

One material for everything: atlas x vertex color. The atlas holds flat cells that set roughness
/ metalness (skin, cloth, hair, gloss, metal, eye) and one Pillow-drawn badge.
"""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import people_rig as R
from .empire_geo import lin

C = R.C
TAU = math.pi * 2

# ---------------------------------------------------------------------------- atlas
ATLAS = 256
CELLS = {  # name: (rough, metal, (x, y) cell in 32 px units)
    'skin': (0.55, 0.0, (0, 0)), 'cloth': (0.86, 0.0, (1, 0)), 'hair': (0.48, 0.0, (2, 0)),
    'gloss': (0.18, 0.0, (3, 0)), 'metal': (0.28, 1.0, (4, 0)), 'eye': (0.08, 0.0, (5, 0)),
    'shoe': (0.4, 0.0, (6, 0)), 'satin': (0.36, 0.0, (7, 0)),
}
BADGE = (0, 32, 64, 64)  # x, y, w, h (PIL coords)


def build_atlas(folder):
    from PIL import Image, ImageDraw
    col = Image.new('RGB', (ATLAS, ATLAS), (255, 255, 255))
    orm = np.zeros((ATLAS, ATLAS, 3), np.uint8)
    orm[..., 0] = 255
    orm[..., 1] = int(0.8 * 255)
    for name, (rough, metal, (cx, cy)) in CELLS.items():
        orm[cy * 32:(cy + 1) * 32, cx * 32:(cx + 1) * 32, 1] = int(rough * 255)
        orm[cy * 32:(cy + 1) * 32, cx * 32:(cx + 1) * 32, 2] = int(metal * 255)
    # badge: red disc, white ring, a little burger (drawn at 4x, downsampled)
    S = 4
    big = Image.new('RGB', (BADGE[2] * S, BADGE[3] * S), (255, 255, 255))
    d = ImageDraw.Draw(big)
    w = BADGE[2] * S
    d.ellipse((0, 0, w - 1, w - 1), fill=(232, 52, 42))
    d.ellipse((14, 14, w - 15, w - 15), outline=(255, 255, 255), width=10)
    cx = w // 2
    d.chord((cx - 70, 52, cx + 70, 172), 180, 360, fill=(245, 168, 60))       # top bun
    d.rectangle((cx - 74, 112, cx + 74, 126), fill=(88, 190, 60))            # lettuce
    d.rounded_rectangle((cx - 72, 126, cx + 72, 150), 10, fill=(110, 58, 34))  # patty
    d.rounded_rectangle((cx - 66, 152, cx + 66, 178), 12, fill=(245, 168, 60))  # bottom bun
    for sx, sy in ((-30, 86), (8, 76), (40, 92), (-6, 100)):
        d.ellipse((cx + sx - 6, sy - 4, cx + sx + 6, sy + 4), fill=(255, 246, 220))
    col.paste(big.resize((BADGE[2], BADGE[3]), Image.LANCZOS), (BADGE[0], BADGE[1]))
    orm[BADGE[1]:BADGE[1] + BADGE[3], BADGE[0]:BADGE[0] + BADGE[2], 1] = int(0.5 * 255)
    import os
    os.makedirs(folder, exist_ok=True)
    cp = os.path.join(folder, 'people_color.png')
    op = os.path.join(folder, 'people_orm.png')
    col.save(cp)
    Image.fromarray(orm).save(op)
    return cp, op


def cell_uv(name):
    cx, cy = CELLS[name][2]
    return ((cx + 0.5) * 32 / ATLAS, 1 - (cy + 0.5) * 32 / ATLAS)


def badge_uv(a, b):
    """a, b in [-1, 1] -> badge UV."""
    x, y, w, h = BADGE
    return ((x + w / 2 + a * w * 0.47) / ATLAS, 1 - (y + h / 2 - b * h * 0.47) / ATLAS)


# ---------------------------------------------------------------------------- weights
def W(*pairs):
    return dict(pairs)


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def torso_w(v):
    u = v.z
    a = smooth(0.94, 1.10, u)
    b = smooth(1.18, 1.32, u)
    w = {'hips': 1 - a, 'spine': a * (1 - b), 'chest': a * b}
    return {k: x for k, x in w.items() if x > 1e-3}


# ---------------------------------------------------------------------------- builder
class Body:
    def __init__(self, name, sk):
        self.name = name
        self.sk = sk
        self.bm = bmesh.new()
        self.lc = self.bm.loops.layers.float_color.new('Color')
        self.luv = self.bm.loops.layers.uv.new('UVMap')
        self.dl = self.bm.verts.layers.deform.verify()
        self.gi = {b: i for i, b in enumerate(R.NAMES)}

    def add(self, V, F, color, cell='cloth', weights='chest', uv=None, hard=False):
        bm = self.bm
        bv = [bm.verts.new(v) for v in V]
        for i, v in enumerate(bv):
            w = weights(V[i]) if callable(weights) else (weights[i] if isinstance(weights, list) else weights)
            if isinstance(w, str):
                w = {w: 1.0}
            tot = sum(w.values())
            for b, x in w.items():
                v[self.dl][self.gi[b]] = x / tot
        cuv = cell_uv(cell)
        made = []
        for fi, f in enumerate(F):
            try:
                face = bm.faces.new([bv[i] for i in f])
            except ValueError:
                continue
            if callable(color):  # per-face (crisp splits): evaluated at the face centre
                fc = sum((Vector(V[i]) for i in f), Vector()) / len(f)
                c = color(fc)
            else:
                c = color[fi] if isinstance(color, list) else color
            lc = lin(c)
            for ci, lp in enumerate(face.loops):
                vi = f[ci]
                lp[self.lc] = lc
                lp[self.luv].uv = cuv if uv is None else uv(V[vi])
            face.smooth = not hard
            made.append(face)
        return made

    # ------------------------------------------------------------------ primitives
    def ellipsoid(self, c, r, color, seg=12, rings=8, M=None, flat_below=None, bump=None, **kw):
        """Ellipsoid centred at c with radii r = (l, f, u) (character axes), optional rotation M (3x3
        in armature axes), optional bump(theta, phi) radius scale. flat_below clamps u (soles)."""
        V, F = [], []
        V.append(Vector((0, 0, 1)))
        for i in range(1, rings):
            th = math.pi * i / rings
            for j in range(seg):
                ph = TAU * j / seg
                V.append(Vector((math.sin(th) * math.sin(ph), math.sin(th) * math.cos(ph), math.cos(th))))
        V.append(Vector((0, 0, -1)))
        out = []
        for k, n in enumerate(V):
            th = math.acos(max(-1.0, min(1.0, n.z)))
            ph = math.atan2(n.x, n.y)
            s = bump(th, ph) if bump else 1.0
            p = Vector((n.x * r[0] * s, -n.y * r[1] * s, n.z * r[2] * s))  # +y of n = forward
            if M is not None:
                p = M @ p
            p = p + c
            if flat_below is not None and p.z < flat_below:
                p.z = flat_below
            out.append(p)
        last = len(V) - 1
        for j in range(seg):
            F.append((0, 1 + (j + 1) % seg, 1 + j)[::-1])
        for i in range(rings - 2):
            a0 = 1 + i * seg
            b0 = a0 + seg
            for j in range(seg):
                j2 = (j + 1) % seg
                F.append((a0 + j, a0 + j2, b0 + j2, b0 + j)[::-1])
        a0 = 1 + (rings - 2) * seg
        for j in range(seg):
            F.append((last, a0 + j, a0 + (j + 1) % seg)[::-1])
        return self.add(out, F, color, **kw)

    def lathe(self, prof, c, color, seg=14, sl=1.0, sf=1.0, caps=(True, True), phase=0.0, **kw):
        """Revolve [(r, u)] about the vertical through c; sl/sf scale the l/f radii.
        color: hex, per-band list (len(prof) - 1) or fn(v)."""
        V, F, cols = [], [], []
        rows = []
        for r, u in prof:
            row = []
            for j in range(seg):
                a = TAU * j / seg + phase
                row.append(len(V))
                V.append(c + Vector((r * sl * math.sin(a), -r * sf * math.cos(a), u)))
            rows.append(row)
        for k in range(len(rows) - 1):
            A, B = rows[k], rows[k + 1]
            cc = color[k] if isinstance(color, list) else color
            for j in range(seg):
                j2 = (j + 1) % seg
                F.append((A[j], A[j2], B[j2], B[j]))
                cols.append(cc)
        if caps[0]:
            F.append(tuple(rows[0]))
            cols.append(color[0] if isinstance(color, list) else color)
        if caps[1]:
            F.append(tuple(reversed(rows[-1])))
            cols.append(color[-1] if isinstance(color, list) else color)
        if callable(color):
            cols = color
        faces = self.add(V, F, cols, **kw)
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return faces

    def tube(self, pts, radii, color, seg=8, weights=None, caps=(False, False), ref=None, sx=1.0, **kw):
        """Generalized cylinder through pts (armature space) with per-ring radii.
        weights: per-ring dict list. sx scales the ring along its 'ref' side axis."""
        V, F, Wt = [], [], []
        n = len(pts)
        ref = ref or Vector((0, -1, 0))
        for i, p in enumerate(pts):
            t = (pts[min(n - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
            a = ref - t * ref.dot(t)
            if a.length < 1e-4:
                a = Vector((1, 0, 0)) - t * t.x
            a.normalize()
            b = t.cross(a)
            for j in range(seg):
                ang = TAU * j / seg
                V.append(p + (a * math.cos(ang) + b * math.sin(ang) * sx) * radii[i])
                Wt.append(weights[i])
        for i in range(n - 1):
            for j in range(seg):
                j2 = (j + 1) % seg
                F.append((i * seg + j, i * seg + j2, (i + 1) * seg + j2, (i + 1) * seg + j))
        if caps[0]:
            F.append(tuple(range(seg)))
            # cap uses ring 0
        if caps[1]:
            F.append(tuple(reversed(range((n - 1) * seg, n * seg))))
        faces = self.add(V, F, color, weights=Wt, **kw)
        bmesh.ops.recalc_face_normals(self.bm, faces=faces)
        return faces

    def surface(self, fn, nu, nv, color, wrap_u=True, **kw):
        """Parametric grid fn(i/nu, j/nv) -> point; wraps in u."""
        V, F = [], []
        cu = nu if wrap_u else nu + 1
        for j in range(nv + 1):
            for i in range(cu):
                V.append(fn(i / nu, j / nv))
        for j in range(nv):
            for i in range(nu if wrap_u else nu):
                i2 = (i + 1) % cu if wrap_u else i + 1
                F.append((j * cu + i, j * cu + i2, (j + 1) * cu + i2, (j + 1) * cu + i))
        faces = self.add(V, F, color, **kw)
        return faces

    def disc(self, c, normal, up, rad, seg=12, uv=None, color='#ffffff', **kw):
        n = normal.normalized()
        a = (up - n * up.dot(n)).normalized()
        b = a.cross(n)
        V = [c]
        U = [(0.0, 0.0)]
        for j in range(seg):
            ang = TAU * j / seg
            V.append(c + (b * math.cos(ang) + a * math.sin(ang)) * rad)
            U.append((math.cos(ang), math.sin(ang)))
        F = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
        lut = {tuple(v): U[i] for i, v in enumerate(V)}
        faces = self.add(V, F, color, uv=(lambda v: badge_uv(*lut[tuple(v)])) if uv == 'badge' else None, **kw)
        for f in faces:
            f.normal_update()
            if f.normal.dot(n) < 0:
                f.normal_flip()
        return faces

    # ------------------------------------------------------------------ output
    def finish(self, mats):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=[v for v in bm.verts], dist=1e-6) if False else None
        for e in bm.edges:
            if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(62):
                e.smooth = False
        me = bpy.data.meshes.new(self.name)
        o = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(o)
        for b in R.NAMES:
            o.vertex_groups.new(name=b)
        bm.to_mesh(me)
        bm.free()
        ca = me.color_attributes['Color']
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
        for m in mats:
            me.materials.append(m)
        return o


# ---------------------------------------------------------------------------- body parts
HEAD_C = C(0, 0.0, 1.93)
HEAD_R = (0.43, 0.40, 0.41)


def head_f(l, u, hr=HEAD_R, hc=HEAD_C, off=0.0):
    """Forward coordinate of the head surface at (l, u)."""
    x = 1 - (l / (hr[0] + off)) ** 2 - ((u - hc.z) / (hr[2] + off)) ** 2
    return -hc.y + (hr[1] + off) * math.sqrt(max(0.0, x))


def on_head(l, u, out=0.0, hr=HEAD_R, hc=HEAD_C):
    return Vector((l, -(head_f(l, u, hr, hc) + out), u))


class Spec:
    def __init__(self, name, skin, shirt, pants, shoes='#2a2a30', hair=None, hair_col='#3b2418', **kw):
        self.name = name
        self.skin, self.shirt, self.pants, self.shoes = skin, shirt, pants, shoes
        self.hair, self.hair_col = hair, hair_col
        self.sw = kw.pop('sw', 0.32)          # shoulder joint half width
        self.wx = kw.pop('wx', 1.0)           # torso width scale
        self.wd = kw.pop('wd', 1.0)           # torso depth scale
        self.belly = kw.pop('belly', 0.0)     # extra belly bulge (forward)
        self.scale = kw.pop('scale', 1.0)     # wrapper scale (height)
        self.head = kw.pop('head', 1.0)       # head size factor
        self.sleeve = kw.pop('sleeve', 'short')
        self.legs = kw.pop('legs', 'long')    # long | shorts
        self.belt = kw.pop('belt', 0.98)      # shirt / pants split height
        self.f = kw                            # extras


def torso_profile(S):
    """[(r, u)] of the torso lathe (before width/depth scale)."""
    b = S.belly
    return [(0.10, 0.70), (0.24, 0.715), (0.295, 0.77), (0.31 + b * 0.3, 0.88), (0.30 + b * 0.6, 1.0),
            (0.29 + b * 0.5, 1.12), (0.30 + b * 0.15, 1.26), (0.30, 1.36), (0.255, 1.45), (0.15, 1.52), (0.0, 1.54)]


def torso_r(S, u):
    P = torso_profile(S)
    for (r0, u0), (r1, u1) in zip(P, P[1:]):
        if u0 <= u <= u1:
            return r0 + (r1 - r0) * (u - u0) / (u1 - u0)
    return P[0][0] if u < P[0][1] else 0.0


def build_character(S, mats):
    sk = R.skeleton(sw=S.sw)
    B = Body(S.name, sk)
    f = S.f
    hs = S.head
    hr = tuple(x * hs for x in HEAD_R)
    hc = HEAD_C + C(0, 0, (hs - 1) * 0.36)

    # -------------------------------------------------- torso
    stripes = f.get('stripes')

    def tcol(v):
        if v.z < S.belt:
            return f.get('pants_top', S.pants)
        if f.get('jacket') and abs(v.x) > 0.06 and v.y < 0.02 and v.z < 1.44:
            return f['jacket']
        if f.get('jacket') and v.y >= 0.02:
            return f['jacket']
        if stripes and v.z < 1.46 and int((v.z - S.belt) / 0.075) % 2 == 1:
            return stripes
        if f.get('bib') and v.y < 0 and abs(v.x) < 0.2 and v.z < f['bib']:
            return S.pants
        return S.shirt

    cuts = [S.belt]
    if stripes:
        u = S.belt
        while u < 1.46:
            u += 0.075
            cuts.append(u)
    if f.get('bib'):
        cuts.append(f['bib'])
    base = torso_profile(S)
    prof = sorted(base + [(torso_r(S, u), u) for u in cuts if base[0][1] < u < base[-1][1]], key=lambda p: p[1])
    B.lathe(prof, C(0, 0, 0), tcol, seg=12, sl=S.wx, sf=0.78 * S.wd, caps=(True, False), weights=torso_w,
            cell='cloth')
    if S.belly > 0:
        B.ellipsoid(C(0, 0.12 + S.belly * 0.5, 1.02), (0.24 * S.wx, 0.14 + S.belly * 0.4, 0.2), tcol, seg=10, rings=6,
                    weights=torso_w)
    # belt line
    if f.get('beltline', True) and S.belt > 0.9:
        bp = [(torso_r(S, S.belt) + 0.012, S.belt - 0.022), (torso_r(S, S.belt) + 0.012, S.belt + 0.022)]
        B.lathe(bp, C(0, 0, 0), f.get('beltcol', '#3a2a22'), seg=14, sl=S.wx, sf=0.78 * S.wd, caps=(False, False),
                weights=torso_w, cell='satin')
    # neck
    B.lathe([(0.11, 1.44), (0.10, 1.58), (0.09, 1.66)], C(0, 0, 0), S.skin, seg=10, caps=(False, False),
            weights=lambda v: {'neck': 1.0} if v.z > 1.52 else {'neck': 0.6, 'chest': 0.4}, cell='skin')
    if f.get('collar'):
        B.lathe([(0.15, 1.46), (0.175, 1.50), (0.15, 1.555), (0.12, 1.56)], C(0, 0, 0), f['collar'], seg=10,
                caps=(False, False), weights='chest', cell='cloth')

    # -------------------------------------------------- legs
    for s, k in R.SIDES:
        hip = sk['thigh_' + s]
        knee = sk['shin_' + s]
        ank = sk['foot_' + s]
        shorts = S.legs == 'shorts'
        legc = S.pants
        pts, rad, wts = [], [], []
        for t, r in ((0.0, 0.135), (0.45, 0.13), (0.86, 0.118), (1.0, 0.116)):
            pts.append(hip.lerp(knee, t) + C(0, 0, 0.02 * (1 - t)))
            rad.append(r)
            wts.append({'thigh_' + s: 1.0} if t < 0.86 else {'thigh_' + s: 0.5, 'shin_' + s: 0.5})
        for t, r in ((0.3, 0.108), (0.82, 0.098), (1.0, 0.094)):
            pts.append(knee.lerp(ank, t))
            rad.append(r)
            wts.append({'shin_' + s: 1.0} if t < 0.85 else {'shin_' + s: 0.6, 'foot_' + s: 0.4})
        ku = knee.z

        def lc(v, ku=ku, legc=legc, shorts=shorts):
            if shorts and v.z < ku + 0.06:
                return f.get('socks', S.skin) if v.z < 0.24 and f.get('socks') else S.skin
            if f.get('socks') and v.z < 0.24:
                return f['socks']
            return legc
        B.tube(pts, rad, lc, seg=8, weights=wts, cell='cloth')
        B.ellipsoid(hip + C(0, 0, 0.02), (0.14, 0.14, 0.14), legc, seg=6, rings=4, weights={'thigh_' + s: 1.0})
        kc = S.skin if shorts else legc
        B.ellipsoid(knee, (0.118, 0.118, 0.118), kc, seg=6, rings=3, weights={'shin_' + s: 1.0},
                    cell='skin' if shorts else 'cloth')
        if shorts:  # shorts hem
            B.lathe([(0.15, ku + 0.10), (0.152, ku + 0.20)], hip.lerp(knee, 0.7) * 0 + Vector((hip.x, hip.y, 0)),
                    legc, seg=10, caps=(False, False), weights={'thigh_' + s: 1.0})
        # shoe: rounded toy shoe with a flat sole
        sole = f.get('sole', '#f4f1ea')

        def shc(v, sole=sole):
            return sole if v.z < 0.035 else S.shoes
        B.ellipsoid(ank + C(0, 0.055, -0.05), (0.115, 0.175, 0.085), shc, seg=8, rings=5, flat_below=0.0,
                    weights={'foot_' + s: 1.0}, cell='shoe')

    # -------------------------------------------------- arms
    sleeve = S.sleeve
    for s, k in R.SIDES:
        A = sk['upperarm_' + s]
        E = sk['forearm_' + s]
        H = sk['hand_' + s]
        Wr = E.lerp(H, 0.74)
        pts, rad, wts, cols = [], [], [], []
        ua, fa, hd = 'upperarm_' + s, 'forearm_' + s, 'hand_' + s
        for t, r in ((0.0, 0.088), (0.3, 0.088), (0.7, 0.08), (0.9, 0.078)):
            pts.append(A.lerp(E, t))
            rad.append(r)
            wts.append({ua: 1.0} if t < 0.85 else {ua: 0.65, fa: 0.35})
        for t, r in ((0.12, 0.076), (0.55, 0.07), (1.0, 0.064)):
            pts.append(E.lerp(Wr, t))
            rad.append(r)
            wts.append({fa: 0.7, ua: 0.3} if t < 0.15 else ({fa: 1.0} if t < 0.9 else {fa: 0.6, hd: 0.4}))
        armc = f.get('sleeve_col', S.shirt)
        el = E.z

        def ac(v, el=el, armc=armc):
            if sleeve == 'long':
                return armc
            if sleeve == 'none':
                return S.skin
            return armc if v.z > el + 0.13 else (f.get('gloves') or S.skin)
        B.tube(pts, rad, ac, seg=7, weights=wts, cell='cloth')
        B.ellipsoid(A, (0.104, 0.104, 0.104), armc if sleeve != 'none' else S.skin, seg=8, rings=4,
                    weights={ua: 1.0})
        ec = armc if sleeve == 'long' else (f.get('gloves') or S.skin)
        B.ellipsoid(E, (0.082, 0.082, 0.082), ec, seg=6, rings=3, weights={fa: 1.0},
                    cell='cloth' if sleeve == 'long' else 'skin')
        if sleeve == 'short':  # sleeve cuff
            cuff = A.lerp(E, 0.55)
            B.tube([cuff + C(0, 0, 0.06), cuff - C(0, 0, 0.0), cuff - C(0, 0, 0.03)], [0.1, 0.104, 0.1], armc,
                   seg=8, weights=[{ua: 1.0}] * 3, caps=(False, False))
        if sleeve == 'long' and f.get('cuff'):
            B.tube([Wr + C(0, 0, 0.07), Wr + C(0, 0, 0.0)], [0.078, 0.078], f['cuff'], seg=8,
                   weights=[{fa: 1.0}, {fa: 0.6, hd: 0.4}])
        # mitten hand: palm faces the body, thumb forward
        hc_ = f.get('gloves') or S.skin
        B.ellipsoid(H + C(0, 0.0, 0.0), (0.055, 0.09, 0.1), hc_, seg=8, rings=4, weights={hd: 1.0}, cell='skin')
        B.ellipsoid(H + C(-k * 0.015, 0.075, 0.025), (0.032, 0.036, 0.055), hc_, seg=4, rings=4,
                    M=Matrix.Rotation(math.radians(-25), 3, 'X'), weights={hd: 1.0}, cell='skin')

    # -------------------------------------------------- head
    def hw(v):
        return {'head': 1.0}
    B.ellipsoid(hc, hr, S.skin, seg=14, rings=9, weights=hw, cell='skin')
    for s, k in R.SIDES:  # ears
        B.ellipsoid(hc + C(k * hr[0] * 0.96, -0.01, -0.02), (0.05, 0.06, 0.08), S.skin, seg=5, rings=3,
                    weights=hw, cell='skin')
    eye_u = hc.z + 0.0
    if not f.get('visor'):
        for s, k in R.SIDES:
            el = k * 0.15 * hs
            p = on_head(el, eye_u, -0.012, hr, hc)
            B.ellipsoid(p, (0.05, 0.03, 0.07), '#1d1a22', seg=6, rings=4, weights=hw, cell='eye')
            B.ellipsoid(on_head(el + k * 0.015, eye_u + 0.03, 0.012, hr, hc), (0.016, 0.01, 0.018), '#ffffff', seg=4,
                        rings=3, weights=hw, cell='eye')
            # brows
            bc = f.get('brow', S.hair_col if S.hair not in (None, 'bald') else '#6a5040')
            bp = on_head(k * 0.16 * hs, eye_u + 0.12, -0.004, hr, hc)
            B.ellipsoid(bp, (0.055, 0.02, 0.016), bc, seg=5, rings=3, weights=hw, cell='hair',
                        M=Matrix.Rotation(math.radians(k * f.get('brow_tilt', 6)), 3, 'Y'))
    for s, k in R.SIDES:  # cheeks
        B.ellipsoid(on_head(k * 0.25 * hs, eye_u - 0.1, -0.02, hr, hc), (0.06, 0.02, 0.04),
                    f.get('blush', '#ff8f86'), seg=5, rings=3, weights=hw, cell='skin')
    B.ellipsoid(on_head(0, eye_u - 0.06, -0.01, hr, hc), (0.04, 0.035, 0.034), f.get('nose', S.skin), seg=6, rings=4,
                weights=hw, cell='skin')
    # smile
    mp = []
    for i in range(7):
        x = -0.075 + 0.15 * i / 6
        mp.append(on_head(x * hs, eye_u - 0.16 + 3.2 * x * x, -0.004, hr, hc))
    B.tube(mp, [0.013] * 7, f.get('mouth', '#7a2a26'), seg=4, weights=[{'head': 1.0}] * 7, cell='satin',
           ref=Vector((0, -1, 0)))

    # -------------------------------------------------- hair / hats / extras
    build_hair(B, S, hr, hc)
    build_extras(B, S, sk, hr, hc)
    return B.finish(mats), sk


def interp(tab, x):
    x = abs(x)
    for (a, va), (b, vb) in zip(tab, tab[1:]):
        if a <= x <= b:
            t = (x - a) / (b - a)
            t = t * t * (3 - 2 * t)
            return va + (vb - va) * t
    return tab[-1][1]


def cap(B, hr, hc, tmax, color, off=0.03, bump=None, nu=16, nv=5, cell='hair', lip=True, fwd=0.0, top=0.0):
    """Shell over the head down to polar angle tmax(phi deg) (phi 0 = front)."""
    def pt(i, j, inner=False):
        ph = TAU * i
        th = math.radians(tmax(math.degrees(ph) if math.degrees(ph) <= 180 else 360 - math.degrees(ph))) * j
        th = max(th, 1e-3)
        o = (off if not inner else -0.01)
        sc = 1.0 + (bump(th, ph) if (bump and not inner) else 0.0)
        p = Vector((math.sin(th) * math.sin(ph) * (hr[0] + o) * sc, -math.sin(th) * math.cos(ph) * (hr[1] + o) * sc,
                    math.cos(th) * (hr[2] + o + top * (1 - j)) * sc))
        return hc + p + C(0, fwd, 0)
    faces = B.surface(lambda a, b: pt(a, b), nu, nv, color, weights='head', cell=cell)
    if lip:
        faces += B.surface(lambda a, b: pt(a, 1.0, inner=b > 0.5), nu, 1, color, weights='head', cell=cell)
    bmesh.ops.recalc_face_normals(B.bm, faces=faces)
    return faces


def lumps(n, amp):
    return lambda th, ph: amp * (0.6 * math.sin(n * ph) * math.sin(3 * th) + 0.4 * math.sin((n + 3) * ph + 1.3))


def build_hair(B, S, hr, hc):
    st, col = S.hair, S.hair_col
    hatted = S.f.get('hat') in ('cap', 'cap_back', 'hard', 'toque', 'paper', 'helmet', 'beanie')

    def shell(*a, **kw):  # under a hat the hair is mostly hidden: coarser shell
        if hatted:
            kw.update(nu=12, nv=4, bump=None)
            a = a[:5] + (min(a[5], 0.03),) + a[6:]
        return cap(*a, **kw)
    if st == 'short':
        shell(B, hr, hc, lambda p: interp([(0, 52), (50, 62), (90, 100), (140, 118), (180, 122)], p), col, 0.035,
            bump=lumps(7, 0.03))
    elif st == 'spiky':
        shell(B, hr, hc, lambda p: interp([(0, 50), (60, 66), (90, 98), (180, 118)], p), col, 0.03,
            bump=lambda th, ph: 0.09 * max(0.0, math.sin(9 * ph)) * math.sin(th * 1.6) ** 2)
    elif st == 'long':
        shell(B, hr, hc, lambda p: interp([(0, 48), (30, 70), (80, 112), (180, 128)], p), col, 0.04,
            bump=lumps(6, 0.025))
        # back curtain to the shoulders
        def sheet(a, b):
            ang = math.radians(-100 + 200 * a)
            r = 0.47 + 0.02 * math.sin(6 * ang)
            u = hc.z - 0.05 - 0.48 * b
            rr = r * (1 + 0.12 * b)
            return Vector((math.sin(ang) * rr, math.cos(ang) * rr * 0.85 + 0.02, u))
        fs = B.surface(sheet, 10, 3, col, wrap_u=False, weights='head', cell='hair')
        bmesh.ops.recalc_face_normals(B.bm, faces=fs)
        for f_ in fs:
            f_.normal_update()
            c = f_.calc_center_median()
            if f_.normal.dot(Vector((c.x, c.y - 0.02, 0))) < 0:
                f_.normal_flip()
    elif st == 'ponytail':
        shell(B, hr, hc, lambda p: interp([(0, 50), (40, 66), (90, 104), (180, 120)], p), col, 0.03,
            bump=lumps(5, 0.015))
        B.ellipsoid(hc + C(0, -0.40, 0.18), (0.08, 0.08, 0.06), S.f.get('band', '#ff4f8b'), seg=8, rings=4,
                    weights='head', cell='satin')
        B.ellipsoid(hc + C(0, -0.50, -0.02), (0.14, 0.13, 0.26), col, seg=10, rings=7, weights='head', cell='hair',
                    M=Matrix.Rotation(math.radians(20), 3, 'X'))
    elif st == 'bun':
        shell(B, hr, hc, lambda p: interp([(0, 50), (40, 64), (90, 100), (180, 116)], p), col, 0.03,
            bump=lumps(5, 0.012))
        B.ellipsoid(hc + C(0, -0.12, hr[2] + 0.1), (0.17, 0.16, 0.14), col, seg=10, rings=6, weights='head',
                    cell='hair', bump=lambda th, ph: 1 + 0.06 * math.sin(5 * ph))
    elif st == 'bob':
        shell(B, hr, hc, lambda p: interp([(0, 45), (25, 52), (45, 100), (90, 120), (180, 122)], p), col, 0.045,
            bump=lambda th, ph: 0.06 * (th / math.pi) ** 2 + 0.012 * math.sin(8 * ph))
    elif st == 'afro':
        shell(B, hr, hc, lambda p: interp([(0, 56), (50, 70), (90, 100), (180, 120)], p), col, 0.13,
            bump=lambda th, ph: 0.05 * math.sin(6 * ph + 0.4) * math.sin(5 * th) + 0.03 * math.sin(11 * ph),
            nu=20, nv=7, top=0.04)
    elif st == 'bald':
        # side tufts only (a band low on the head)
        def band(a, b):
            ang = math.radians(78 + 204 * a)
            th = math.radians(88 + 20 * b)
            r = (1.035 + 0.02 * math.sin(9 * ang)) * (1 + 0.02 * math.sin(math.pi * b))
            return hc + Vector((math.sin(th) * math.sin(ang) * hr[0] * r, -math.sin(th) * math.cos(ang) * hr[1] * r,
                                math.cos(th) * hr[2] * r))
        fs = B.surface(band, 12, 2, col, wrap_u=False, weights='head', cell='hair')
        for f_ in fs:
            f_.normal_update()
            if f_.normal.dot(f_.calc_center_median() - hc) < 0:
                f_.normal_flip()


def hat_badge(B, p, n, r=0.07):
    B.disc(p, n, Vector((0, 0, 1)), r, seg=12, uv='badge', weights='head', cell='satin')


def build_extras(B, S, sk, hr, hc):
    f = S.f
    top = hc.z + hr[2]
    hat = f.get('hat')
    if hat in ('cap', 'cap_back'):
        cc = f.get('hat_col', '#e8342a')
        cap(B, hr, hc, lambda p: interp([(0, 64), (90, 80), (180, 90)], p), cc, 0.04, cell='cloth',
            bump=lambda th, ph: 0.025 * (1 - th / 1.6) * (math.cos(ph) * 0.5 + 0.5))
        fw = 1 if hat == 'cap' else -1
        B.ellipsoid(hc + C(0, fw * 0.36 * hr[1] / 0.4, 0.17 * hr[2] / 0.41), (0.27 * hr[0] / 0.43, 0.22, 0.022), f.get('brim_col', cc), seg=14, rings=4,
                    M=Matrix.Rotation(math.radians(fw * 12), 3, 'X'), weights='head', cell='cloth')
        B.ellipsoid(hc + C(0, -0.02, hr[2] + 0.05), (0.035, 0.035, 0.02), f.get('brim_col', cc), seg=6, rings=3,
                    weights='head')
        if f.get('hat_badge') and hat == 'cap':
            p = on_head(0, hc.z + 0.27, 0.055, hr, hc)
            hat_badge(B, p, C(0, 1, 0.75), 0.075)
    elif hat == 'paper':
        # diner garrison cap: a soft wedge running front to back
        def wedge(a, b):
            fpos = -0.33 + 0.66 * b
            prof = math.sqrt(max(0.0, 1 - (fpos / 0.35) ** 4))
            h = 0.03 + 0.2 * prof
            w = 0.27 * (0.4 + 0.6 * prof)
            ang = TAU * a
            x = math.cos(ang)
            y = math.sin(ang)
            # rounded triangle cross-section
            if y < 0:
                xx, yy = x * w, y * 0.02
            else:
                xx, yy = x * w * (1 - 0.85 * y), y * h
            return hc + C(xx, fpos * 0.95, hr[2] - 0.06 + yy + 0.03 * (fpos ** 2))
        fs = B.surface(wedge, 12, 6, lambda v: f.get('hat_stripe', '#d8202e') if v.z < top - 0.035 else '#ffffff',
                       weights='head', cell='cloth')
        bmesh.ops.recalc_face_normals(B.bm, faces=fs)
    elif hat == 'toque':
        band_r = 0.34
        B.lathe([(band_r, top - 0.2), (band_r + 0.01, top - 0.08), (band_r + 0.015, top + 0.02)], C(0, 0, 0),
                ['#ffffff', '#ffffff'], seg=12, caps=(False, False), weights='head', cell='cloth')
        if f.get('trim'):
            B.lathe([(band_r + 0.012, top - 0.17), (band_r + 0.016, top - 0.135)], C(0, 0, 0), f['trim'], seg=12,
                    caps=(False, False), weights='head', cell='metal')
        B.ellipsoid(C(0, 0, top + 0.2), (0.44, 0.42, 0.26), '#ffffff', seg=12, rings=5, weights='head',
                    bump=lambda th, ph: 1 + 0.07 * math.sin(6 * ph) * math.sin(th) + 0.04 * math.cos(3 * th),
                    cell='cloth')
    elif hat == 'hard':
        hc_ = f.get('hat_col', '#ffc62e')
        cap(B, hr, hc, lambda p: interp([(0, 84), (180, 92)], p), hc_, 0.07, cell='gloss', nu=18, nv=5, top=0.02)
        B.ellipsoid(hc + C(0, 0.07, 0.11), (0.52, 0.58, 0.026), hc_, seg=18, rings=4, weights='head', cell='gloss')
        B.ellipsoid(hc + C(0, -0.02, hr[2] + 0.06), (0.06, 0.36, 0.05), hc_, seg=8, rings=5, weights='head',
                    cell='gloss')
        if f.get('hat_badge'):
            p = on_head(0, hc.z + 0.25, 0.075, hr, hc)
            hat_badge(B, p, C(0, 1, 0.55), 0.07)
    elif hat == 'helmet':
        cap(B, hr, hc, lambda p: interp([(0, 62), (70, 80), (180, 100)], p), '#f4f7fb', 0.05, cell='gloss', nu=18,
            nv=5)
        for s, k in R.SIDES:  # ear pods with a cyan ring
            B.ellipsoid(hc + C(k * (hr[0] + 0.02), 0, 0.0), (0.05, 0.11, 0.11), '#f4f7fb', seg=10, rings=5,
                        weights='head', cell='gloss')
            B.ellipsoid(hc + C(k * (hr[0] + 0.065), 0, 0.0), (0.015, 0.065, 0.065), f.get('accent', '#29e0ff'),
                        seg=10, rings=4, weights='head', cell='gloss')
        B.ellipsoid(hc + C(0.33, -0.05, hr[2] - 0.05), (0.012, 0.012, 0.13), '#c8d0da', seg=5, rings=3,
                    weights='head', cell='metal', M=Matrix.Rotation(math.radians(-22), 3, 'Y'))
        B.ellipsoid(hc + C(0.39, -0.05, hr[2] + 0.07), (0.035, 0.035, 0.035), f.get('accent', '#29e0ff'), seg=6,
                    rings=4, weights='head', cell='gloss')
    elif hat == 'beanie':
        cap(B, hr, hc, lambda p: interp([(0, 66), (180, 92)], p), f.get('hat_col', '#2f6fc0'), 0.05, cell='cloth',
            bump=lambda th, ph: 0.02 * math.sin(14 * ph))
        B.ellipsoid(C(0, 0, top + 0.06), (0.09, 0.09, 0.08), f.get('pom', '#ffffff'), seg=8, rings=5,
                    weights='head', bump=lambda th, ph: 1 + 0.12 * math.sin(5 * ph) * math.sin(3 * th))
    if f.get('visor'):
        vc = f['visor']
        def vis(a, b):
            ang = math.radians(-78 + 156 * a)
            u = hc.z - 0.07 + 0.19 * b
            rr = 1.0 + 0.0 * b
            return hc + Vector((math.sin(ang) * (hr[0] + 0.05) * rr, -math.cos(ang) * (hr[1] + 0.05) * rr, u - hc.z))
        fs = B.surface(vis, 12, 2, vc, wrap_u=False, weights='head', cell='gloss')
        for f_ in fs:
            f_.normal_update()
            c = f_.calc_center_median() - hc
            if f_.normal.dot(Vector((c.x, c.y, 0))) < 0:
                f_.normal_flip()
        for s, k in R.SIDES:  # happy display eyes on the visor
            p = hc + C(k * 0.15, hr[1] + 0.06, 0.02)
            B.ellipsoid(p, (0.055, 0.012, 0.035), '#ffffff', seg=8, rings=4, weights='head', cell='eye',
                        flat_below=hc.z + 0.005)
    if f.get('glasses'):
        gc = f['glasses']
        for s, k in R.SIDES:
            c = on_head(k * 0.15, hc.z, 0.012, hr, hc)
            n = (c - hc).normalized()
            pts = []
            for i in range(9):
                a = TAU * i / 8
                pts.append(c + Vector((math.cos(a) * 0.085, 0, math.sin(a) * 0.075)))
            B.tube(pts, [0.016] * 9, gc, seg=4, weights=[{'head': 1.0}] * 9, cell='gloss', ref=n)
        B.tube([on_head(-0.06, hc.z + 0.02, 0.012, hr, hc), on_head(0, hc.z + 0.03, 0.025, hr, hc),
                on_head(0.06, hc.z + 0.02, 0.012, hr, hc)], [0.014] * 3, gc, seg=4, weights=[{'head': 1.0}] * 3,
               cell='gloss')
    if f.get('mustache'):
        for s, k in R.SIDES:
            B.ellipsoid(on_head(k * 0.06, hc.z - 0.1, 0.01, hr, hc), (0.075, 0.03, 0.03), S.hair_col, seg=8, rings=4,
                        weights='head', cell='hair', M=Matrix.Rotation(math.radians(-k * 14), 3, 'Y'))
    if f.get('beard'):
        B.ellipsoid(hc + C(0, 0.22, -0.24), (0.3, 0.2, 0.17), S.hair_col, seg=12, rings=6, weights='head',
                    cell='hair', bump=lumps(7, 0.04))
    # -------------------------------------------------- torso extras
    if f.get('apron'):
        apron(B, S, f['apron'], f.get('apron_bib', 1.36), f.get('apron_hem', 0.58), f.get('trim'))
    if f.get('buttons'):
        for row in (-1, 1):
            for u in (1.2, 1.36):
                l = row * 0.09
                fpos = torso_r(S, u) * 0.78 * S.wd * math.sqrt(max(0.0, 1 - (l / (torso_r(S, u) * S.wx)) ** 2))
                B.ellipsoid(C(l, fpos + 0.008, u), (0.022, 0.012, 0.022), f['buttons'], seg=5, rings=3,
                            weights=torso_w, cell='metal')
    if f.get('tie'):
        for (u0, u1, w) in ((1.48, 1.42, 0.035), (1.42, 1.12, 0.045)):
            pts = [C(0, torso_r(S, u) * 0.78 * S.wd + 0.012, u) for u in (u0, (u0 + u1) / 2, u1)]
            B.tube(pts, [w, w * 1.15, w * 0.7], f['tie'], seg=4, weights=[torso_w(p) for p in pts], sx=0.25,
                   ref=Vector((1, 0, 0)), cell='satin', caps=(True, True))
    if f.get('straps'):
        for s, k in R.SIDES:
            pts = []
            for u in (1.12, 1.25, 1.38, 1.47):
                l = k * 0.14
                r = torso_r(S, u)
                pts.append(C(l, r * 0.78 * S.wd * math.sqrt(max(0.0, 1 - (l / (r * S.wx)) ** 2)) + 0.012, u))
            pts.append(C(k * 0.15, 0.0, 1.52))
            pts.append(C(k * 0.14, -0.22, 1.40))
            B.tube(pts, [0.035] * len(pts), f['straps'], seg=4, sx=0.3, weights=[torso_w(p) for p in pts],
                   ref=Vector((0, -1, 0)), cell='cloth')
        if f.get('reflect'):
            for u in (0.62, 0.72):
                pass
    if f.get('hood'):
        B.ellipsoid(C(0, -0.2, 1.5), (0.26, 0.12, 0.11), f['hood'], seg=12, rings=5, weights='chest',
                    bump=lumps(5, 0.05))
        for s, k in R.SIDES:
            B.tube([C(k * 0.07, 0.24, 1.43), C(k * 0.075, 0.25, 1.3)], [0.012, 0.012], '#ffffff', seg=4,
                   weights=[torso_w(C(0, 0, 1.4))] * 2)
    if f.get('scarf'):
        B.lathe([(0.17, 1.44), (0.2, 1.48), (0.19, 1.55), (0.15, 1.58)], C(0, 0, 0), f['scarf'], seg=14,
                caps=(False, False), weights='chest', cell='cloth')
        B.ellipsoid(C(0.1, 0.22, 1.34), (0.06, 0.03, 0.12), f['scarf'], seg=6, rings=4, weights='chest')
    if f.get('strap_bag'):
        pts = []
        for i in range(6):
            t = i / 5
            l = 0.25 - 0.5 * t
            u = 1.46 - 0.5 * t
            r = torso_r(S, u)
            pts.append(C(l, r * 0.78 * S.wd * math.sqrt(max(0.0, 1 - (l / (r * S.wx)) ** 2)) + 0.015, u))
        B.tube(pts, [0.025] * 6, f['strap_bag'], seg=4, sx=0.35, weights=[torso_w(p) for p in pts],
               ref=Vector((0, -1, 0)))
    if f.get('chest_badge'):
        u = 1.34
        l = 0.15
        r = torso_r(S, u)
        p = C(l, r * 0.78 * S.wd * math.sqrt(max(0.0, 1 - (l / (r * S.wx)) ** 2)) + 0.012, u)
        B.disc(p, C(0.35, 1, 0), Vector((0, 0, 1)), 0.065, seg=12, uv='badge', weights='chest', cell='satin')
    if f.get('stripe_line'):  # glowing-ish suit seam lines (future)
        for u in (1.1, 1.0):
            pass
        sc_ = f['stripe_line']
        for s, k in R.SIDES:
            pts = []
            for u in (0.78, 0.95, 1.12, 1.30, 1.44):
                l = k * 0.2
                r = torso_r(S, u)
                pts.append(C(l, r * 0.78 * S.wd * math.sqrt(max(0.0, 1 - (l / (r * S.wx)) ** 2)) + 0.008, u))
            B.tube(pts, [0.016] * 5, sc_, seg=4, sx=0.4, weights=[torso_w(p) for p in pts], ref=Vector((0, -1, 0)),
                   cell='gloss')


def apron(B, S, col, bib_u, hem_u, trim=None):
    """Front apron sheet: waist to hem (hangs straight below the torso), plus a bib to bib_u."""
    def pt(a, b, bib=False):
        u0, u1 = (S.belt + 0.02, bib_u) if bib else (hem_u, S.belt + 0.04)
        u = u0 + (u1 - u0) * b
        ang = math.radians((-52 + 104 * a) if not bib else (-30 + 60 * a))
        ru = max(u, 0.86)
        r = torso_r(S, ru) + 0.022 + (0.02 * (0.86 - u) if u < 0.86 else 0.0)
        return C(math.sin(ang) * r * S.wx, math.cos(ang) * r * 0.78 * S.wd + 0.008, u)

    def colf(v):
        if trim and (abs(v.z - hem_u) < 0.035 or abs(v.z - bib_u) < 0.03):
            return trim
        return col
    fs = B.surface(lambda a, b: pt(a, b), 8, 5, colf, wrap_u=False, weights=torso_w, cell='cloth')
    fs += B.surface(lambda a, b: pt(a, b, True), 5, 3, colf, wrap_u=False, weights=torso_w, cell='cloth')
    for f_ in fs:
        f_.normal_update()
        if f_.normal.y > 0:  # face forward (-Y)
            f_.normal_flip()
    # neck strap + waist ties
    for s, k in R.SIDES:
        pts = [pt(0.0 if k < 0 else 1.0, 1.0, True), C(k * 0.13, 0.05, 1.52), C(k * 0.1, -0.18, 1.5)]
        B.tube(pts, [0.022] * 3, col, seg=4, sx=0.4, weights=[torso_w(p) for p in pts], ref=Vector((0, -1, 0)))
    if trim:
        B.lathe([(torso_r(S, S.belt) + 0.03, S.belt + 0.0), (torso_r(S, S.belt) + 0.03, S.belt + 0.04)], C(0, 0, 0),
                col, seg=16, sl=S.wx, sf=0.78 * S.wd, caps=(False, False), weights=torso_w)


# ---------------------------------------------------------------------------- roster
SKIN = {'fair': '#ffd9bf', 'light': '#f6c6a0', 'tan': '#dca070', 'olive': '#c98d5c', 'brown': '#9a6440',
        'deep': '#6e4329'}

CUSTOMERS = [
    Spec('customer_a', SKIN['light'], '#e8342a', '#2d4a80', hair='short', hair_col='#5a3420', sleeve='short',
         hood='#c4241c', sw=0.33),
    Spec('customer_b', SKIN['fair'], '#2ec4b6', '#34344a', hair='ponytail', hair_col='#f2c14e', sleeve='short',
         wx=0.92, sw=0.31, band='#ff5c8a', brow_tilt=-4, scale=0.97),
    Spec('customer_c', SKIN['deep'], '#ffffff', '#c49a62', hair='short', hair_col='#1c1612', hat='cap_back',
         hat_col='#ffc928', jacket='#3fae5a', sleeve='long', sleeve_col='#3fae5a', cuff='#2c8a44', sw=0.34,
         beard=True, scale=1.03),
    Spec('customer_d', SKIN['tan'], '#ff8a2a', '#5b5f6e', hair='bald', hair_col='#3b2a20', glasses='#2a2a30',
         wx=1.2, wd=1.15, belly=0.08, sw=0.37, mustache=True, sleeve='short', stripes='#ffb366', scale=1.0),
    Spec('customer_e', SKIN['brown'], '#9b5de5', '#9b5de5', hair='afro', hair_col='#2a1a14', sleeve='short',
         wx=0.95, sw=0.32, belt=0.7, beltline=False, scarf='#ffcf3f', scale=0.99),
    Spec('customer_f', SKIN['fair'], '#ffffff', '#c9b48f', hair='bald', hair_col='#e6e6ea', sleeve='long',
         sleeve_col='#8a5a3c', jacket='#8a5a3c', cuff='#6e4630', glasses='#7a5a3a', mustache=True, tie='#2f6fc0',
         scale=0.95, sw=0.32, brow='#cfcfd6'),
    Spec('customer_g', SKIN['light'], '#ff6fa8', '#2a3550', hair='bob', hair_col='#15131a', sleeve='short',
         wx=0.93, sw=0.31, strap_bag='#6b4a2e', scale=0.98),
    Spec('customer_h', SKIN['olive'], '#ffcc33', '#2f6fc0', hair='short', hair_col='#4a2c1a', hat='cap',
         hat_col='#2f8ff0', brim_col='#2f8ff0', stripes='#ff5a36', legs='shorts', socks='#ffffff', head=1.1,
         scale=0.72, sw=0.31, shoes='#e8342a'),
    Spec('customer_i', SKIN['olive'], '#3a86ff', '#26262e', hair=None, hat='beanie', hat_col='#ff7a1a',
         pom='#ffd23f', sleeve='long', sleeve_col='#3a86ff', cuff='#2a5fc0', hood='#2a64d0', sw=0.33,
         scale=1.04, wx=0.95),
]

WORKERS = [
    # Classic: red cap + mustard apron, red/white
    Spec('worker_classic', SKIN['light'], '#e8342a', '#2a2a34', hair='short', hair_col='#3b2418', hat='cap',
         hat_col='#e8342a', brim_col='#ffffff', hat_badge=True, apron='#ffc21a', collar='#ffffff',
         sleeve='short', chest_badge=False, sw=0.33),
    # Diner: paper hat, teal shirt, cherry apron + bow tie
    Spec('worker_diner', SKIN['brown'], '#21b8b0', '#2a2a34', hair='bun', hair_col='#2a1a14', hat='paper',
         hat_stripe='#d8202e', apron='#d8202e', apron_bib=1.30, apron_hem=0.62, collar='#ffffff',
         sleeve='short', sw=0.32, scale=0.98, wx=0.94),
    # Premium: chef whites, toque, black apron with gold trim, gold buttons
    Spec('worker_premium', SKIN['tan'], '#fbfaf5', '#1c1c22', hair='short', hair_col='#2a1a14', hat='toque',
         trim='#d4a53a', apron='#1c1c22', apron_bib=1.0, apron_hem=0.5, buttons='#d4a53a', collar='#fbfaf5',
         sleeve='long', sleeve_col='#fbfaf5', cuff='#d4a53a', mustache=True, sw=0.34, scale=1.03),
    # Factory: yellow hard hat, blue overalls with straps
    Spec('worker_factory', SKIN['olive'], '#8f98a6', '#2f6fc0', hair='short', hair_col='#4a2c1a', hat='hard',
         hat_col='#ffc62e', bib=1.34, straps='#2f6fc0', belt=0.96, beltline=False,
         sleeve='short', gloves='#ffb21e', shoes='#3a2a1e', sole='#2a2a30', sw=0.35, wx=1.08, beard=False),
    # Future: white suit, cyan visor
    Spec('worker_future', SKIN['fair'], '#f4f7fb', '#f4f7fb', hair=None, hat='helmet', visor='#29e0ff',
         accent='#29e0ff', stripe_line='#29e0ff', sleeve='long', sleeve_col='#f4f7fb', cuff='#29e0ff',
         gloves='#dfe7f2', shoes='#eef2f7', sole='#29e0ff', collar='#29e0ff', belt=0.97,
         beltcol='#29e0ff', sw=0.33),
]
