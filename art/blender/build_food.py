"""Burger Tower food pipeline (Blender 5.x as a Python module).

  /opt/bpyenv/bin/python art/blender/build_food.py            # full build -> public/models/*.glb
  /opt/bpyenv/bin/python art/blender/build_food.py --only bacon,pickle --preview   # iterate on a few

Steps per food variant: build low + high meshes -> decimate low -> UV unwrap -> Cycles bake
(color / roughness / tangent normal / AO) -> place into a shared atlas. Then plate + burger box,
export GLB (art/build/*.glb), optimize with art/optimize.mjs (meshopt) into public/models/.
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
from mathutils import Matrix  # noqa: E402

from bt import bake as B  # noqa: E402
from bt import config as CFG  # noqa: E402
from bt import food as F  # noqa: E402
from bt import food2 as F2  # noqa: E402
from bt import mesh as M  # noqa: E402
from bt import nodes as Nd  # noqa: E402
from bt import preview as PV  # noqa: E402
from bt import props as P  # noqa: E402

BUILD = os.path.join(ROOT, 'art', 'build')
SOURCE = os.path.join(ROOT, 'art', 'source')
TEX = os.path.join(SOURCE, 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'models')


def parse():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='comma list of variants (preview only, no export)')
    ap.add_argument('--size', type=int, default=2048, help='atlas size in px (tiles = size / grid, baked at 2x)')
    ap.add_argument('--preview', action='store_true', help='render a Cycles contact sheet')
    ap.add_argument('--no-props', action='store_true')
    ap.add_argument('--cols', type=int, default=5, help='preview contact sheet columns')
    ap.add_argument('--fast', action='store_true', help='half-res atlas + few AO samples (iteration only)')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    return ap.parse_args(argv)


FOODS = F.FOODS + F2.FOODS2


def check_contract(f, lo):
    """Model contract: sits on y=0, top == configured layer height, footprint fits the burger."""
    lo_, hi_ = M.bbox(lo)
    info = {'tris': M.tri_count(lo), 'top': round(hi_.z, 4), 'bottom': round(lo_.z, 4),
            'radius': round(max(abs(lo_.x), abs(lo_.y), hi_.x, hi_.y), 3)}
    cfg_h = CFG.HEIGHTS.get(f.name)
    if cfg_h is None or abs(cfg_h - f.height) > 1e-9:
        raise RuntimeError(f'{f.name}: model height {f.height} != config height {cfg_h}')
    if f.contract and abs(hi_.z - f.height) > 1e-4:
        raise RuntimeError(f'{f.name}: top {hi_.z} != height {f.height}')
    if f.contract and lo_.z < f.min_bottom - 1e-4:
        raise RuntimeError(f'{f.name}: bottom {lo_.z} below {f.min_bottom}')
    r0, r1 = f.radius
    if not r0 <= info['radius'] <= r1:
        raise RuntimeError(f'{f.name}: radius {info["radius"]} outside {f.radius}')
    return info


def build_food(args):
    only = [s for s in args.only.split(',') if s]
    unknown = set(only) - {f.name for f in FOODS}
    if unknown:
        raise SystemExit(f'unknown variants: {sorted(unknown)}')
    if CFG.ISSUES:
        print('[food] CONFIG MISMATCH (ingredients.ts wins):', '; '.join(CFG.ISSUES), flush=True)
    foods = [f for f in FOODS if not only or f.name in only]
    atlas = B.Atlas([f.name for f in FOODS], args.size)
    lows, report = [], {}
    for f in foods:
        t0 = time.time()
        lo, highs = f.build(f.name)
        lo = M.decimate(lo, f.tris)
        if f.contract:
            k = M.fit_top(lo, f.height)
            for h in highs:
                M.transform(h, Matrix.Diagonal((1, 1, k, 1)))
        lo.data.shade_smooth()
        B.unwrap(lo, inset=3.0 / atlas.tile)
        baked, mask = B.bake_maps(lo, highs, atlas.tile * 2, f.extrusion, f.max_dist,
                                  ao_samples=12 if args.fast else 48)
        atlas.place(f.name, lo, baked, mask, f.ao)
        for h in highs:
            M.delete_obj(h)
        report[f.name] = check_contract(f, lo)
        print(f'[food] {f.name}: {report[f.name]} in {time.time() - t0:.1f}s', flush=True)
        lows.append(lo)
    return atlas, lows, report, bool(only)


def main():
    args = parse()
    if args.fast:
        args.size = min(args.size, 1024)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.setup_cycles()
    os.makedirs(BUILD, exist_ok=True)
    atlas, lows, report, partial = build_food(args)
    paths = atlas.save(BUILD if partial else TEX, 'food')
    mat = B.runtime_material('food', paths)
    for lo in lows:
        lo.data.materials.clear()
        lo.data.materials.append(mat)
    Nd.SHADERS.clear()
    props = []
    if not partial and not args.no_props:
        props = P.build_all(BUILD, TEX, lows)
    if args.preview or partial:
        PV.contact_sheet(lows + [p for p in props if p.parent is None], os.path.join(BUILD, 'preview_food.png'),
                         cols=args.cols)
    if partial:
        print('[food] partial build: preview only, nothing exported')
        return
    # export: food + plate in food.glb, box in box.glb
    os.makedirs(PUBLIC, exist_ok=True)
    for o in bpy.data.objects:
        o.hide_render = False
    exports = {'food': lows + [o for o in props if o.name == 'plate'],
               'box': [o for o in props if o.name.startswith('box')]}
    for name, objs in exports.items():
        if not objs:
            continue
        B.select_only([], None)
        for o in objs:
            o.select_set(True)
            for c in o.children_recursive:
                c.select_set(True)
        raw = os.path.join(BUILD, f'{name}_raw.glb')
        bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_apply=True,
                                  export_tangents=True, export_image_format='WEBP', export_image_quality=90,
                                  export_vertex_color='ACTIVE' if name == 'food' else 'MATERIAL',
                                  export_extras=False, export_cameras=False, export_lights=False,
                                  export_animations=False)
        out = os.path.join(PUBLIC, f'{name}.glb')
        subprocess.run(['node', os.path.join(ROOT, 'art', 'optimize.mjs'), raw, out], check=True, cwd=ROOT)
        report[f'_{name}_kb'] = round(os.path.getsize(out) / 1024, 1)
    with open(os.path.join(SOURCE, 'food_report.json'), 'w') as fh:
        json.dump(report, fh, indent=1)
    # keep the .blend small: runtime meshes + materials only (textures stay external in art/source/textures)
    blend = os.path.join(SOURCE, 'food.blend')
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    bpy.ops.file.make_paths_relative()
    bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    print('[food] done', json.dumps(report))


if __name__ == '__main__':
    main()
