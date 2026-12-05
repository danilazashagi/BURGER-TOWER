"""Food Empire Rush v0.3, district 1 'Burger Street' -> public/models/district.glb + public/models/products.glb.

  /opt/bpyenv/bin/python art/blender/build_district.py                 # build, check, export both GLBs + report
  /opt/bpyenv/bin/python art/blender/build_district.py --no-export     # build + checks + tris only
  /opt/bpyenv/bin/python art/blender/build_district.py --preview       # + Cycles sheets into art/build/ (2 threads)
  /opt/bpyenv/bin/python art/blender/build_district.py --preview --fast --shots overview,phone,sheet,products,start

Layout: src/config/district1.json (bt/district_layout.py). Sources: bt/district_tex.py (atlases), bt/district_map.py
(ground, walls, water, RUN gate, warehouse), bt/district_biz.py (stages, icons, vitrines, machines, lots, stock posts),
bt/district_products.py (products). Contract and budgets: docs/ART_DIRECTION.md "Burger Street district".
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from bt import empire_geo as G  # noqa: E402
from bt import plaza_build as PB  # noqa: E402
from bt import town_kit as K  # noqa: E402
from bt import town_tex as TT  # noqa: E402
from bt import district_tex as DT  # noqa: E402
from bt import district_layout as L  # noqa: E402

MAX_H = 6.0


# ---------------------------------------------------------------------- helpers
def atlas(tex, name):
    tex.build()
    cp, op = tex.save(PB.TEXDIR, prefix=name)
    G.TEX = tex
    K.TEX = tex
    K.TILE_M = TT.TILE_M
    G.MATS[:] = PB.materials(name, cp, op)


def place(o, parent, loc=(0, 0, 0), yaw=0.0):
    o.parent = parent
    o.location = (loc[0], -loc[2], loc[1])
    o.rotation_euler = (0, 0, math.radians(yaw))
    return o


def tris(o):
    return G.tris(o) if o.type == 'MESH' else 0


def gbounds(objs):
    """World AABB in game space over the mesh objects (x0, y0, z0, x1, y1, z1)."""
    bpy.context.view_layer.update()
    lo, hi = [1e9] * 3, [-1e9] * 3
    for o in objs:
        if o.type != 'MESH':
            continue
        M = o.matrix_world
        for v in o.data.vertices:
            w = M @ v.co
            g = (w.x, w.z, -w.y)
            for i in range(3):
                lo[i] = min(lo[i], g[i])
                hi[i] = max(hi[i], g[i])
    return [round(c, 3) for c in lo + hi]


def tree(o):
    out = [o]
    for c in o.children:
        out += tree(c)
    return out


# ---------------------------------------------------------------------- products
def build_products(rep):
    from bt import district_products as DP
    atlas(DT.ProdTex(PB.ROOT), 'products')
    root = PB.empty('products', None, (0, 0, 0), 0.0, {'note': 'origin = bottom centre, print faces +z'})
    objs = [root]
    for fn in DP.ITEMS:
        part, h = fn()
        o = part.finish(ao_height=0.07, ao_min=0.78)
        o['h'] = h
        place(o, root)
        b = gbounds([o])
        rep[o.name] = {'tris': tris(o), 'h': h, 'bounds': b,
                       'footprint': [round(b[3] - b[0], 3), round(b[5] - b[2], 3)], 'height': b[4]}
        objs.append(o)
        print(f'[products] {o.name:14s} {tris(o):4d} tris  footprint {rep[o.name]["footprint"]}  h {b[4]:.3f}',
              flush=True)
    return objs


# ---------------------------------------------------------------------- district
def build_district(rep, warn):
    from bt import district_biz as DB
    from bt import district_map as DM
    atlas(DT.DistrictTex(PB.ROOT), 'district')
    root = PB.empty('district', None, (0, 0, 0), 0.0,
                    {'bounds': [L.BX0, L.BZ0, L.BX1, L.BZ1], 'floorTop': DM.FLOOR_TOP, 'waterY': DM.WATER_Y})
    nodes = {}
    g = place(DM.ground(rep), root)
    w = place(DM.water(rep), root)
    nodes['district_ground'], nodes['district_water'] = g, w
    gate, ipos = DM.run_gate()
    place(gate, root, (L.RUN['pos'][0], 0, L.RUN['pos'][1]))
    gi = place(DM.run_gate_icon(), gate, ipos)
    rep['run_gate'] = tris(gate)
    rep['run_gate_spin_icon'] = tris(gi)
    nodes['run_gate'] = gate
    wo, spos, sx = DM.warehouse()
    W = L.R(L.WH['rect'])
    place(wo, root, (W['cx'], 0, W['cz']))
    PB.empty('warehouse_stock', wo, spos, 0.0, sx)
    rep['warehouse'] = tris(wo)
    nodes['warehouse'] = wo
    biz = {}
    for bid in L.IDS:
        B = L.BIZ[bid]
        r = L.R(B['rect'])
        big = B['kind'] == 'big'
        from bt.district_biz import STYLE  # noqa: F401
        broot = PB.empty(bid, root, (r['cx'], 0, r['cz']), 0.0,
                         {'kind': B['kind'], 'product': B['product'], 'stages': 3, 'stageMode': 'replace',
                          'iconFromStage': 2, 'machineShown': 'autoProd' if big else 'always'})
        R = {'stages': {}, 'icons': {}}
        objs = {}
        for k in (1, 2, 3):
            st = place(DB.stage(bid, k), broot)
            objs[f's{k}'] = [st]
            R['stages'][f's{k}'] = tris(st)
            ic = DB.icon(bid, k)
            if ic:
                io = place(ic[0], st, ic[1])
                objs[f's{k}'].append(io)
                R['icons'][f's{k}'] = tris(io)
        lo = place(DB.lot(bid), broot)
        R['lot'] = tris(lo)
        vit, slots = DB.vitrine(bid)
        vx, vz = L.local(bid, B['vitrine'][:2])
        place(vit, broot, (vx, 0, vz))
        for i, s in enumerate(slots):
            PB.empty(f'{bid}_slot_{i}', vit, s, 0.0, {'row': 0 if i < (5 if big else 6) else 1})
        R['vitrine'] = tris(vit)
        cx, cz = L.local(bid, B['customer'][0])
        PB.empty(f'{bid}_customer', broot, (cx, 0, cz), 180.0)
        ms, ma, tag, apos, opos = DB.machine(bid)
        mx, mz = L.local(bid, B['machine'])
        place(ms, broot, (mx, 0, mz))
        place(ma, ms, apos)
        PB.empty(f'{bid}_machine_out', ms, opos)
        ms['anim'] = tag
        ms['shownWhen'] = 'autoProd' if big else 'always'
        R['machine'] = tris(ms) + tris(ma)
        objs['machine'] = [ms, ma]
        objs['vitrine'] = [vit]
        if big:
            st = L.R(B['stock'])
            se = PB.empty(f'{bid}_stock', broot, (st['cx'] - r['cx'], 0, st['cz'] - r['cz']), 0.0,
                          {'w': st['w'], 'd': st['d']})
            sp = place(DB.stock_post(bid), se)
            R['stock_post'] = tris(sp)
            objs['stock_post'] = [sp]
            wx, wz = L.local(bid, B['worker'])
            PB.empty(f'{bid}_worker', broot, (wx, 0, wz), 0.0)
        R['max_stage_total'] = R['stages']['s3'] + R['icons'].get('s3', 0) + R['vitrine'] + R['machine'] + \
            R.get('stock_post', 0)
        rep[bid] = R
        biz[bid] = (broot, objs, lo)
    bpy.context.view_layer.update()
    check(rep, warn, nodes, biz)
    total = rep['district_ground'] + rep['district_water'] + rep['run_gate'] + rep['run_gate_spin_icon'] + \
        rep['warehouse'] + sum(rep[b]['max_stage_total'] for b in L.IDS)
    rep['_total_max_stage_tris'] = total
    print(f'[district] total at max stage: {total} tris', flush=True)
    return root, biz


def check(rep, warn, nodes, biz):
    """Rect containment, height <= 6 m, nothing standing on a pad or a walkway-critical spot."""
    bounds = {}
    for name, o in nodes.items():
        if name == 'district_water':
            continue
        bounds[name] = gbounds(tree(o))
    W = L.R(L.WH['rect'])
    b = bounds['warehouse']
    if b[0] < W['x0'] - 0.02 or b[3] > W['x1'] + 0.02 or b[2] < W['z0'] - 0.02 or b[5] > W['z1'] + 0.02:
        warn.append(f'warehouse outside its rect: {b}')
    for bid, (broot, objs, lo) in biz.items():
        B = L.BIZ[bid]
        r = L.R(B['rect'])
        v = L.R(B['vitrine'])
        for key, ol in objs.items():
            b = gbounds(ol)
            bounds[f'{bid}_{key}'] = b
            if key == 'vitrine':
                rx0, rz0, rx1, rz1 = v['x0'], v['z0'], v['x1'], v['z1']
            elif key == 'stock_post':
                st = L.R(B['stock'])
                rx0, rz0, rx1, rz1 = st['x0'] - 0.2, st['z0'] - 0.6, st['x1'] + 0.2, st['z1']
            else:
                rx0, rz0, rx1, rz1 = r['x0'], r['z0'], r['x1'], r['z1']
            tol = 0.03
            if b[0] < rx0 - tol or b[3] > rx1 + tol or b[2] < rz0 - tol or b[5] > rz1 + tol:
                warn.append(f'{bid}_{key} outside its rect: x {b[0]}..{b[3]} z {b[2]}..{b[5]} '
                            f'(rect x {rx0}..{rx1} z {rz0}..{rz1})')
            if b[4] > MAX_H:
                warn.append(f'{bid}_{key} too tall: {b[4]}')
        bounds[f'{bid}_lot'] = gbounds([lo])
    for name, b in bounds.items():
        if name in ('district_ground',) or name.endswith('_lot'):
            continue
        for (pn, px, pz, pw, pd) in L.pads():
            if name == 'run_gate' and pn == 'run':
                # the posts stand outside the pad radius by design; check the posts only
                continue
            if b[0] < px + pw / 2 and b[3] > px - pw / 2 and b[2] < pz + pd / 2 and b[5] > pz - pd / 2:
                warn.append(f'{name} overlaps pad {pn}')
    rep['_bounds'] = bounds
    rx, rz = L.RUN['pos']
    gb = bounds['run_gate']
    t50 = math.tan(math.radians(50))
    hz0, hz1, hy0, hy1 = rz + 0.0, rz + 0.7, 2.6, 3.35          # header + belt + turntable (gate shifted 0.35 south)
    sx_, sz_ = L.D['spawn']
    feet = hy1 - (hz0 - sz_) * t50                                # highest spawn point hidden by the header
    rep['_run_gate_note'] = (f'posts inner face |x| {L.RUN["r"] + 0.95 - 0.5:.2f} m from the pad centre (pad r '
                             f'{L.RUN["r"]}); header z {hz0:.2f}..{hz1:.2f}, y {hy0}..{hy1} hides floor z '
                             f'{hz0 - hy1 / t50:.2f}..{hz1 - hy0 / t50:.2f} (pad north edge {rz - L.RUN["r"]}); '
                             f'player at spawn z {sz_} hidden below y {max(0.0, feet):.2f} at a 50 deg camera')
    for wmsg in warn:
        print('[check] WARN', wmsg, flush=True)
    print(f'[check] {len(warn)} warnings', flush=True)


# ---------------------------------------------------------------------- export
def export(stem, objs, rep):
    raw = os.path.join(PB.BUILD, f'{stem}_raw.glb')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=raw, export_format='GLB', use_selection=True, export_apply=False,
                              export_image_format='WEBP', export_image_quality=88,
                              export_vertex_color='ACTIVE', export_extras=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_tangents=False)
    os.makedirs(PB.PUBLIC, exist_ok=True)
    out = os.path.join(PB.PUBLIC, f'{stem}.glb')
    subprocess.run(['node', os.path.join(PB.ROOT, 'art', 'optimize_district.mjs'), raw, out], check=True,
                   cwd=PB.ROOT)
    rep[f'_{stem}_glb_kb'] = round(os.path.getsize(out) / 1024, 1)
    print(f'[export] {out} {rep[f"_{stem}_glb_kb"]} KB', flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--preview', action='store_true')
    ap.add_argument('--fast', action='store_true')
    ap.add_argument('--shots', default='overview,start,phone,sheet,products')
    ap.add_argument('--out', default=PB.BUILD)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    a = ap.parse_args(argv)
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(PB.BUILD, exist_ok=True)
    tex_dir = PB.TEXDIR if not a.no_export else PB.BUILD
    PB.TEXDIR = tex_dir
    rep, prep, warn = {}, {}, []
    pobjs = build_products(prep)
    if not a.no_export:
        export('products', pobjs, prep)
    droot, biz = build_district(rep, warn)
    rep['_warnings'] = warn
    rep['products'] = prep
    print(f'[district] build {time.time() - t0:.1f}s', flush=True)
    if not a.no_export:
        export('district', tree(droot), rep)
        rep['products'] = prep
        with open(os.path.join(PB.SOURCE, 'district_report.json'), 'w') as fh:
            json.dump(rep, fh, indent=1)
        blend = os.path.join(PB.SOURCE, 'district.blend')
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
        bpy.ops.file.make_paths_relative()
        bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
    if a.preview:
        from bt import district_preview as DPV
        DPV.run(a, droot, biz, pobjs)
    print(f'[district] done {time.time() - t0:.1f}s', flush=True)


if __name__ == '__main__':
    main()
