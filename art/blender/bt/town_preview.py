"""Burger Town Cycles preview sheets (small, threads-limited). Sheets: props, people, biz_<id>, town, gameplay."""
import os

import bpy


def run(args, sheets, props, roots, render, grid_sheet):
    want = lambda s: not sheets or s in sheets  # noqa: E731
    S = args.scale
    out = args.out
    if want('props'):
        names = [n for n in props if not n.startswith(('prop_ped', 'prop_staff', 'prop_car'))]
        objs, labels = grid_sheet([props[n] for n in names], 6.0, 8)
        render(objs, os.path.join(out, 'preview_town_props.png'), res=(int(1800 * S), int(900 * S)),
               samples=args.samples, threads=args.threads, ground=((0.42, 0.68, 0.3, 1), 0.0), labels=labels)
    if want('people'):
        names = [n for n in props if n.startswith(('prop_ped', 'prop_staff', 'prop_car'))]
        objs, labels = grid_sheet([props[n] for n in names], 5.0, 8, label_size=0.3)
        render(objs, os.path.join(out, 'preview_town_people_cars.png'), res=(int(1800 * S), int(800 * S)),
               samples=args.samples, threads=args.threads, ground=((0.42, 0.68, 0.3, 1), 0.0), labels=labels)

    from mathutils import Matrix
    import math

    def obj(n):
        return bpy.data.objects.get(n)

    def at(o, M):
        return (o, M)

    # ---- businesses: stage 0 (lot) then every stage, side by side
    for bid, root in roots.items():
        if not want('biz') and not want(f'biz_{bid}'):
            continue
        Tr = root.matrix_world.inverted()
        plot, lot = obj(f'{bid}_plot'), obj(f'{bid}_lot')
        w = plot['w'] + 3.0
        n = root['stages']
        objs, labels = [], []
        for k in range(n + 1):
            M = Matrix.Translation(((k - n / 2) * w, 0, 0)) @ Tr
            objs.append((plot, M))
            objs.append((lot if k == 0 else obj(f'{bid}_s{k}'), M))
            labels.append((f'S{k}', ((k - n / 2) * w, 0.05, plot['d'] / 2 + 1.6), 1.2))
        render(objs, os.path.join(out, f'preview_town_biz_{bid}.png'), res=(int(1800 * S), int(560 * S)),
               samples=args.samples, threads=args.threads, ground=((0.42, 0.68, 0.3, 1), 0.0), labels=labels,
               fit_margin=2.0)

    def town_objs(stage_of, fences=True):
        objs = []
        for d in range(6):
            for suf in ('ground', 'water', 'static') + (('fence',) if fences else ()):
                o = obj(f'd{d}_{suf}')
                if o:
                    objs.append((o, Matrix.Identity(4)))
            pe = obj(f'd{d}_props')
            inst = pe['instances'].to_dict() if pe else {}
            for name, a in inst.items():
                a = list(a)
                for i in range(0, len(a), 5):
                    x, y, z, yaw, s = a[i:i + 5]
                    M = (Matrix.Translation((x, -z, y)) @ Matrix.Rotation(math.radians(yaw), 4, 'Z')
                         @ Matrix.Scale(s, 4))
                    objs.append((props[name], M))
        for bid, root in roots.items():
            k = stage_of(bid, root)
            objs.append((obj(f'{bid}_plot'), Matrix.Identity(4)))
            objs.append((obj(f'{bid}_lot') if k == 0 else obj(f'{bid}_s{k}'), Matrix.Identity(4)))
        m = obj('markers')
        if m:
            for c in m.children:
                if c.name.startswith('pad_'):
                    objs.append((props['prop_pad'], c.matrix_world.copy()))
                if c.name == 'play_stop':
                    objs.append((props['prop_playstop'], c.matrix_world.copy()))
        return objs

    if want('town'):
        objs = town_objs(lambda bid, r: r['stages'], fences=False)
        render(objs, os.path.join(out, 'preview_town_overview.png'), res=(int(1800 * S), int(1000 * S)),
               samples=args.samples, threads=args.threads,
               cam=dict(target=(0, 0, -12), yaw=0, pitch=52, dist=150, lens=40))
    if want('gameplay'):
        start = {'stand': 1}
        objs = town_objs(lambda bid, r: start.get(bid, 0), fences=True)
        cam = dict(target=(0, 0.9, 5.5), yaw=0, pitch=50, dist=19, lens=28)
        render(objs, os.path.join(out, 'preview_town_gameplay_desktop.png'), res=(int(1280 * S), int(720 * S)),
               samples=args.samples, threads=args.threads, cam=cam)
        render(objs, os.path.join(out, 'preview_town_gameplay_mobile.png'), res=(int(563 * S), int(1218 * S)),
               samples=args.samples, threads=args.threads, cam=dict(cam, lens=22, dist=21))
    if want('mid'):
        mid = {'stand': 4, 'truck': 3, 'fastFood': 2, 'driveThru': 1}
        objs = town_objs(lambda bid, r: mid.get(bid, 0), fences=True)
        render(objs, os.path.join(out, 'preview_town_mid.png'), res=(int(1600 * S), int(900 * S)),
               samples=args.samples, threads=args.threads,
               cam=dict(target=(14, 0, -2), yaw=-18, pitch=40, dist=46, lens=35))
