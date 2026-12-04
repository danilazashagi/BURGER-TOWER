"""Low-poly modelling kit for the empire models.

All coordinates here are GAME space (three.js): x right, y up, z toward the camera.
Blender is Z-up, so verts are stored as (x, -z, y); the glTF exporter turns them back.

A `Part` accumulates many primitives into one bmesh with per-corner linear vertex colors,
one UV layer (flat atlas cells or sign regions) and two material slots:
  0 = 'empire' (lit, color atlas x vertex color, roughness/metal from the ORM map)
  1 = 'empire_glow' (emissive atlas: neon, bulbs, lit windows).
`finish()` darkens corners near the ground (cheap contact AO), marks hard edges (> 48 deg)
and applies weighted normals so bevelled boxes keep flat faces with soft highlights.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

TAU = math.pi * 2
TEX = None  # empire_tex.TexBuilder, set by the build script


def lin(h):
    if isinstance(h, tuple):
        return h
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2], 1.0)


def mix(a, b, t):
    a, b = lin(a), lin(b)
    return tuple(a[i] * (1 - t) + b[i] * t for i in range(3)) + (1.0,)


def rot(yaw=0.0, pitch=0.0, roll=0.0):
    """Game-space rotation (degrees): yaw about +y, pitch about +x, roll about +z."""
    return (Matrix.Rotation(math.radians(yaw), 3, 'Y') @ Matrix.Rotation(math.radians(pitch), 3, 'X')
            @ Matrix.Rotation(math.radians(roll), 3, 'Z'))


def _b(v):
    return (v[0], -v[2], v[1])


class Part:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.lc = self.bm.loops.layers.float_color.new('Color')
        self.luv = self.bm.loops.layers.uv.new('UVMap')
        self.noao = self.bm.faces.layers.int.new('noao')
        self.xf = None

    # ------------------------------------------------------------------ core
    def add(self, verts, faces, color, cell='matte', mat=0, uv=None, ao=True, bevel=0.0, seg=2, pos=(0, 0, 0),
            R=None, scale=None):
        """verts: local game coords -> scale -> R -> +pos. color: hex / tuple or per-face list.
        uv: None (flat cell) or fn(face_index, corner_index, local_vert) -> (u, v)."""
        bm = self.bm
        P = Vector(pos)
        world = []
        for v in verts:
            v = Vector(v)
            if scale is not None:
                v = Vector((v.x * scale[0], v.y * scale[1], v.z * scale[2]))
            if R is not None:
                v = R @ v
            v = v + P
            if self.xf is not None:  # optional outer transform (finish counters scale equipment about a pivot)
                v = self.xf @ v
            world.append(v)
        bv = [bm.verts.new(_b(v)) for v in world]
        cuv = TEX.center(cell) if uv is None else None
        made = []
        for fi, f in enumerate(faces):
            try:
                face = bm.faces.new([bv[i] for i in f])
            except ValueError:
                continue
            face.material_index = mat
            face[self.noao] = 0 if ao else 1
            c = lin(color[fi] if isinstance(color, list) else color)
            for ci, loop in enumerate(face.loops):
                loop[self.lc] = c
                loop[self.luv].uv = cuv if uv is None else uv(fi, ci, verts[f[ci]])
            made.append(face)
        if bevel > 0 and made:
            edges = list({e for fc in made for e in fc.edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=seg, profile=0.5,
                            affect='EDGES', clamp_overlap=True)
        return made

    # ------------------------------------------------------------------ primitives
    def box(self, x, y, z, w, h, d, color, bevel=0.0, bottom=False, top=True, **kw):
        """Axis box, bottom-centred at (x, y, z). color may be a 6-list (front, back, right, left, top, bottom)."""
        hw, hd = w / 2, d / 2
        V = [(-hw, 0, -hd), (hw, 0, -hd), (hw, h, -hd), (-hw, h, -hd),
             (-hw, 0, hd), (hw, 0, hd), (hw, h, hd), (-hw, h, hd)]
        F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3)]
        C = list(color) if isinstance(color, list) else [color] * 6
        cols = C[:4]
        if top:
            F.append((7, 6, 2, 3))
            cols.append(C[4])
        if bottom or bevel > 0:
            F.append((0, 1, 5, 4))
            cols.append(C[5])
        kw.setdefault('pos', (x, y, z))
        return self.add(V, F, cols, bevel=bevel, **kw)

    def lathe(self, prof, x, y, z, color, seg=12, caps=True, smooth=True, phase=0.0, **kw):
        """Revolves [(r, y)] about +y. color: one color or a per-band list (len(prof) - 1)."""
        V, F, C = [], [], []
        rows = []
        for r, yy in prof:
            if r < 1e-6:
                rows.append([len(V)])
                V.append((0, yy, 0))
            else:
                idx = []
                for i in range(seg):
                    a = TAU * i / seg + phase
                    idx.append(len(V))
                    V.append((r * math.cos(a), yy, -r * math.sin(a)))
                rows.append(idx)
        for k, (A, Bv) in enumerate(zip(rows, rows[1:])):
            col = color[k] if isinstance(color, list) else color
            for i in range(seg):
                j = (i + 1) % seg
                if len(A) == 1 and len(Bv) == 1:
                    continue
                if len(A) == 1:
                    F.append((A[0], Bv[j], Bv[i]))
                elif len(Bv) == 1:
                    F.append((A[i], A[j], Bv[0]))
                else:
                    F.append((A[i], A[j], Bv[j], Bv[i]))
                C.append(col)
        if caps:
            c0 = color[0] if isinstance(color, list) else color
            c1 = color[-1] if isinstance(color, list) else color
            if len(rows[0]) > 1:
                F.append(tuple(reversed(rows[0])))
                C.append(c0)
            if len(rows[-1]) > 1:
                F.append(tuple(rows[-1]))
                C.append(c1)
        kw.setdefault('pos', (x, y, z))
        return self.add(V, F, C, **kw)

    def _fix_normals(self, faces):
        if faces:
            bmesh.ops.recalc_face_normals(self.bm, faces=faces)

    def cyl(self, x, y, z, r, h, color, seg=12, r2=None, caps=True, **kw):
        r2 = r if r2 is None else r2
        return self.lathe([(r, 0), (r2, h)], x, y, z, color, seg=seg, caps=caps, **kw)

    def sphere(self, x, y, z, r, color, seg=10, rings=6, sy=1.0, **kw):
        prof = [(r * math.sin(math.pi * k / rings), -r * sy * math.cos(math.pi * k / rings)) for k in range(rings + 1)]
        prof[0] = (0, prof[0][1])
        prof[-1] = (0, prof[-1][1])
        return self.lathe(prof, x, y, z, color, seg=seg, caps=False, **kw)

    def torus(self, x, y, z, rad, tube, color, seg=16, seg2=6, **kw):
        V, F = [], []
        for i in range(seg):
            a = TAU * i / seg
            for j in range(seg2):
                b = TAU * j / seg2
                rr = rad + tube * math.cos(b)
                V.append((rr * math.cos(a), tube * math.sin(b), -rr * math.sin(a)))
        for i in range(seg):
            for j in range(seg2):
                a0 = i * seg2 + j
                a1 = ((i + 1) % seg) * seg2 + j
                a2 = ((i + 1) % seg) * seg2 + (j + 1) % seg2
                a3 = i * seg2 + (j + 1) % seg2
                F.append((a0, a1, a2, a3))
        kw.setdefault('pos', (x, y, z))
        return self.add(V, F, color, **kw)

    def prism(self, outline, y0, h, color, top_color=None, bevel=0.0, **kw):
        """Extrudes a CCW (seen from above) outline [(x, z)] from y0 to y0 + h."""
        n = len(outline)
        V = [(x, y0, z) for x, z in outline] + [(x, y0 + h, z) for x, z in outline]
        F, C = [], []
        for i in range(n):
            j = (i + 1) % n
            F.append((i, j, n + j, n + i))
            C.append(color)
        F.append(tuple(n + i for i in range(n)))
        C.append(top_color or color)
        F.append(tuple(reversed(range(n))))
        C.append(color)
        faces = self.add(V, F, C, bevel=bevel, **kw)
        self._fix_normals(faces)
        return faces

    def quad(self, x, y, z, w, d, color, **kw):
        """Flat horizontal quad (ground decal) centred at (x, y, z)."""
        hw, hd = w / 2, d / 2
        V = [(-hw, 0, hd), (hw, 0, hd), (hw, 0, -hd), (-hw, 0, -hd)]
        kw.setdefault('pos', (x, y, z))
        return self.add(V, [(0, 1, 2, 3)], color, **kw)

    def ribbon(self, pts, width, y, color, **kw):
        """Flat strip along a polyline [(x, z)] (lanes, curbs)."""
        V, F = [], []
        n = len(pts)
        for i, (x, z) in enumerate(pts):
            a = pts[max(0, i - 1)]
            b = pts[min(n - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            L = math.hypot(tx, tz) or 1
            nx, nz = -tz / L, tx / L
            V += [(x + nx * width / 2, y, z + nz * width / 2), (x - nx * width / 2, y, z - nz * width / 2)]
        for i in range(n - 1):
            a = 2 * i
            F.append((a, a + 2, a + 3, a + 1))
        faces = self.add(V, F, color, **kw)
        for f in faces:
            f.normal_update()
            if f.normal.z < 0:  # Blender +z == game up
                f.normal_flip()
        return faces

    def sign(self, x, y, z, w, h, region, depth=0.06, back='#ffffff', mat=0, yaw=0.0, pitch=0.0, both=False, **kw):
        """Panel centred at (x, y + h/2, z) whose front (+z) face shows an atlas region."""
        u0, v0, u1, v1 = TEX.uv(region)
        R = rot(yaw, pitch)
        hw, hh, hd = w / 2, h / 2, depth / 2
        V = [(-hw, -hh, -hd), (hw, -hh, -hd), (hw, hh, -hd), (-hw, hh, -hd),
             (-hw, -hh, hd), (hw, -hh, hd), (hw, hh, hd), (-hw, hh, hd)]
        front_uv = {4: (u0, v0), 5: (u1, v0), 6: (u1, v1), 7: (u0, v1)}
        back_uv = {1: (u0, v0), 0: (u1, v0), 3: (u1, v1), 2: (u0, v1)}
        F = [(4, 5, 6, 7), (1, 0, 3, 2), (5, 1, 2, 6), (0, 4, 7, 3), (7, 6, 2, 3), (0, 1, 5, 4)]
        bc = TEX.center('matte')

        def uvf(fi, ci, vtx):
            vi = F[fi][ci]
            if fi == 0:
                return front_uv[vi]
            if fi == 1 and both:
                return back_uv[vi]
            return bc
        cols = ['#ffffff', '#ffffff' if both else back, back, back, back, back]
        faces = self.add(V, F, cols, uv=uvf, pos=(x, y + hh, z), R=R, ao=False, **kw)
        if mat:
            for f in faces[:2 if both else 1]:
                f.material_index = mat
        return faces

    def plane_uv(self, x, y, z, w, h, region, yaw=0.0, pitch=0.0, mat=0, color='#ffffff', **kw):
        """Single textured quad facing +z (after rotation), centred at (x, y + h/2, z)."""
        u0, v0, u1, v1 = TEX.uv(region)
        hw, hh = w / 2, h / 2
        V = [(-hw, -hh, 0), (hw, -hh, 0), (hw, hh, 0), (-hw, hh, 0)]
        uvs = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
        return self.add(V, [(0, 1, 2, 3)], color, uv=lambda fi, ci, v: uvs[ci], pos=(x, y + hh, z),
                        R=rot(yaw, pitch), mat=mat, ao=False, **kw)

    # ------------------------------------------------------------------ output
    def finish(self, ao_height=0.5, ao_min=0.7):
        bm = self.bm
        for f in bm.faces:
            if f[self.noao]:
                continue
            for lp in f.loops:
                yy = lp.vert.co.z
                t = min(1.0, max(0.0, yy / ao_height))
                k = ao_min + (1 - ao_min) * (t * t * (3 - 2 * t))
                c = lp[self.lc]
                lp[self.lc] = (c[0] * k, c[1] * k, c[2] * k, 1.0)
        for e in bm.edges:
            if len(e.link_faces) == 2:
                e.smooth = e.calc_face_angle(0.0) < math.radians(48)
            else:
                e.smooth = True
        for f in bm.faces:
            f.smooth = True
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        o = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(o)
        m = o.modifiers.new('wn', 'WEIGHTED_NORMAL')
        m.keep_sharp = True
        m.weight = 50
        m.mode = 'FACE_AREA'
        dg = bpy.context.evaluated_depsgraph_get()
        me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        o.modifiers.clear()
        o.data = me2
        bpy.data.meshes.remove(me)
        me2.name = self.name
        ca = me2.color_attributes['Color']
        me2.color_attributes.active_color = ca
        me2.color_attributes.render_color_index = me2.color_attributes.active_color_index
        for mt in MATS:
            me2.materials.append(mt)
        return o


MATS = []


def tris(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


# ====================================================================== shared props
SKIN = ['#ffd2b0', '#e8a77c', '#b9744a', '#7a4a2c']
HAIR = ['#3b2418', '#f2c14e', '#8a3b1c', '#1e1e24']


def figure(name, shirt, pants, skin, hair, hat=None, extra=None):
    """Chibi person, ~0.8 tall, feet at y=0, facing +z (~300 tris)."""
    p = Part(name)
    for s in (-1, 1):  # legs with shoes
        p.lathe([(0.07, 0.0), (0.075, 0.05), (0.06, 0.07), (0.058, 0.26)], s * 0.075, 0, 0.0, ['#2a2a30', pants, pants],
                seg=6, caps=False)
    p.lathe([(0, 0.22), (0.16, 0.24), (0.17, 0.34), (0.15, 0.46), (0.09, 0.53), (0, 0.54)], 0, 0, 0,
            shirt, seg=8)
    for s in (-1, 1):  # arms
        p.cyl(0, 0, 0, 0.045, 0.22, shirt, seg=5, caps=False, pos=(s * 0.17, 0.5, 0), R=rot(0, 0, -s * 160))
        p.sphere(s * 0.235, 0.29, 0.0, 0.05, skin, seg=5, rings=3)
    p.sphere(0, 0.65, 0, 0.15, skin, seg=10, rings=6)
    if hair:
        prof = [(0.158 * math.sin(math.radians(a)), 0.158 * 0.8 * math.cos(math.radians(a))) for a in (100, 75, 40)]
        p.lathe(prof + [(0, 0.158 * 0.8)], 0, 0.69, -0.02, hair, seg=10, caps=False)
    for s in (-1, 1):  # eyes
        p.sphere(s * 0.05, 0.66, 0.135, 0.022, '#1c1c22', seg=4, rings=2, ao=False)
    if hat == 'chef':
        p.cyl(0, 0.76, 0, 0.12, 0.1, '#ffffff', seg=10)
        p.sphere(0, 0.9, 0, 0.15, '#ffffff', seg=10, rings=5, sy=0.6)
    elif hat == 'cap':
        p.cyl(0, 0.74, 0, 0.15, 0.08, '#e8342a', seg=10)
        p.box(0, 0.74, 0.14, 0.2, 0.02, 0.12, '#e8342a')
    elif hat == 'hard':
        p.sphere(0, 0.75, 0, 0.165, '#ffc62e', seg=10, rings=5, sy=0.7)
        p.cyl(0, 0.74, 0, 0.2, 0.02, '#ffc62e', seg=10)
    elif hat == 'top':
        p.cyl(0, 0.76, 0, 0.17, 0.02, '#1c1c22', seg=10)
        p.cyl(0, 0.76, 0, 0.11, 0.18, '#1c1c22', seg=10)
        p.cyl(0, 0.8, 0, 0.112, 0.04, '#c99a2e', seg=10)
    if extra == 'vest':
        p.box(0, 0.3, 0.0, 0.34, 0.2, 0.33, '#ff7a1a')
    if extra == 'suit':
        p.box(0, 0.44, 0.15, 0.05, 0.08, 0.02, '#c99a2e')
    return p.finish()


def customers():
    specs = [('prop_customer_a', '#e8342a', '#2d3e6b', SKIN[0], HAIR[0]),
             ('prop_customer_b', '#2f8ff0', '#3a3a44', SKIN[1], HAIR[1]),
             ('prop_customer_c', '#3cc46a', '#5a4632', SKIN[2], HAIR[2]),
             ('prop_customer_d', '#ffb21e', '#2f3a55', SKIN[3], HAIR[3]),
             ('prop_customer_e', '#b35ce6', '#2a2a34', SKIN[0], HAIR[2])]
    out = [figure(*s) for s in specs]
    out.append(figure('prop_staff_chef', '#ffffff', '#3a3a44', SKIN[1], HAIR[0], hat='chef'))
    out.append(figure('prop_staff_cashier', '#e8342a', '#2a2a34', SKIN[0], HAIR[1], hat='cap'))
    out.append(figure('prop_staff_doorman', '#1f3d33', '#1c1c22', SKIN[2], None, hat='top', extra='suit'))
    out.append(figure('prop_staff_worker', '#2f6fc0', '#2a3550', SKIN[1], None, hat='hard', extra='vest'))
    return out


def car(name, body, roof=None, kind='hatch'):
    """Chibi car ~1.0 long (along z, nose toward +z), wheels on y=0."""
    p = Part(name)
    L = 1.05 if kind != 'van' else 1.15
    p.box(0, 0.1, 0, 0.56, 0.26, L, body, bevel=0.07, seg=2)
    if kind == 'van':
        p.box(0, 0.33, -0.08, 0.54, 0.34, L * 0.8, roof or body, bevel=0.07, seg=2)
        p.box(0, 0.42, 0.33, 0.48, 0.18, 0.02, '#9fd8ff', cell='gloss')
    else:
        cl = 0.55 if kind == 'hatch' else 0.5
        p.box(0, 0.33, -0.06, 0.5, 0.24, cl, roof or body, bevel=0.07, seg=2)
        p.box(0, 0.37, -0.06 + cl / 2, 0.44, 0.15, 0.02, '#9fd8ff', cell='gloss')
        p.box(0, 0.37, -0.06 - cl / 2, 0.44, 0.15, 0.02, '#9fd8ff', cell='gloss')
        for s in (-1, 1):
            p.box(s * 0.25, 0.37, -0.06, 0.02, 0.15, cl - 0.12, '#9fd8ff', cell='gloss')
    for s in (-1, 1):
        for zz in (-0.32, 0.32):
            p.cyl(0, 0, 0, 0.12, 0.1, '#26262c', seg=10, pos=(s * 0.25, 0.12, zz), R=rot(0, 0, s * 90))
            p.cyl(0, 0, 0, 0.06, 0.102, '#d8dde4', seg=8, cell='metal', pos=(s * 0.25 + s * 0.001, 0.12, zz),
                  R=rot(0, 0, s * 90))
        p.box(s * 0.18, 0.2, L / 2 + 0.005, 0.12, 0.07, 0.02, '#ffffff', cell='g_bulb', mat=1, ao=False)
        p.box(s * 0.2, 0.22, -L / 2 - 0.005, 0.1, 0.05, 0.02, '#ffffff', cell='g_red', mat=1, ao=False)
    p.box(0, 0.12, L / 2 + 0.03, 0.5, 0.06, 0.04, '#d8dde4', cell='metal')
    return p.finish()


def cars():
    return [car('prop_car_red', '#ff4136', '#ffffff'), car('prop_car_blue', '#2f8ff0'),
            car('prop_car_green', '#35c46a', '#fff4d6', kind='sedan'), car('prop_car_yellow', '#ffc928', kind='sedan'),
            car('prop_car_van', '#ffffff', '#ff7a2f', kind='van')]


def delivery_truck(name='prop_car_delivery'):
    """Branded box truck ~1.9 long (nose +z)."""
    p = Part(name)
    p.box(0, 0.12, 0.62, 0.62, 0.5, 0.5, '#e8342a', bevel=0.07)
    p.box(0, 0.42, 0.82, 0.54, 0.16, 0.12, '#9fd8ff', cell='gloss')
    p.box(0, 0.12, -0.25, 0.68, 0.72, 1.25, '#ffffff', bevel=0.05)
    p.box(0, 0.1, 0.15, 0.5, 0.06, 1.7, '#3a3a44')
    for s in (-1, 1):
        p.sign(s * 0.345, 0.2, -0.25, 1.15, 0.5, 'blimp', depth=0.01, yaw=s * 90)
        for zz in (-0.65, -0.25, 0.62):
            p.cyl(0, 0, 0, 0.13, 0.12, '#26262c', seg=10, pos=(s * 0.28, 0.13, zz), R=rot(0, 0, s * 90))
        p.box(s * 0.2, 0.2, 0.875, 0.12, 0.08, 0.02, '#ffffff', cell='g_bulb', mat=1, ao=False)
    return p.finish()


# ====================================================================== giant burger
def burger(p, x, y, z, s=1.0, gold=False, seg=16):
    """Stylized burger, bottom at y, radius ~0.5 * s. Adds to Part p."""
    G = gold
    bun = '#f2b13b' if G else '#f0a640'
    bun_top = '#f7c35a' if G else '#ef9a35'
    patty = '#d99a2a' if G else '#6b3a22'
    cheese = '#ffd84a' if G else '#ffc21a'
    let = '#e9c24a' if G else '#58c23a'
    tom = '#f0b03a' if G else '#ef3a2c'
    cell = 'metal' if G else 'satin'
    S = lambda prof: [(r * s, yy * s) for r, yy in prof]  # noqa: E731
    p.lathe(S([(0, 0), (0.42, 0), (0.48, 0.04), (0.5, 0.12), (0.48, 0.18), (0, 0.18)]), x, y, z, bun, seg=seg,
            cell=cell)
    p.lathe(S([(0, 0.18), (0.5, 0.18), (0.54, 0.22), (0.54, 0.3), (0.5, 0.34), (0, 0.34)]), x, y, z, patty,
            seg=seg, cell='matte' if not G else cell)
    # cheese: square slab with drooping corners
    c = 0.5 * s
    V = [(-c, 0.36 * s, -c), (c, 0.36 * s, -c), (c, 0.36 * s, c), (-c, 0.36 * s, c)]
    V += [(vx, vy - 0.07 * s, vz) for vx, vy, vz in [(-c * 1.08, 0.36 * s, -c * 1.08), (c * 1.08, 0.36 * s, -c * 1.08),
                                                     (c * 1.08, 0.36 * s, c * 1.08), (-c * 1.08, 0.36 * s, c * 1.08)]]
    F = [(3, 2, 1, 0), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    p.add(V, F, cheese, cell=cell, pos=(x, y, z), R=rot(45))
    # lettuce: wavy ring
    n = 20
    V, F = [], []
    for i in range(n):
        a = TAU * i / n
        r0, r1 = 0.4 * s, (0.6 + 0.04 * math.sin(a * 5)) * s
        yy = (0.37 + 0.03 * math.sin(a * 7)) * s
        V += [(r0 * math.cos(a), 0.4 * s, -r0 * math.sin(a)), (r1 * math.cos(a), yy - 0.04 * s, -r1 * math.sin(a))]
    for i in range(n):
        j = (i + 1) % n
        F.append((2 * i, 2 * i + 1, 2 * j + 1, 2 * j))
    fs = p.add(V, F, let, cell=cell, pos=(x, y, z))
    for f in fs:
        f.normal_update()
        if f.normal.z < 0:
            f.normal_flip()
    p.cyl(x, y + 0.4 * s, z, 0.46 * s, 0.07 * s, tom, seg=seg, cell='satin' if not G else cell)
    top = [(0.47, 0.46), (0.52, 0.52), (0.5, 0.64), (0.42, 0.76), (0.28, 0.84), (0, 0.87)]
    p.lathe(S([(0, 0.46)] + top), x, y, z, bun_top, seg=seg, cell=cell)
    if not G:
        for k in range(9):
            a = TAU * k / 9 + 0.3
            rr = (0.18 if k % 3 == 0 else 0.34) * s
            yy = (0.86 if k % 3 == 0 else 0.78) * s
            p.sphere(x + rr * math.cos(a), y + yy, z - rr * math.sin(a), 0.035 * s, '#fff6dc', seg=5, rings=3,
                     sy=0.6, ao=False)


def giant_burger(name, gold=False):
    p = Part(name)
    burger(p, 0, 0, 0, 1.0, gold=gold, seg=18)
    return p.finish()
