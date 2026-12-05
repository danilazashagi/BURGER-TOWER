// Typed view of district1.json (the lead-owned layout, single source of truth for code and Blender) plus the
// pad slots derived from it. Positions only; economy numbers live in empire.ts.

import RAW from './district1.json' with { type: 'json' };
import { BUSINESSES, GLOBAL_TRACKS, type BizId, type GlobalUpgradeKey } from './empire';

/** [cx, cz, w, d] (w along x, d along z). */
export type RectC = readonly [number, number, number, number];
export type P2 = readonly [number, number];

export interface BizLayout {
  kind: 'big' | 'mini';
  product: string;
  rect: RectC;
  face: string;
  /** Big businesses: the floor zone where carried boxes go onto the vitrine. */
  stock?: RectC;
  vitrine: RectC;
  customer: P2[];
  worker?: P2;
  machine: P2;
  buyPad?: P2;
  pads: P2[];
  /** Where this business's customers appear: outside the wall in front of one of `wall.gates` (they walk in
   *  through that gap and leave the same way). */
  entry: P2;
}

/** An extra wall gap (customer gate): `span` runs along the wall (z for west / east, x for south / north). */
export interface WallGate { side: 'west' | 'east' | 'south' | 'north'; span: P2 }

export interface DistrictLayout {
  bounds: readonly [number, number, number, number];
  wall: { height: number; thick: number; gate: P2; gates?: WallGate[] };
  entrance: P2;
  spawn: P2;
  runPad: { pos: P2; r: number };
  warehouse: { rect: RectC; face: string; pickup: RectC; stockArea: RectC };
  businesses: Record<BizId, BizLayout>;
  globalPads: Record<GlobalUpgradeKey, P2>;
  padSize: { big: P2; mini: P2 };
}

export const DISTRICT = RAW as unknown as DistrictLayout;

export function inRect(r: RectC, x: number, z: number, margin = 0): boolean {
  return Math.abs(x - r[0]) <= r[2] / 2 + margin && Math.abs(z - r[1]) <= r[3] / 2 + margin;
}

/** A floor pad position: what it sells is decided at runtime (EmpireSim.padOffer). */
export interface PadSlot {
  /** Stable id: `buy.<biz>`, `<biz>#<i>` or `g.<track>`. */
  id: string;
  kind: 'buy' | 'track' | 'global';
  biz: BizId | null;
  /** Pad index of the business (track pads). */
  index: number;
  global: GlobalUpgradeKey | null;
  x: number;
  z: number;
  w: number;
  d: number;
  big: boolean;
}

function slots(): PadSlot[] {
  const out: PadSlot[] = [];
  const S = DISTRICT.padSize;
  for (const id of Object.keys(BUSINESSES) as BizId[]) {
    const L = DISTRICT.businesses[id];
    if (!L) continue;
    const big = L.kind === 'big';
    const [w, d] = big ? S.big : S.mini;
    if (L.buyPad && BUSINESSES[id].buyCost > 0) out.push({ id: `buy.${id}`, kind: 'buy', biz: id, index: -1, global: null, x: L.buyPad[0], z: L.buyPad[1], w, d, big });
    L.pads.forEach((p, i) => out.push({ id: `${id}#${i}`, kind: 'track', biz: id, index: i, global: null, x: p[0], z: p[1], w, d, big }));
  }
  for (const k of Object.keys(GLOBAL_TRACKS) as GlobalUpgradeKey[]) {
    const p = DISTRICT.globalPads[k];
    if (p) out.push({ id: `g.${k}`, kind: 'global', biz: null, index: 0, global: k, x: p[0], z: p[1], w: S.mini[0], d: S.mini[1], big: false });
  }
  return out;
}

/** Every pad position of the district (fixed order; a decal instance each). */
export const PAD_SLOTS: readonly PadSlot[] = slots();
