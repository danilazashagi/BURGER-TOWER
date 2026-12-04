"""Burger Tower kitchen environment sets (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_decor.py                       # all kitchens -> public/models/decor_<k>.glb
  /opt/bpyenv/bin/python art/blender/build_decor.py --only classic        # one kitchen (exports it)
  /opt/bpyenv/bin/python art/blender/build_decor.py --only diner --no-export --preview   # Cycles contact sheet

One GLB per kitchen: every decor set of src/render/EnvKitchens.ts (conveyor module, side counters with their
dressing, floor decor, lamps, wall module, LOD-lite versions) as ONE node/mesh named like the set, with up to
two primitives: material `decor_<k>` (lit: atlas x vertex color, roughness/metal map) and `decor_<k>_glow`
(the same atlas as unlit emissive). Node contract + budgets: docs/ART_DIRECTION.md "Kitchen decor".
Everything is generated from code (bt/decor*.py + the empire kit); textures are drawn with numpy/Pillow.
"""
import argparse
import importlib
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

from bt import empire_geo as G  # noqa: E402
from bt.decor_kit import DecorTex  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')
KITCHENS = ['classic', 'diner', 'premium', 'factory', 'future']


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list of kitchen ids')
    ap.add_argument('--sets', default='', help='comma list of set names (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--preview', action='store_true', help='Cycles contact sheet per kitchen (2 threads)')
    ap.add_argument('--samples', type=int, default=24)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


def materials(k, color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=False)
    col_img.name = f'decor_{k}_color'
    orm_img = bpy.data.images.load(orm_path, check_existing=False)
    orm_img.name = f'decor_{k}_orm'
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new(f'decor_{k}')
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

    g = bpy.data.materials.new(f'decor_{k}_glow')
    nt = g.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    tg = nt.nodes.new('ShaderNodeTexImage')
    tg.image = col_img
    va = nt.nodes.new('ShaderNodeVertexColor')
    va.layer_name = 'Color'
    mx = nt.nodes.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    mx.blend_type = 'MULTIPLY'
    mx.inputs['Factor'].default_value = 1.0
    nt.links.new(tg.outputs['Color'], mx.inputs['A'])
    nt.links.new(va.outputs['Color'], mx.inputs['B'])
    nt.links.new(mx.outputs['Result'], bs.inputs['Emission Color'])
    bs.inputs['Emission Strength'].default_value = 1.0
    return [m, g]


def tris(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def contact_sheet(objs, k, args):
    from bt import preview as PV
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    big = [o for o in objs if not o.name.endswith('Lite')]
    PV.contact_sheet(big, os.path.join(BUILD, f'preview_decor_{k}.png'), cols=5, cell=12.0, res=(1280, 720),
                     samples=args.samples, elev=0.55)


def build_kitchen(k, args, sets):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mod = importlib.import_module(f'bt.decor_{k}')
    tex = DecorTex(ROOT, k)
    mod.textures(tex)
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD, prefix=f'decor_{k}')
    G.TEX = tex
    G.MATS[:] = materials(k, cp, op)
    t0 = time.time()
    parts = mod.build()
    objs, rep = [], {}
    glow_ok = getattr(mod, 'GLOW', None)
    for p in parts:
        if sets and p.name not in sets:
            p.bm.free()
            continue
        if glow_ok is not None and p.name not in glow_ok:
            # a set without a glow mesh in the procedural version must not gain one (one more draw call)
            n = 0
            for f in p.bm.faces:
                if f.material_index == 1:
                    f.material_index = 0
                    n += 1
            if n:
                print(f'[decor] {k}/{p.name}: {n} glow faces moved to the lit material (no glow mesh allowed)')
        o = p.finish()
        o.name = p.name
        o.data.name = p.name
        objs.append(o)
        rep[p.name] = tris(o)
    rep['_lod'] = getattr(mod, 'LOD', {})
    print(f'[decor] {k}: {len(objs)} sets in {time.time() - t0:.1f}s', json.dumps({n: v for n, v in rep.items() if n != "_lod"}), flush=True)
    if not args.no_export:
        os.makedirs(PUBLIC, exist_ok=True)
        raw = os.path.join(BUILD, f'decor_{k}_raw.glb')
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                                  export_image_format='WEBP', export_image_quality=86,
                                  export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                                  export_lights=False, export_animations=False, export_tangents=False)
        out = os.path.join(PUBLIC, f'decor_{k}.glb')
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_decor.mjs'), raw, out], check=True, cwd=ROOT)
        rep['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    if args.preview:
        contact_sheet(objs, k, args)
    return rep


def main():
    args = parse()
    only = [s for s in args.only.split(',') if s] or KITCHENS
    sets = [s for s in args.sets.split(',') if s]
    if sets:
        args.no_export = True
    os.makedirs(BUILD, exist_ok=True)
    rpath = os.path.join(SOURCE, 'decor_report.json')
    report = json.load(open(rpath)) if os.path.exists(rpath) else {}
    for k in only:
        report[k] = build_kitchen(k, args, sets)
    if not args.no_export:
        with open(rpath, 'w') as fh:
            json.dump(report, fh, indent=1)
    print('[decor] done', flush=True)


if __name__ == '__main__':
    main()
