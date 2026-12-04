"""Burger Town player character (Blender 5.x as a Python module): one rigged, animated hero.

  /opt/bpyenv/bin/python art/blender/build_player.py                 # build + previews + export
  /opt/bpyenv/bin/python art/blender/build_player.py --no-preview    # export only (~10 s)
  /opt/bpyenv/bin/python art/blender/build_player.py --no-export --sheets turn   # iterate on one sheet

Everything is generated from code: bt/player.py (mesh, atlas; reuses the bt/people.py kit) and
bt/player_rig.py (clips on the shared people skeleton). Output: public/models/player.glb
(+ art/source/player.blend, player_report.json; previews in --out, default art/build/player_*.png).
Contract: docs/ART_DIRECTION.md "Player character".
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

from bt import people_rig as R  # noqa: E402
from bt import player as PL  # noqa: E402
from bt import player_rig as PR  # noqa: E402
from build_people import _mat, gl_q, gl_v, make_rig, pose_rig  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
PUBLIC = os.path.join(ROOT, 'public', 'models')
HEIGHT_M = 1.70  # exported height (top of the cap button) in metres; the town is 1 u = 1 m


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--sheets', default='turn,gaits,actions,game,face')
    ap.add_argument('--samples', type=int, default=20)
    ap.add_argument('--res', type=float, default=1.0)
    ap.add_argument('--threads', type=int, default=2)
    ap.add_argument('--out', default=BUILD)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


def material(cp, op):
    ci = bpy.data.images.load(cp, check_existing=True)
    oi = bpy.data.images.load(op, check_existing=True)
    oi.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('player')
    nt = m.node_tree
    bs = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage')
    tc.image = ci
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
    to.image = oi
    to.interpolation = 'Closest'
    sp = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(to.outputs['Color'], sp.inputs['Color'])
    nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
    nt.links.new(sp.outputs['Blue'], bs.inputs['Metallic'])
    return m


def build(mat):
    wrap = bpy.data.objects.new('player', None)
    bpy.context.scene.collection.objects.link(wrap)
    body, sk = PL.build_player([mat])
    body.name = 'player_body'
    body.data.name = 'player_body'
    rig = make_rig('player', sk, wrap)
    body.parent = rig
    mod = body.modifiers.new('rig', 'ARMATURE')
    mod.object = rig
    body.data.calc_loop_triangles()
    zs = [v.co.z for v in body.data.vertices]
    top = max(zs)
    scale = HEIGHT_M / top
    wrap.scale = (scale,) * 3
    wrap['people'] = 'player'
    # name-tag anchor: an empty on the head bone at the top of the cap
    emp = bpy.data.objects.new('player_head_top', None)
    bpy.context.scene.collection.objects.link(emp)
    emp.empty_display_size = 0.1
    emp.parent = rig
    emp.parent_type = 'BONE'
    emp.parent_bone = 'head'
    bpy.context.view_layer.update()
    emp.matrix_world = wrap.matrix_world @ Matrix.Translation((0, 0, top))
    return wrap, rig, body, len(body.data.loop_triangles), top, scale


# ---------------------------------------------------------------------- preview
def snapshot(body, col, M):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    o = bpy.data.objects.new('_snap', me)
    col.objects.link(o)
    o.matrix_world = M @ body.matrix_world
    return o


def _link(col, o):
    for cc in o.users_collection:
        cc.objects.unlink(o)
    col.objects.link(o)


def setup_render(sc, res, samples, threads, path):
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = threads
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        sc.view_settings.view_transform = 'AgX'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path


def lights(col, sun=(55, 0, -30), e=3.6):
    def light(kind, rot, energy, color, size=0.2):
        ld = bpy.data.lights.new('_' + kind, kind)
        ld.energy = energy
        ld.color = color
        ld.angle = size
        lo = bpy.data.objects.new(ld.name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        col.objects.link(lo)
    light('SUN', sun, e, (1.0, 0.94, 0.84), 0.25)
    light('SUN', (70, 0, 140), 1.2, (0.8, 0.88, 1.0), 0.6)
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.8, 0.86, 0.95, 1)
    bg.inputs['Strength'].default_value = 0.8


def begin(sc):
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    return col, hidden


def end(col, hidden):
    for o in list(col.objects):
        d = o.data
        bpy.data.objects.remove(o)
        if isinstance(d, bpy.types.Mesh) and d.users == 0:
            bpy.data.meshes.remove(d)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False


def sheet(rig, body, cells, path, res, a, cols, spacing=(2.2, 3.4), pitch=8, lens=60, labels=None, tiles=True):
    """cells: list of (q, loc, yaw_deg). Grid of posed snapshots (rig space; the wrapper scale is applied)."""
    sc = bpy.context.scene
    col, hidden = begin(sc)
    n = len(cells)
    rows = math.ceil(n / cols)
    s = body.matrix_world.to_scale().x
    for i, (q, loc, yaw) in enumerate(cells):
        r, c = divmod(i, cols)
        x = (c - (cols - 1) / 2) * spacing[0] * s
        z = -(r - (rows - 1) / 2) * spacing[1] * s
        pose_rig(rig, q, loc)
        snapshot(body, col, Matrix.Translation((x, 0, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z'))
        if tiles:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.62 * s * spacing[0] / 2.2, depth=0.04, location=(x, 0, z - 0.02))
            g = bpy.context.active_object
            _link(col, g)
            g.data.materials.append(_mat('_tile', (0.97, 0.94, 0.86, 1), 0.6))
        if labels:
            cu = bpy.data.curves.new('_lbl', 'FONT')
            cu.body = labels[i]
            cu.size = 0.13
            cu.align_x = 'CENTER'
            t = bpy.data.objects.new('_lbl', cu)
            t.location = (x, -0.75 * s * spacing[0] / 2.2 - 0.2, z - 0.3)
            t.rotation_euler = (math.radians(90), 0, 0)
            cu.materials.append(_mat('_lblm', (0.05, 0.05, 0.07, 1), 0.5, emit=True))
            col.objects.link(t)
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 12, 0), rotation=(math.radians(90), 0, 0))
    bgp = bpy.context.active_object
    _link(col, bgp)
    bgp.data.materials.append(_mat('_bg', (0.86, 0.9, 0.95, 1), 0.9))
    lights(col)
    cd = bpy.data.cameras.new('_cam')
    cd.lens = lens
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    pr = math.radians(pitch)
    off = Vector((0, -math.cos(pr), math.sin(pr)))
    cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    setup_render(sc, res, a.samples, a.threads, path)
    coords = []
    bpy.context.view_layer.update()
    for o in col.objects:
        if o.type in ('MESH', 'FONT') and o is not bgp:
            for c in o.bound_box:
                coords += list(o.matrix_world @ Vector(c))
    loc, _ = cam.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), coords)
    cam.location = Vector(loc) + off * 0.4
    sc.camera = cam
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[player] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    end(col, hidden)


def frames(name, n):
    dur, loop, fr, locs = PR.sample(name)
    last = len(fr) - (2 if loop else 1)
    idx = [round(last * i / (n - 1)) for i in range(n)]
    return [(fr[i], locs[i], dur * i / (len(fr) - 1)) for i in idx]


def game_shot(rig, body, path, a, res):
    """Gameplay camera: pitch 50 deg, 19 m, portrait FOV 50 deg on town-like ground (beige paving, grass, a red
    build pad). Three copies: running away (the usual view), running across, idle on the pad facing the camera."""
    sc = bpy.context.scene
    col, hidden = begin(sc)

    def plane(size, loc, color, rough=0.85, name='_g'):
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
        g = bpy.context.active_object
        g.scale = (size[0], size[1], 1)
        _link(col, g)
        g.data.materials.append(_mat(name, color + (1,), rough))
        return g
    plane((300, 300), (0, 0, 0), (0.78, 0.6, 0.42), name='_pave')
    plane((8, 300), (-7.5, 0, 0.005), (0.28, 0.58, 0.2), name='_grass')
    plane((8, 300), (8.6, 0, 0.005), (0.32, 0.33, 0.36), name='_asph')
    bpy.ops.mesh.primitive_cylinder_add(radius=1.4, depth=0.06, location=(2.4, 2.6, 0.03), vertices=48)
    pad = bpy.context.active_object
    _link(col, pad)
    pad.data.materials.append(_mat('_pad', (0.8, 0.08, 0.06, 1), 0.5))
    bpy.ops.mesh.primitive_cylinder_add(radius=1.0, depth=0.08, location=(2.4, 2.6, 0.04), vertices=48)
    ring = bpy.context.active_object
    _link(col, ring)
    ring.data.materials.append(_mat('_padin', (0.96, 0.92, 0.86, 1), 0.5))
    # Blender: the character faces -Y; the town camera looks north (-Y in Blender = -z three.js), from +Y side?
    # Here the camera sits south of the player (at -Y) looking +Y, so "running away" faces +Y (yaw 180).
    places = [((0.0, 0.0), 180, 'run', 3), ((-2.6, 3.6), -90, 'run', 8), ((2.4, 2.6), 0, 'idle', 0)]
    for (x, y), yaw, clip, fi in places:
        d, lp, frs, lcs = PR.sample(clip)
        pose_rig(rig, frs[fi], lcs[fi])
        snapshot(body, col, Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z'))
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = 4.0
    ld.color = (1.0, 0.93, 0.8)
    ld.angle = math.radians(3)
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = (math.radians(40), 0, math.radians(-35))
    col.objects.link(lo)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.75, 0.83, 0.95, 1)
    bg.inputs['Strength'].default_value = 0.9
    cd = bpy.data.cameras.new('_cam')
    cd.sensor_fit = 'VERTICAL'
    cd.angle_y = math.radians(50)
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    pitch = math.radians(50)
    dist = 19.0
    target = Vector((0, 1.0, 0.9))
    off = Vector((0, -math.cos(pitch), math.sin(pitch))) * dist
    cam.location = target + off
    cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    setup_render(sc, res, max(a.samples, 24), a.threads, path)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[player] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    end(col, hidden)


def face_shot(rig, body, path, a, res):
    """Close portrait (detail check): head, hands, jacket front; the idle pose at a 3/4 angle."""
    sc = bpy.context.scene
    col, hidden = begin(sc)
    d, lp, frs, lcs = PR.sample('wave')
    k = int(len(frs) * 0.45)
    pose_rig(rig, frs[k], lcs[k])
    snapshot(body, col, Matrix.Rotation(math.radians(-25), 4, 'Z'))
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 12, 0), rotation=(math.radians(90), 0, 0))
    bgp = bpy.context.active_object
    _link(col, bgp)
    bgp.data.materials.append(_mat('_bg', (0.86, 0.9, 0.95, 1), 0.9))
    lights(col)
    cd = bpy.data.cameras.new('_cam')
    cd.lens = 85
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    s = body.matrix_world.to_scale().x
    tgt = Vector((0, 0, 1.55 * s))
    off = Vector((0, -1, 0.12)).normalized() * 4.6
    cam.location = tgt + off
    cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    setup_render(sc, res, a.samples, a.threads, path)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[player] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    end(col, hidden)


# ---------------------------------------------------------------------- anim export
def export_anims(path, scale):
    out = {'walk_speed': PR.WALK_SPEED, 'run_speed': PR.RUN_SPEED, 'scale': scale, 'clips': {}}
    for name in PR.CLIPS:
        dur, loop, frs, locs = PR.sample(name)
        n = len(frs)
        out['clips'][name] = {
            'duration': dur, 'loop': loop,
            'times': [dur * i / (n - 1) for i in range(n)],
            'rotation': {b: [gl_q(f[b]) for f in frs] for b in R.NAMES if b != 'root'},
            'hips_offset': [gl_v(v) for v in locs],
        }
    with open(path, 'w') as fh:
        json.dump(out, fh)
    return out


# ---------------------------------------------------------------------- main
def main():
    a = parse()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(a.out, exist_ok=True)
    cp, op = PL.build_atlas(BUILD if a.no_export else os.path.join(SOURCE, 'textures'))
    mat = material(cp, op)
    wrap, rig, body, tris, top, scale = build(mat)
    print(f'[player] {tris} tris, rig height {top:.3f} u -> scale {scale:.4f}', flush=True)
    report = {'tris': tris, 'rig_height_u': round(top, 4), 'scale': round(scale, 5), 'height_m': HEIGHT_M,
              'walk_speed_mps': round(PR.WALK_SPEED * scale, 3), 'run_speed_mps': round(PR.RUN_SPEED * scale, 3),
              'clips': {k: {'duration': round(v[0], 4), 'loop': v[1]} for k, v in PR.CLIPS.items()}}

    if not a.no_preview:
        S = lambda w, h: (int(w * a.res), int(h * a.res))  # noqa: E731
        want = set(a.sheets.split(','))
        idle0 = PR.sample('idle')
        q0, l0 = idle0[2][0], idle0[3][0]
        if 'turn' in want:
            yaws = [0, -40, -90, -140, 180, 140, 90]
            labels = ['front', '3/4', 'side', 'back 3/4', 'back', 'back 3/4', 'side']
            sheet(rig, body, [(q0, l0, y) for y in yaws], os.path.join(a.out, 'player_turnaround.png'), S(2400, 900),
                  a, cols=7, spacing=(1.55, 3), pitch=6, labels=labels)
            sheet(rig, body, [(q0, l0, y) for y in (-35, 145)], os.path.join(a.out, 'player_top34.png'), S(1400, 900),
                  a, cols=2, spacing=(1.8, 3), pitch=50, lens=50, labels=['front, 50 deg', 'back, 50 deg'])
        if 'gaits' in want:
            cells, labels = [], []
            for clip, yaw in (('walk', -90), ('run', -90), ('run', -30)):
                for q, loc, t in frames(clip, 8):
                    cells.append((q, loc, yaw))
                    labels.append(f'{clip} {t:.2f}s')
            sheet(rig, body, cells, os.path.join(a.out, 'player_gaits.png'), S(2400, 1500), a, cols=8,
                  spacing=(1.45, 2.9), pitch=6, labels=labels)
        if 'actions' in want:
            cells, labels = [], []
            for clip, n in (('idle', 8), ('cheer', 8), ('wave', 8), ('step_on_pad', 8)):
                for q, loc, t in frames(clip, n):
                    cells.append((q, loc, -15))
                    labels.append(f'{clip} {t:.2f}s')
            sheet(rig, body, cells, os.path.join(a.out, 'player_actions.png'), S(2400, 2000), a, cols=8,
                  spacing=(1.6, 3.2), pitch=6, labels=labels)
        if 'face' in want:
            face_shot(rig, body, os.path.join(a.out, 'player_closeup.png'), a, S(1000, 1100))
        if 'game' in want:
            game_shot(rig, body, os.path.join(a.out, 'player_gameplay_750x1624.png'), a, S(750, 1624))
        pose_rig(rig, {b: R.Quaternion() for b in R.NAMES}, Vector())

    if a.no_export:
        print('[player] no export:', json.dumps(report))
        return
    pose_rig(rig, {b: R.Quaternion() for b in R.NAMES}, Vector())
    os.makedirs(PUBLIC, exist_ok=True)
    raw = os.path.join(BUILD, 'player_raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                              export_image_format='WEBP', export_image_quality=92, export_vertex_color='ACTIVE',
                              export_extras=True, export_cameras=False, export_lights=False,
                              export_animations=False, export_skins=True, export_def_bones=False,
                              export_tangents=False, export_influence_nb=4, export_all_influences=False)
    anim = os.path.join(BUILD, 'player_anims.json')
    export_anims(anim, scale)
    out = os.path.join(PUBLIC, 'player.glb')
    subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_player.mjs'), raw, anim, out], check=True, cwd=ROOT)
    report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    with open(os.path.join(SOURCE, 'player_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    blend = os.path.join(SOURCE, 'player.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[player] done', json.dumps(report))


if __name__ == '__main__':
    main()
