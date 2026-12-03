"""Burger Tower restaurant-empire models (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_empire.py                 # atlas + models -> public/models/empire.glb
  /opt/bpyenv/bin/python art/blender/build_empire.py --only stand,truck --no-export   # iterate (previews only)
  /opt/bpyenv/bin/python art/blender/build_empire.py --no-preview    # export only

Everything is generated from code (bt/empire*.py); textures are drawn with Pillow (pip install pillow).
Node contract: docs/ART_DIRECTION.md, "Empire models".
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

from bt import empire as E  # noqa: E402
from bt import empire_geo as G  # noqa: E402
from bt import empire_tex as T  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEXDIR = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list of business ids (implies --no-export)')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--samples', type=int, default=48)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


# ---------------------------------------------------------------------- materials
def materials(color_path, orm_path):
    col_img = bpy.data.images.load(color_path, check_existing=True)
    orm_img = bpy.data.images.load(orm_path, check_existing=True)
    orm_img.colorspace_settings.name = 'Non-Color'

    m = bpy.data.materials.new('empire')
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

    g = bpy.data.materials.new('empire_glow')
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
def empty(name, parent=None):
    o = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    return o


def linked(name, data, parent, loc=(0, 0, 0), yaw=0.0, s=1.0):
    o = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    o.scale = (s, s, s)
    return o


LIFT = Matrix.Translation((0, 0, E.TOP))


def assemble(B, props):
    root = empty(B.id)
    root['stageMode'] = 'replace'  # glTF extras -> three userData.stageMode: show only <id>_s<k>
    plot = B.plot.finish()
    plot.name = f'{B.id}_plot'
    plot.data.transform(LIFT)
    plot.parent = root
    parts = {}
    for key, part in sorted(B.parts.items()):
        o = part.finish()
        o.data.transform(LIFT)
        parts[key] = o.data
        bpy.data.objects.remove(o)
    report = {'plot': G.tris(plot), 'stages': []}
    for k in range(1, B.n + 1):
        st = empty(f'{B.id}_s{k}', root)
        n = 0
        for (a, b), me in parts.items():
            if a <= k <= b:
                linked(f'{B.id}_s{k}_{me.name[len(B.id) + 1:]}', me, st)
                n += len(me.polygons) and _tris(me)
        for j, (a, b, mesh, pos, yaw, s, tag) in enumerate(B.inst):
            if a <= k <= b:
                base = 'burger' if tag == 'spin' else mesh[5:]
                nm = f'{B.id}_s{k}_{base}' + (f'_{tag}' if tag else '') + f'_{j:02d}'
                linked(nm, props[mesh].data, st, (pos[0], pos[1] + E.TOP, pos[2]), yaw, s)
                n += _tris(props[mesh].data)
        report['stages'].append(n + report['plot'])
    return root, report


def _tris(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


# ---------------------------------------------------------------------- preview
def place_copy(src, col, M):
    for c in [src] + list(src.children_recursive):
        if c.type != 'MESH':
            continue
        d = bpy.data.objects.new('_pv', c.data)
        col.objects.link(d)
        d.matrix_world = M @ c.matrix_world


def render(groups, path, res=(1800, 760), samples=48, spacing=7.4, pitch=34.0, yaw=0.0, lens=50, labels=None,
           rows=1, extra_h=0.0, cell_yaw=-16.0, margin=1.5):
    """groups: list of lists of root objects placed together (one cell each)."""
    sc = bpy.context.scene
    col = bpy.data.collections.new('_preview')
    sc.collection.children.link(col)
    hidden = [o for o in sc.objects if not o.hide_render]
    for o in hidden:
        o.hide_render = True
    n = len(groups)
    cols = math.ceil(n / rows)
    for i, objs in enumerate(groups):
        r, c = divmod(i, cols)
        x = (c - (cols - 1) / 2) * spacing
        y = -(r - (rows - 1) / 2) * spacing * (1.9 if rows > 1 else 1.0)
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(cell_yaw), 4, 'Z')
        for o in objs:
            place_copy(o, col, M)
        if labels:
            cu = bpy.data.curves.new('_lbl', 'FONT')
            cu.body = labels[i]
            cu.size = 0.42
            cu.align_x = 'CENTER'
            t = bpy.data.objects.new('_lbl', cu)
            t.location = (x, y - 3.6, 0.01)
            t.rotation_euler = (0, 0, 0)
            m = bpy.data.materials.new('_lblm')
            m.node_tree.nodes.clear()
            em = m.node_tree.nodes.new('ShaderNodeEmission')
            em.inputs['Color'].default_value = (0.03, 0.03, 0.05, 1)
            out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
            m.node_tree.links.new(em.outputs[0], out.inputs['Surface'])
            cu.materials.append(m)
            col.objects.link(t)
    # backdrop
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, 0))
    g = bpy.context.active_object
    for c in g.users_collection:
        c.objects.unlink(g)
    col.objects.link(g)
    gm = bpy.data.materials.new('_ground')
    bs = gm.node_tree.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (0.3, 0.62, 0.22, 1)
    bs.inputs['Roughness'].default_value = 0.9
    g.data.materials.append(gm)

    def light(kind, rot_deg, energy, color, angle=0.15):
        ld = bpy.data.lights.new('_' + kind, kind)
        ld.energy = energy
        ld.color = color
        ld.angle = angle
        lo = bpy.data.objects.new(ld.name, ld)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        col.objects.link(lo)
    light('SUN', (42, 0, -38), 4.2, (1.0, 0.93, 0.8))
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.7, 0.82, 1.0, 1)
    bg.inputs['Strength'].default_value = 0.85
    cd = bpy.data.cameras.new('_cam')
    cd.lens = lens
    cam = bpy.data.objects.new('_cam', cd)
    col.objects.link(cam)
    pr, yr = math.radians(pitch), math.radians(yaw)
    off = Vector((math.sin(yr) * math.cos(pr), -math.cos(yr) * math.cos(pr), math.sin(pr)))
    cam.rotation_euler = (-off).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = res
    coords = []
    for o in col.objects:
        if o.type == 'MESH' and o is not g:
            for c in o.bound_box:
                coords += list(o.matrix_world @ Vector(c))
        elif o.type == 'FONT':
            coords += list(o.location)
    bpy.context.view_layer.update()
    loc, _ = cam.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), coords)
    cam.location = Vector(loc) + off * margin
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
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f'[empire] preview {os.path.basename(path)} {time.time() - t0:.0f}s', flush=True)
    for o in list(col.objects):
        bpy.data.objects.remove(o)
    bpy.data.collections.remove(col)
    for o in hidden:
        o.hide_render = False


def stage_groups(root):
    plot = bpy.data.objects[f'{root.name}_plot']
    return [[plot, c] for c in sorted((c for c in root.children if c.name.startswith(root.name + '_s')),
                                      key=lambda o: int(o.name.rsplit('_s', 1)[1]))]


# ---------------------------------------------------------------------- main
def main():
    args = parse()
    only = [s for s in args.only.split(',') if s]
    if only:
        args.no_export = True
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(BUILD, exist_ok=True)
    tex = T.TexBuilder(ROOT)
    tex.build()
    cp, op = tex.save(TEXDIR if not args.no_export else BUILD)
    G.TEX = tex
    G.MATS[:] = materials(cp, op)
    props = {}
    for o in G.customers() + G.cars() + [G.delivery_truck(), G.giant_burger('prop_burger_giant'),
                                          G.giant_burger('prop_burger_gold', gold=True), E.airship()]:
        props[o.name] = o
    report = {'props': {k: G.tris(o) for k, o in props.items()}}
    roots = []
    for build in E.BUILDERS:
        t0 = time.time()
        B = build()
        if only and B.id not in only:
            continue
        root, rep = assemble(B, props)
        roots.append(root)
        report[B.id] = rep
        print(f'[empire] {B.id}: tris per stage {rep["stages"]} ({time.time() - t0:.1f}s)', flush=True)
    lk = E.locked()
    lk.data.transform(LIFT)
    report['locked_plot'] = G.tris(lk)
    report['_max_total'] = sum(report[r.name]['stages'][-1] for r in roots)
    print('[empire] total tris (all businesses at max stage):', report['_max_total'])
    for o in props.values():
        o.location = (0, 0, 0)

    if not args.no_preview:
        for r in roots:
            groups = stage_groups(r)
            render(groups, os.path.join(BUILD, f'preview_empire_{r.name}.png'), samples=args.samples,
                   labels=[f'{r.name}  stage {i + 1}' for i in range(len(groups))],
                   res=(2000, 560) if len(groups) == 5 else (1700, 560), extra_h=0.6)
        if len(roots) > 1:
            groups = [stage_groups(r)[-1] for r in roots] + [[lk]]
            render(groups, os.path.join(BUILD, 'preview_empire_all.png'), samples=args.samples, rows=2,
                   res=(2000, 1100), labels=[r.name for r in roots] + ['locked_plot'], extra_h=0.5)

    if args.no_export:
        print('[empire] no export:', json.dumps(report))
        return
    os.makedirs(PUBLIC, exist_ok=True)
    raw = os.path.join(BUILD, 'empire_raw.glb')
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=False, export_apply=False,
                              export_image_format='WEBP', export_image_quality=90,
                              export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_tangents=False)
    out = os.path.join(PUBLIC, 'empire.glb')
    subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize_empire.mjs'), raw, out], check=True, cwd=ROOT)
    report['_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    with open(os.path.join(SOURCE, 'empire_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    blend = os.path.join(SOURCE, 'empire.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[empire] done', json.dumps(report))


if __name__ == '__main__':
    main()
