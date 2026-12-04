"""Burger Town player character: the burger-empire owner (one skinned hero, people.glb family, more detail).

Built on the finish-character kit (bt/people.py: Body builder, cap shells, torso profile; bt/people_rig.py:
the shared 20-bone skeleton). Geometry lives in Blender armature space (Z up, the character faces -Y),
authored in character coordinates C(l, f, u) like people.py. One material: atlas (512^2) x vertex color;
the atlas holds roughness/metal cells and the brand badge (chest, back, cap).

Look: red cap with mustard piping, button and brim (the brim marks the facing from the top-down camera),
mustard varsity bomber with red/white rib knit (collar, cuffs, hem), open over a white tee, brand badge on
the chest and a big one on the back (the gameplay camera mostly sees the back), brown belt with a gold
buckle, a leather belt pouch, navy jeans with gold side stitching and rolled cuffs, white sneakers with
red soles and stripes. Hands have four fingers and a thumb; the face has eyes with two catchlights,
brows, nose, ears, blush and an open grin with teeth.
"""
import math
import os

import bmesh
import numpy as np
from mathutils import Matrix, Vector

from . import people as P
from . import people_rig as R
from .empire_geo import lin

C = R.C
TAU = math.pi * 2

# ---------------------------------------------------------------------------- palette
SKIN = '#f3bf94'
BLUSH = '#ff8a7a'
HAIR = '#4a2a18'
CAP = '#e8342a'
CAP_TRIM = '#ffbe1f'
JACKET = '#ffb81c'
JACKET_SEAM = '#d98f0c'
TRIM = '#e8342a'
STRIPE = '#ffffff'
TEE = '#ffffff'
PANTS = '#2c4a8c'
PANTS_CUFF = '#6a8fd6'
STITCH = '#f0a43a'
BELT = '#3b2418'
GOLD = '#f2c14e'
POUCH = '#8a5230'
POUCH_FLAP = '#6e3e22'
SHOE = '#ffffff'
SHOE_ACC = '#e8342a'
MIDSOLE = '#f4f1ea'

# ---------------------------------------------------------------------------- atlas
ATLAS = 512
CELL = 32
CELLS = {  # name: (rough, metal, (x, y) cell in CELL px units)
    'skin': (0.55, 0.0, (0, 0)), 'cloth': (0.84, 0.0, (1, 0)), 'hair': (0.5, 0.0, (2, 0)),
    'gloss': (0.2, 0.0, (3, 0)), 'metal': (0.26, 1.0, (4, 0)), 'eye': (0.06, 0.0, (5, 0)),
    'shoe': (0.42, 0.0, (6, 0)), 'satin': (0.36, 0.0, (7, 0)), 'leather': (0.4, 0.0, (8, 0)),
    'denim': (0.9, 0.0, (9, 0)), 'rubber': (0.7, 0.0, (10, 0)), 'knit': (0.95, 0.0, (11, 0)),
}
BADGE = (0, 64, 192, 192)  # x, y, w, h (PIL coords)


def build_atlas(folder):
    from PIL import Image, ImageDraw
    col = Image.new('RGB', (ATLAS, ATLAS), (255, 255, 255))
    orm = np.zeros((ATLAS, ATLAS, 3), np.uint8)
    orm[..., 0] = 255
    orm[..., 1] = int(0.8 * 255)
    for name, (rough, metal, (cx, cy)) in CELLS.items():
        orm[cy * CELL:(cy + 1) * CELL, cx * CELL:(cx + 1) * CELL, 1] = int(rough * 255)
        orm[cy * CELL:(cy + 1) * CELL, cx * CELL:(cx + 1) * CELL, 2] = int(metal * 255)
    # brand badge: red disc, mustard ring, white field, a chunky burger (drawn at 4x, downsampled)
    S = 4
    w = BADGE[2] * S
    big = Image.new('RGB', (w, w), (255, 255, 255))
    d = ImageDraw.Draw(big)
    d.ellipse((0, 0, w - 1, w - 1), fill=(226, 44, 36))
    d.ellipse((34, 34, w - 35, w - 35), fill=(255, 190, 31))
    d.ellipse((70, 70, w - 71, w - 71), fill=(255, 255, 255))
    cx = w // 2
    s = w / 256.0  # the burger is laid out on a 256 grid
    def R_(x0, y0, x1, y1):
        return (cx + x0 * s, y0 * s, cx + x1 * s, y1 * s)
    d.chord(R_(-74, 62, 74, 186), 180, 360, fill=(240, 150, 40))                 # top bun
    d.chord(R_(-74, 62, 74, 186), 200, 250, fill=(250, 186, 90))                 # bun highlight
    for sx, sy in ((-38, 92), (-6, 80), (26, 88), (48, 104), (-54, 108), (10, 104)):
        d.ellipse(R_(sx - 6, sy - 4, sx + 6, sy + 4), fill=(255, 246, 220))      # sesame
    pts = [(cx + (x * s), y * s) for x, y in ((-80, 124), (-60, 134), (-40, 124), (-20, 136), (0, 124), (20, 136),
                                               (40, 124), (60, 134), (80, 124), (80, 130), (-80, 130))]
    d.polygon(pts, fill=(96, 196, 60))                                           # lettuce frill
    d.polygon([(cx - 78 * s, 128 * s), (cx + 78 * s, 128 * s), (cx + 40 * s, 150 * s), (cx + 20 * s, 140 * s),
               (cx - 50 * s, 148 * s)], fill=(255, 196, 30))                     # cheese drip
    d.rounded_rectangle(R_(-76, 136, 76, 162), int(11 * s), fill=(110, 56, 32))  # patty
    d.rounded_rectangle(R_(-70, 164, 70, 190), int(12 * s), fill=(240, 150, 40))  # bottom bun
    col.paste(big.resize((BADGE[2], BADGE[3]), Image.LANCZOS), (BADGE[0], BADGE[1]))
    orm[BADGE[1]:BADGE[1] + BADGE[3], BADGE[0]:BADGE[0] + BADGE[2], 1] = int(0.5 * 255)
    os.makedirs(folder, exist_ok=True)
    cp = os.path.join(folder, 'player_color.png')
    op = os.path.join(folder, 'player_orm.png')
    col.save(cp)
    Image.fromarray(orm).save(op)
    return cp, op


def cell_uv(name):
    cx, cy = CELLS[name][2]
    return ((cx + 0.5) * CELL / ATLAS, 1 - (cy + 0.5) * CELL / ATLAS)


def badge_uv(a, b):
    """a, b in [-1, 1] (b up) -> badge UV."""
    x, y, w, h = BADGE
    return ((x + w / 2 + a * w * 0.48) / ATLAS, 1 - (y + h / 2 - b * h * 0.48) / ATLAS)


# ---------------------------------------------------------------------------- builder
class PB(P.Body):
    """people.Body with the player atlas (cells + badge UVs)."""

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
            if callable(color):
                fc = sum((Vector(V[i]) for i in f), Vector()) / len(f)
                c = color(fc)
            else:
                c = color[fi] if isinstance(color, list) else color
            lc = lin(c)
            for ci, lp in enumerate(face.loops):
                lp[self.lc] = lc
                lp[self.luv].uv = cuv if uv is None else uv(f[ci])
            face.smooth = not hard
            made.append(face)
        return made

    def blob(self, c, r, color, e=0.35, seg=12, rings=8, M=None, flat_below=None, **kw):
        """Superellipsoid (rounded box for e < 1) centred at c, half sizes r = (l, f, u)."""
        def sp(x):
            return math.copysign(abs(x) ** e, x)
        V, F = [Vector((0, 0, 1))], []
        for i in range(1, rings):
            th = math.pi * i / rings
            for j in range(seg):
                ph = TAU * j / seg
                V.append(Vector((math.sin(th) * math.sin(ph), math.sin(th) * math.cos(ph), math.cos(th))))
        V.append(Vector((0, 0, -1)))
        out = []
        for n in V:
            p = Vector((sp(n.x) * r[0], -sp(n.y) * r[1], sp(n.z) * r[2]))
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

    def grid(self, fn, nu, nv, color, out_fn=None, uvf=None, **kw):
        """Open parametric patch fn(a, b) (a, b in [0, 1]); faces oriented by out_fn(centre) if given."""
        V, F, UV = [], [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                V.append(fn(i / nu, j / nv))
                UV.append((i / nu, j / nv))
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                F.append((a, a + 1, a + nu + 2, a + nu + 1))
        uv = (lambda vi: uvf(*UV[vi])) if uvf else None
        faces = self.add(V, F, color, uv=uv, **kw)
        if out_fn:
            orient(faces, out_fn)
        return faces


def orient(faces, out_fn):
    for f in faces:
        f.normal_update()
        c = f.calc_center_median()
        if f.normal.dot(out_fn(c)) < 0:
            f.normal_flip()


# ---------------------------------------------------------------------------- body
SPEC = P.Spec('player', SKIN, TEE, PANTS, hair='short', hair_col=HAIR, sw=0.33, head=1.08)
SW = 0.33
HS = SPEC.head
HR = tuple(x * HS for x in P.HEAD_R)
HC = P.HEAD_C + C(0, 0, (HS - 1) * 0.36)
RF = 0.78  # torso depth / width
HEM_U, BELT_U = 0.95, 0.905


def tr(u):
    return P.torso_r(SPEC, u)


def tsurf(a, u, d=0.0):
    """Point on the torso (a = angle from the front, + toward the character's left) pushed out by d."""
    r = tr(u)
    return C(math.sin(a) * (r + d), math.cos(a) * (r * RF + d), u)


def tnorm(a, u):
    r = max(tr(u), 1e-3)
    n = Vector((math.sin(a) / r, math.cos(a) / (r * RF)))
    n.normalize()
    return C(n.x, n.y, 0)


def axis_out(c):
    return Vector((c.x, c.y, 0))


def gap(u):
    """Half-angle of the open jacket front: narrow at the collar, wider at the hem."""
    t = min(1.0, max(0.0, (u - HEM_U) / (1.50 - HEM_U)))
    return math.radians(25 - 11 * t)


def jacket_d(u):
    return 0.022 if u < 1.44 else 0.022 - (u - 1.44) * 0.12


def build_player(mats):
    sk = R.skeleton(sw=SW)
    B = PB('player', sk)
    torso(B)
    legs(B, sk)
    arms(B, sk)
    head(B)
    cap(B)
    me = B.finish(mats)
    return me, sk


# ---------------------------------------------------------------------------- torso
def torso(B):
    S = SPEC
    tw = P.torso_w

    # base torso (tee above the belt, jeans below)
    def tcol(v):
        return PANTS if v.z < 0.93 else TEE
    base = P.torso_profile(S)
    prof = sorted(base + [(tr(u), u) for u in (0.93,)], key=lambda p: p[1])
    B.lathe(prof, C(0, 0, 0), tcol, seg=16, sf=RF, caps=(True, False), weights=tw, cell='cloth')

    # jacket shell, open at the front
    us = [HEM_U, 1.03, 1.11, 1.19, 1.27, 1.34, 1.40, 1.45, 1.49, 1.515]

    def ju(b):
        x = b * (len(us) - 1)
        i = min(len(us) - 2, int(x))
        return us[i] + (us[i + 1] - us[i]) * (x - i)

    def jpt(a_, b_):
        u = ju(b_)
        g = gap(u)
        return tsurf(g + (TAU - 2 * g) * a_, u, jacket_d(u))
    B.grid(jpt, 24, len(us) - 1, JACKET, out_fn=axis_out, weights=tw, cell='cloth')

    # side seams + back yoke seam (darker mustard), welt pockets (red)
    for k in (1, -1):
        pts = [tsurf(k * math.pi / 2, u, 0.03) for u in (0.99, 1.08, 1.17, 1.26, 1.33)]
        B.tube(pts, [0.006] * len(pts), JACKET_SEAM, seg=3, weights=[tw(p) for p in pts], cell='cloth')
        pts = [tsurf(k * (0.55 + 0.1 * i), 1.02 + 0.045 * i, 0.03) for i in range(4)]
        B.tube(pts, [0.014] * 4, TRIM, seg=4, weights=[tw(p) for p in pts], cell='knit', sx=0.6,
               ref=Vector((0, 0, 1)))
    pts = [tsurf(math.pi + (i / 6 - 0.5) * 1.9, 1.41 - 0.035 * math.cos((i / 6 - 0.5) * math.pi), 0.024)
           for i in range(7)]
    B.tube(pts, [0.006] * 7, JACKET_SEAM, seg=3, weights=[tw(p) for p in pts], cell='cloth')

    # rib-knit hem band (red / white stripe / red), front edges and collar
    def rib(v, lo, hi):
        return STRIPE if lo < v.z < hi else TRIM
    hu = [0.925, 0.945, 0.962, 0.985, 1.0]
    hd = [0.016, 0.031, 0.033, 0.031, 0.02]

    def hem(a_, b_):
        x = b_ * (len(hu) - 1)
        i = min(len(hu) - 2, int(x))
        t = x - i
        u = hu[i] + (hu[i + 1] - hu[i]) * t
        d = hd[i] + (hd[i + 1] - hd[i]) * t
        g = gap(u) + 0.03
        return tsurf(g + (TAU - 2 * g) * a_, u, d)
    B.grid(hem, 22, len(hu) - 1, lambda v: rib(v, 0.952, 0.972), out_fn=axis_out, weights=tw, cell='knit')
    for k in (1, -1):  # front edges (placket): a red rib welt along the opening
        pts = [tsurf(k * (gap(u) + 0.02), u, jacket_d(u) + 0.004) for u in (0.93, 1.03, 1.13, 1.23, 1.33, 1.42, 1.48)]
        B.tube(pts, [0.019] * len(pts), TRIM, seg=4, weights=[tw(p) for p in pts], cell='knit')
    # standing rib collar (open in front), white stripe; a rounded top rim
    cu = [1.455, 1.49, 1.525, 1.56, 1.585]
    cr = [0.215, 0.2, 0.185, 0.172, 0.165]

    def collar(a_, b_, inner=0.0):
        x = b_ * (len(cu) - 1)
        i = min(len(cu) - 2, int(x))
        t = x - i
        u = cu[i] + (cu[i + 1] - cu[i]) * t
        r = cr[i] + (cr[i + 1] - cr[i]) * t - inner
        g = math.radians(30)
        a = g + (TAU - 2 * g) * a_
        return C(math.sin(a) * r, math.cos(a) * r * 0.92, u)
    cw = lambda v: {'chest': 1.0} if v.z < 1.53 else {'chest': 0.7, 'neck': 0.3}  # noqa: E731
    B.grid(collar, 18, len(cu) - 1, lambda v: rib(v, 1.505, 1.54), out_fn=axis_out, weights=cw, cell='knit')
    B.grid(lambda a_, b_: collar(a_, b_, 0.022), 12, 2, TRIM, out_fn=lambda c: -axis_out(c), weights=cw,
           cell='knit')
    rim = [collar(i / 12, 1.0, 0.011) + C(0, 0, 0.004) for i in range(13)]
    B.tube(rim, [0.012] * 13, TRIM, seg=3, weights=[cw(p) for p in rim], cell='knit')
    # neck
    B.lathe([(0.115, 1.44), (0.105, 1.58), (0.095, 1.68)], C(0, 0, 0), SKIN, seg=12, caps=(False, False),
            weights=lambda v: {'neck': 1.0} if v.z > 1.54 else {'neck': 0.6, 'chest': 0.4}, cell='skin')

    # badges: small on the left chest, big on the back (the gameplay camera mostly sees the back)
    decal_torso(B, 0.47, 1.29, 0.082, jacket_d(1.29) + 0.004, rings=2, seg=14)
    decal_torso(B, math.pi, 1.2, 0.165, jacket_d(1.2) + 0.004)

    # belt, buckle, loops
    br = tr(BELT_U)
    B.lathe([(br + 0.008, 0.882), (br + 0.016, 0.888), (br + 0.016, 0.922), (br + 0.008, 0.928)], C(0, 0, 0), BELT,
            seg=18, sf=RF, caps=(False, False), weights=tw, cell='leather')
    bf = tsurf(0, BELT_U, 0.02)
    B.blob(bf + C(0, 0.004, 0), (0.06, 0.012, 0.036), GOLD, e=0.3, seg=10, rings=5, weights=tw, cell='metal')
    B.blob(bf + C(0, 0.016, 0), (0.036, 0.006, 0.018), BELT, e=0.3, seg=6, rings=3, weights=tw, cell='leather')
    B.blob(bf + C(0.012, 0.022, 0), (0.024, 0.005, 0.005), GOLD, e=0.5, seg=4, rings=3, weights=tw, cell='metal')
    for a in (-2.5, 2.5):
        p = tsurf(a, BELT_U, 0.02)
        B.blob(p, (0.016, 0.01, 0.034), PANTS, e=0.4, seg=5, rings=3,
               M=Matrix.Rotation(-a, 3, 'Z'), weights=tw, cell='denim')
    # jeans back pockets (with gold stitching)
    for k in (1, -1):
        a = math.pi - k * 0.55
        p = tsurf(a, 0.8, 0.0)
        n = tnorm(a, 0.8)
        M = Matrix.Rotation(-a, 3, 'Z')
        B.blob(p + n * 0.006, (0.085, 0.012, 0.072), '#26407a', e=0.3, seg=8, rings=4, M=M, weights=tw, cell='denim')
        B.blob(p + n * 0.012 + C(0, 0, 0.055), (0.082, 0.008, 0.004), STITCH, e=0.5, seg=4, rings=3, M=M, weights=tw,
               cell='cloth')
    # leather belt pouch on the right back hip, hanging from the belt (its bottom follows the thigh a little)
    a = -2.25
    p = tsurf(a, 0.86, 0.062)
    M = Matrix.Rotation(-a, 3, 'Z')
    n = tnorm(a, 0.86)

    def pw(v):
        t = min(1.0, max(0.0, (0.88 - v.z) / 0.09))
        return {'hips': 1 - 0.35 * t, 'thigh_R': 0.35 * t}
    B.blob(p, (0.09, 0.05, 0.078), POUCH, e=0.35, seg=10, rings=6, M=M, weights=pw, cell='leather')
    B.blob(p + n * 0.035 + C(0, 0, 0.03), (0.094, 0.026, 0.05), POUCH_FLAP, e=0.35, seg=10, rings=5, M=M, weights=pw,
           cell='leather')
    B.blob(p + n * 0.06 + C(0, 0, 0.0), (0.02, 0.008, 0.02), GOLD, e=0.6, seg=6, rings=3, M=M, weights=pw,
           cell='metal')
    for k in (1, -1):  # strap loops over the belt
        q = p + M @ Vector((k * 0.05, 0, 0)) + n * 0.01 + C(0, 0, 0.075)
        B.blob(q, (0.014, 0.012, 0.03), POUCH_FLAP, e=0.4, seg=4, rings=3, M=M, weights='hips', cell='leather')


def decal_torso(B, a0, u0, rad, d, rings=3, seg=18):
    """Badge decal conforming to the torso: polar grid around (a0, u0), pushed out by d."""
    r0 = max(tr(u0), 1e-3)
    reff = math.hypot(math.cos(a0) * r0, math.sin(a0) * r0 * RF) or r0
    side = 1.0 if math.cos(a0) >= 0 else -1.0  # image x -> +l on the front, -l on the back
    V, UV = [], []
    V.append(tsurf(a0, u0, d))
    UV.append((0.0, 0.0))
    for i in range(1, rings + 1):
        rr = i / rings
        for j in range(seg):
            ang = TAU * j / seg
            x, y = math.cos(ang) * rr, math.sin(ang) * rr
            V.append(tsurf(a0 + side * x * rad / reff, u0 + y * rad, d))
            UV.append((x, y))
    F = []
    for j in range(seg):
        F.append((0, 1 + j, 1 + (j + 1) % seg))
    for i in range(rings - 1):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        for j in range(seg):
            j2 = (j + 1) % seg
            F.append((a + j, b + j, b + j2, a + j2))
    faces = B.add(V, F, '#ffffff', uv=lambda vi: badge_uv(*UV[vi]), weights=P.torso_w, cell='satin')
    orient(faces, axis_out)


# ---------------------------------------------------------------------------- legs
def legs(B, sk):
    for s, k in R.SIDES:
        hip, knee, ank = sk['thigh_' + s], sk['shin_' + s], sk['foot_' + s]
        th, sh, ft = 'thigh_' + s, 'shin_' + s, 'foot_' + s
        pts, rad, wts = [], [], []
        for t, r in ((0.0, 0.14), (0.45, 0.136), (0.86, 0.124), (1.0, 0.122)):
            pts.append(hip.lerp(knee, t) + C(0, 0, 0.02 * (1 - t)))
            rad.append(r)
            wts.append({th: 1.0} if t < 0.86 else {th: 0.5, sh: 0.5})
        for t, r in ((0.3, 0.114), (0.62, 0.108), (0.84, 0.106), (1.0, 0.104)):
            pts.append(knee.lerp(ank, t))
            rad.append(r)
            wts.append({sh: 1.0} if t < 0.85 else {sh: 0.6, ft: 0.4})
        B.tube(pts, rad, PANTS, seg=10, weights=wts, cell='denim')
        B.ellipsoid(hip + C(0, 0, 0.02), (0.145, 0.145, 0.145), PANTS, seg=6, rings=4, weights={th: 1.0}, cell='denim')
        B.ellipsoid(knee, (0.124, 0.124, 0.124), PANTS, seg=8, rings=4, weights={sh: 1.0}, cell='denim')
        # outer side seam: gold stitching
        sp = [p + C(k * (r + 0.003), 0, 0) for p, r in zip(pts, rad)][1:-1]
        B.tube(sp, [0.0045] * len(sp), STITCH, seg=3, weights=wts[1:-1], cell='cloth')
        # rolled cuff
        cuff = [ank + C(0, 0, 0.115), ank + C(0, 0, 0.09), ank + C(0, 0, 0.045), ank + C(0, 0, 0.025)]
        B.tube(cuff, [0.112, 0.122, 0.124, 0.116], PANTS_CUFF, seg=10, caps=(False, False),
               weights=[{sh: 1.0}, {sh: 0.8, ft: 0.2}, {sh: 0.6, ft: 0.4}, {sh: 0.6, ft: 0.4}], cell='denim')
        shoe(B, ank, k, ft)


def shoe(B, ank, k, ft):
    w = {ft: 1.0}
    # outsole (red) + midsole (cream): one rounded slab
    B.blob(ank + C(0, 0.06, -0.093), (0.118, 0.19, 0.03), lambda v: SHOE_ACC if v.z < 0.016 else MIDSOLE, e=0.45,
           seg=12, rings=5, flat_below=0.0, weights=w, cell='rubber')
    # upper: white with a red side stripe and heel tab

    def up(v):
        rel = v - ank
        side = abs(rel.x) > 0.07
        if side and 0.05 < v.z < 0.085 and -0.06 < -rel.y < 0.16:
            return SHOE_ACC
        if -rel.y < -0.08 and v.z > 0.07:
            return SHOE_ACC
        return SHOE
    B.ellipsoid(ank + C(0, 0.055, -0.05), (0.108, 0.17, 0.085), up, seg=12, rings=6, flat_below=0.05, weights=w,
                cell='shoe')
    # toe cap
    B.ellipsoid(ank + C(0, 0.17, -0.063), (0.088, 0.065, 0.045), MIDSOLE, seg=8, rings=3, flat_below=0.045,
                weights=w, cell='rubber')
    # tongue + laces
    B.ellipsoid(ank + C(0, 0.05, 0.0), (0.06, 0.05, 0.05), SHOE, seg=6, rings=3, weights=w, cell='shoe',
                M=Matrix.Rotation(math.radians(-20), 3, 'X'))
    for i, fo in enumerate((0.07, 0.11, 0.145)):
        z = 0.115 - i * 0.017
        B.tube([ank + C(-0.045, fo, z - 0.12 + 0.122), ank + C(0, fo + 0.004, z - 0.12 + 0.13),
                ank + C(0.045, fo, z - 0.12 + 0.122)], [0.011] * 3, SHOE_ACC, seg=3, weights=[w] * 3, cell='satin')


# ---------------------------------------------------------------------------- arms + hands
def arms(B, sk):
    for s, k in R.SIDES:
        A, E, H = sk['upperarm_' + s], sk['forearm_' + s], sk['hand_' + s]
        ua, fa, hd = 'upperarm_' + s, 'forearm_' + s, 'hand_' + s
        Wr = E.lerp(H, 0.70)
        pts, rad, wts = [], [], []
        for t, r in ((0.0, 0.098), (0.3, 0.098), (0.7, 0.09), (0.9, 0.088)):
            pts.append(A.lerp(E, t))
            rad.append(r)
            wts.append({ua: 1.0} if t < 0.85 else {ua: 0.65, fa: 0.35})
        for t, r in ((0.12, 0.086), (0.5, 0.082), (0.85, 0.08), (1.0, 0.078)):
            pts.append(E.lerp(Wr, t))
            rad.append(r)
            wts.append({fa: 0.7, ua: 0.3} if t < 0.15 else {fa: 1.0})
        B.tube(pts, rad, JACKET, seg=9, weights=wts, cell='cloth')
        B.ellipsoid(A, (0.112, 0.112, 0.112), JACKET, seg=8, rings=5, weights={ua: 1.0}, cell='cloth')
        B.ellipsoid(E, (0.09, 0.09, 0.09), JACKET, seg=8, rings=4, weights={fa: 1.0}, cell='cloth')
        # sleeve seam along the back of the arm
        sp = [p + C(0, -(r + 0.002), 0) for p, r in zip(pts, rad)][1:-1]
        B.tube(sp, [0.005] * len(sp), JACKET_SEAM, seg=3, weights=wts[1:-1], cell='cloth')
        # rib cuff (red, white stripe)
        d = (H - E).normalized()
        cuff = [Wr - d * 0.07, Wr - d * 0.05, Wr - d * 0.02, Wr + d * 0.005, Wr + d * 0.02]
        cr = [0.08, 0.092, 0.094, 0.092, 0.08]
        c0 = Wr - d * 0.035
        B.tube(cuff, cr, lambda v, c0=c0, d=d: STRIPE if abs((v - c0).dot(d)) < 0.011 else TRIM, seg=9,
               caps=(False, True), weights=[{fa: 1.0}] * 3 + [{fa: 0.6, hd: 0.4}] * 2, cell='knit')
        hand(B, H, k, hd)


def hand(B, H, k, hd):
    w = {hd: 1.0}
    # wrist + palm (palm faces the body: -k l; the thumb points forward)
    B.tube([H + C(0, 0, 0.12), H + C(0, 0, 0.06)], [0.05, 0.052], SKIN, seg=8, weights=[w, w], cell='skin')
    B.ellipsoid(H + C(k * 0.004, 0.004, 0.025), (0.05, 0.08, 0.074), SKIN, seg=8, rings=5, weights=w, cell='skin')
    fingers = ((0.048, 0.078, 0.0215, 0.45), (0.016, 0.084, 0.0225, 0.55), (-0.016, 0.08, 0.0215, 0.62),
               (-0.045, 0.066, 0.019, 0.7))
    for fo, ln, r, curl in fingers:
        p = H + C(-k * 0.004, fo, -0.035)
        pts = [p]
        th = 0.0
        for j in range(3):
            th += curl * (0.55 if j == 0 else 0.75)
            dv = C(-k * math.sin(th), fo * 0.25, -math.cos(th)).normalized()
            p = p + dv * (ln / 3)
            pts.append(p)
        B.tube(pts, [r, r * 0.98, r * 0.94, r * 0.9], SKIN, seg=5, weights=[w] * 4, cell='skin')
        B.ellipsoid(pts[-1], (r * 0.92,) * 3, SKIN, seg=5, rings=3, weights=w, cell='skin')
    # thumb
    p0 = H + C(-k * 0.022, 0.06, 0.012)
    p1 = p0 + C(-k * 0.018, 0.035, -0.03)
    p2 = p1 + C(-k * 0.026, 0.02, -0.032)
    B.tube([p0, p1, p2], [0.027, 0.025, 0.022], SKIN, seg=6, weights=[w] * 3, cell='skin')
    B.ellipsoid(p2, (0.021, 0.021, 0.021), SKIN, seg=5, rings=3, weights=w, cell='skin')


# ---------------------------------------------------------------------------- head
def on_head(l, u, out=0.0):
    return P.on_head(l, u, out, HR, HC)


def head(B):
    hw = 'head'
    B.ellipsoid(HC, HR, SKIN, seg=16, rings=11, weights=hw, cell='skin')
    for s, k in R.SIDES:  # ears with an inner bowl
        ec = HC + C(k * (HR[0] * 0.97 + 0.012), 0.0, -0.035)
        B.ellipsoid(ec, (0.05, 0.072, 0.092), SKIN, seg=8, rings=5, weights=hw, cell='skin')
        B.ellipsoid(ec + C(k * 0.036, 0.008, 0), (0.016, 0.04, 0.054), '#eba582', seg=6, rings=3, weights=hw,
                    cell='skin')
    eu = HC.z - 0.005
    for s, k in R.SIDES:
        el = k * 0.158
        B.ellipsoid(on_head(el, eu, -0.014), (0.056, 0.03, 0.08), '#1d1a22', seg=8, rings=5, weights=hw, cell='eye')
        B.ellipsoid(on_head(el + k * 0.017, eu + 0.032, 0.013), (0.019, 0.01, 0.021), '#ffffff', seg=5, rings=3,
                    weights=hw, cell='eye')
        B.ellipsoid(on_head(el - k * 0.016, eu - 0.03, 0.01), (0.009, 0.008, 0.01), '#ffffff', seg=4, rings=3,
                    weights=hw, cell='eye')
        # brows: thick arcs, a confident lift at the outer end
        bp = [on_head(k * (0.095 + 0.04 * i), eu + 0.125 + 0.012 * math.sin(math.pi * i / 3) + 0.006 * i, 0.004)
              for i in range(4)]
        B.tube(bp, [0.02, 0.022, 0.02, 0.015], HAIR, seg=5, weights=[{hw: 1.0}] * 4, cell='hair', sx=0.6,
               ref=Vector((0, -1, 0)))
        B.ellipsoid(on_head(k * 0.27, eu - 0.1, -0.02), (0.064, 0.02, 0.042), BLUSH, seg=5, rings=3, weights=hw,
                    cell='skin')
    B.ellipsoid(on_head(0, eu - 0.055, -0.008), (0.046, 0.04, 0.038), '#eaa982', seg=6, rings=4, weights=hw,
                cell='skin')
    # open grin: teeth strip on top, dark mouth, tongue
    mu = eu - 0.155

    def top(x):
        return mu + 2.4 * x * x

    def bot(x, w=0.09):
        return top(x) - 0.072 * max(0.0, 1 - (x / w) ** 2) ** 0.75

    def mouth(a_, b_, b0, b1):
        x = -0.09 + 0.18 * a_
        u = top(x) + (bot(x) - top(x)) * (b0 + (b1 - b0) * b_)
        return on_head(x, u, 0.002 + 0.004 * (1 - abs(x) / 0.09))
    hd = lambda c: c - HC  # noqa: E731
    B.grid(lambda a_, b_: mouth(a_, b_, 0.0, 0.3), 8, 1, '#ffffff', out_fn=hd, weights=hw, cell='gloss')
    B.grid(lambda a_, b_: mouth(a_, b_, 0.3, 1.0), 8, 2, '#5a161c', out_fn=hd, weights=hw, cell='satin')
    B.ellipsoid(on_head(0, mu - 0.055, -0.004), (0.04, 0.014, 0.018), '#ea6a6e', seg=6, rings=3, weights=hw,
                cell='satin')
    # lip line: a soft upper-lip edge that makes the grin crisp
    lp = [on_head(-0.098 + 0.196 * i / 8, top(-0.098 + 0.196 * i / 8) + 0.004, 0.003) for i in range(9)]
    B.tube(lp, [0.008] * 9, '#c9715c', seg=3, weights=[{hw: 1.0}] * 9, cell='skin')
    hair(B)


def hair(B):
    # short hair under the cap: sides and back, lumpy; sideburns and a nape flick
    P.cap(B, HR, HC, lambda p: P.interp([(0, 60), (60, 74), (90, 102), (140, 120), (180, 124)], p), HAIR, 0.03,
          bump=P.lumps(7, 0.012), nu=16, nv=3, cell='hair')
    for s, k in R.SIDES:
        B.ellipsoid(on_head(k * 0.385, HC.z - 0.07, -0.02), (0.035, 0.06, 0.09), HAIR, seg=5, rings=3, weights='head',
                    cell='hair', M=Matrix.Rotation(math.radians(k * 6), 3, 'Y'))


# ---------------------------------------------------------------------------- cap
CAP_OFF = 0.05


def cap_tmax(p):
    return P.interp([(0, 66), (60, 74), (110, 86), (180, 92)], p)


def cap_pt(ph, j, off=CAP_OFF):
    """Crown point at azimuth ph (rad, 0 = front) and fraction j of the polar range."""
    pd = math.degrees(ph) % 360
    pd = pd if pd <= 180 else 360 - pd
    th = max(1e-3, math.radians(cap_tmax(pd)) * j)
    rise = 0.03 * (1 - j) * max(0.0, math.cos(ph))  # structured front panels stand a little taller
    p = Vector((math.sin(th) * math.sin(ph) * (HR[0] + off), -math.sin(th) * math.cos(ph) * (HR[1] + off),
                math.cos(th) * (HR[2] + off + rise)))
    return HC + p


def cap(B):
    hw = 'head'
    out = lambda c: c - HC  # noqa: E731
    B.grid(lambda a, b: cap_pt(TAU * a, b), 20, 5, CAP, out_fn=out, weights=hw, cell='cloth')
    # rolled lower edge (sweatband rim)
    rim = [cap_pt(TAU * i / 18, 1.0, CAP_OFF + 0.006) for i in range(19)]
    B.tube(rim, [0.014] * 19, CAP, seg=3, weights=[{hw: 1.0}] * 19, cell='cloth')
    # six panel seams with mustard piping + top button
    for i in range(6):
        ph = TAU * (i + 0.5) / 6
        pts = [cap_pt(ph, j / 5, CAP_OFF + 0.004) for j in range(1, 6)]
        B.tube(pts, [0.0085] * 5, CAP_TRIM, seg=3, weights=[{hw: 1.0}] * 6, cell='satin')
    top = cap_pt(0, 0.0)
    B.ellipsoid(top + C(0, 0, 0.012), (0.042, 0.042, 0.026), CAP_TRIM, seg=8, rings=4, weights=hw, cell='satin')
    # strap buckle at the back of the rim
    back = cap_pt(math.pi, 1.0, CAP_OFF + 0.02)
    B.blob(back + C(0.0, 0.0, 0.012), (0.034, 0.008, 0.016), GOLD, e=0.4, seg=6, rings=3, weights=hw, cell='metal')
    # badge on the front panel (conforms to the crown)
    decal_head(B, 0.0, 0.64, 0.1, rings=2, seg=16)
    brim(B)


def decal_head(B, ph0, j0, rad, rings=3, seg=18):
    c0 = cap_pt(ph0, j0, CAP_OFF + 0.007)
    n = (c0 - HC).normalized()
    up = Vector((0, 0, 1))
    t1 = up.cross(n).normalized()  # image x -> character's left on the front
    t1 = -t1 if t1.x < 0 else t1
    t2 = n.cross(t1).normalized()
    t2 = -t2 if t2.z < 0 else t2
    def proj(p):  # back onto the crown along the ray from the head centre (exact for cap_pt)
        d = p - HC
        e = Vector((d.x / HR[0], d.y / HR[1], d.z / HR[2])).normalized()
        ph = math.atan2(e.x, -e.y)
        th = math.acos(max(-1.0, min(1.0, e.z)))
        pd = math.degrees(abs(ph))
        return cap_pt(ph, min(1.0, th / math.radians(cap_tmax(pd))), CAP_OFF + 0.008)
    V, UV = [proj(c0)], [(0.0, 0.0)]
    for i in range(1, rings + 1):
        rr = i / rings
        for j in range(seg):
            a = TAU * j / seg
            x, y = math.cos(a) * rr, math.sin(a) * rr
            V.append(proj(c0 + t1 * x * rad + t2 * y * rad))
            UV.append((x, y))
    F = [(0, 1 + j, 1 + (j + 1) % seg) for j in range(seg)]
    for i in range(rings - 1):
        a, b = 1 + i * seg, 1 + (i + 1) * seg
        for j in range(seg):
            j2 = (j + 1) % seg
            F.append((a + j, b + j, b + j2, a + j2))
    faces = B.add(V, F, '#ffffff', uv=lambda vi: badge_uv(*UV[vi]), weights='head', cell='satin')
    orient(faces, lambda c: c - HC)


def brim(B):
    """Curved, thick brim (mustard) from the crown edge forward; edges droop."""
    span = math.radians(60)
    T = 0.024

    def inner(a):
        ph = -span + 2 * span * a
        return cap_pt(ph, 1.0, CAP_OFF + 0.004), ph

    def pt(a, b, lower=False):
        p0, ph = inner(a)
        L = 0.31 * max(0.0, math.cos(ph * 1.22)) ** 0.75 + 0.02
        dirv = Vector((math.sin(ph), -math.cos(ph), 0))
        drop = (0.045 * (abs(ph) / span) ** 2 + 0.06) * b + 0.02 * b * b  # pitched down + curved edges
        p = p0 + dirv * (L * b) - Vector((0, 0, drop))
        if lower:
            p = p - Vector((0, 0, T * (1 - 0.35 * b)))
        return p
    hw = 'head'
    nu, nv = 12, 3
    B.grid(lambda a, b: pt(a, b), nu, nv, CAP_TRIM, out_fn=lambda c: Vector((0, 0, 1)), weights=hw, cell='cloth')
    B.grid(lambda a, b: pt(a, b, True), nu, nv, '#e09a10', out_fn=lambda c: Vector((0, 0, -1)), weights=hw,
           cell='cloth')
    # rim strip around the outer edge (+ the two ends)
    edge = [(i / nu, 1.0) for i in range(nu + 1)]
    V = [pt(a, b) for a, b in edge] + [pt(a, b, True) for a, b in edge]
    n = nu + 1
    F = [(i, i + 1, n + i + 1, n + i) for i in range(nu)]
    faces = B.add(V, F, CAP_TRIM, weights=hw, cell='cloth')
    orient(faces, lambda c: Vector((c.x - HC.x, c.y - HC.y, 0)))
    for a in (0.0, 1.0):
        V = [pt(a, b) for b in (0, 0.5, 1.0)] + [pt(a, b, True) for b in (0, 0.5, 1.0)]
        F = [(0, 1, 4, 3), (1, 2, 5, 4)]
        faces = B.add(V, F, CAP_TRIM, weights=hw, cell='cloth')
        side = Vector((1 if a > 0.5 else -1, 0, 0))
        orient(faces, lambda c, side=side: side)
    # piping along the brim's edge
    pe = [pt(i / nu, 1.0) - Vector((0, 0, T * 0.32)) for i in range(nu + 1)]
    B.tube(pe, [0.016] * (nu + 1), CAP_TRIM, seg=3, weights=[{hw: 1.0}] * (nu + 1), cell='cloth')
