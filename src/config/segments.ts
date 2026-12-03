// Reusable level segments. A level is a list of segment calls; each segment emits
// entity specs relative to its own start distance. Adding levels = writing config only.

import type { CookState, Kind } from './ingredients';

export type GateEffect =
  | 'add5' | 'x2patty' | 'x2cheese' | 'quality' | 'valueUp'
  | 'lose' | 'valueDown' | 'burn';

export type StationType = 'grill' | 'hotgrill' | 'cheese' | 'sauce';

export type EntitySpec =
  | { t: 'pickup'; kind: Kind; x: number; d: number; cook?: CookState }
  | { t: 'station'; s: StationType; x: number; d: number; w: number; len: number }
  | { t: 'gate'; effect: GateEffect; x: number; d: number; w: number }
  | { t: 'knife'; x: number; d: number; r: number }
  | { t: 'hotplate'; x: number; d: number; w: number; len: number }
  | { t: 'spoiled'; x: number; d: number }
  | { t: 'press'; x: number; d: number; w: number; phase: number }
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
  leftHazard?: 'knife' | 'hotplate' | 'press' | 'spoiled';
  rightHazard?: 'knife' | 'hotplate' | 'press' | 'spoiled';
  gateL?: GateEffect;
  gateR?: GateEffect;
  effect?: GateEffect;
  station?: StationType;
  hot?: boolean;
  xs?: number[];
  rows?: number;
  cols?: number;
  cook?: CookState;
}

const PAD = 5; // breathing room after each segment
const LANE = 1.9; // x of left/right lanes
const FULL = 7.2;

function pickups(kinds: Kind[], x: number | ((i: number) => number), d0: number, gap: number, cook?: CookState): EntitySpec[] {
  return kinds.map((kind, i) => ({ t: 'pickup', kind, x: typeof x === 'number' ? x : x(i), d: d0 + i * gap, cook }));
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
    let k = 0;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const x = cx + (r - (rows - 1) / 2) * spread;
        items.push({ t: 'pickup', kind: kinds[k++ % kinds.length], x, d: 2 + c * 1.5, cook: p.cook });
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
    const addLaneThing = (side: -1 | 1, st?: StationType, hz?: SegParams['leftHazard']) => {
      const x = side * LANE;
      if (st) items.push({ t: 'station', s: st, x, d: len, w: 3.3, len: 4 });
      else if (hz === 'knife') items.push({ t: 'knife', x, d: len + 2, r: 1.6 });
      else if (hz === 'hotplate') items.push({ t: 'hotplate', x, d: len, w: 3.2, len: 3.5 });
      else if (hz === 'press') items.push({ t: 'press', x, d: len + 2, w: 3.0, phase: p.phase ?? 0 });
      else if (hz === 'spoiled') items.push({ t: 'spoiled', x, d: len + 2 });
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

  press: (p) => ({
    len: 5 + PAD,
    items: [{ t: 'press', x: p.x ?? 0, d: 3, w: p.w ?? 3.0, phase: p.phase ?? 0 }],
  }),
};
