"""Burger Town map: districts, businesses (all stages), gameplay markers and instanced props -> public/models/town.glb.

  /opt/bpyenv/bin/python art/blender/build_town.py                        # atlas + everything -> town.glb + previews
  /opt/bpyenv/bin/python art/blender/build_town.py --no-preview           # export only
  /opt/bpyenv/bin/python art/blender/build_town.py --only props --no-export --sheet props   # iterate on a sheet

Everything is generated from code (bt/town*.py, reusing bt/empire_geo + bt/empire_tex); textures are drawn with
Pillow. Node contract: docs/ART_DIRECTION.md "Town models".
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

from bt import empire_geo as G  # noqa: E402
from bt import town_kit as K  # noqa: E402
from bt import town_tex as T  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list: props, d0..d5, business ids (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--sheet', default='', help='comma list of preview sheets (default: all)')
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--threads', type=int, default=2)
    ap.add_argument('--scale', type=float, default=1.0, help='preview resolution scale')
    ap.add_argument('--out', default=BUILD, help='folder for preview PNGs')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


# ---------------------------------------------------------------------- materials
def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('town')
    m.use_backface_culling = True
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
    g = bpy.data.materials.new('town_glow')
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


# ---------------------------------------------------------------------- nodes
def empty(name, parent=None, loc=(0, 0, 0), yaw=0.0, extras=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.3
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    for k, v in (extras or {}).items():
        o[k] = v
    return o


def linked(name, data, parent, loc=(0, 0, 0), yaw=0.0, s=1.0):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    o.scale = (s, s, s)
    return o


def tris(o):
    if o.type != 'MESH':
        return 0
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def set_extras(o, meta):
    for k, v in meta.items():
        o[k] = v


# ---------------------------------------------------------------------- preview
def _light_rig(col, sun_rot=(48, 0, 28), energy=4.0):
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = energy
    ld.color = (1.0, 0.94, 0.84)
    ld.angle = math.radians(6)
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = tuple(math.radians(a) for a in sun_rot)
    col.objects.link(lo)
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.62, 0.78, 1.0, 1)
    bg.inputs['Strength'].default_value = 0.9


def render(objs, path, res=(1600, 900), samples=24, threads=2, cam=None, ground=None, labels=None, fit_margin=1.0):
    """objs: list of (object, Matrix world) copies to render. cam: dict(target, yaw, pitch, dist, lens) or None (fit)."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    made = []
    for src, M in objs:
        for c in [src] + list(src.children_recursive):
            if c.type != 'MESH' or c.hide_render and c not in hidden:
                continue
            d = bpy.data.objects.new('_pv', c.data)
            col.objects.link(d)
            d.matrix_world = M @ c.matrix_world
            made.append(d)
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 0, ground[1]))
        g = bpy.context.active_object
        for c in g.users_collection:
            c.objects.unlink(g)
        col.objects.link(g)
        gm = bpy.data.materials.new('_ground')
        bs = gm.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value = ground[0]
        bs.inputs['Roughness'].default_value = 0.9
        g.data.materials.append(gm)
    for (txt, loc, size) in labels or []:
        cu = bpy.data.curves.new('_lbl', 'FONT')
        cu.body = txt
        cu.size = size
        cu.align_x = 'CENTER'
        t = bpy.data.objects.new('_lbl', cu)
        t.location = (loc[0], -loc[2], loc[1])
        m = bpy.data.materials.new('_lblm')
        m.node_tree.nodes.clear()
        em = m.node_tree.nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = (0.02, 0.02, 0.04, 1)
        out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(em.outputs[0], out.inputs['Surface'])
        cu.materials.append(m)
        col.objects.link(t)
    _light_rig(col)
    cd = bpy.data.cameras.new('_cam')
    camo = bpy.data.objects.new('_cam', cd)
    col.objects.link(camo)
    sc.render.resolution_x, sc.render.resolution_y = res
    if cam:
        cd.lens = cam.get('lens', 50)
        if cam.get('ortho'):
            cd.type = 'ORTHO'
            cd.ortho_scale = cam['ortho']
        pr, yr = math.radians(cam['pitch']), math.radians(cam.get('yaw', 0))
        tgt = cam['target']
        off = Vector((math.sin(yr) * math.cos(pr), math.cos(yr) * math.cos(pr), math.sin(pr)))  # game +z = -y blender
        tb = Vector((tgt[0], -tgt[2], tgt[1]))
        camo.location = tb + Vector((off.x, -off.y, off.z)) * cam['dist']
        camo.rotation_euler = (tb - camo.location).to_track_quat('-Z', 'Y').to_euler()
    else:
        cd.lens = 50
        pr = math.radians(38)
        off = Vector((0.35, -math.cos(pr), math.sin(pr))).normalized()
        camo.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
        coords = []
        for o in made:
            for c in o.bound_box:
                coords += list(o.matrix_world @ Vector(c))
        bpy.context.view_layer.update()
        loc, _ = camo.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), coords)
        camo.location = Vector(loc) + off * fit_margin
    sc.camera = camo
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        sc.view_settings.view_transform = 'AgX'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[town] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False


def grid_sheet(objs, spacing, cols, label_size=0.35, label=True):
    """Lay out root objects in a grid (x right, rows toward the camera) -> render list + labels."""
    out, labels = [], []
    for i, o in enumerate(objs):
        r, c = divmod(i, cols)
        x, z = (c - (cols - 1) / 2) * spacing, r * spacing
        M = Matrix.Translation((x, -z, 0)) @ Matrix.Rotation(math.radians(-25), 4, 'Z')
        out.append((o, M))
        if label:
            labels.append((o.name.replace('prop_', ''), (x, 0.01, z + spacing * 0.42), label_size))
    return out, labels


# ---------------------------------------------------------------------- main
def main():
    args = parse()
    only = [s for s in args.only.split(',') if s]
    sheets = [s for s in args.sheet.split(',') if s]
    if only:
        args.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(args.out, exist_ok=True)
    tex = T.TownTex(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD)
    G.TEX = tex
    K.TEX = tex
    K.TILE_M = T.TILE_M
    G.MATS[:] = materials(cp, op)

    from bt import town_props as TP
    from bt import town_biz as TB
    from bt import town_map as TM

    report = {'props': {}, 'districts': {}, 'businesses': {}}
    t0 = time.time()
    props = {}
    for o in TP.all_props():
        props[o.name] = o
        set_extras(o, TP.META.get(o.name, {}))
        report['props'][o.name] = tris(o)
    print(f'[town] props {len(props)} ({time.time() - t0:.1f}s)', flush=True)

    want = lambda key: not only or key in only  # noqa: E731
    roots = {}
    if any(want(f'd{n}') for n in range(6)):
        for n in range(6):
            if not want(f'd{n}'):
                continue
            t1 = time.time()
            rep = TM.build_district(n, props, empty, linked, tris)
            report['districts'][f'd{n}'] = rep
            print(f'[town] d{n}: {rep} ({time.time() - t1:.1f}s)', flush=True)
    for build in TB.BUILDERS:
        bid = build.__name__
        bid = TB.ID_OF.get(bid, bid)
        if not want(bid):
            continue
        t1 = time.time()
        B = build()
        root, rep = TB.assemble(B, props, empty, linked, tris)
        roots[B.id] = root
        report['businesses'][B.id] = rep
        print(f'[town] {B.id}: {rep["stages"]} ({time.time() - t1:.1f}s)', flush=True)
    if not only:
        TM.markers(empty)

    if args.no_export:
        print('[town] no export:', json.dumps(report))
        _previews(args, sheets, props, roots)
        return
    # props sit at the origin; hide nothing
    os.makedirs(PUBLIC, exist_ok=True)
    raw = os.path.join(BUILD, 'town_raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                              export_image_format='WEBP', export_image_quality=88,
                              export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_tangents=False)
    out = os.path.join(PUBLIC, 'town.glb')
    subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_town.mjs'), raw, out], check=True, cwd=ROOT)
    report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    with open(os.path.join(SOURCE, 'town_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    blend = os.path.join(SOURCE, 'town.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[town] done', json.dumps({k: v for k, v in report.items() if k != 'props'}))
    _previews(args, sheets, props, roots)   # export first, then the (slow) Cycles sheets


def _previews(args, sheets, props, roots):
    if args.no_preview:
        return
    from bt import town_preview as TV
    TV.run(args, sheets, props, roots, render, grid_sheet)


if __name__ == '__main__':
    main()
