"""Burger Tower stations, gates, telescopic arches, finish arch and dividers (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_stations.py               # atlas + parts -> public/models/stations.glb
  /opt/bpyenv/bin/python art/blender/build_stations.py --no-export   # report + preview only
  /opt/bpyenv/bin/python art/blender/build_stations.py --preview     # also a Cycles contact sheet (2 threads)

Everything is generated from code (bt/stations*.py + the empire kit); textures are drawn with Pillow.
The runtime (src/render/StationModels.ts) places, tints and 9-slices the parts per station size.
Node contract: docs/ART_DIRECTION.md, "Stations, gates & arches".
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

import bpy  # noqa: E402

from bt import empire_geo as G  # noqa: E402
from bt import stations as S  # noqa: E402
from bt.stations_tex import StationsTex  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--preview', action='store_true')
    ap.add_argument('--samples', type=int, default=24)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('stations')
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
    g = bpy.data.materials.new('stations_glow')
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


def main():
    args = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    t0 = time.time()
    tex = StationsTex(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD, prefix='stations')
    G.TEX = tex
    G.MATS[:] = materials(cp, op)
    report = {}
    objs = []
    for part, extras, ao in S.all_parts():
        o = part.finish(*(ao or (0.5, 1.0)))
        for k, v in extras.items():
            o[k] = v
        objs.append(o)
        report[o.name] = tris(o)
    print(f'[stations] {len(objs)} parts, {sum(report.values())} tris ({time.time() - t0:.1f}s)', flush=True)
    if not args.no_export:
        raw = os.path.join(BUILD, 'stations_raw.glb')
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                                  export_image_format='WEBP', export_image_quality=90,
                                  export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                                  export_lights=False, export_animations=False, export_tangents=False)
        out = os.path.join(PUBLIC, 'stations.glb')
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_stations.mjs'), raw, out], check=True, cwd=ROOT)
        report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
        with open(os.path.join(SOURCE, 'stations_report.json'), 'w') as fh:
            json.dump(report, fh, indent=1)
        blend = os.path.join(SOURCE, 'stations.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[stations] report', json.dumps(report), flush=True)
    if args.preview:
        from bt import preview as PV
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'
        sc.cycles.device = 'CPU'
        sc.render.threads_mode = 'FIXED'
        sc.render.threads = 2
        show = [o for o in objs if o.name in ('arch_foot', 'arch_sleeve', 'arch_board', 'grill_bed', 'melter',
                                              'ketchup_bottle', 'hopper_body', 'dg_lid', 'toaster_tunnel', 'slicer_box',
                                              'bbq_smoker', 'printer_head', 'gate_post_good', 'gate_post_bad',
                                              'fin_pillar', 'div_module', 'div_nose', 'cheese_wedge')]
        PV.contact_sheet(show, os.path.join(BUILD, 'preview_stations.png'), cols=6, cell=4.5, res=(1280, 720),
                         samples=args.samples, elev=0.45)


if __name__ == '__main__':
    main()
