"""Cycles previews for Burger Plaza (no export): overview of all zones with every business at a chosen stage,
gameplay-camera close-ups, and the mini business contact sheet.

  /opt/bpyenv/bin/python art/blender/preview_plaza.py --shots overview,zone1,sheet --out DIR [--stage 3] [--fast]
"""
import argparse
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from bt import plaza_build as PB  # noqa: E402


def light(sun_rot=(50, 0, 32), energy=4.2):
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = energy
    ld.color = (1.0, 0.95, 0.86)
    ld.angle = math.radians(5)
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = tuple(math.radians(a) for a in sun_rot)
    bpy.context.scene.collection.objects.link(lo)
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.68, 0.84, 1.0, 1)
    bg.inputs['Strength'].default_value = 1.0


def water_mat(o):
    m = bpy.data.materials.new('_water')
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = 0.08
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 0.02
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.02, 0.38, 0.6, 1)
    ramp.color_ramp.elements[1].color = (0.06, 0.6, 0.74, 1)
    nt.links.new(nz.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
    o.data.materials.clear()
    o.data.materials.append(m)


def camera(target, yaw=0.0, pitch=50.0, dist=40.0, lens=35.0):
    cd = bpy.data.cameras.new('_cam')
    cd.lens = lens
    cd.clip_end = 3000
    camo = bpy.data.objects.new('_cam', cd)
    bpy.context.scene.collection.objects.link(camo)
    pr, yr = math.radians(pitch), math.radians(yaw)
    off = Vector((math.sin(yr) * math.cos(pr), math.cos(yr) * math.cos(pr), math.sin(pr)))
    tb = Vector((target[0], -target[2], target[1]))
    camo.location = tb + Vector((off.x, -off.y, off.z)) * dist
    camo.rotation_euler = (tb - camo.location).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = camo
    return camo


def render(path, res, samples, threads=2):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        sc.view_settings.view_transform = 'AgX'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[preview] {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots', default='overview')
    ap.add_argument('--out', default=PB.BUILD)
    ap.add_argument('--stage', default='3')
    ap.add_argument('--fast', action='store_true')
    ap.add_argument('--only', default='')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    a = ap.parse_args(argv)
    shots = a.shots.split(',')
    os.makedirs(a.out, exist_ok=True)
    PB.setup('plaza', PB.BUILD)
    from bt import plaza_layout as PL
    S = 0.5 if a.fast else 1.0
    spp = 10 if a.fast else 28
    if 'sheet' in shots:
        sheet(a, S, spp)
        return
    from bt import plaza_map as PM
    ctx = PM.Ctx()
    for n in PL.ZONES:
        PM.build_zone(n, ctx, lambda *x, **k: None, lambda o: o, {})
    w = PM.water(lambda o: o)
    water_mat(w)
    try:
        from bt import mini_biz as MB
        have = True
    except ImportError:
        have = False
    if have:
        stages = [int(c) for c in a.stage.split(',')]
        lots = PL.lots()
        for i, (bid, L) in enumerate(sorted((k, v) for k, v in lots.items() if v['kind'] == 'mini')):
            k = stages[i % len(stages)]
            MB.place_stage(bid, k, (L['x'], PL.LOT_Y, L['z']))
        for o in MB._STAFF.values():
            o.hide_render = True
    light()
    if 'overview' in shots:
        camera((0, 0, -72), pitch=58, dist=200, lens=35)
        render(os.path.join(a.out, 'overview_all.png'), (int(1600 * S), int(1100 * S)), spp)
    if 'zone1' in shots:
        camera((0, 0, -6), pitch=48, dist=70, lens=35)
        render(os.path.join(a.out, 'zone1.png'), (int(1600 * S), int(900 * S)), spp)
    if 'zone2' in shots:
        camera((0, 0, -48), pitch=48, dist=70, lens=35)
        render(os.path.join(a.out, 'zone2.png'), (int(1600 * S), int(900 * S)), spp)
    if 'z345' in shots:
        camera((0, 0, -60), pitch=55, dist=150, lens=35)
        render(os.path.join(a.out, 'zones_mid.png'), (int(1600 * S), int(900 * S)), spp)
    if 'game' in shots:
        camera((-14, 0, 4), pitch=48, dist=22, lens=32)
        render(os.path.join(a.out, 'game_cam.png'), (int(1280 * S), int(720 * S)), spp)


def sheet(a, S, spp):
    from bt import mini_biz as MB
    from bt import plaza_layout as PL
    from bt import plaza_kit as PK
    from bt.empire_geo import Part
    from bt import town_kit as K
    ids = [i for i in MB.ORDER if not a.only or i in a.only.split(',')]
    cols = 3
    sp = 6.6
    light(sun_rot=(52, 0, 35))
    for i, bid in enumerate(ids):
        r = i
        for k in (1, 2, 3):
            x = ((k - 1) - (cols - 1) / 2) * sp
            z = r * 30.0
            g = Part('_g')
            C = PL.ZONES[PL.lots()[bid]['zone']]['col']
            PK.rr_slab(g, x, z, 6.2, 6.2, 0.6, -0.3, 0.3, C['side'], seg=4, cell='satin')
            K.tiled(g, x - 3.0, z - 3.0, x + 3.0, z + 3.0, 0.004, 'pave', C['floor'], var=0.03)
            PK.rr_slab(g, x, z, 5, 5, 0.8, 0.0, PL.LOT_Y, C['rim'], top=C['lot'], seg=6, cell='satin')
            PK.rr_slab(g, x, z, 4.1, 4.1, 0.35, 0.0, PL.LOT_Y + 0.006, C['field'], seg=6, ao=False)
            g.finish(ao_height=0.5, ao_min=0.8)
            MB.place_stage(bid, k, (x, PL.LOT_Y, z))
    rows = len(ids)
    for o in MB._STAFF.values():
        o.hide_render = True
    from PIL import Image, ImageDraw, ImageFont
    tiles = []
    for r, bid in enumerate(ids):
        camera((0, 2.1, r * 30.0 + 0.2), yaw=0, pitch=33, dist=30.5, lens=50)
        tp = os.path.join(a.out, f'_row_{bid}.png')
        render(tp, (int(1500 * S), int(470 * S)), spp)
        tiles.append((bid, tp))
    W, H = int(1500 * S), int(470 * S)
    sheet_img = Image.new('RGB', (W, H * rows), (205, 225, 240))
    try:
        font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(26 * S))
    except OSError:
        font = ImageFont.load_default()
    d = ImageDraw.Draw(sheet_img)
    for r, (bid, tp) in enumerate(tiles):
        sheet_img.paste(Image.open(tp).convert('RGB'), (0, r * H))
        os.remove(tp)
        d.text((int(12 * S), r * H + int(8 * S)), bid, fill=(30, 36, 48), font=font)
        for k in range(3):
            d.text((int((k + 0.5) * W / 3 - 14 * S), r * H + int(8 * S)), f'S{k + 1}', fill=(30, 36, 48), font=font)
    sheet_img.save(os.path.join(a.out, f'minis_sheet{"_" + a.only.replace(",", "_") if a.only else ""}.png'))

if __name__ == '__main__':
    main()
