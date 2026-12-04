"""Burger Tower finish 'order pickup' counters (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_finish.py                      # atlas + models -> public/models/finish.glb
  /opt/bpyenv/bin/python art/blender/build_finish.py --only diner --no-export   # iterate (previews only)
  /opt/bpyenv/bin/python art/blender/build_finish.py --no-preview         # export only

Everything is generated from code (bt/finish*.py + the empire kit); textures are drawn with Pillow.
Node contract: docs/ART_DIRECTION.md, "Finish counters".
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
from bt import finish as F  # noqa: E402
from bt.finish_tex import FinishTex  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')

# kitchen context for previews: belt edge colours, rail colour, kitchen floor, sky, worker look
CTX = {
    'classic': dict(amb='#eaf4ff', edge='#ff9b21', rail='#d6dde6', cap='#ff8f1f', panel='#e9eef3', floor='#e3caa0', sky='#bfe6fb',
                    shirt='#e8342a', hat='cap'),
    'diner': dict(amb='#fff0f4', edge='#ff1744', rail='#eef2f6', cap='#ff1744', panel='#14b8a6', floor='#9a9a9a', sky='#ffd9e6',
                  shirt='#14b8a6', hat='chef'),
    'premium': dict(amb='#ffe6c4', edge='#d8ab45', rail='#2b2522', cap='#d8ab45', panel='#4a2a19', floor='#3a2a22', sky='#3a2a22',
                    shirt='#ffffff', hat='chef'),
    'factory': dict(amb='#f2f7ff', edge='#ffcc1a', rail='#3d4652', cap='#ffcc1a', panel='#1f6fe0', floor='#8a96a6', sky='#c9d4df',
                    shirt='#2f6fc0', hat='hard'),
    'future': dict(amb='#e3f6ff', edge='#2ff3ff', rail='#eef3fb', cap='#2ff3ff', panel='#16224a', floor='#16224a', sky='#101c42',
                   shirt='#eef3fb', hat=None),
}


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list of kitchen ids (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--samples', type=int, default=40)
    ap.add_argument('--res', type=int, default=1000, help='preview width per view')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


# ---------------------------------------------------------------------- materials
def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('finish')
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

    g = bpy.data.materials.new('finish_glow')
    nt = g.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.02, 0.02, 0.02, 1)
    bs.inputs['Roughness'].default_value = 0.5
    tg = nt.nodes.new('ShaderNodeTexImage')
    tg.image = col_img
    nt.links.new(tg.outputs['Color'], bs.inputs['Emission Color'])
    bs.inputs['Emission Strength'].default_value = 1.0
    return [m, g]


# ---------------------------------------------------------------------- assembly
def empty(name, parent=None, loc=(0, 0, 0), yaw=0.0):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    o.empty_display_size = 0.4
    return o


def tris(o):
    me = o.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def assemble(T):
    rid = f'counter_{T.id}'
    root = empty(rid)
    body, deck = F.build_counter(T)
    bo, do = body.finish(), deck.finish(ao_height=0.4, ao_min=0.75)
    for o in (bo, do):
        o.parent = root
    hx, hz = F.HANDOFF
    empty(f'{rid}_handoff', root, (hx, F.HANDOFF_Y, hz))
    empty(f'{rid}_worker', root, (F.WORKER[0], 0, F.WORKER[1]), 180.0)
    for i, q in enumerate(F.QUEUE):
        tgt = F.QUEUE[i - 1] if i else (F.HANDOFF[0], F.HANDOFF[1])
        yaw = F.yaw_to(q, tgt) if i else 0.0
        empty(f'{rid}_queue_{i}', root, (q[0], 0, q[1]), yaw)
    empty(f'{rid}_exit', root, (F.EXIT[0], 0, F.EXIT[1]), -90.0)
    rep = {'body': tris(bo), 'deck': tris(do)}
    rep['total'] = rep['body'] + rep['deck']
    return root, rep


# ---------------------------------------------------------------------- preview scene
def pv_context(T):
    """Belt stub coming in from +z, kitchen floor, stand-in figures and a tall burger (preview only)."""
    c = CTX[T.id]
    p = G.Part('_pv_ctx')
    L = 18.0
    p.box(0, F.BELT - 0.03, L / 2, 7.2, 0.03, L, '#fbfcfd', cell='satin', ao=False)
    for k in range(int(L / 0.6)):
        p.box(0, F.BELT, 0.3 + k * 0.6, 7.0, 0.004, 0.05, '#dde4ea', ao=False)
    for s in (-1, 1):
        p.box(s * 3.45, F.BELT, L / 2, 0.22, 0.006, L, c['edge'], ao=False, cell='satin')
        p.box(s * 3.8, F.BELT - 0.86, L / 2, 0.4, 0.66 + 0.2, L, c['rail'], cell='metal')
        p.box(s * 3.8, F.BELT + 0.0 + 0.4, L / 2, 0.44, 0.07, L, c['cap'], cell='satin', ao=False)
        p.box(s * 4.1, F.BELT - 1.92, L / 2, 0.86, 1.1, L, c['panel'], cell='satin', ao=False)
        for z in (3.0, 9.0, 15.0):
            p.box(s * 3.2, -F.DROP, z, 0.34, F.DROP - 1.3, 0.34, c['rail'], cell='metal')
    p.box(0, F.BELT - 1.24, L / 2, 7.4, 0.6, L, '#3a414c', ao=False)
    # side work counters (kitchen modules beside the belt)
    for s in (-1, 1):
        p.box(s * 8.0, -F.DROP, 9.0, 5.8, F.DROP + F.BELT - 0.87, 6.0, mix_ctx(c['panel']), cell='satin')
    ctx = p.finish()
    fl = G.Part('_pv_floor')
    fl.quad(0, -F.DROP, 0, 120, 120, c['floor'], ao=False, cell='satin')
    floor = fl.finish()
    burger = G.Part('_pv_burger')
    hx, hz = F.HANDOFF
    y = F.HANDOFF_Y
    layers = [('#f0a640', 0.34, 0.82), ('#6b3a22', 0.25, 0.86), ('#ffc21a', 0.06, 0.9), ('#58c23a', 0.1, 0.92),
              ('#ef3a2c', 0.11, 0.8), ('#6b3a22', 0.25, 0.86), ('#ffc21a', 0.06, 0.9), ('#c0392b', 0.1, 0.84),
              ('#6b3a22', 0.25, 0.86), ('#58c23a', 0.1, 0.92), ('#ffc21a', 0.06, 0.9), ('#6b3a22', 0.25, 0.86),
              ('#ef3a2c', 0.11, 0.8), ('#58c23a', 0.1, 0.92), ('#6b3a22', 0.25, 0.86), ('#ffc21a', 0.06, 0.9)]
    for col, h, r in layers:
        burger.cyl(hx, y, hz, r, h, col, seg=20, cell='satin')
        y += h
    burger.lathe([(0, 0), (0.85, 0), (0.86, 0.12), (0.78, 0.36), (0.55, 0.54), (0, 0.62)], hx, y, hz, '#ef9a35',
                 seg=20, cell='satin')
    bur = burger.finish()
    figs = []
    shirts = ['#e8342a', '#2f8ff0', '#3cc46a', '#ffb21e', '#b35ce6', '#ff7a9a', '#5a6270', '#19b3a6']
    for i, q in enumerate(F.QUEUE):
        f = G.figure(f'_pv_c{i}', shirts[i], '#2d3e6b', G.SKIN[i % 4], G.HAIR[i % 4])
        tgt = F.QUEUE[i - 1] if i else F.HANDOFF
        figs.append((f, q, F.yaw_to(q, tgt)))
    w = G.figure('_pv_w', c['shirt'], '#2a2a34', G.SKIN[1], G.HAIR[0], hat=c['hat'])
    figs.append((w, F.WORKER, 180.0))
    S = 2.4 / 0.88
    for f, (x, z), yaw in figs:
        f.location = (x, -z, 0)
        f.rotation_euler = (0, 0, math.radians(yaw))
        f.scale = (S, S, S)
    return [ctx, floor, bur] + [f for f, _, _ in figs]


def mix_ctx(h):
    return G.mix(h, '#ffffff', 0.15)


def render_view(root, extra, path, eye, look, lens, res, samples, sky, amb):
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    bpy.context.view_layer.update()
    for o in [c for c in root.children if c.type == 'MESH'] + extra:
        d = bpy.data.objects.new('_pv', o.data)
        col.objects.link(d)
        d.matrix_world = o.matrix_world.copy()
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = 3.6
    ld.color = (1.0, 0.94, 0.84)
    ld.angle = 0.1
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = (math.radians(38), 0, math.radians(-32))
    col.objects.link(lo)
    # camera rays see the kitchen sky colour; everything else gets the kitchen's hemisphere-ish ambient
    w = bpy.data.worlds.new('_w')
    sc.world = w
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    b1 = nt.nodes.new('ShaderNodeBackground')
    b1.inputs['Color'].default_value = G.lin(sky)
    b2 = nt.nodes.new('ShaderNodeBackground')
    b2.inputs['Color'].default_value = G.lin(amb)
    b2.inputs['Strength'].default_value = 0.85
    lp = nt.nodes.new('ShaderNodeLightPath')
    mx = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(lp.outputs['Is Camera Ray'], mx.inputs['Fac'])
    nt.links.new(b2.outputs[0], mx.inputs[1])
    nt.links.new(b1.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])
    cd = bpy.data.cameras.new('_cam')
    cd.lens = lens
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    e = Vector((eye[0], -eye[2], eye[1]))
    t = Vector((look[0], -look[2], look[1]))
    cam.location = e
    cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        sc.view_settings.view_transform = 'AgX'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False


def preview(root, T, args):
    from PIL import Image
    extra = pv_context(T)
    W = args.res
    H = int(W * 0.62)
    views = [  # gameplay-ish chase view, hero 3/4, service side (customers)
        dict(eye=(0.0, F.BELT + 7.2, 14.5), look=(0.0, F.BELT + 1.6, -3.5), lens=26),
        dict(eye=(7.5, F.BELT + 3.2, 7.0), look=(-0.5, F.BELT + 2.0, -2.5), lens=24),
        dict(eye=(-6.0, F.BELT + 4.5, -17.0), look=(1.0, 1.4, -2.5), lens=30),
    ]
    tiles = []
    t0 = time.time()
    for i, v in enumerate(views):
        pth = os.path.join(BUILD, f'_pv_{T.id}_{i}.png')
        render_view(root, extra, pth, v['eye'], v['look'], v['lens'], (W, H), args.samples, CTX[T.id]['sky'], CTX[T.id]['amb'])
        tiles.append(Image.open(pth).convert('RGB'))
    big = Image.new('RGB', (W * 2, H * 2), '#202020')
    big.paste(tiles[0].resize((W, H)), (0, 0))
    big.paste(tiles[1].resize((W, H)), (W, 0))
    big.paste(tiles[2].resize((W, H)), (W // 2, H))
    out = os.path.join(BUILD, f'preview_finish_{T.id}.png')
    big.save(out)
    for i in range(len(views)):
        os.remove(os.path.join(BUILD, f'_pv_{T.id}_{i}.png'))
    for o in extra:
        me = o.data
        bpy.data.objects.remove(o)
        bpy.data.meshes.remove(me)
    print(f'[finish] preview {os.path.basename(out)} {time.time() - t0:.0f}s', flush=True)


def props_sheet(props, args):
    from bt import preview as PV
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    shown = []
    for o in props:  # the coin's origin is its centre: lift a preview copy onto the ground
        if o.name == 'prop_coin':
            me = o.data.copy()
            me.transform(Matrix.Translation((0, 0, 0.2)))
            c = bpy.data.objects.new('prop_coin', me)
            bpy.context.scene.collection.objects.link(c)
            o.name = '_coin_src'
            c.name = 'prop_coin'
            shown.append(c)
        else:
            shown.append(o)
    PV.contact_sheet(shown, os.path.join(BUILD, 'preview_finish_props.png'), cols=5, cell=1.1, res=(1500, 520),
                     samples=args.samples, elev=0.5)
    for o in shown:
        if o not in props:
            bpy.data.objects.remove(o)
    for o in props:
        if o.name == '_coin_src':
            o.name = 'prop_coin'


# ---------------------------------------------------------------------- main
def main():
    args = parse()
    only = [s for s in args.only.split(',') if s]
    if only:
        args.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    tex = FinishTex(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD, prefix='finish')
    G.TEX = tex
    G.MATS[:] = materials(cp, op)
    report = {}
    roots = []
    for T in F.THEMES:
        if only and T.id not in only:
            continue
        t0 = time.time()
        root, rep = assemble(T)
        roots.append((root, T))
        report[root.name] = rep
        print(f'[finish] {root.name}: {rep} ({time.time() - t0:.1f}s)', flush=True)
    props = F.props() if (not only or 'props' in only) else []
    report['props'] = {o.name: tris(o) for o in props}
    for k, o in enumerate(props):
        o.location = (0, 0, 0)

    if not args.no_export:
        os.makedirs(PUBLIC, exist_ok=True)
        raw = os.path.join(BUILD, 'finish_raw.glb')
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                                  export_image_format='WEBP', export_image_quality=90,
                                  export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                                  export_lights=False, export_animations=False, export_tangents=False)
        out = os.path.join(PUBLIC, 'finish.glb')
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_finish.mjs'), raw, out], check=True, cwd=ROOT)
        report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
        with open(os.path.join(SOURCE, 'finish_report.json'), 'w') as fh:
            json.dump(report, fh, indent=1)
        blend = os.path.join(SOURCE, 'finish.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[finish] report', json.dumps(report), flush=True)

    if not args.no_preview:
        for root, T in roots:
            preview(root, T, args)
        if props:
            props_sheet(props, args)


if __name__ == '__main__':
    main()
