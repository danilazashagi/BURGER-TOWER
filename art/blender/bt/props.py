"""Serving plate (vertex colored) and the takeaway burger box (own 1024 texture).

Box contract (three.js space, see Props.burgerBox / Game finish):
  root 'box' origin at the bottom centre, unit size: x,z in [-0.5, 0.5], y in [0, 1], open bottom.
  child 'lid' = hinge empty at (0, 1, -0.5); its mesh extends toward +z (front) and is animated via rotation.x.
  child 'box_logo' = front badge; the runtime keeps its aspect when the box is scaled non-uniformly.
Blender -> glTF: (x, y, z) -> (x, z, -y), so three +z (front) is Blender -y.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

from . import bake as B
from . import mesh as M
from .nodes import hexc

TAU = math.pi * 2
PLATE_TOP = 0.06


# =================================================================== plate
def plate():
    pts = [(0, 0.008), (0.58, 0.008), (0.63, 0.0), (0.7, 0.0), (0.75, 0.014), (0.95, 0.052), (1.15, 0.104),
           (1.225, 0.13), (1.258, 0.152), (1.252, 0.174), (1.22, 0.181), (1.1, 0.158), (0.97, 0.104), (0.9, 0.072),
           (0.85, PLATE_TOP), (0.7, PLATE_TOP), (0, PLATE_TOP)]
    prof = M.adaptive(M.resample(M.chaikin(pts, 3), 0.004), 7.0, 0.3)
    o = M.lathe('plate', prof, 72)
    me = o.data
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    white, cool, blue, line = (np.array(hexc(c)) for c in ('#ffffff', '#e4ebf4', '#2f7ff0', '#5ea2ff'))
    for v in me.vertices:
        r = math.hypot(v.co.x, v.co.y)
        top = v.normal.z > 0.2
        c = white
        if not top:
            c = cool
        elif r > 1.12:
            c = blue
        elif 0.985 < r < 1.03:
            c = line
        col.data[v.index].color = tuple(c)
    me.color_attributes.active_color = col
    mat = bpy.data.materials.new('plate')
    nt = mat.node_tree
    bs = nt.nodes['Principled BSDF']
    at = nt.nodes.new('ShaderNodeVertexColor')
    at.layer_name = 'Color'
    nt.links.new(at.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.18
    me.materials.append(mat)
    return o


# =================================================================== box texture
def _value_noise(size, cells, seed):
    rng = np.random.default_rng(seed)
    g = rng.random((cells + 1, cells + 1)).astype(np.float32)
    x = np.linspace(0, cells, size, endpoint=False)
    i = x.astype(int)
    f = x - i
    f = f * f * (3 - 2 * f)
    a = g[i][:, i] * (1 - f)[None, :] + g[i][:, i + 1] * f[None, :]
    b = g[i + 1][:, i] * (1 - f)[None, :] + g[i + 1][:, i + 1] * f[None, :]
    return a * (1 - f)[:, None] + b * f[:, None]


def _srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


def _render_badge(path, lows, size=512):
    """Renders the round box badge (our own burger + 'BURGER TOWER') with an ortho camera."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_badge')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True

    def flat(name, hexcol):
        m = bpy.data.materials.new(name)
        nt = m.node_tree
        nt.nodes.clear()
        em = nt.nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = hexc(hexcol)
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(em.outputs[0], out.inputs['Surface'])
        return m

    def disc(name, r, z, hexcol):
        o = M.lathe(name, [(0, z), (r, z)], 96)
        o.data.materials.append(flat(name, hexcol))
        col.objects.link(o)
        sc.collection.objects.unlink(o)
        return o
    sq = M.obj_from('_bg', [(-1, -1, -0.1), (1, -1, -0.1), (1, 1, -0.1), (-1, 1, -0.1)], [(0, 1, 2, 3)])
    sq.data.materials.append(flat('_bgm', '#ffb43c'))
    col.objects.link(sq)
    sc.collection.objects.unlink(sq)
    disc('_ring', 0.97, -0.05, '#ffffff')
    disc('_disc', 0.9, -0.04, '#e8342a')
    disc('_inner', 0.62, -0.03, '#ffcf4a')
    # burger built from the runtime models
    stack = [('bunBottom', 0.0), ('pattyCooked', 0.34), ('melt', 0.59), ('lettuce', 0.625), ('tomato', 0.725),
             ('bunTop', 0.835)]
    by = {o.name: o for o in lows}
    burger = bpy.data.objects.new('_burger', None)
    col.objects.link(burger)
    for name, y in stack:
        if name not in by:
            continue
        d = by[name].copy()
        d.hide_render = False
        d.location = (0, 0, y)
        d.parent = burger
        col.objects.link(d)
    burger.rotation_euler = (-math.radians(62), 0, 0)
    burger.scale = (0.43, 0.43, 0.43)
    burger.location = (0, -0.3, 0.4)
    # text: white with a dark outline layer behind
    font = None
    for p in ('/usr/share/fonts/opentype/inter/Inter-Black.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'):
        if os.path.exists(p):
            font = bpy.data.fonts.load(p)
            break

    def text(body, y, size, z, hexcol, offset=0.0):
        cu = bpy.data.curves.new('_t' + body, 'FONT')
        cu.body = body
        cu.size = size
        cu.align_x = 'CENTER'
        cu.align_y = 'CENTER'
        cu.offset = offset
        if font:
            cu.font = font
        cu.materials.append(flat('_tm' + body + hexcol, hexcol))
        t = bpy.data.objects.new('_t' + body + hexcol, cu)
        t.location = (0, y, z)
        col.objects.link(t)
    for body, y, s in (('BURGER', 0.62, 0.27), ('TOWER', -0.66, 0.27)):
        text(body, y, s, 0.6, '#ffffff')
        text(body, y, s, 0.55, '#7a1408', 0.022)
    # lights for the burger
    for loc, e in (((2, -3, 4), 4.0), ((-3, -1, 2), 1.5)):
        ld = bpy.data.lights.new('_bl', 'SUN')
        ld.energy = e
        lo = bpy.data.objects.new('_bl', ld)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        col.objects.link(lo)
    cd = bpy.data.cameras.new('_bc')
    cd.type = 'ORTHO'
    cd.ortho_scale = 2.0
    cam = bpy.data.objects.new('_bc', cd)
    cam.location = (0, 0, 5)
    col.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.cycles.samples = 64
    sc.cycles.use_denoising = True
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'Standard'
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (1, 1, 1, 1)
    bg.inputs['Strength'].default_value = 0.6
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    sc.cycles.use_denoising = False
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False
    img = bpy.data.images.load(path)
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(size, size, 4)[:, :, :3]


def box_texture(build, tex, lows, size=1024):
    """Atlas: top half = outer wall bands, bottom-left = kraft inside, bottom-right = badge/lid top."""
    h = size // 2
    img = np.zeros((size, size, 3), np.float32)
    # outer walls (v = height on the wall, bottom row first)
    v = np.linspace(0, 1, h)[:, None, None]
    n = _value_noise(size, 24, 3)[:h, :, None] * 0.02
    wall = np.where(v > 0.86, np.where(v < 0.965, _srgb('#e8342a'), _srgb('#ffffff')), _srgb('#ffb43c'))
    wall = np.where((v > 0.83) & (v <= 0.86), _srgb('#ffffff'), wall)
    wall = np.where(v < 0.1, _srgb('#f39220'), wall)
    stripes = (np.sin(np.linspace(0, TAU * 64, size))[None, :, None] > 0.6) & (v > 0.12) & (v < 0.8)
    wall = np.where(stripes, wall * 0.96 + 0.04, wall)
    img[h:, :] = np.clip(wall - n + 0.01, 0, 1)
    # kraft inside
    k = _value_noise(h, 40, 7)[:, :, None]
    img[:h, :h] = np.clip(_srgb('#c9955a') * (0.9 + 0.2 * k), 0, 1)
    # badge
    badge = _render_badge(os.path.join(build, 'box_badge.png'), lows, h)
    img[:h, h:] = np.clip(badge, 0, 1)
    p = os.path.join(tex, 'box_color.webp')
    B.save_image(img, p, fmt='WEBP', quality=95)
    return p


# =================================================================== box meshes
def _rounded_rect(hw, hd, rad, steps=4):
    pts = []
    for cx, cy, a0 in ((hw - rad, hd - rad, 0), (-hw + rad, hd - rad, 90), (-hw + rad, -hd + rad, 180),
                       (hw - rad, -hd + rad, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + rad * math.cos(a), cy + rad * math.sin(a)))
    return pts


# 9-slice heights (unit box): the runtime keeps base and rim at fixed size and stretches only the wall
# (its print is vertical stripes, so stretching doesn't show). See Props.modelBox in src/render/Props.ts.
BOX_BASE = 0.1
BOX_RIM = 0.83


def box_body(mat):
    """Returns three parts: box_base (y 0..0.1), box_body (wall 0.1..0.83), box_rim (0.83..1 + top lip)."""
    outer = _rounded_rect(0.5, 0.5, 0.07)
    t = 0.035
    inner = _rounded_rect(0.5 - t, 0.5 - t, 0.07 - t * 0.8)
    n = len(outer)
    rim = 0.025
    rings = [(outer, 0.0), (outer, BOX_BASE), (outer, BOX_RIM), (outer, 1.0 - rim), (outer, 1.0), (inner, 1.0),
             (inner, BOX_RIM), (inner, BOX_BASE), (inner, 0.0)]
    part_of_band = ['box_base', 'box_body', 'box_rim', 'box_rim', 'box_rim', 'box_rim', 'box_body', 'box_base',
                    'box_base']
    outer_bands = (0, 1, 2, 3)
    verts = []
    for pts, z in rings:
        verts += [(x, y, z) for x, y in pts]
    per = [0.0]
    for p, q in zip(outer, outer[1:] + outer[:1]):
        per.append(per[-1] + math.dist(p, q))
    tot = per[-1]

    def kraft(vi):
        x, y, _ = verts[vi]
        return (0.02 + 0.46 * (x + 0.5), 0.02 + 0.46 * (y + 0.5))
    faces, uvs, tags = [], [], []
    for r in range(len(rings)):
        a, b = r * n, ((r + 1) % len(rings)) * n
        for i in range(n):
            j = (i + 1) % n
            f = (a + i, a + j, b + j, b + i)
            faces.append(f)
            tags.append(part_of_band[r])
            if r in outer_bands:  # outer wall: u along the perimeter, v = height
                uvs.append({a + i: (per[i] / tot, 0.5 + 0.5 * verts[a + i][2]),
                            a + j: (per[i + 1] / tot, 0.5 + 0.5 * verts[a + j][2]),
                            b + j: (per[i + 1] / tot, 0.5 + 0.5 * verts[b + j][2]),
                            b + i: (per[i] / tot, 0.5 + 0.5 * verts[b + i][2])})
            else:
                uvs.append({k: kraft(k) for k in f})
    full = M.obj_from('box_full', verts, faces, smooth=True)
    M.recalc_normals(full)  # closed shell: outward normals; parts below keep this winding
    uvl = full.data.uv_layers.new(name='UVMap')
    for poly in full.data.polygons:
        m = uvs[poly.index]
        for li in poly.loop_indices:
            uvl.data[li].uv = m[full.data.loops[li].vertex_index]
    objs = []
    for name in ('box_base', 'box_body', 'box_rim'):
        o = full.copy()
        o.data = full.data.copy()
        o.name = o.data.name = name
        bpy.context.scene.collection.objects.link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if tags[f.index] != name], context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        o.data.materials.append(mat)
        objs.append(o)
    M.delete_obj(full)
    return objs


def box_lid(mat):
    """Lid in hinge space (Blender): x in [-0.52, 0.52], y in [-1.04, 0], slightly domed top."""
    outer = _rounded_rect(0.52, 0.52, 0.08)
    ctr = Vector((0, -0.52))
    th = 0.05
    nr = 6
    verts, faces = [], []
    n = len(outer)
    # top surface rings from edge to centre (dome), then bottom surface
    for k in range(nr):
        s = 1 - k / nr
        dome = 0.025 * (1 - s * s)
        verts += [(x * s, y * s - 0.52, th / 2 + dome) for x, y in outer]
    verts.append((0, -0.52, th / 2 + 0.025))
    top_c = len(verts) - 1
    base = len(verts)
    verts += [(x, y - 0.52, -th / 2) for x, y in outer]
    verts.append((0, -0.52, -th / 2))
    bot_c = len(verts) - 1
    for k in range(nr - 1):
        a, b = k * n, (k + 1) * n
        for i in range(n):
            j = (i + 1) % n
            faces.append((a + i, a + j, b + j, b + i))
    a = (nr - 1) * n
    for i in range(n):
        faces.append((a + i, a + (i + 1) % n, top_c))
    for i in range(n):  # side wall
        j = (i + 1) % n
        faces.append((base + i, base + j, j, i))
    for i in range(n):
        faces.append((base + (i + 1) % n, base + i, bot_c))
    o = M.obj_from('box_lid', verts, faces, smooth=True)
    M.recalc_normals(o)
    uvl = o.data.uv_layers.new(name='UVMap')
    for poly in o.data.polygons:
        for li in poly.loop_indices:
            x, y, z = o.data.vertices[o.data.loops[li].vertex_index].co
            u, v = (x + 0.52) / 1.04, (y + 1.04) / 1.04
            if poly.normal.z > 0.3:
                uvl.data[li].uv = (0.5 + 0.5 * u, 0.5 * v)       # badge square
            else:
                uvl.data[li].uv = (0.02 + 0.46 * u, 0.02 + 0.46 * v)  # kraft
    o.data.materials.append(mat)
    return o


def box_logo(mat):
    """Round badge sticker on the front wall (faces Blender -y)."""
    prof = [(0, 0.0), (0.355, 0.0), (0.37, -0.006), (0.37, -0.014)]
    o = M.lathe('box_logo', prof, 48)
    if o.data.polygons[0].normal.z < 0:
        M.recalc_normals(o, inside=True)
    uvl = o.data.uv_layers.new(name='UVMap')
    for li, loop in enumerate(o.data.loops):
        x, y, _ = o.data.vertices[loop.vertex_index].co
        uvl.data[li].uv = (0.75 + 0.25 * x / 0.375, 0.25 + 0.25 * y / 0.375)
    o.data.materials.append(mat)
    # disc built in XY facing +z -> rotate to face -y, sit on the front wall, centred at 55% height
    M.transform(o, Matrix.Translation((0, -0.5 - 0.004, 0.56)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    return o


def box(build, tex, lows):
    tex_path = box_texture(build, tex, lows)
    mat = bpy.data.materials.new('box')
    nt = mat.node_tree
    bs = nt.nodes['Principled BSDF']
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = bpy.data.images.load(tex_path, check_existing=True)
    nt.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
    bs.inputs['Roughness'].default_value = 0.62
    root = bpy.data.objects.new('box', None)
    bpy.context.scene.collection.objects.link(root)
    body = box_body(mat)
    for o in body:
        o.parent = root
    logo = box_logo(mat)
    logo.parent = root
    hinge = bpy.data.objects.new('lid', None)
    bpy.context.scene.collection.objects.link(hinge)
    hinge.parent = root
    hinge.location = (0, 0.5, 1.0)
    lid = box_lid(mat)
    lid.parent = hinge
    return [root] + body + [logo, hinge, lid]


def build_all(build, tex, lows):
    return [plate()] + box(build, tex, lows)
