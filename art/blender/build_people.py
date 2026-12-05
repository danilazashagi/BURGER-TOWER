"""Burger Tower finish characters (Blender 5.x as a Python module): skinned customers + workers.

  /opt/bpyenv/bin/python art/blender/build_people.py                    # build + previews + export
  /opt/bpyenv/bin/python art/blender/build_people.py --no-preview       # export only (~20 s)
  /opt/bpyenv/bin/python art/blender/build_people.py --only customer_a,worker_diner --no-export --clips cheer

Everything is generated from code: bt/people.py (meshes, atlas), bt/people_rig.py (skeleton, IK, clips).
Output: public/models/people.glb (+ art/source/people.blend, people_report.json, art/build/preview_people_*.png).
Contract: docs/ART_DIRECTION.md "Finish characters".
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

from bt import people as P  # noqa: E402
from bt import people_rig as R  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
PUBLIC = os.path.join(ROOT, 'public', 'models')
CUSTOMER_CLIPS = ['idle', 'walk', 'receive', 'cheer', 'pay']
WORKER_CLIPS = ['w_idle', 'w_serve', 'w_present', 'w_wave', 'w_carry_idle', 'w_carry_walk']


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--clips', default='')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--res', type=float, default=1.0)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


# ---------------------------------------------------------------------- material
def material(cp, op):
    ci = bpy.data.images.load(cp, check_existing=True)
    oi = bpy.data.images.load(op, check_existing=True)
    oi.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('people')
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


# ---------------------------------------------------------------------- rig
def make_rig(name, sk, parent):
    arm = bpy.data.armatures.new(name + '_rig')
    ob = bpy.data.objects.new(name + '_rig', arm)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = parent
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for b, par in R.BONES:
        e = arm.edit_bones.new(b)
        e.head = sk[b]
        e.tail = sk[b] + Vector((0, 0.08, 0))  # every bone points +Y, roll 0 -> identity rest rotation
        e.roll = 0.0
        e.use_deform = b != 'root'
        if par:
            e.parent = eb[par]
        eb[b] = e
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob


def pose_rig(rig, q, loc):
    for b in R.NAMES:
        pb = rig.pose.bones[b]
        pb.rotation_quaternion = q[b]
        pb.location = loc if b == 'hips' else (0, 0, 0)


def add_carry(name, rig, sk):
    """`<id>_carry` empty on the chest bone at the bottom-box centre of the carried stack (R.CARRY_BASE, chest space).
    Its rest rotation cancels the w_carry_idle chest lean, so while carrying +Y is up and +Z (glTF) is forward."""
    q, _ = R.solve(R.CLIPS['w_carry_idle'][2](0.0))
    Rc = q['hips'] @ q['spine'] @ q['chest']
    e = bpy.data.objects.new(name + '_carry', None)
    bpy.context.scene.collection.objects.link(e)
    e.empty_display_type = 'ARROWS'
    e.empty_display_size = 0.2
    e.parent = rig
    e.parent_type = 'BONE'
    e.parent_bone = 'chest'
    bpy.context.view_layer.update()
    e.matrix_world = rig.matrix_world @ Matrix.Translation(sk['chest'] + R.CARRY_BASE) @ Rc.inverted().to_matrix().to_4x4()
    return e


def stack_proxy(col, M, n):
    """Preview only: n boxes (R.CARRY_BOX) stacked up from a carry anchor matrix M (origin = bottom box centre)."""
    w, h, d = R.CARRY_BOX
    vs, fs = [], []
    for k in range(n):
        o = len(vs)
        for x in (-w / 2, w / 2):
            for y in (-d / 2, d / 2):
                for z in (-h / 2 + 0.008, h / 2 - 0.008):
                    vs.append((x, y, z + k * h))
        fs += [(o + a, o + b, o + c, o + e) for a, b, c, e in
               ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))]
    me = bpy.data.meshes.new('_boxes')
    me.from_pydata(vs, [], fs)
    me.materials.append(_mat('_box', (0.85, 0.5, 0.2, 1), 0.6))
    o = bpy.data.objects.new('_boxes', me)
    col.objects.link(o)
    o.matrix_world = M
    return o


def build(spec, mat):
    wrap = bpy.data.objects.new(spec.name, None)
    bpy.context.scene.collection.objects.link(wrap)
    wrap.scale = (spec.scale,) * 3
    body, sk = P.build_character(spec, [mat])
    body.name = spec.name + '_body'
    body.data.name = spec.name + '_body'
    rig = make_rig(spec.name, sk, wrap)
    body.parent = rig
    add_carry(spec.name, rig, sk)
    mod = body.modifiers.new('rig', 'ARMATURE')
    mod.object = rig
    body.data.calc_loop_triangles()
    return wrap, rig, body, len(body.data.loop_triangles)


# ---------------------------------------------------------------------- preview
def snapshot(rig, body, col, M):
    """Static copy of the deformed body at the current pose, placed by M."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=dg)
    o = bpy.data.objects.new('_snap', me)
    col.objects.link(o)
    o.matrix_world = M @ body.matrix_world
    return o


def render(cells, path, res, samples, labels=None, cols=None, spacing=(3.0, 4.2), yaw=-18, pitch=8, lens=60,
           ground=(0.86, 0.9, 0.95), boxes=0):
    """cells: list of (rig, body, q, loc). Renders a grid of posed snapshots."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    n = len(cells)
    cols = cols or n
    rows = math.ceil(n / cols)
    for i, (rig, body, q, loc) in enumerate(cells):
        r, c = divmod(i, cols)
        x = (c - (cols - 1) / 2) * spacing[0]
        z = -(r - (rows - 1) / 2) * spacing[1]
        pose_rig(rig, q, loc)
        Mc = Matrix.Translation((x, 0, z)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
        snapshot(rig, body, col, Mc)
        if boxes:
            anchor = next(c for c in rig.children if c.name.endswith('_carry'))
            stack_proxy(col, Mc @ anchor.matrix_world, boxes)
        # floor tile per cell
        bpy.ops.mesh.primitive_cylinder_add(radius=0.9, depth=0.06, location=(x, 0, z - 0.03))
        g = bpy.context.active_object
        for cc in g.users_collection:
            cc.objects.unlink(g)
        col.objects.link(g)
        g.data.materials.append(_mat('_tile', (0.97, 0.94, 0.86, 1), 0.6))
        if labels:
            cu = bpy.data.curves.new('_lbl', 'FONT')
            cu.body = labels[i]
            cu.size = 0.2
            cu.align_x = 'CENTER'
            t = bpy.data.objects.new('_lbl', cu)
            t.location = (x, -0.9, z - 0.38)
            t.rotation_euler = (math.radians(90), 0, 0)
            cu.materials.append(_mat('_lblm', (0.05, 0.05, 0.07, 1), 0.5, emit=True))
            col.objects.link(t)
    # backdrop
    bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 12, 0), rotation=(math.radians(90), 0, 0))
    g = bpy.context.active_object
    for cc in g.users_collection:
        cc.objects.unlink(g)
    col.objects.link(g)
    g.data.materials.append(_mat('_bg', ground + (1,), 0.9))

    def light(kind, rot, energy, color, size=0.2):
        ld = bpy.data.lights.new('_' + kind, kind)
        ld.energy = energy
        ld.color = color
        if kind == 'SUN':
            ld.angle = size
        lo = bpy.data.objects.new(ld.name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot)
        col.objects.link(lo)
    light('SUN', (55, 0, -30), 3.6, (1.0, 0.94, 0.84), 0.25)
    light('SUN', (70, 0, 140), 1.2, (0.8, 0.88, 1.0), 0.6)
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.8, 0.86, 0.95, 1)
    bg.inputs['Strength'].default_value = 0.8
    cd = bpy.data.cameras.new('_cam')
    cd.lens = lens
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    pr = math.radians(pitch)
    off = Vector((0, -math.cos(pr), math.sin(pr)))
    cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = res
    coords = []
    bpy.context.view_layer.update()
    for o in col.objects:
        if o.type == 'MESH' and o is not g:
            for c in o.bound_box:
                coords += list(o.matrix_world @ Vector(c))
    loc, _ = cam.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), coords)
    cam.location = Vector(loc) + off * 0.6
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = 2
    sc.cycles.use_denoising = True
    sc.render.resolution_percentage = 100
    try:
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
    except TypeError:
        sc.view_settings.view_transform = 'AgX'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[people] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    for o in list(col.objects):
        d = o.data
        bpy.data.objects.remove(o)
        if isinstance(d, bpy.types.Mesh) and d.users == 0:
            bpy.data.meshes.remove(d)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False


_MATS = {}


def _mat(name, color, rough, emit=False):
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    bs = m.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = color
    bs.inputs['Roughness'].default_value = rough
    if emit:
        bs.inputs['Emission Color'].default_value = color
        bs.inputs['Emission Strength'].default_value = 1.0
    _MATS[name] = m
    return m


def clip_frames(name, n):
    dur, loop, frames, locs = R.sample(name)
    last = len(frames) - (2 if loop else 1)
    idx = [round(last * i / (n - 1)) for i in range(n)]
    return [(frames[i], locs[i], i / R.FPS) for i in idx]


# ---------------------------------------------------------------------- anim export
# The glTF exporter puts the Z-up -> Y-up conversion on the `root` bone (rest rotation -90 deg about X) and
# keeps every bone below it in Blender axes, so clip values are written unconverted (root is never animated).
def gl_q(q):
    return [q.x, q.y, q.z, q.w]


def gl_v(v):
    return [v.x, v.y, v.z]


def export_anims(path):
    out = {'fps': R.FPS, 'walk_speed': R.WALK_SPEED, 'clips': {}}
    for name in R.CLIPS:
        dur, loop, frames, locs = R.sample(name)
        out['clips'][name] = {
            'duration': dur, 'loop': loop,
            'rotation': {b: [gl_q(f[b]) for f in frames] for b in R.NAMES if b != 'root'},
            'hips_offset': [gl_v(v) for v in locs],
        }
    with open(path, 'w') as fh:
        json.dump(out, fh)
    return out


# ---------------------------------------------------------------------- main
def main():
    a = parse()
    only = [s for s in a.only.split(',') if s]
    if only:
        a.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    cp, op = P.build_atlas(BUILD if a.no_export else os.path.join(SOURCE, 'textures'))
    mat = material(cp, op)
    chars = {}
    report = {'bones': R.NAMES, 'characters': {}}
    for spec in P.CUSTOMERS + P.WORKERS:
        if only and spec.name not in only:
            continue
        wrap, rig, body, tris = build(spec, mat)
        chars[spec.name] = (rig, body)
        report['characters'][spec.name] = {'tris': tris, 'height': round(2.38 * spec.scale * (1 + (spec.head - 1) * 0.3), 2),
                                           'scale': spec.scale}
        print(f'[people] {spec.name}: {tris} tris', flush=True)
    report['clips'] = {k: {'duration': v[0], 'loop': v[1]} for k, v in R.CLIPS.items()}
    report['walk_speed_u_per_s'] = round(R.WALK_SPEED, 3)

    if not a.no_preview:
        S = lambda w, h: (int(w * a.res), int(h * a.res))  # noqa: E731
        rest = R.sample('idle')
        names = list(chars)
        lineup = [(chars[n][0], chars[n][1], rest[2][0], rest[3][0]) for n in names]
        render(lineup, os.path.join(BUILD, 'preview_people_lineup.png'), S(2400, 760), a.samples, labels=names,
               spacing=(1.75, 4), pitch=6, yaw=0)
        render(lineup, os.path.join(BUILD, 'preview_people_lineup_34.png'), S(2400, 760), a.samples, labels=names,
               spacing=(1.75, 4), pitch=14, yaw=-35)
        cust = [n for n in names if n.startswith('customer')]
        work = [n for n in names if n.startswith('worker')]
        clips = [c for c in a.clips.split(',') if c in R.CLIPS] if a.clips else (CUSTOMER_CLIPS + WORKER_CLIPS)
        for clip in clips:
            pool = cust if clip in CUSTOMER_CLIPS else work
            if not pool:
                continue
            who = [pool[0], pool[min(len(pool) - 1, 7 if clip in CUSTOMER_CLIPS else 3)]]
            nfr = 8
            fr = clip_frames(clip, nfr)
            cells, labels = [], []
            for w in who:
                for q, loc, t in fr:
                    cells.append((chars[w][0], chars[w][1], q, loc))
                    labels.append(f'{clip} {t:.2f}s')
            carry = 3 if 'carry' in clip else 0
            for yaw, tag in ((-10, ''), (-80, '_side')) if not carry else ((-35, ''), (-80, '_side')):
                render(cells, os.path.join(BUILD, f'preview_people_{clip}{tag}.png'), S(2400, 1150 if not carry else 1500),
                       a.samples, labels=labels, cols=nfr, spacing=(1.6 if not carry else 2.0, 3.2 if not carry else 4.4),
                       yaw=yaw, pitch=6 if not carry else 12, boxes=carry)
        # reset pose
        for n in names:
            pose_rig(chars[n][0], {b: R.Quaternion() for b in R.NAMES}, Vector())

    if a.no_export:
        print('[people] no export:', json.dumps(report['characters']))
        return
    for n in chars:
        pose_rig(chars[n][0], {b: R.Quaternion() for b in R.NAMES}, Vector())
    os.makedirs(PUBLIC, exist_ok=True)
    raw = os.path.join(BUILD, 'people_raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                              export_image_format='WEBP', export_image_quality=92, export_vertex_color='ACTIVE',
                              export_extras=True, export_cameras=False, export_lights=False,
                              export_animations=False, export_skins=True, export_def_bones=False,
                              export_tangents=False, export_influence_nb=4, export_all_influences=False)
    anim = os.path.join(BUILD, 'people_anims.json')
    export_anims(anim)
    out = os.path.join(PUBLIC, 'people.glb')
    subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_people.mjs'), raw, anim, out], check=True, cwd=ROOT)
    report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    tr = [v['tris'] for v in report['characters'].values()]
    report['_tris_min_max'] = [min(tr), max(tr)]
    with open(os.path.join(SOURCE, 'people_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    blend = os.path.join(SOURCE, 'people.blend')
    bpy.ops.file.make_paths_relative() if bpy.data.filepath else None
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[people] done', json.dumps({k: v for k, v in report.items() if k != 'bones'}))


if __name__ == '__main__':
    main()
