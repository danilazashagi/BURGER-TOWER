"""Mesh construction helpers (Blender Z-up; exported to glTF Y-up).

Everything is generated from code: lathes from 2D profiles, polar sheets,
ribbons, displacement with mathutils.noise, joins and decimation.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector, noise

TAU = math.pi * 2


# ----------------------------------------------------------------- basics
def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def obj_from(name, verts, faces, smooth=True, mat=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate(clean_customdata=False)
    me.update()
    if smooth:
        me.shade_smooth()
    o = link(bpy.data.objects.new(name, me))
    if mat is not None:
        o.data.materials.append(mat)
    return o


def recalc_normals(o, inside=False):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if inside:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()


def apply_mods(o):
    """Applies the modifier stack by evaluating the object."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = o.data
    o.modifiers.clear()
    o.data = me
    bpy.data.meshes.remove(old)
    return o


def solidify(o, thickness, offset=-1.0, rim=True):
    m = o.modifiers.new('solid', 'SOLIDIFY')
    m.thickness = thickness
    m.offset = offset
    m.use_even_offset = True
    m.use_rim = rim
    m.use_quality_normals = True
    return apply_mods(o)


def subdivide(o, levels=1):
    m = o.modifiers.new('subd', 'SUBSURF')
    m.levels = levels
    m.render_levels = levels
    m.uv_smooth = 'PRESERVE_CORNERS'
    return apply_mods(o)


def decimate(o, target_tris):
    n = tri_count(o)
    if n <= target_tris:
        return o
    m = o.modifiers.new('dec', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = target_tris / n
    m.use_collapse_triangulate = True
    return apply_mods(o)


def triangulate(o):
    m = o.modifiers.new('tri', 'TRIANGULATE')
    m.quad_method = 'BEAUTY'
    return apply_mods(o)


def tri_count(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def join(objs, name):
    """Joins objects (keeps materials) into the first; returns it renamed."""
    objs = [o for o in objs if o is not None]
    base = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=base, object=base, selected_editable_objects=objs,
                                       selected_objects=objs):
            bpy.ops.object.join()
    base.name = name
    base.data.name = name
    return base


def transform(o, mat):
    o.data.transform(mat)
    o.data.update()
    return o


def bbox(o):
    xs = [v.co for v in o.data.vertices]
    lo = Vector((min(v.x for v in xs), min(v.y for v in xs), min(v.z for v in xs)))
    hi = Vector((max(v.x for v in xs), max(v.y for v in xs), max(v.z for v in xs)))
    return lo, hi


def fit_top(o, h):
    """Scales z about 0 so the highest vertex is exactly h. Returns the factor."""
    top = max(v.co.z for v in o.data.vertices)
    k = h / top
    transform(o, Matrix.Diagonal((1, 1, k, 1)))
    return k


def delete_obj(o):
    me = o.data
    bpy.data.objects.remove(o)
    if me and me.users == 0:
        bpy.data.meshes.remove(me)


# ----------------------------------------------------------------- profiles
def chaikin(pts, it=3):
    """Corner-cutting smoothing of an open polyline [(r, z)]; ends stay fixed."""
    for _ in range(it):
        out = [pts[0]]
        for a, b in zip(pts, pts[1:]):
            out.append((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25))
            out.append((a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))
        out.append(pts[-1])
        pts = out
    return pts


def chaikin_closed(pts, it=3):
    """Corner-cutting smoothing of a closed polygon."""
    for _ in range(it):
        out = []
        for a, b in zip(pts, pts[1:] + pts[:1]):
            out.append((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25))
            out.append((a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))
        pts = out
    return pts


def resample_closed(pts, ds):
    """Uniform arc-length resampling of a closed polygon (first point not repeated)."""
    out = resample(pts + pts[:1], ds)
    return out[:-1]


def resample(pts, ds):
    """Uniform arc-length resampling (keeps both ends)."""
    seg = [math.dist(a, b) for a, b in zip(pts, pts[1:])]
    total = sum(seg)
    n = max(2, int(round(total / ds)))
    out = []
    acc, i = 0.0, 0
    for k in range(n + 1):
        t = total * k / n
        while i < len(seg) - 1 and acc + seg[i] < t:
            acc += seg[i]
            i += 1
        f = 0.0 if seg[i] == 0 else (t - acc) / seg[i]
        f = min(1.0, max(0.0, f))
        a, b = pts[i], pts[i + 1]
        out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
    return out


def adaptive(pts, max_angle_deg=12.0, max_len=0.25):
    """Keeps points where the profile bends; drops points on straight runs."""
    out = [pts[0]]
    last_dir = None
    run = 0.0
    for a, b in zip(pts, pts[1:]):
        d = math.atan2(b[1] - a[1], b[0] - a[0])
        run += math.dist(a, b)
        if last_dir is None:
            last_dir = d
        bend = abs((d - last_dir + math.pi) % TAU - math.pi)
        if bend > math.radians(max_angle_deg) or run > max_len:
            out.append(a)
            last_dir = d
            run = math.dist(a, b)
    out.append(pts[-1])
    return out


# ----------------------------------------------------------------- primitives
def lathe(name, profile, seg, mat=None, phase=0.0, closed=False):
    """Revolves [(r, z)] around Z. r == 0 points become poles. closed=True joins the last profile
    point back to the first (rings / tori; don't repeat the first point)."""
    verts, rows = [], []
    for r, z in profile:
        if r < 1e-6:
            rows.append([len(verts)])
            verts.append((0.0, 0.0, z))
        else:
            idx = []
            for i in range(seg):
                a = TAU * i / seg + phase
                idx.append(len(verts))
                verts.append((r * math.cos(a), r * math.sin(a), z))
            rows.append(idx)
    faces = []
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for A, B in pairs:
        if len(A) == 1 and len(B) == 1:
            continue
        for i in range(seg):
            j = (i + 1) % seg
            if len(A) == 1:
                faces.append((A[0], B[j], B[i]))
            elif len(B) == 1:
                faces.append((A[i], A[j], B[0]))
            else:
                faces.append((A[i], A[j], B[j], B[i]))
    o = obj_from(name, verts, faces, mat=mat)
    recalc_normals(o)
    return o


def polar_sheet(name, radii, seg, fn, mat=None):
    """Open sheet over a disc. radii[0] == 0 -> pole. fn(r, a) -> (x, y, z)."""
    verts, rows = [], []
    for r in radii:
        if r < 1e-6:
            rows.append([len(verts)])
            verts.append(fn(0.0, 0.0))
        else:
            idx = []
            for i in range(seg):
                a = TAU * i / seg
                idx.append(len(verts))
                verts.append(fn(r, a))
            rows.append(idx)
    faces = []
    for A, B in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(A) == 1:
                faces.append((A[0], B[i], B[j]))
            else:
                faces.append((A[i], B[i], B[j], A[j]))
    o = obj_from(name, verts, faces, mat=mat)
    return o


def grid_sheet(name, nu, nv, fn, mat=None):
    """Open sheet over (u, v) in [0,1]^2. fn(u, v) -> (x, y, z). Normals face +Z for flat input."""
    verts = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces = []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    return obj_from(name, verts, faces, mat=mat)


def ellipsoid(name, rx, ry, rz, seg=12, rings=8, mat=None):
    prof = []
    for k in range(rings + 1):
        t = -math.pi / 2 + math.pi * k / rings
        prof.append((math.cos(t), math.sin(t)))
    o = lathe(name, prof, seg, mat=mat)
    transform(o, Matrix.Diagonal((rx, ry, rz, 1)))
    return o


def orient(o, pos, normal, spin=0.0):
    """Places an object built around +Z at pos, with +Z along normal."""
    z = Vector(normal).normalized()
    rot = z.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    m = Matrix.Translation(Vector(pos)) @ rot @ Matrix.Rotation(spin, 4, 'Z')
    return transform(o, m)


# ----------------------------------------------------------------- deformers
def deform(o, fn):
    """fn(co: Vector, no: Vector) -> new co (Vector)."""
    me = o.data
    me.update()
    vnorm = [v.normal.copy() for v in me.vertices]
    for v, n in zip(me.vertices, vnorm):
        v.co = fn(v.co.copy(), n)
    me.update()
    return o


def fbm(p, scale=1.0, oct=3, seed=0.0):
    q = Vector((p[0] * scale + seed * 17.1, p[1] * scale - seed * 9.3, p[2] * scale + seed * 3.7))
    return noise.fractal(q, 0.7, 2.0, oct, noise_basis='PERLIN_NEW')


def n1(p, scale=1.0, seed=0.0):
    q = Vector((p[0] * scale + seed * 17.1, p[1] * scale - seed * 9.3, p[2] * scale + seed * 3.7))
    return noise.noise(q, noise_basis='PERLIN_NEW')


def smoothstep(e0, e1, x):
    t = min(1.0, max(0.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def wobble_radial(o, fn):
    """Scales xy radially by (1 + fn(angle, z))."""
    def f(co, _n):
        r = math.hypot(co.x, co.y)
        if r < 1e-6:
            return co
        k = 1 + fn(math.atan2(co.y, co.x), co.z)
        return Vector((co.x * k, co.y * k, co.z))
    return deform(o, f)
