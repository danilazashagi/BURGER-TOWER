"""Burger Plaza layout (single source of truth for plaza.glb, mini.glb previews and LAYOUT.json).

Game space, metres: x right, y up, +z = south = camera side. Every zone is the same 50 x 42 m template (wall centre
lines at local x +-25, z +-21): a 7 m N-S spine, a 6.5 m E-W cross walkway, a 7.35 m south promenade, four 12 x 12 big
slots and four 5 x 5 mini slots; pads sit on the walkway right in front (south) of each lot. Zones 1-2 share a wall
(it sinks when zone 2 opens); zones 3/4 are side islands of zone 2 and zones 5/6 are stacked north, joined by bridges.
"""
import json
import math

HX, HZ = 25.0, 21.0          # wall centre lines (local)
WALL_T, WALL_H = 1.3, 0.8
INNER = (HX - WALL_T / 2, HZ - WALL_T / 2)   # walkable half extents 24.35 x 20.35
SPINE = 3.5                  # half width
CROSS = (-6.5, 0.0)          # local z range
PROM = (13.0, INNER[1])      # local z range
BRIDGE_W = 6.5
BIG, MINI = 12.0, 5.0
PAD_BIG, PAD_MINI = (4.2, 3.0), (3.0, 2.3)
LOT_Y = 0.16                 # lot plate top above the plaza floor (business roots sit here)

SLOTS_BIG = {'NW': (-11.0, -13.0), 'NE': (11.0, -13.0), 'SW': (-11.0, 6.5), 'SE': (11.0, 6.5)}
SLOTS_MINI = {'NWm': (-21.0, -9.5), 'NEm': (21.0, -9.5), 'SWm': (-21.0, 10.0), 'SEm': (21.0, 10.0)}

# zone: centre, entrance side, palette, floor tile, slot -> business id (None = garden)
ZONES = {
    1: dict(name='BURGER STREET', c=(0.0, -4.0), enter='S', level=5, tile='pave',
            col=dict(wall='#f2553f', wall_d='#df4532', cap='#ffb08a', ball='#ffc928', floor='#ffd9b3',
                     walk='#fff3e2', lot='#fffaf2', field='#ffe8cc', rim='#f6d2ad', edge='#f1c9a0', side='#f3e2c8'),
            big={'SW': 'stand', 'SE': 'truck', 'NW': 'burgerJoint', 'NE': None},
            mini={'SWm': 'soda', 'SEm': 'hotdog', 'NWm': 'popcorn', 'NEm': 'icecream'}),
    2: dict(name='DINER BOULEVARD', c=(0.0, -46.0), enter='S', level=21, tile='pave',
            col=dict(wall='#22c0ad', wall_d='#18a997', cap='#9bf0e2', ball='#ff5a6e', floor='#a9e9d8',
                     walk='#f0fbf7', lot='#f8fffd', field='#d6f5ec', rim='#b6e6d8', edge='#9fdccb', side='#e1f3ec'),
            big={'SW': 'fastFood', 'SE': 'cafe', 'NW': 'driveThru', 'NE': None},
            mini={'SWm': 'coffee', 'SEm': 'shake', 'NWm': 'donut', 'NEm': 'cotton'}),
    3: dict(name='PIAZZA', c=(58.0, -46.0), enter='W', level=41, tile='herring',
            col=dict(wall='#e0703e', wall_d='#c95c34', cap='#ffc79a', ball='#3fae4f', floor='#ffd6a6',
                     walk='#fff6e6', lot='#fffaf0', field='#ffebcd', rim='#f2cc9c', edge='#e9bd88', side='#f5e1c4'),
            big={'NW': 'premiumHouse', 'SW': 'pizza', 'NE': 'bakery', 'SE': None},
            mini={'NWm': 'juice', 'SWm': 'gelato', 'NEm': 'pretzel', 'SEm': None}),
    4: dict(name='HARBOUR MARKET', c=(-58.0, -46.0), enter='E', level=61, tile='pave',
            col=dict(wall='#3d84dc', wall_d='#2f70c4', cap='#ffd23f', ball='#ffd23f', floor='#cfe4fb',
                     walk='#f5f9ff', lot='#fbfdff', field='#e2eefc', rim='#bcd5f2', edge='#a9c6ea', side='#e3ecf6'),
            big={'NE': 'factory', 'SE': 'noodle', 'NW': 'taco', 'SW': None},
            mini={'NEm': 'fries', 'SEm': 'smoothie', 'NWm': 'churro', 'SWm': None}),
    5: dict(name='SKYLINE', c=(0.0, -96.0), enter='S', level=81, tile='bigtile',
            col=dict(wall='#f2f6fb', wall_d='#e2e9f2', cap='#5be6ff', ball='#5be6ff', floor='#d3f3fc',
                     walk='#ffffff', lot='#ffffff', field='#e8fbff', rim='#bdeaf6', edge='#a6dff0', side='#e6f2f7'),
            big={'NW': 'franchise', 'NE': 'skyLounge', 'SW': None, 'SE': None},
            mini={'SWm': 'bubbletea', 'SEm': 'roboVend', 'NWm': 'froyo', 'NEm': None}),
    6: dict(name='GRAND PIER', c=(0.0, -146.0), enter='S', level=101, tile='planks',
            col=dict(wall='#a88cf2', wall_d='#9677e6', cap='#ffd257', ball='#ffd257', floor='#f6dcb9',
                     walk='#fff6fb', lot='#fffcff', field='#f3eaff', rim='#dccdf5', edge='#cdb9f0', side='#efe5f8'),
            big={'NW': 'burgerPier', 'NE': 'goldTower', 'SW': None, 'SE': None},
            mini={'SWm': 'waffle', 'SEm': 'candyApple', 'NWm': 'lemonade', 'NEm': None}),
}
# which zone each zone is entered from (gate lives on zone n's side)
FROM = {2: 1, 3: 2, 4: 2, 5: 2, 6: 5}
PIER = dict(x0=-4.5, z0=17.0, x1=4.5, z1=25.6)      # south pier (Play stop)
PLAY_STOP = (0.0, 21.6)
SPAWN = (0.0, 12.5)


def wz(n, lx, lz):
    cx, cz = ZONES[n]['c']
    return (cx + lx, cz + lz)


def pad_of(kind, lx, lz):
    """Pad centre (local) in front (+z) of a lot."""
    w, d = PAD_BIG if kind == 'big' else PAD_MINI
    S = BIG if kind == 'big' else MINI
    gap = 0.8 if kind == 'big' else 0.7
    return lx, lz + S / 2 + gap + d / 2


def queue_of(kind, k):
    """Customer queue spots, lot-local (x, z, yaw facing -z). Big: in front of the door (biz TA keeps x -1..1,
    z 0.3..3.2 clear); mini: front-left of the lot (mini models keep x -1.5..0, z 0.6..2.5 clear)."""
    if kind == 'big':
        return [(0.0, 0.9), (0.35, 1.8), (-0.25, 2.7)][k]
    return [(-0.75, 1.0), (-0.95, 1.75), (-0.65, 2.45)][k]


def bridges():
    """Walkable bridge rects (world) keyed by the zone they lead to."""
    out = {}
    for n, src in FROM.items():
        if n == 2:
            continue
        Z = ZONES[n]
        cx, cz = Z['c']
        if Z['enter'] in ('W', 'E'):
            s = -1 if Z['enter'] == 'W' else 1          # side of zone n facing the source
            xa, xb = sorted((cx + s * HX, ZONES[src]['c'][0] - s * HX))
            z0, z1 = cz + CROSS[0], cz + CROSS[1]
            out[n] = dict(x0=xa, z0=z0, x1=xb, z1=z1)
        else:
            za, zb = cz + HZ, ZONES[src]['c'][1] - HZ
            out[n] = dict(x0=-BRIDGE_W / 2, z0=za, x1=BRIDGE_W / 2, z1=zb)
    return out


def gate_of(n):
    """Gate line of zone n (world): centre x, z, axis ('x' = gate runs along x), half opening."""
    Z = ZONES[n]
    cx, cz = Z['c']
    if Z['enter'] == 'S':
        return cx, cz + HZ, 'x', SPINE + 0.65
    s = -1 if Z['enter'] == 'W' else 1
    return cx + s * HX, cz + (CROSS[0] + CROSS[1]) / 2, 'z', BRIDGE_W / 2 + 0.65


def lots():
    out = {}
    for n, Z in ZONES.items():
        for slot, bid in Z['big'].items():
            if bid:
                x, z = wz(n, *SLOTS_BIG[slot])
                out[bid] = dict(x=x, z=z, w=BIG, d=BIG, kind='big', zone=n, slot=slot)
        for slot, bid in Z['mini'].items():
            if bid:
                x, z = wz(n, *SLOTS_MINI[slot])
                out[bid] = dict(x=x, z=z, w=MINI, d=MINI, kind='mini', zone=n, slot=slot)
    return out


def gardens():
    out = []
    for n, Z in ZONES.items():
        for slot, bid in Z['big'].items():
            if not bid:
                out.append((n, 'big', slot) + wz(n, *SLOTS_BIG[slot]))
        for slot, bid in Z['mini'].items():
            if not bid:
                out.append((n, 'mini', slot) + wz(n, *SLOTS_MINI[slot]))
    return out


def pads():
    out = {}
    for bid, L in lots().items():
        Z = ZONES[L['zone']]
        lx, lz = L['x'] - Z['c'][0], L['z'] - Z['c'][1]
        px, pz = pad_of(L['kind'], lx, lz)
        w, d = PAD_BIG if L['kind'] == 'big' else PAD_MINI
        x, z = wz(L['zone'], px, pz)
        out[bid] = dict(x=x, z=z, w=w, d=d)
    return out


def zone_bounds(n):
    cx, cz = ZONES[n]['c']
    return dict(x0=cx - INNER[0], z0=cz - INNER[1], x1=cx + INNER[0], z1=cz + INNER[1])


def zone_camera(n):
    """Starting camera-focus clamp (programmer tunes): the zone inset 8 m in x, plus the pier for zone 1."""
    b = zone_bounds(n)
    return dict(x0=b['x0'] + 8, z0=b['z0'] + 2, x1=b['x1'] - 8, z1=b['z1'] + (6.0 if n == 1 else 2.0))


def layout():
    q = {}
    for bid, L in lots().items():
        q[bid] = [dict(zip(('x', 'z'), (L['x'] + a, L['z'] + b)), yaw=180) for a, b in
                  (queue_of(L['kind'], k) for k in range(3))]
    return dict(
        units='1 u = 1 m; three.js space; +z = south = camera side; camera looks north',
        lot_top_y=LOT_Y,
        zones=[dict(n=n, name=Z['name'], opens_level=Z['level'], centre=dict(x=Z['c'][0], z=Z['c'][1]),
                    enter=Z['enter'], from_zone=FROM.get(n), bounds=zone_bounds(n), camera=zone_camera(n))
               for n, Z in ZONES.items()],
        lots=lots(), pads=pads(), queues=q,
        bridges={str(k): v for k, v in bridges().items()}, pier=PIER,
        gates={str(n): dict(zip(('x', 'z', 'axis', 'half_open'), gate_of(n))) for n in FROM},
        gardens=[dict(zone=g[0], kind=g[1], slot=g[2], x=g[3], z=g[4]) for g in gardens()],
        spawn=dict(x=SPAWN[0], z=SPAWN[1], yaw=180), play_stop=dict(x=PLAY_STOP[0], z=PLAY_STOP[1]),
        rules=dict(big_footprint_max=11.0, mini_footprint_max=4.4, big_queue_clear='lot-local x -1..1, z 0.3..3.2',
                   big_max_h=14.0, landmark_max_h=20.0,
                   note='Business roots sit at (lot.x, lot_top_y, lot.z), facing +z (south, toward the pad).'),
    )


if __name__ == '__main__':
    import sys
    print(json.dumps(layout(), indent=1)) if len(sys.argv) < 2 else json.dump(layout(), open(sys.argv[1], 'w'),
                                                                               indent=1)
