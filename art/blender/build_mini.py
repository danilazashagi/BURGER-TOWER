"""Burger Plaza mini businesses (Empire v2): 20 minis x 3 stages + staff props -> public/models/mini.glb.

  /opt/bpyenv/bin/python art/blender/build_mini.py              # export + report + raw GLB for previews
  /opt/bpyenv/bin/python art/blender/build_mini.py --no-export  # build + print the tris report only
  /opt/bpyenv/bin/python art/blender/build_mini.py --only soda,taco --no-export

Each business root `<id>` sits at its world lot centre (bt/plaza_layout.py, lot top y) and faces +z (its pad).
Stages `<id>_s1..s3` are full replacements built from shared part meshes (`<id>_s<k>_m<a><b>`), the giant product
icon `<id>_s<k>_spin_icon` (origin on its spin axis) and rigid staff `<id>_s<k>_staff_<n>` (instances of the root
`prop_staff_*` meshes). Builders: bt/mini_biz.py; icons: bt/plaza_kit.py. Contract: docs/ART_DIRECTION.md.
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402,F401

from bt import empire_geo as G  # noqa: E402
from bt import plaza_build as PB  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--only', default='')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = ap.parse_args(argv)
    t0 = time.time()
    PB.setup('mini', None if not args.no_export else PB.BUILD)
    from bt import mini_biz as MB
    from bt import plaza_layout as PL

    root = PB.empty('mini', None, (0, 0, 0), 0.0, {'lotTopY': PL.LOT_Y})
    for o in MB.staff_props():
        o.parent = root
        MB._STAFF[o.name] = o
    lots = PL.lots()
    ids = [b for b in MB.ORDER if not args.only or b in args.only.split(',')]
    rep = {}
    for bid in ids:
        L = lots[bid]
        MB.assemble(bid, PB.linked, lambda n, par, loc, yaw, ex: PB.empty(n, par if par else root, loc, yaw, ex),
                    (L['x'], PL.LOT_Y, L['z']))
        st = [MB.stage_tris(bid, k) for k in (1, 2, 3)]
        rep[bid] = {'zone': L['zone'], 's1': st[0][0], 's2': st[1][0], 's3': st[2][0],
                    'staff': [st[0][1], st[1][1], st[2][1]]}
        print(f'[mini] {bid:11s} z{L["zone"]} tris s1 {st[0][0]:5d}  s2 {st[1][0]:5d}  s3 {st[2][0]:5d}'
              f'  (+staff {st[2][1]})', flush=True)
    for name, o in MB._STAFF.items():
        rep[name] = G.tris(o)
    worst = max(max(v['s1'], v['s2'], v['s3']) for v in rep.values() if isinstance(v, dict))
    rep['_max_stage'] = worst
    print(f'[mini] build {time.time() - t0:.1f}s, max stage {worst} tris, staff '
          f'{json.dumps({k: v for k, v in rep.items() if k.startswith("prop_")})}', flush=True)
    if args.no_export:
        return
    out = PB.export('mini', rep)
    print('[mini] done', out, rep['_glb_kb'], 'KB', flush=True)


if __name__ == '__main__':
    main()
