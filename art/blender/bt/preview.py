"""Cycles beauty renders of runtime (low-poly, baked) models for quick visual review."""
import math

import bpy
from mathutils import Vector


def _look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def contact_sheet(objs, path, cols=5, cell=2.4, res=(1800, 1000), samples=48, elev=0.9, labels=True):
    """Duplicates objs into a grid, lights them softly and renders a PNG."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = []
    for o in sc.objects:
        if not o.hide_render:
            o.hide_render = True
            hidden.append(o)
    cols = min(cols, len(objs))
    rows = math.ceil(len(objs) / cols)
    for i, o in enumerate(objs):
        d = o.copy()
        d.hide_render = False
        col.objects.link(d)
        cx = (i % cols - (cols - 1) / 2) * cell
        cy = -(i // cols - (rows - 1) / 2) * cell * 0.9
        d.location = (cx, cy, 0)
        d.rotation_euler = (0, 0, 0.6)
        if labels:
            cu = bpy.data.curves.new(f'_lbl{i}', 'FONT')
            cu.body = o.name
            cu.size = 0.2
            cu.align_x = 'CENTER'
            t = bpy.data.objects.new(f'_lbl{i}', cu)
            t.location = (cx, cy - 1.05, 0)
            m = bpy.data.materials.new(f'_lblm{i}')
            em = m.node_tree.nodes.new('ShaderNodeEmission')
            em.inputs['Color'].default_value = (0.05, 0.05, 0.05, 1)
            m.node_tree.links.new(em.outputs[0], m.node_tree.nodes['Material Output'].inputs['Surface'])
            cu.materials.append(m)
            col.objects.link(t)
    # ground
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.002))
    g = bpy.context.active_object
    for c in g.users_collection:
        c.objects.unlink(g)
    col.objects.link(g)
    gm = bpy.data.materials.new('_ground')
    bs = gm.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.75, 0.82, 0.9, 1)
    bs.inputs['Roughness'].default_value = 0.6
    g.data.materials.append(gm)
    # lights: warm key + cool fill + world
    def light(kind, loc, energy, color, size=4.0):
        ld = bpy.data.lights.new(f'_{kind}', kind)
        ld.energy = energy
        ld.color = color
        if kind == 'AREA':
            ld.size = size
        if kind == 'SUN':
            ld.angle = 0.2
        lo = bpy.data.objects.new(ld.name, ld)
        lo.location = loc
        _look_at(lo, (0, 0, 0))
        col.objects.link(lo)
    light('SUN', (4, -6, 9), 3.2, (1.0, 0.93, 0.82))
    light('AREA', (-8, -4, 5), 900, (0.8, 0.9, 1.0), 8)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.75, 0.86, 0.98, 1)
    bg.inputs['Strength'].default_value = 0.9
    # camera
    cd = bpy.data.cameras.new('_cam')
    cd.lens = 50
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    span = max(cols * cell, rows * cell * 0.9 * res[0] / res[1])
    dist = span * 1.25
    cam.location = (0, -dist * math.cos(elev), dist * math.sin(elev))
    _look_at(cam, (0, 0, 0))
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.cycles.use_denoising = False
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False
