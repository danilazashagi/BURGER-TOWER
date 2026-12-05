// Burger Plaza layout (game copy of the plaza TA's LAYOUT.json, generated from art/blender/bt/plaza_layout.py;
// the game never reads the art scratchpad). Six walled zones on calm water joined by bridges, the arrival pier and
// the Play stop south of zone 1. 1 u = 1 m, +z = south = camera side, the camera looks north:
//
//                 zone 6 Grand Pier (0, −146)
//                 zone 5 Skyline    (0, −96)
//   zone 4 (−58, −46)  zone 2 Diner Blvd (0, −46)  zone 3 (58, −46)
//                 zone 1 Burger Street (0, −4)
//                 pier + Play stop (z 17 … 25.6)
//
// Each zone after the first opens through one gate in its wall toward `from` (zone 2: the whole shared wall with
// zone 1). plaza.glb empties (`lot_<id>`, `pad_<id>`, `queue_<id>_<k>`, `zone<n>_bounds` / `_camera` / `_gate`,
// `bridge_<n>`, `pier`, `spawn`, `play_stop`) and root extras (colliders, gateColliders, walkExtra) override these.

import { BUSINESSES, type BusinessId, type BusinessKind } from './economy';
import { TOWN, type ZoneId } from './town';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1 (z0 = north)

export interface LotSpec { id: BusinessId; zone: ZoneId; kind: BusinessKind; x: number; z: number; w: number; d: number }
export interface PadSpec { x: number; z: number; w: number; d: number }
export interface WallRun { zone: ZoneId; x0: number; z0: number; x1: number; z1: number }
export interface DecorSpec { zone: ZoneId; kind: 'planter' | 'garden'; x: number; z: number; r: number }
/** Gate of a zone: centre on the wall line, `axis` = the direction the wall runs, `half` = half the opening. */
export interface GateSpec { x: number; z: number; axis: 'x' | 'z'; half: number; from: ZoneId; run: WallRun; board: { x: number; z: number }; tagY: number }
/** Walkable rect over the water (bridge / pier); usable once `zone`'s source zone is open (pier: zone 1). */
export interface WalkExtra { name: string; zone: ZoneId; rect: Rect; axis: 'x' | 'z' }

export interface ZoneLayout {
  id: ZoneId;
  /** Outer rect (bounds + the wall). */
  rect: Rect;
  /** Walkable rect (inside the wall faces). */
  bounds: Rect;
  /** Camera focus clamp. */
  camera: Rect;
  gate: GateSpec | null;
}

const ZONE_DATA: ReadonlyArray<{ id: ZoneId; from: ZoneId | 0; bounds: Rect; camera: Rect }> = [
  { id: 1, from: 0, bounds: [-24.35, -24.35, 24.35, 16.35], camera: [-16.35, -22.35, 16.35, 22.35] },
  { id: 2, from: 1, bounds: [-24.35, -66.35, 24.35, -25.65], camera: [-16.35, -64.35, 16.35, -23.65] },
  { id: 3, from: 2, bounds: [33.65, -66.35, 82.35, -25.65], camera: [41.65, -64.35, 74.35, -23.65] },
  { id: 4, from: 2, bounds: [-82.35, -66.35, -33.65, -25.65], camera: [-74.35, -64.35, -41.65, -23.65] },
  { id: 5, from: 2, bounds: [-24.35, -116.35, 24.35, -75.65], camera: [-16.35, -114.35, 16.35, -73.65] },
  { id: 6, from: 5, bounds: [-24.35, -166.35, 24.35, -125.65], camera: [-16.35, -164.35, 16.35, -123.65] },
];
const GATES: Partial<Record<ZoneId, { x: number; z: number; axis: 'x' | 'z'; half: number }>> = {
  2: { x: 0, z: -25, axis: 'x', half: 4.15 },
  3: { x: 33, z: -49.25, axis: 'z', half: 3.9 },
  4: { x: -33, z: -49.25, axis: 'z', half: 3.9 },
  5: { x: 0, z: -75, axis: 'x', half: 4.15 },
  6: { x: 0, z: -125, axis: 'x', half: 4.15 },
};
const EXTRAS: ReadonlyArray<{ name: string; zone: ZoneId; rect: Rect }> = [
  { name: 'bridge_3', zone: 3, rect: [25, -52.5, 33, -46] },
  { name: 'bridge_4', zone: 4, rect: [-33, -52.5, -25, -46] },
  { name: 'bridge_5', zone: 5, rect: [-3.25, -75, 3.25, -67] },
  { name: 'bridge_6', zone: 6, rect: [-3.25, -125, 3.25, -117] },
  { name: 'pier', zone: 1, rect: [-4.5, 17, 4.5, 25.6] },
];
/** lot [x, z, w, d] (root at lot top y 0.16, facing +z), pad [x, z, w, d], queue points (customers face north). */
const LOTS: Record<BusinessId, { lot: [number, number, number, number]; pad: [number, number, number, number]; queue: Array<[number, number]> }> = {
  stand: { lot: [-11, 2.5, 12, 12], pad: [-11, 10.8, 4.2, 3], queue: [[-11, 3.4], [-10.65, 4.3], [-11.25, 5.2]] },
  truck: { lot: [11, 2.5, 12, 12], pad: [11, 10.8, 4.2, 3], queue: [[11, 3.4], [11.35, 4.3], [10.75, 5.2]] },
  burgerJoint: { lot: [-11, -17, 12, 12], pad: [-11, -8.7, 4.2, 3], queue: [[-11, -16.1], [-10.65, -15.2], [-11.25, -14.3]] },
  soda: { lot: [-21, 6, 5, 5], pad: [-21, 10.35, 3, 2.3], queue: [[-21.75, 7], [-21.95, 7.75], [-21.65, 8.45]] },
  hotdog: { lot: [21, 6, 5, 5], pad: [21, 10.35, 3, 2.3], queue: [[20.25, 7], [20.05, 7.75], [20.35, 8.45]] },
  popcorn: { lot: [-21, -13.5, 5, 5], pad: [-21, -9.15, 3, 2.3], queue: [[-21.75, -12.5], [-21.95, -11.75], [-21.65, -11.05]] },
  icecream: { lot: [21, -13.5, 5, 5], pad: [21, -9.15, 3, 2.3], queue: [[20.25, -12.5], [20.05, -11.75], [20.35, -11.05]] },
  fastFood: { lot: [-11, -39.5, 12, 12], pad: [-11, -31.2, 4.2, 3], queue: [[-11, -38.6], [-10.65, -37.7], [-11.25, -36.8]] },
  cafe: { lot: [11, -39.5, 12, 12], pad: [11, -31.2, 4.2, 3], queue: [[11, -38.6], [11.35, -37.7], [10.75, -36.8]] },
  driveThru: { lot: [-11, -59, 12, 12], pad: [-11, -50.7, 4.2, 3], queue: [[-11, -58.1], [-10.65, -57.2], [-11.25, -56.3]] },
  coffee: { lot: [-21, -36, 5, 5], pad: [-21, -31.65, 3, 2.3], queue: [[-21.75, -35], [-21.95, -34.25], [-21.65, -33.55]] },
  shake: { lot: [21, -36, 5, 5], pad: [21, -31.65, 3, 2.3], queue: [[20.25, -35], [20.05, -34.25], [20.35, -33.55]] },
  donut: { lot: [-21, -55.5, 5, 5], pad: [-21, -51.15, 3, 2.3], queue: [[-21.75, -54.5], [-21.95, -53.75], [-21.65, -53.05]] },
  cotton: { lot: [21, -55.5, 5, 5], pad: [21, -51.15, 3, 2.3], queue: [[20.25, -54.5], [20.05, -53.75], [20.35, -53.05]] },
  premiumHouse: { lot: [47, -59, 12, 12], pad: [47, -50.7, 4.2, 3], queue: [[47, -58.1], [47.35, -57.2], [46.75, -56.3]] },
  pizza: { lot: [47, -39.5, 12, 12], pad: [47, -31.2, 4.2, 3], queue: [[47, -38.6], [47.35, -37.7], [46.75, -36.8]] },
  bakery: { lot: [69, -59, 12, 12], pad: [69, -50.7, 4.2, 3], queue: [[69, -58.1], [69.35, -57.2], [68.75, -56.3]] },
  juice: { lot: [37, -55.5, 5, 5], pad: [37, -51.15, 3, 2.3], queue: [[36.25, -54.5], [36.05, -53.75], [36.35, -53.05]] },
  gelato: { lot: [37, -36, 5, 5], pad: [37, -31.65, 3, 2.3], queue: [[36.25, -35], [36.05, -34.25], [36.35, -33.55]] },
  pretzel: { lot: [79, -55.5, 5, 5], pad: [79, -51.15, 3, 2.3], queue: [[78.25, -54.5], [78.05, -53.75], [78.35, -53.05]] },
  factory: { lot: [-47, -59, 12, 12], pad: [-47, -50.7, 4.2, 3], queue: [[-47, -58.1], [-46.65, -57.2], [-47.25, -56.3]] },
  noodle: { lot: [-47, -39.5, 12, 12], pad: [-47, -31.2, 4.2, 3], queue: [[-47, -38.6], [-46.65, -37.7], [-47.25, -36.8]] },
  taco: { lot: [-69, -59, 12, 12], pad: [-69, -50.7, 4.2, 3], queue: [[-69, -58.1], [-68.65, -57.2], [-69.25, -56.3]] },
  fries: { lot: [-37, -55.5, 5, 5], pad: [-37, -51.15, 3, 2.3], queue: [[-37.75, -54.5], [-37.95, -53.75], [-37.65, -53.05]] },
  smoothie: { lot: [-37, -36, 5, 5], pad: [-37, -31.65, 3, 2.3], queue: [[-37.75, -35], [-37.95, -34.25], [-37.65, -33.55]] },
  churro: { lot: [-79, -55.5, 5, 5], pad: [-79, -51.15, 3, 2.3], queue: [[-79.75, -54.5], [-79.95, -53.75], [-79.65, -53.05]] },
  franchise: { lot: [-11, -109, 12, 12], pad: [-11, -100.7, 4.2, 3], queue: [[-11, -108.1], [-10.65, -107.2], [-11.25, -106.3]] },
  skyLounge: { lot: [11, -109, 12, 12], pad: [11, -100.7, 4.2, 3], queue: [[11, -108.1], [11.35, -107.2], [10.75, -106.3]] },
  bubbletea: { lot: [-21, -86, 5, 5], pad: [-21, -81.65, 3, 2.3], queue: [[-21.75, -85], [-21.95, -84.25], [-21.65, -83.55]] },
  roboVend: { lot: [21, -86, 5, 5], pad: [21, -81.65, 3, 2.3], queue: [[20.25, -85], [20.05, -84.25], [20.35, -83.55]] },
  froyo: { lot: [-21, -105.5, 5, 5], pad: [-21, -101.15, 3, 2.3], queue: [[-21.75, -104.5], [-21.95, -103.75], [-21.65, -103.05]] },
  burgerPier: { lot: [-11, -159, 12, 12], pad: [-11, -150.7, 4.2, 3], queue: [[-11, -158.1], [-10.65, -157.2], [-11.25, -156.3]] },
  goldTower: { lot: [11, -159, 12, 12], pad: [11, -150.7, 4.2, 3], queue: [[11, -158.1], [11.35, -157.2], [10.75, -156.3]] },
  waffle: { lot: [-21, -136, 5, 5], pad: [-21, -131.65, 3, 2.3], queue: [[-21.75, -135], [-21.95, -134.25], [-21.65, -133.55]] },
  candyApple: { lot: [21, -136, 5, 5], pad: [21, -131.65, 3, 2.3], queue: [[20.25, -135], [20.05, -134.25], [20.35, -133.55]] },
  lemonade: { lot: [-21, -155.5, 5, 5], pad: [-21, -151.15, 3, 2.3], queue: [[-21.75, -154.5], [-21.95, -153.75], [-21.65, -153.05]] },
};
/** Unused slots: [zone, kind, x, z] (gardens). */
const GARDENS: ReadonlyArray<[ZoneId, 'big' | 'mini', number, number]> = [
  [1, 'big', 11, -17],
  [2, 'big', 11, -59],
  [3, 'big', 69, -39.5],
  [3, 'mini', 79, -36],
  [4, 'big', -69, -39.5],
  [4, 'mini', -79, -36],
  [5, 'big', -11, -89.5],
  [5, 'big', 11, -89.5],
  [5, 'mini', 21, -105.5],
  [6, 'big', -11, -139.5],
  [6, 'big', 11, -139.5],
  [6, 'mini', 21, -155.5],
];

const HALF_T = TOWN.wall.t / 2;

function buildLayout() {
  const zones: ZoneLayout[] = [];
  const walls: WallRun[] = [];
  const extras: WalkExtra[] = EXTRAS.map((e) => ({ ...e, rect: [...e.rect] as Rect, axis: e.name === 'pier' ? 'z' : e.rect[2] - e.rect[0] > e.rect[3] - e.rect[1] ? 'x' : 'z' }));
  for (const zd of ZONE_DATA) {
    const b = zd.bounds;
    const rect: Rect = [b[0] - HALF_T * 2, b[1] - HALF_T * 2, b[2] + HALF_T * 2, b[3] + HALF_T * 2];
    const g = GATES[zd.id];
    let gate: GateSpec | null = null;
    if (g && zd.from) {
      // zone 2: the whole shared wall with zone 1 is its gate
      const whole = zd.id === 2;
      const run: WallRun = g.axis === 'x'
        ? { zone: zd.id, x0: whole ? rect[0] + 0.05 : g.x - g.half - 0.35, z0: g.z, x1: whole ? rect[2] - 0.05 : g.x + g.half + 0.35, z1: g.z }
        : { zone: zd.id, x0: g.x, z0: g.z - g.half - 0.35, x1: g.x, z1: g.z + g.half + 0.35 };
      // board on the side of the zone it opens from
      const src = ZONE_DATA[zd.from - 1].bounds;
      const sx = (src[0] + src[2]) / 2, sz = (src[1] + src[3]) / 2;
      const board = g.axis === 'x' ? { x: g.x, z: g.z + Math.sign(sz - g.z) * 0.55 } : { x: g.x + Math.sign(sx - g.x) * 0.55, z: g.z };
      gate = { ...g, from: zd.from, run, board, tagY: g.axis === 'x' ? 3.8 : 3.4 };
    }
    zones.push({ id: zd.id, rect, bounds: [...b] as Rect, camera: [...zd.camera] as Rect, gate });
  }
  // static walls: each zone's perimeter on the wall centre line, minus its gate, the bridge / pier mouths and the
  // north wall of zone 1 (zone 2's gate)
  const holes = (zone: ZoneId, run: WallRun): Array<[number, number]> => {
    const along = run.z0 === run.z1 ? 'x' : 'z';
    const line = along === 'x' ? run.z0 : run.x0;
    const out: Array<[number, number]> = [];
    for (const e of extras) {
      const r = e.rect;
      if (along === 'x' && e.axis === 'z' && (Math.abs(r[1] - line) < 1.4 || Math.abs(r[3] - line) < 1.4)) out.push([r[0] - 0.35, r[2] + 0.35]);
      if (along === 'z' && e.axis === 'x' && (Math.abs(r[0] - line) < 1.4 || Math.abs(r[2] - line) < 1.4)) out.push([r[1] - 0.35, r[3] + 0.35]);
    }
    const g = zones[zone - 1].gate;
    if (g && g.axis === along && Math.abs((along === 'x' ? g.z : g.x) - line) < 0.5) out.push(along === 'x' ? [g.run.x0, g.run.x1] : [g.run.z0, g.run.z1]);
    return out.sort((a, b) => a[0] - b[0]);
  };
  for (const z of zones) {
    const r = z.rect, c = HALF_T;
    const edges: WallRun[] = [
      { zone: z.id, x0: r[0] + c, z0: r[1] + c, x1: r[2] - c, z1: r[1] + c },
      { zone: z.id, x0: r[0] + c, z0: r[3] - c, x1: r[2] - c, z1: r[3] - c },
      { zone: z.id, x0: r[0] + c, z0: r[1] + c, x1: r[0] + c, z1: r[3] - c },
      { zone: z.id, x0: r[2] - c, z0: r[1] + c, x1: r[2] - c, z1: r[3] - c },
    ];
    if (z.id === 1) edges.shift(); // zone 1's north wall = zone 2's gate
    for (const e of edges) {
      const along = e.z0 === e.z1 ? 'x' : 'z';
      let a = along === 'x' ? e.x0 : e.z0;
      const end = along === 'x' ? e.x1 : e.z1;
      for (const [h0, h1] of holes(z.id, e)) {
        if (h0 > a + 0.3) walls.push(along === 'x' ? { zone: z.id, x0: a, z0: e.z0, x1: h0, z1: e.z0 } : { zone: z.id, x0: e.x0, z0: a, x1: e.x0, z1: h0 });
        a = Math.max(a, h1);
      }
      if (end > a + 0.3) walls.push(along === 'x' ? { zone: z.id, x0: a, z0: e.z0, x1: end, z1: e.z0 } : { zone: z.id, x0: e.x0, z0: a, x1: e.x0, z1: end });
    }
  }
  const lots = {} as Record<BusinessId, LotSpec>;
  const pads = {} as Record<BusinessId, PadSpec>;
  const queues = {} as Record<BusinessId, Array<[number, number]>>;
  for (const b of BUSINESSES) {
    const L = LOTS[b.id];
    lots[b.id] = { id: b.id, zone: b.zone as ZoneId, kind: b.kind, x: L.lot[0], z: L.lot[1], w: L.lot[2], d: L.lot[3] };
    pads[b.id] = { x: L.pad[0], z: L.pad[1], w: L.pad[2], d: L.pad[3] };
    queues[b.id] = L.queue.map((q) => [q[0], q[1]] as [number, number]);
  }
  const decor: DecorSpec[] = GARDENS.map(([zone, kind, x, z]) => ({ zone, kind: 'garden', x, z, r: kind === 'big' ? 4.2 : 1.8 }));
  for (const z of zones) {
    const r = z.bounds;
    for (const [x, zz] of [[r[0] + 1.8, r[1] + 1.8], [r[2] - 1.8, r[1] + 1.8], [r[0] + 1.8, r[3] - 1.8], [r[2] - 1.8, r[3] - 1.8]]) decor.push({ zone: z.id, kind: 'planter', x, z: zz, r: 0.8 });
  }
  return {
    zones, walls, extras, lots, pads, queues, decor,
    spawn: { x: 0, z: 12.5 },
    playStop: { x: 0, z: 21.6 },
    /** Whole map [x0, z0, x1, z1] incl. a water margin (collision grid, water plane). */
    world: [-92, -176, 92, 34] as Rect,
  };
}

export const PLAZA_LAYOUT = buildLayout();
export type PlazaLayout = typeof PLAZA_LAYOUT;
