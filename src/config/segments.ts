// Reusable level segments. A level is a list of segment calls; each segment emits
// entity specs relative to its own start distance. Adding levels = writing config only.

import type { CookState, Kind } from './ingredients';
import type { StationId } from './content';
import { BALANCE, KITCHEN_HAZARDS as KH } from './balance';

export type GateEffect =
  | 'add5' | 'x2patty' | 'x2cheese' | 'quality' | 'valueUp'
  | 'lose' | 'valueDown' | 'burn';

/** grill, hotgrill, cheese, sauce (v0.1) + dispenser, doubleGrill, toaster, slicer, bbq, megaDispenser, recipeDispenser. */
export type StationType = StationId;

export type LaneHazard = 'knife' | 'hotplate' | 'press' | 'spoiled' | 'flambe' | 'laser';

/**
 * Timed hazards (hands, flambe, laser): cycle position u = frac(time / period + phase);
 * dangerous while u * period < on, telegraphed during the last telegraph seconds before that.
 * Spatula (barrier arm, 2026-12-04): hinged at x = side * KH.spatula.hingeX, slams down over its side of the belt
 * on the same timed cycle (on = slam + hold); `side` flips on mirroring.
 * Press: always flush to one belt edge (x = ±(belt half width - w/2)), never centred.
 * Moving hazards: claw x = triangle wave over [-range, range] at `speed`, `dir` flips it (mirroring).
 */
export type EntitySpec =
  | { t: 'pickup'; kind: Kind; x: number; d: number; cook?: CookState }
  | { t: 'station'; s: StationType; x: number; d: number; w: number; len: number; kind?: Kind; n?: number }
  | { t: 'gate'; effect: GateEffect; x: number; d: number; w: number }
  | { t: 'knife'; x: number; d: number; r: number }
  | { t: 'hotplate'; x: number; d: number; w: number; len: number }
  | { t: 'spoiled'; x: number; d: number }
  | { t: 'press'; x: number; d: number; w: number; phase: number }
  | { t: 'spatula'; x: number; d: number; side: -1 | 1; period: number; on: number; phase: number }
  | { t: 'hands'; x: number; d: number; side: -1 | 0 | 1; period: number; on: number; phase: number }
  | { t: 'flambe'; x: number; d: number; w: number; len: number; period: number; on: number; phase: number }
  | { t: 'claw'; x: number; d: number; range: number; speed: number; phase: number; dir: 1 | -1 }
  | { t: 'laser'; x: number; d: number; w: number; h: number; period: number; on: number; phase: number }
  | { t: 'divider'; d: number; len: number };

export interface Segment { len: number; items: EntitySpec[] }

export interface SegParams {
  len?: number;
  x?: number;
  w?: number;
  n?: number;
  gap?: number;
  amp?: number;
  r?: number;
  phase?: number;
  kind?: Kind;
  kinds?: Kind[];
  left?: Kind[];
  right?: Kind[];
  leftStation?: StationType;
  rightStation?: StationType;
  leftHazard?: LaneHazard;
  rightHazard?: LaneHazard;
  gateL?: GateEffect;
  gateR?: GateEffect;
  effect?: GateEffect;
  station?: StationType;
  hot?: boolean;
  xs?: number[];
  rows?: number;
  cols?: number;
  cook?: CookState;
  // v0.2 segments
  leftKind?: Kind;
  rightKind?: Kind;
  period?: number;
  on?: number;
  h?: number;
  side?: -1 | 0 | 1;
  speed?: number;
  range?: number;
}

const PAD = 5; // breathing room after each segment
const LANE = 1.9; // x of left/right lanes
const FULL = 7.2;
const HALF = BALANCE.track.width / 2;
/** Widest press that still leaves BALANCE.obstacles.minFreeLane free on the other side. */
const PRESS_MAX_W = BALANCE.track.width - BALANCE.obstacles.minFreeLane;

/** Press centre x: flush to the belt edge on `side` (never centred; see validateLevel). */
export function pressX(side: number, w: number): number {
  return (side < 0 ? -1 : 1) * (HALF - Math.min(w, PRESS_MAX_W) / 2);
}

/** Spatula side: -1 / 1 (0 or missing = left). */
function spatulaSide(side?: number): -1 | 1 {
  return side !== undefined && side > 0 ? 1 : -1;
}

/** Pickups kept of a line of n (BALANCE.track.pickupDensity, at least 1). */
function keepCount(n: number): number {
  return n <= 1 ? n : Math.max(1, Math.round(n * BALANCE.track.pickupDensity));
}

/**
 * One line of pickups. Density thinning (deterministic): `keepCount(n)` kinds are picked evenly from the
 * authored list and respaced evenly over the same span (same start, end and path), so a thinned line has no
 * holes and the segment keeps its length. `x(i)` may get a fractional index (zigzag curves stay smooth).
 */
function pickups(kinds: Kind[], x: number | ((i: number) => number), d0: number, gap: number, cook?: CookState): EntitySpec[] {
  const n = kinds.length, m = keepCount(n);
  const out: EntitySpec[] = [];
  for (let j = 0; j < m; j++) {
    const kind = kinds[Math.floor(((j + 0.5) * n) / m)];
    const fi = m > 1 ? (j * (n - 1)) / (m - 1) : (n - 1) / 2;
    out.push({ t: 'pickup', kind, x: typeof x === 'number' ? x : x(fi), d: d0 + fi * gap, cook });
  }
  return out;
}

function repeat(k: Kind, n: number): Kind[] {
  return Array.from({ length: n }, () => k);
}

/** Cycles kinds to length n. */
function cycle(kinds: Kind[], n: number): Kind[] {
  return Array.from({ length: n }, (_, i) => kinds[i % kinds.length]);
}

export const SEGMENTS: Record<string, (p: SegParams) => Segment> = {
  gap: (p) => ({ len: p.len ?? 8, items: [] }),

  /** A straight line of one or more kinds. */
  line: (p) => {
    const kinds = p.kinds ?? repeat(p.kind ?? 'lettuce', p.n ?? 4);
    const gap = p.gap ?? 2.1;
    return { len: kinds.length * gap + PAD, items: pickups(kinds, p.x ?? 0, 2, gap, p.cook) };
  },

  /** Sweeping zigzag line: teaches/exercises steering. */
  zigzag: (p) => {
    const n = p.n ?? 8;
    const kinds = cycle(p.kinds ?? ['lettuce', 'tomato'], n);
    const gap = p.gap ?? 2.1;
    const amp = p.amp ?? 1.9;
    const phase = p.phase ?? 0;
    return {
      len: n * gap + PAD,
      items: pickups(kinds, (i) => Math.sin(i * 0.55 + phase) * amp + (p.x ?? 0), 2, gap, p.cook),
    };
  },

  /** Two parallel lines, player picks one. */
  twoLines: (p) => {
    const l = p.left ?? [];
    const r = p.right ?? [];
    const gap = p.gap ?? 2.1;
    return {
      len: Math.max(l.length, r.length) * gap + PAD,
      items: [...pickups(l, -LANE, 2, gap, p.cook), ...pickups(r, LANE, 2, gap, p.cook)],
    };
  },

  /** A dense pile of one kind (rows across x, cols along d). */
  cluster: (p) => {
    const rows = p.rows ?? 3;
    const cols = p.cols ?? 4;
    const kinds = p.kinds ?? [p.kind ?? 'patty'];
    const items: EntitySpec[] = [];
    const cx = p.x ?? 0;
    const spread = 0.95;
    // density thinning: keep the cells with the lowest diagonal-lattice key (an even scatter, no empty row or
    // column); kinds keep their authored cell order
    const n = rows * cols, m = keepCount(n);
    const key = (c: number, r: number) => ((r * 0.33 + c * 0.7 + 0.5) % 1) + (c * rows + r) * 1e-6;
    const keys: number[] = [];
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) keys.push(key(c, r));
    const cut = [...keys].sort((a, b) => a - b)[m - 1];
    let k = 0;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const kind = kinds[k++ % kinds.length];
        if (key(c, r) > cut) continue;
        const x = cx + (r - (rows - 1) / 2) * spread;
        items.push({ t: 'pickup', kind, x, d: 2 + c * 1.5, cook: p.cook });
      }
    }
    return { len: cols * 1.5 + PAD, items };
  },

  station: (p) => {
    const len = p.len ?? 5;
    const w = p.w ?? FULL;
    return { len: len + PAD + 2, items: [{ t: 'station', s: p.station ?? 'grill', x: p.x ?? 0, d: 2, w, len }] };
  },

  /** Two gates side by side. */
  gates: (p) => ({
    len: 4 + PAD,
    items: [
      { t: 'gate', effect: p.gateL ?? 'add5', x: -1.8, d: 2, w: 3.4 },
      { t: 'gate', effect: p.gateR ?? 'lose', x: 1.8, d: 2, w: 3.4 },
    ],
  }),

  /** Single gate, the rest of the belt is free. */
  gate: (p) => ({
    len: 4 + PAD,
    items: [{ t: 'gate', effect: p.effect ?? 'add5', x: p.x ?? -1.8, d: 2, w: p.w ?? 3.4 }],
  }),

  /** Divided belt: each lane gets its own ingredients and optional station/hazard. */
  fork: (p) => {
    const l = p.left ?? [];
    const r = p.right ?? [];
    const gap = p.gap ?? 2.0;
    const lineLen = Math.max(l.length, r.length) * gap;
    const items: EntitySpec[] = [];
    const startPick = 5; // leave time to commit to a side
    items.push(...pickups(l, -LANE, startPick, gap, p.cook));
    items.push(...pickups(r, LANE, startPick, gap, p.cook));
    let len = startPick + lineLen + 2;
    const addLaneThing = (side: -1 | 1, st?: StationType, hz?: LaneHazard) => {
      const x = side * LANE;
      if (st) items.push({ t: 'station', s: st, x, d: len, w: 3.3, len: 4, n: st === 'dispenser' ? KH.dispenserCount : undefined });
      else if (hz === 'knife') items.push({ t: 'knife', x, d: len + 2, r: 1.6 });
      else if (hz === 'hotplate') items.push({ t: 'hotplate', x, d: len, w: 3.2, len: 3.5 });
      else if (hz === 'press') items.push({ t: 'press', x: pressX(side, BALANCE.obstacles.pressForkWidth), d: len + 2, w: BALANCE.obstacles.pressForkWidth, phase: p.phase ?? 0 });
      else if (hz === 'spoiled') items.push({ t: 'spoiled', x, d: len + 2 });
      else if (hz === 'flambe') items.push({ t: 'flambe', x, d: len, w: 3.2, len: 3.5, period: KH.flambe.period, on: KH.flambe.on, phase: p.phase ?? 0 });
      else if (hz === 'laser') items.push({ t: 'laser', x, d: len + 2, w: 3.4, h: KH.laser.height, period: KH.laser.period, on: KH.laser.on, phase: p.phase ?? 0 });
    };
    const hasExtra = p.leftStation || p.rightStation || p.leftHazard || p.rightHazard;
    addLaneThing(-1, p.leftStation, p.leftHazard);
    addLaneThing(1, p.rightStation, p.rightHazard);
    if (hasExtra) len += 6;
    items.push({ t: 'divider', d: 0, len });
    return { len: len + PAD, items };
  },

  knife: (p) => ({ len: 6 + PAD, items: [{ t: 'knife', x: p.x ?? -1.6, d: 3, r: p.r ?? 1.7 }] }),

  hotplate: (p) => ({
    len: (p.len ?? 3.5) + PAD + 2,
    items: [{ t: 'hotplate', x: p.x ?? 0, d: 2, w: p.w ?? 3.4, len: p.len ?? 3.5 }],
  }),

  spoiled: (p) => ({
    len: 4 + PAD,
    items: (p.xs ?? [0]).map((x, i) => ({ t: 'spoiled', x, d: 2 + (i % 2) * 1.2 }) as EntitySpec),
  }),

  /** Side press: `side` (or the sign of the legacy `x`) picks the belt edge it sits flush to. */
  press: (p) => {
    const w = Math.min(p.w ?? BALANCE.obstacles.pressWidth, PRESS_MAX_W);
    const side = p.side || Math.sign(p.x ?? 0) || -1;
    return { len: 5 + PAD, items: [{ t: 'press', x: pressX(side, w), d: 3, w, phase: p.phase ?? 0 }] };
  },

  // ---------------------------------------------------------------- v0.2
  /** Overhead hopper that drops n of `kind` (dispenser / megaDispenser / recipeDispenser). */
  dispenser: (p) => {
    const st = p.station ?? 'dispenser';
    const mega = st === 'megaDispenser';
    const n = st === 'recipeDispenser' ? 0 : Math.min(mega ? KH.megaDispenserCount : KH.dispenserMax, p.n ?? (mega ? KH.megaDispenserCount : KH.dispenserCount));
    return {
      len: 4 + PAD,
      items: [{ t: 'station', s: st, x: p.x ?? 0, d: 2, w: p.w ?? (mega ? FULL : KH.dispenserWidth), len: 2, kind: p.kind, n }],
    };
  },

  /** Two positive dispensers side by side: a choice where both lanes are good. */
  dispensers: (p) => {
    const n = Math.min(KH.dispenserMax, p.n ?? KH.dispenserCount);
    return {
      len: 4 + PAD,
      items: [
        { t: 'station', s: 'dispenser', x: -1.8, d: 2, w: KH.dispenserWidth, len: 2, kind: p.leftKind ?? 'patty', n },
        { t: 'station', s: 'dispenser', x: 1.8, d: 2, w: KH.dispenserWidth, len: 2, kind: p.rightKind ?? 'cheese', n },
      ],
    };
  },

  /** Barrier spatula on the `side` belt edge (default left). */
  spatula: (p) => {
    const side = spatulaSide(p.side);
    return {
      len: 6 + PAD,
      items: [{ t: 'spatula', x: side * KH.spatula.hingeX, d: 3, side, period: p.period ?? KH.spatula.period, on: KH.spatula.on, phase: p.phase ?? 0 }],
    };
  },

  hands: (p) => ({
    len: 6 + PAD,
    items: [{ t: 'hands', x: 0, d: 3, side: p.side ?? 0, period: p.period ?? KH.hands.period, on: p.on ?? KH.hands.on, phase: p.phase ?? 0 }],
  }),

  flambe: (p) => ({
    len: (p.len ?? 3) + PAD + 2,
    items: [{ t: 'flambe', x: p.x ?? 0, d: 2, w: p.w ?? 3.2, len: p.len ?? 3, period: p.period ?? KH.flambe.period, on: p.on ?? KH.flambe.on, phase: p.phase ?? 0 }],
  }),

  claw: (p) => ({
    len: 6 + PAD,
    items: [{ t: 'claw', x: 0, d: 3, range: p.range ?? KH.claw.range, speed: p.speed ?? KH.claw.speed, phase: p.phase ?? 0, dir: 1 }],
  }),

  laser: (p) => ({
    len: 5 + PAD,
    items: [{ t: 'laser', x: p.x ?? 0, d: 3, w: p.w ?? FULL, h: p.h ?? KH.laser.height, period: p.period ?? KH.laser.period, on: p.on ?? KH.laser.on, phase: p.phase ?? 0 }],
  }),
};

/** Mirrors an entity across the belt centre (x -> -x). Used by the level composer. */
export function mirrorSpec(s: EntitySpec): EntitySpec {
  switch (s.t) {
    case 'divider': return s;
    case 'spatula': return { ...s, x: -s.x, side: s.side === 1 ? -1 : 1 };
    case 'hands': return { ...s, side: (s.side === 0 ? 0 : -s.side) as -1 | 0 | 1 };
    case 'claw': return { ...s, dir: s.dir === 1 ? -1 : 1 };
    default: return { ...s, x: -s.x } as EntitySpec;
  }
}
