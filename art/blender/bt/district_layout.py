"""District 1 'Burger Street' layout, read from src/config/district1.json (the single source of truth).

Rects in the json are [cx, cz, w, d]; `R()` turns them into dicts with x0/x1/z0/z1. Helpers return business-local
coordinates (origin = business rect centre, y 0, front +z).
"""
import json
import os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
PATH = os.environ.get('BT_DISTRICT_JSON') or os.path.join(ROOT, 'src', 'config', 'district1.json')
with open(PATH) as fh:
    D = json.load(fh)

BX0, BZ0, BX1, BZ1 = D['bounds']
WALL = D['wall']
WALL_H, WALL_T = WALL['height'], WALL['thick']
GATE = WALL['gate']   # main south gate [x0, x1]
RUN = D['runPad']
WH = D['warehouse']
BIZ = D['businesses']
GLOBAL_PADS = D['globalPads']
PAD_SIZE = D['padSize']
IDS = ('burgerStand', 'fries', 'lemonade', 'donut')


def R(r):
    cx, cz, w, d = r
    return dict(cx=cx, cz=cz, w=w, d=d, x0=cx - w / 2, x1=cx + w / 2, z0=cz - d / 2, z1=cz + d / 2)


def local(bid, pt):
    """World (x, z) -> business-local (x, z)."""
    r = BIZ[bid]['rect']
    return pt[0] - r[0], pt[1] - r[1]


def pads():
    """Every floor pad as (name, cx, cz, w, d) in world space (for clearance checks)."""
    out = []
    for bid, B in BIZ.items():
        w, d = PAD_SIZE[B['kind']]
        for i, (x, z) in enumerate(B.get('pads', [])):
            out.append((f'{bid}_pad{i}', x, z, w, d))
        if 'buyPad' in B:
            out.append((f'{bid}_buy', B['buyPad'][0], B['buyPad'][1], w, d))
    w, d = PAD_SIZE['big']
    for k, (x, z) in GLOBAL_PADS.items():
        out.append((f'global_{k}', x, z, w, d))
    out.append(('run', RUN['pos'][0], RUN['pos'][1], 2 * RUN['r'], 2 * RUN['r']))
    return out


SIDES = ('north', 'south', 'west', 'east')


def _span(g):
    for k in ('span', 'range', 'gap', 'x', 'z'):
        if k in g and isinstance(g[k], (list, tuple)) and len(g[k]) == 2:
            return float(min(g[k])), float(max(g[k]))
    c = next((g[k] for k in ('center', 'at', 'pos', 'c') if k in g), None)
    w = next((g[k] for k in ('width', 'w', 'size') if k in g), None)
    if c is not None and w is not None:
        if isinstance(c, (list, tuple)):   # [x, z] point on the wall line
            side = g.get('side', '')
            c = c[0] if side in ('north', 'south') else c[1]
        return float(c) - w / 2, float(c) + w / 2
    raise ValueError(f'district1.json wall.gates: cannot read a span from {g}')


def wall_gaps():
    """Every wall gap as {side: [(a, b), ...]} (a/b = x along north/south walls, z along west/east walls).
    `wall.gate` = the main south gate; `wall.gates` (optional) = extra gaps, read tolerantly: a list of
    {side, span|range|gap: [a, b]} or {side, center|at: a or [x, z], width}, or a dict keyed by name with those
    values, or a dict {side: [[a, b], ...]}."""
    out = {k: [] for k in SIDES}
    out['south'].append((float(GATE[0]), float(GATE[1])))
    gs = WALL.get('gates')
    if not gs:
        return out
    items = []
    if isinstance(gs, dict) and all(k in SIDES for k in gs):
        for side, lst in gs.items():
            lst = [lst] if lst and not isinstance(lst[0], (list, tuple, dict)) else lst
            for g in lst:
                items.append(dict(g, side=side) if isinstance(g, dict) else {'side': side, 'span': g})
    else:
        for name, g in (gs.items() if isinstance(gs, dict) else enumerate(gs)):
            items.append(g)
    for g in items:
        side = str(g.get('side', g.get('wall', ''))).lower()
        side = {'s': 'south', 'n': 'north', 'w': 'west', 'e': 'east', '+z': 'south', '-z': 'north',
                '-x': 'west', '+x': 'east'}.get(side, side)
        if side not in SIDES:
            raise ValueError(f'district1.json wall.gates: unknown side in {g}')
        a, b = _span(g)
        if side == 'south' and abs(a - GATE[0]) < 1e-6 and abs(b - GATE[1]) < 1e-6:
            continue
        out[side].append((a, b))
    for k in out:
        out[k].sort()
    return out
