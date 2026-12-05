"""Burger Plaza map (Empire v2): 6 island zones, walls, sinking gate segments, lock boards, decor, water, markers and
runtime props -> public/models/plaza.glb.

  /opt/bpyenv/bin/python art/blender/build_plaza.py              # atlas + export + report + raw GLB for previews
  /opt/bpyenv/bin/python art/blender/build_plaza.py --no-export  # build + print the tris report only

Layout: bt/plaza_layout.py (also writes LAYOUT.json). Node contract: docs/ART_DIRECTION.md "Burger Plaza".
Previews: art/blender/preview_plaza.py (Cycles overview of all zones with the minis).
"""
import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

from bt import empire_geo as G  # noqa: E402
from bt import plaza_build as PB  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--layout', default='', help='also write LAYOUT.json here')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = ap.parse_args(argv)
    t0 = time.time()
    PB.setup('plaza', None if not args.no_export else PB.BUILD)
    from bt import plaza_layout as PL
    from bt import plaza_map as PM
    from bt import town_props as TP

    if args.layout:
        with open(args.layout, 'w') as fh:
            json.dump(PL.layout(), fh, indent=1)
    root = PB.empty('plaza')
    ctx = PM.Ctx()
    rep = {}

    def add(o):
        if o.parent is None:
            o.parent = root
        return o

    def empty(name, loc=(0, 0, 0), yaw=0.0, extras=None):
        return PB.empty(name, root, loc, yaw, extras)

    for n in PL.ZONES:
        PM.build_zone(n, ctx, empty, add, rep)
    PM.water(add)
    PM.markers(empty, ctx)
    # runtime contract: `colliders` = flat list of static AABBs [x0, z0, x1, z1] (walls, pillars, decor, railings);
    # `gateColliders` = {zone: [AABBs]} for the gate segments that sink when that zone opens.
    root['colliders'] = ctx.colliders['static']
    root['gateColliders'] = {k[4:]: v for k, v in ctx.colliders.items() if k.startswith('gate')}
    root['walkExtra'] = {**{f'bridge_{k}': [b['x0'], b['z0'], b['x1'], b['z1']] for k, b in PL.bridges().items()},
                         'pier': [PL.PIER['x0'], PL.PIER['z0'], PL.PIER['x1'], PL.PIER['z1']]}
    root['lotTopY'] = PL.LOT_Y
    # runtime props (at the origin)
    props = [PM.pad_prop('prop_pad_big', *PL.PAD_BIG), PM.pad_prop('prop_pad_mini', *PL.PAD_MINI),
             PM.coin_prop(), PM.planter_prop(), TP.scaffold('prop_scaffold')]
    peds = {o.name: o for o in TP.people()}
    for k, src in zip('abcde', ('prop_ped_a', 'prop_ped_b', 'prop_ped_c', 'prop_ped_d', 'prop_ped_f')):
        o = peds[src]
        o.name = o.data.name = f'prop_customer_{k}'
        for kk, v in TP.META.get(src, {}).items():
            o[kk] = v
        props.append(o)
    for name, o in peds.items():
        if not o.name.startswith('prop_customer_'):
            bpy.data.objects.remove(o)
    for o in props:
        add(o)
        rep[o.name] = G.tris(o)
    zones = {}
    for n in PL.ZONES:
        zones[n] = {k: v for k, v in rep.items() if k.startswith(f'zone{n}_')}
    rep['_zones'] = zones
    rep['_total'] = sum(v for k, v in rep.items() if isinstance(v, int))
    print('[plaza] tris', json.dumps(zones), f'props {[(o.name, rep[o.name]) for o in props]}', flush=True)
    print(f'[plaza] build {time.time() - t0:.1f}s, total tris {rep["_total"]}', flush=True)
    if args.no_export:
        return
    out = PB.export('plaza', rep)
    print('[plaza] done', out, rep['_glb_kb'], 'KB', flush=True)


if __name__ == '__main__':
    main()
