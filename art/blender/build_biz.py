"""Plaza big businesses (16 ids, every stage) -> public/models/biz_<z>.glb (z = 1..6, one file per zone).

  /opt/bpyenv/bin/python art/blender/build_biz.py                       # atlas + all zones -> GLBs + contact sheets
  /opt/bpyenv/bin/python art/blender/build_biz.py --no-preview          # export only
  /opt/bpyenv/bin/python art/blender/build_biz.py --only pizza --no-export --close   # iterate on one business

Everything is generated from code (bt/biz_kit.py + bt/biz_z*.py, reusing bt/empire_geo, bt/town_kit, bt/town_tex);
textures are drawn with Pillow. Node contract: docs/ART_DIRECTION.md "Plaza businesses".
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
from bt import biz_tex as BT  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')
SCRATCH = '/tmp/claude-0/-home-user-BURGER-TOWER/2f432ad6-c286-5c84-920d-14c887b7d50e/scratchpad/empire2/ta_biz'
LANDMARK_ZONES = (5, 6)


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zones', default='1,2,3,4,5,6')
    ap.add_argument('--only', default='', help='comma list of business ids (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--close', action='store_true', help='one closer render per business instead of zone sheets')
    ap.add_argument('--samples', type=int, default=20)
    ap.add_argument('--threads', type=int, default=2)
    ap.add_argument('--res', default='1920x1080')
    ap.add_argument('--out', default=SCRATCH)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


# ---------------------------------------------------------------------- materials
def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'
    m = bpy.data.materials.new('biz')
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
    g = bpy.data.materials.new('biz_glow')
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
def _loc(v):
    return (v[0], -v[2], v[1])


def empty(name, parent=None, loc=(0, 0, 0), yaw=0.0):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.3
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = _loc(loc)
    o.rotation_euler = (0, 0, math.radians(yaw))
    return o


def linked(name, data, parent, loc=(0, 0, 0), yaw=0.0):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = _loc(loc)
    o.rotation_euler = (0, 0, math.radians(yaw))
    return o


def mtris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def assemble(B, props):
    """Biz -> root `<id>` + `<id>_s1..sN` (linked shared meshes). Returns (root, report)."""
    root = empty(B.id)
    root['stageMode'] = 'replace'
    root['stages'] = B.n
    root['zone'] = B.zone
    root['kind'] = 'big'
    meshes = {}
    for key, part in sorted(B.parts.items()):
        o = part.finish(ao_height=0.5, ao_min=0.7)
        meshes[key] = o.data
        bpy.data.objects.remove(o)
    icons = {}
    for key, part in B.icon_parts.items():
        o = part.finish(ao_height=0.5, ao_min=1.0)
        icons[key] = o.data
        bpy.data.objects.remove(o)
    rep = {'stages': [], 'bounds': [], 'height': []}
    for k in range(1, B.n + 1):
        st = empty(f'{B.id}_s{k}', root)
        objs = []
        for (a, b), me in meshes.items():
            if a <= k <= b:
                objs.append(linked(f'{B.id}_s{k}_{me.name[len(B.id) + 1:]}', me, st))
        for j, (a, b, key, pos, yaw, tag) in enumerate(B.icons):
            if a <= k <= b:
                objs.append(linked(f'{B.id}_s{k}_{key}_{tag}_{j:02d}', icons[key], st, pos, yaw))
        for j, (a, b, prop, pos, yaw, tag) in enumerate(B.inst):
            if a <= k <= b:
                objs.append(linked(f'{B.id}_s{k}_staff_{prop[11:]}_{j:02d}', props[prop].data, st, pos, yaw))
        bpy.context.view_layer.update()
        n, lo, hi = 0, Vector((1e9, 1e9, 1e9)), Vector((-1e9, -1e9, -1e9))
        for o in objs:
            n += mtris(o.data)
            M = o.matrix_local
            for v in o.data.vertices:
                w = M @ v.co
                lo = Vector(map(min, lo, w))
                hi = Vector(map(max, hi, w))
        # game space: x, z = -blender y, y = blender z
        bounds = [round(lo.x, 2), round(-hi.y, 2), round(hi.x, 2), round(-lo.y, 2)]
        st['bounds'] = bounds
        st['height'] = round(hi.z, 2)
        rep['stages'].append(n)
        rep['bounds'].append(bounds)
        rep['height'].append(round(hi.z, 2))
        lim_t = 12000 if B.zone in LANDMARK_ZONES else 9000
        lim_h = 20.0 if B.zone in LANDMARK_ZONES else 14.0
        if n > lim_t or hi.z > lim_h or max(abs(b) for b in bounds) > 5.5 + 1e-3 or lo.z < -0.01:
            print(f'[biz] WARNING {B.id} s{k}: tris {n} (≤ {lim_t}), h {hi.z:.2f} (≤ {lim_h}), bounds {bounds}, '
                  f'min y {lo.z:.2f}', flush=True)
    return root, rep


# ---------------------------------------------------------------------- previews
LOT = '#fffaf2'


def _lot_plate(name):
    """Preview-only lot: 12 x 12 rounded plate (0.16 high, top at y = 0) on warm paving."""
    p = G.Part(name)
    from bt.biz_kit import rbox
    rbox(p, 0, -0.16, 0, 12.0, 0.16, 12.0, 0.9, '#f7d6b4', top=LOT, seg=6)
    rbox(p, 0, -0.165, 0, 14.0, 0.006, 14.0, 1.2, '#ffdcb8', top='#ffe6c6', seg=6)
    return p.finish(ao_height=0.01, ao_min=1.0)


def _light_rig(col):
    ld = bpy.data.lights.new('_sun', 'SUN')
    ld.energy = 4.2
    ld.color = (1.0, 0.95, 0.86)
    ld.angle = math.radians(5)
    lo = bpy.data.objects.new('_sun', ld)
    lo.rotation_euler = tuple(math.radians(a) for a in (50, 0, 32))
    col.objects.link(lo)
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.68, 0.84, 1.0, 1)
    bg.inputs['Strength'].default_value = 1.0


def render_grid(cells, path, args, pitch=48.0, spacing=14.0, cols=5, ortho_pad=1.04, label_rows=None, zspacing=18.0,
                top=14.0):
    """cells: list of (row, col, stage_empty or None). Renders every stage on its own lot plate."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    for o in sc.objects:
        o.hide_render = True
    plate = _lot_plate('_plate')
    for c in plate.users_collection:
        c.objects.unlink(plate)
    rows = 1 + max(r for r, _, _ in cells)
    ncols = 1 + max(c for _, c, _ in cells)
    pts = []
    for (r, c, st) in cells:
        x, z = (c - (ncols - 1) / 2) * spacing, (r - (rows - 1) / 2) * zspacing
        Mo = Matrix.Translation(_loc((x, 0, z)))
        d = bpy.data.objects.new('_pl', plate.data)
        col.objects.link(d)
        d.matrix_world = Mo
        if st is None:
            continue
        for ch in st.children_recursive:
            if ch.type != 'MESH':
                continue
            o = bpy.data.objects.new('_pv', ch.data)
            col.objects.link(o)
            o.matrix_world = Mo @ ch.matrix_world
        for dx in (-7, 7):
            for dz in (-7, 7):
                for yy in (0, top):
                    pts.append(Vector(_loc((x + dx, yy, z + dz))))
    for (_, r) in label_rows or []:
        pts.append(Vector(_loc((-(ncols - 1) / 2 * spacing - 16.0, 0, (r - (rows - 1) / 2) * zspacing))))
    _light_rig(col)
    cd = bpy.data.cameras.new('_cam')
    cd.type = 'ORTHO'
    camo = bpy.data.objects.new('_cam', cd)
    col.objects.link(camo)
    pr = math.radians(pitch)
    off = Vector((0, -math.cos(pr), math.sin(pr)))
    camo.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    resx, resy = (int(v) for v in args.res.split('x'))
    sc.render.resolution_x, sc.render.resolution_y = resx, resy
    # fit the ortho frame to the points
    Rinv = camo.rotation_euler.to_matrix().inverted()
    loc = [Rinv @ p for p in pts]
    xs, ys = [v.x for v in loc], [v.y for v in loc]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    wv, hv = max(xs) - min(xs), max(ys) - min(ys)
    cd.ortho_scale = max(wv, hv * resx / resy) * ortho_pad
    camo.location = camo.rotation_euler.to_matrix() @ Vector((cx, cy, 0)) + off * 200
    cd.clip_end = 1000
    for (txt, r) in label_rows or []:
        x = -(ncols - 1) / 2 * spacing - 7.4
        z = (r - (rows - 1) / 2) * zspacing
        cu = bpy.data.curves.new('_lbl', 'FONT')
        cu.body = txt
        cu.size = 1.1
        cu.align_x = 'RIGHT'
        cu.align_y = 'CENTER'
        t = bpy.data.objects.new('_lbl', cu)
        t.location = _loc((x, 0.0, z))
        t.rotation_euler = (math.radians(48), 0, 0)
        m = bpy.data.materials.new('_lblm')
        m.node_tree.nodes.clear()
        em = m.node_tree.nodes.new('ShaderNodeEmission')
        em.inputs['Color'].default_value = (0.03, 0.03, 0.06, 1)
        out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(em.outputs[0], out.inputs['Surface'])
        cu.materials.append(m)
        col.objects.link(t)
    sc.camera = camo
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = args.threads
    sc.render.resolution_percentage = 100
    sc.cycles.samples = args.samples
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
    print(f'[biz] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in sc.objects:
        o.hide_render = False


# ---------------------------------------------------------------------- main
def main():
    args = parse()
    only = [s for s in args.only.split(',') if s]
    zones = [int(z) for z in args.zones.split(',') if z]
    if only:
        args.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    os.makedirs(args.out, exist_ok=True)
    tex = BT.BizTex(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD, prefix='biz')
    G.TEX = tex
    K.TEX = tex
    K.TILE_M = T.TILE_M
    G.MATS[:] = materials(cp, op)

    import importlib
    from bt import biz_staff
    props = biz_staff.staff_props()
    hid = bpy.data.collections.new('_props')
    bpy.context.scene.collection.children.link(hid)
    for o in props.values():
        for c in o.users_collection:
            c.objects.unlink(o)
        hid.objects.link(o)
    MODS = {1: ('biz_z1', 'BUILDERS'), 2: ('biz_z2', 'BUILDERS'), 3: ('biz_z3', 'BUILDERS'),
            4: ('biz_z4', 'BUILDERS'), 5: ('biz_z56', 'BUILDERS5'), 6: ('biz_z56', 'BUILDERS6')}
    ZONES = {z: getattr(importlib.import_module('bt.' + MODS[z][0]), MODS[z][1]) for z in zones}
    report = {}
    built = {}
    for z in zones:
        for build in ZONES[z]:
            bid = build.__name__
            if only and bid not in only:
                continue
            t1 = time.time()
            B = build()
            assert B.id == bid and B.zone == z, (B.id, B.zone)
            root, rep = assemble(B, props)
            built.setdefault(z, []).append((B, root))
            report[B.id] = rep
            print(f'[biz] z{z} {B.id}: tris {rep["stages"]} h {rep["height"]} ({time.time() - t1:.1f}s)', flush=True)
    if not args.no_export:
        os.makedirs(PUBLIC, exist_ok=True)
        sizes = {}
        for z, items in built.items():
            bpy.ops.object.select_all(action='DESELECT')
            for B, root in items:
                root.select_set(True)
                for c in root.children_recursive:
                    c.select_set(True)
            raw = os.path.join(BUILD, f'biz_{z}_raw.glb')
            bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_apply=False,
                                      export_image_format='WEBP', export_image_quality=88,
                                      export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                                      export_lights=False, export_animations=False, export_tangents=False)
            out = os.path.join(PUBLIC, f'biz_{z}.glb')
            subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_biz.mjs'), raw, out], check=True, cwd=ROOT)
            sizes[f'biz_{z}'] = round(os.path.getsize(out) / 1024, 1)
        report['_glb_kb'] = sizes
        with open(os.path.join(SOURCE, 'biz_report.json'), 'w') as fh:
            json.dump(report, fh, indent=1)
        blend = os.path.join(SOURCE, 'biz.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        print('[biz] done', json.dumps(sizes))
    if args.no_preview:
        return
    for z, items in built.items():
        if args.close:
            for B, root in items:
                stages = [c for c in root.children if c.name.startswith(f'{B.id}_s')]
                stages.sort(key=lambda o: o.name)
                cells = [(0, i, st) for i, st in enumerate(stages)]
                render_grid(cells, os.path.join(args.out, f'close_{B.id}.png'), args, spacing=13.0)
            continue
        cells, labels = [], []
        for r, (B, root) in enumerate(items):
            stages = sorted([c for c in root.children if c.name.startswith(f'{B.id}_s')], key=lambda o: o.name)
            for i, st in enumerate(stages):
                cells.append((r, i, st))
            labels.append((B.id, r))
        render_grid(cells, os.path.join(args.out, f'zone{z}.png'), args, label_rows=labels,
                    zspacing=22.0 if z in LANDMARK_ZONES else 18.0, top=20.0 if z in LANDMARK_ZONES else 14.0)


if __name__ == '__main__':
    main()
