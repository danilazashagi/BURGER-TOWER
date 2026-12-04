"""Burger Tower obstacles (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_hazards.py                   # atlas + models -> public/models/hazards.glb
  /opt/bpyenv/bin/python art/blender/build_hazards.py --only press,spatula --no-export   # iterate (preview only)
  /opt/bpyenv/bin/python art/blender/build_hazards.py --no-preview      # export only

Everything is generated from code (bt/hazards*.py + the empire kit Part); textures are drawn with Pillow.
Node contract: docs/ART_DIRECTION.md, "Hazard models".
"""
import argparse
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)

import bpy  # noqa: E402  (must come before bmesh)
import bmesh  # noqa: E402

from bt import empire_geo as G  # noqa: E402
from bt import hazards as H  # noqa: E402
from bt.hazards_tex import HazTex  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list of hazards (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--res', type=int, default=1280)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('hazard')
    m.use_backface_culling = True  # single-sided (toon outline hulls rely on it)
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = col_img
    va = nt.nodes.new('ShaderNodeVertexColor')
    va.layer_name = 'Color'
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Factor'].default_value = 1.0
    nt.links.new(tc.outputs['Color'], mx.inputs['A'])
    nt.links.new(va.outputs['Color'], mx.inputs['B'])
    nt.links.new(mx.outputs['Result'], bs.inputs['Base Color'])
    to = nt.nodes.new('ShaderNodeTexImage')
    to.image = orm_img
    to.interpolation = 'Closest'
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
    nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])

    g = bpy.data.materials.new('hazard_glow')
    g.use_backface_culling = True
    nt = g.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    bs.inputs['Roughness'].default_value = 0.5
    tg = nt.nodes.new('ShaderNodeTexImage')
    tg.image = col_img
    nt.links.new(tg.outputs['Color'], bs.inputs['Emission Color'])
    bs.inputs['Emission Strength'].default_value = 1.0
    return [m, g]


def tris(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def meshes_under(o):
    out = []
    for c in o.children_recursive:
        if c.type == 'MESH':
            out.append(c)
    return out


def joined(root):
    """One preview mesh with every part of a hazard in its rest pose (world transforms applied)."""
    bm = bmesh.new()
    for o in meshes_under(root):
        tmp = o.data.copy()
        tmp.transform(o.matrix_world)
        bm.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    me = bpy.data.meshes.new(root.name)
    bm.to_mesh(me)
    bm.free()
    for mt in G.MATS:
        me.materials.append(mt)
    ob = bpy.data.objects.new(root.name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def preview(roots, args, path):
    """One Cycles tile per hazard (3/4 view from the camera side), composed into a grid with Pillow."""
    import math
    from mathutils import Vector
    from PIL import Image, ImageDraw
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    sc.cycles.samples = args.samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    tw, th = args.res // 3, int(args.res // 3 * 0.75)
    sc.render.resolution_x, sc.render.resolution_y = tw, th
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    col = bpy.data.collections.new('_pv')
    sc.collection.children.link(col)
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, -0.01))
    gnd = bpy.context.active_object
    for c in gnd.users_collection:
        c.objects.unlink(gnd)
    col.objects.link(gnd)
    gm = bpy.data.materials.new('_g')
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.62, 0.66, 0.72, 1)
    gnd.data.materials.append(gm)
    # belt stub (white, 7.2 wide) so scale reads
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, -0.005))
    belt = bpy.context.active_object
    belt.scale = (7.2, 30, 0.01)
    for c in belt.users_collection:
        c.objects.unlink(belt)
    col.objects.link(belt)
    bm_ = bpy.data.materials.new('_b')
    bm_.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.9, 0.92, 0.94, 1)
    belt.data.materials.append(bm_)
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = 3.4
    ld.angle = 0.12
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = (math.radians(40), 0, math.radians(-30))
    col.objects.link(lo)
    w = bpy.data.worlds.new('_w')
    sc.world = w
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.75, 0.84, 0.95, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    cd = bpy.data.cameras.new('_cam')
    cd.lens = 35
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    sc.camera = cam
    tiles = []
    for r in roots:
        ob = joined(r)
        ob.hide_render = False
        pts = [Vector(c) for c in ob.bound_box]
        lo_ = Vector((min(p.x for p in pts), min(p.y for p in pts), max(-0.5, min(p.z for p in pts))))
        hi_ = Vector((max(p.x for p in pts), max(p.y for p in pts), min(9.0, max(p.z for p in pts))))
        c = (lo_ + hi_) / 2
        rad = max(2.0, (hi_ - lo_).length / 2)
        d = rad / math.tan(math.radians(22)) * 0.95
        e = c + Vector((0.45, -1.0, 0.62)).normalized() * d
        cam.location = e
        cam.rotation_euler = (c - e).to_track_quat('-Z', 'Y').to_euler()
        pth = os.path.join(BUILD, f'_pv_{r.name}.png')
        sc.render.filepath = pth
        bpy.ops.render.render(write_still=True)
        img = Image.open(pth).convert('RGB')
        ImageDraw.Draw(img).text((8, 6), r.name.replace('hazard_', ''), fill=(20, 20, 20))
        tiles.append(img)
        os.remove(pth)
        me = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    cols = 3
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new('RGB', (tw * cols, th * rows), '#202020')
    for k, t in enumerate(tiles):
        sheet.paste(t, ((k % cols) * tw, (k // cols) * th))
    sheet.save(path)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False
    print(f'[hazards] preview {path}', flush=True)


def main():
    args = parse()
    only = [s for s in args.only.split(',') if s]
    if only:
        args.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    tex = HazTex(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD, prefix='hazards')
    G.TEX = tex
    G.MATS[:] = materials(cp, op)
    report = {}
    roots = []
    for name in H.ALL:
        if only and name not in only:
            continue
        t0 = time.time()
        root = H.empty(f'hazard_{name}')
        getattr(H, name)(root)
        roots.append(root)
        parts = {o.name: tris(o) for o in meshes_under(root)}
        report[name] = dict(parts=parts, total=sum(parts.values()))
        print(f'[hazards] {name}: {report[name]} ({time.time() - t0:.1f}s)', flush=True)

    if not args.no_export:
        os.makedirs(PUBLIC, exist_ok=True)
        raw = os.path.join(BUILD, 'hazards_raw.glb')
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                                  export_image_format='WEBP', export_image_quality=90,
                                  export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                                  export_lights=False, export_animations=False, export_tangents=False)
        out = os.path.join(PUBLIC, 'hazards.glb')
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_hazards.mjs'), raw, out], check=True, cwd=ROOT)
        report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
        with open(os.path.join(SOURCE, 'hazards_report.json'), 'w') as fh:
            json.dump(report, fh, indent=1)
        blend = os.path.join(SOURCE, 'hazards.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[hazards] report', json.dumps({k: (v['total'] if isinstance(v, dict) else v) for k, v in report.items()}),
          flush=True)

    if not args.no_preview:
        preview(roots, args, os.path.join(BUILD, 'preview_hazards.png'))


if __name__ == '__main__':
    main()
