// Burger Plaza layout (game copy; the game never reads the art scratchpad). Same language as the approved concept
// renders: 50 m wide zones on one island, low walls, a 7 m spine walkway and 6.5–8 m cross walkways, 12 × 12 m
// big lots and 5 × 5 m mini lots on light rounded plates, the buy pad on the walkway in front (south, camera side)
// of each lot. Zones sit in a 3 × 2 grid around zone 1 so no lot is more than ≈ 75 m from the spawn:
//
//        x: −75 … −25      −25 … 25       25 … 75
//   z −64…−25:  zone 5      zone 2         zone 6
//   z −25… 17:  zone 3      zone 1 (spawn) zone 4
//
// A wall between two zones belongs to the higher zone (its gate segments sink when it opens), so the plaza becomes
// one open square as zones open. plaza.glb empties (`lot_<id>`, `pad_<id>`, `queue_<id>_<k>`, `zone<n>_bounds`,
// `zone<n>_camera`, `spawn`, `play_stop`) override these values at runtime.

import { BUSINESSES, type BusinessId, type BusinessKind } from './economy';
import { TOWN, type ZoneId } from './town';

export type Rect = [number, number, number, number]; // x0, z0, x1, z1 (z0 = north)

export interface LotSpec { id: BusinessId; zone: ZoneId; kind: BusinessKind; x: number; z: number; w: number; d: number }
export interface PadSpec { x: number; z: number; w: number; d: number }
export interface WallRun { zone: ZoneId; x0: number; z0: number; x1: number; z1: number }
export interface DecorSpec { zone: ZoneId; kind: 'planter' | 'garden'; x: number; z: number; r: number }

export interface ZoneLayout {
  id: ZoneId;
  rect: Rect;
  /** Walkable rect (inside the wall faces). */
  bounds: Rect;
  /** Camera focus clamp. */
  camera: Rect;
  /** Walkways [rects] (placeholder paving). */
  walks: Rect[];
  /** Zones this one shares a wall with that open before it (the gate edges sink when this one opens). */
  gates: Array<{ from: ZoneId; run: WallRun }>;
  /** Lock board point (gate centre toward the earlier zone). */
  board: { x: number; z: number };
}

const W = 50;
const HALF_T = TOWN.wall.t / 2;
/** Zone grid: column centre x, row band (0 = south). */
const GRID: Record<ZoneId, { cx: number; row: 0 | 1 }> = {
  1: { cx: 0, row: 0 }, 2: { cx: 0, row: 1 }, 3: { cx: -50, row: 0 }, 4: { cx: 50, row: 0 }, 5: { cx: -50, row: 1 }, 6: { cx: 50, row: 1 },
};
/** Row bands: south / north edge, lot row centres (c1 south, c2 north), walkways W1 (south) and W2. */
const BANDS = [
  { zS: 17, zN: -25, c1: 2.5, c2: -17, w1: [9, 17], w2: [-10.5, -4] },
  { zS: -25, zN: -64, c1: -38, c2: -57.5, w1: [-31.5, -25], w2: [-51, -44.5] },
] as const;

type Slot = 'B1' | 'B2' | 'B3' | 'B4' | 'M1' | 'M2' | 'M3' | 'M4';
/** Business → lot slot. B = big (cx ∓ 11, c1 / c2), M = mini (cx ∓ 21.5, the south half of the row). Earliest unlocks sit nearest the gate. */
const SLOTS: Record<BusinessId, Slot> = {
  stand: 'B1', truck: 'B2', burgerJoint: 'B3', soda: 'M1', hotdog: 'M2', popcorn: 'M3', icecream: 'M4',
  fastFood: 'B1', cafe: 'B2', driveThru: 'B3', coffee: 'M1', shake: 'M2', donut: 'M3', cotton: 'M4',
  premiumHouse: 'B2', pizza: 'B4', bakery: 'B1', juice: 'M2', gelato: 'M4', pretzel: 'M1',
  factory: 'B1', noodle: 'B3', taco: 'B2', fries: 'M1', smoothie: 'M3', churro: 'M2',
  franchise: 'B2', skyLounge: 'B1', bubbletea: 'M2', roboVend: 'M4', froyo: 'M1',
  burgerPier: 'B1', goldTower: 'B3', waffle: 'M1', candyApple: 'M3', lemonade: 'M2',
};

function slotPos(zone: ZoneId, slot: Slot): { x: number; z: number; kind: BusinessKind } {
  const g = GRID[zone], b = BANDS[g.row];
  const left = slot.endsWith('1') || slot.endsWith('3');
  const south = slot.endsWith('1') || slot.endsWith('2');
  const c = south ? b.c1 : b.c2;
  if (slot[0] === 'B') return { x: g.cx + (left ? -11 : 11), z: c, kind: 'big' };
  return { x: g.cx + (left ? -21.5 : 21.5), z: c + 3.5, kind: 'mini' };
}

function buildLayout() {
  const zones: ZoneLayout[] = [];
  const rectOf = (id: ZoneId): Rect => { const g = GRID[id], b = BANDS[g.row]; return [g.cx - W / 2, b.zN, g.cx + W / 2, b.zS]; };
  const ids: ZoneId[] = [1, 2, 3, 4, 5, 6];
  const walls: WallRun[] = [];
  for (const id of ids) {
    const r = rectOf(id), g = GRID[id], b = BANDS[g.row];
    const gates: ZoneLayout['gates'] = [];
    // edges: N, S, W, E — shared with a lower zone = this zone's gate; shared with a higher zone = that zone's gate;
    // no neighbour = this zone's static outer wall
    const edges: Array<{ run: WallRun; other: ZoneId | null }> = [];
    const find = (x: number, z: number): ZoneId | null => ids.find((o) => { const q = rectOf(o); return x > q[0] && x < q[2] && z > q[1] && z < q[3]; }) ?? null;
    const cx = (r[0] + r[2]) / 2, cz = (r[1] + r[3]) / 2;
    edges.push({ run: { zone: id, x0: r[0], z0: r[1], x1: r[2], z1: r[1] }, other: find(cx, r[1] - 1) });
    edges.push({ run: { zone: id, x0: r[0], z0: r[3], x1: r[2], z1: r[3] }, other: find(cx, r[3] + 1) });
    edges.push({ run: { zone: id, x0: r[0], z0: r[1], x1: r[0], z1: r[3] }, other: find(r[0] - 1, cz) });
    edges.push({ run: { zone: id, x0: r[2], z0: r[1], x1: r[2], z1: r[3] }, other: find(r[2] + 1, cz) });
    for (const e of edges) {
      if (e.other === null) walls.push(e.run);
      else if (e.other < id) gates.push({ from: e.other, run: e.run });
    }
    gates.sort((a, c) => a.from - c.from);
    const primary = gates.length ? gates[gates.length - 1] : null; // the gate toward the zone that opened last before it
    const pr = primary?.run;
    const board = pr ? { x: (pr.x0 + pr.x1) / 2, z: (pr.z0 + pr.z1) / 2 } : { x: cx, z: cz };
    const bounds: Rect = [r[0] + HALF_T + 0.1, r[1] + HALF_T + 0.1, r[2] - HALF_T - 0.1, r[3] - HALF_T - 0.1];
    const walks: Rect[] = [
      [g.cx - 3.5, r[1] + HALF_T, g.cx + 3.5, r[3] - HALF_T],
      [r[0] + HALF_T, b.w1[0], r[2] - HALF_T, b.w1[1] - (g.row === 1 ? 0 : HALF_T)],
      [r[0] + HALF_T, b.w2[0], r[2] - HALF_T, b.w2[1]],
    ];
    zones.push({ id, rect: r, bounds, camera: [r[0] + 6, r[1] + 4, r[2] - 6, r[3] - 1], walks, gates, board });
  }
  const lots = {} as Record<BusinessId, LotSpec>;
  const pads = {} as Record<BusinessId, PadSpec>;
  const queues = {} as Record<BusinessId, Array<[number, number]>>;
  const used = new Set<string>();
  for (const b of BUSINESSES) {
    const zone = b.zone as ZoneId;
    const s = slotPos(zone, SLOTS[b.id]);
    if (s.kind !== b.kind) throw new Error(`plaza layout: ${b.id} is ${b.kind} but slot ${SLOTS[b.id]} is ${s.kind}`);
    used.add(`${zone}${SLOTS[b.id]}`);
    const size = b.kind === 'big' ? 12 : 5;
    lots[b.id] = { id: b.id, zone, kind: b.kind, x: s.x, z: s.z, w: size, d: size };
    const south = s.z + size / 2;
    const [pw, pd] = b.kind === 'big' ? TOWN.pad.big : TOWN.pad.mini;
    const pz = south + (b.kind === 'big' ? 2.1 : 1.4);
    pads[b.id] = { x: s.x, z: pz, w: pw, d: pd };
    // queue on the walkway beside the pad, toward the spine; customers face the building (north)
    const cx = GRID[zone].cx;
    const dir = s.x > cx ? -1 : 1;
    const q: Array<[number, number]> = [];
    for (let k = 0; k < 3; k++) q.push([s.x + dir * (pw / 2 + 0.9 + k * 0.85), south + 0.8 + k * 0.12]);
    queues[b.id] = q;
  }
  // decor: planters in the zone corners, a garden on every unused big slot
  const decor: DecorSpec[] = [];
  for (const z of zones) {
    const r = z.rect;
    for (const [x, zz] of [[r[0] + 2.4, r[1] + 2.4], [r[2] - 2.4, r[1] + 2.4], [r[0] + 2.4, r[3] - 2.4], [r[2] - 2.4, r[3] - 2.4]]) decor.push({ zone: z.id, kind: 'planter', x, z: zz, r: 0.8 });
    for (const sl of ['B1', 'B2', 'B3', 'B4'] as Slot[]) {
      if (used.has(`${z.id}${sl}`)) continue;
      const p = slotPos(z.id, sl);
      decor.push({ zone: z.id, kind: 'garden', x: p.x, z: p.z, r: 4.2 });
    }
  }
  return {
    zones, walls, lots, pads, queues, decor,
    spawn: { x: 0, z: 12 },
    playStop: { x: 0, z: 15.1 },
    /** Whole map [x0, z0, x1, z1] incl. a water margin (collision grid, water plane). */
    world: [-78, -67, 78, 20] as Rect,
  };
}

export const PLAZA_LAYOUT = buildLayout();
export type PlazaLayout = typeof PLAZA_LAYOUT;
