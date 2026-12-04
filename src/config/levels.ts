// Level definitions, built from reusable segments (see segments.ts).
// LEVELS = the approved v0.1 levels 1-5 (unchanged, except: presses sit flush to a belt edge since 2026-12-04).
// Levels 6-100 and endless are composed from progression.ts chunks by src/game/LevelComposer.ts into the same
// LevelDef shape. Speeds and distances here are authored values: LevelComposer multiplies the speed by
// BALANCE.track.speedScale and LevelCheck.expandLevel the distances by BALANCE.track.zScale (2026-12-04, +20%).

import type { KitchenId } from './content';
import type { Kind } from './ingredients';
import type { Archetype } from './progression';
import type { SegParams } from './segments';

/** [segment name, params, mirrored (x -> -x)] */
export type SegmentCall = [string, SegParams?, boolean?];

export interface LevelDef {
  name: string;
  speed: number;
  /** Ingredients already on the bun at start (before upgrades). */
  start?: Kind[];
  tutorial?: boolean;
  segments: SegmentCall[];
  // ---- v0.2 (filled by the composer; v0.1 levels default to Classic)
  /** Kitchen whose pools/bun/recipes/theme the level uses. */
  kitchen?: KitchenId;
  archetype?: Archetype;
  /** Planned hazards per 100 units (composer target). */
  hazardDensity?: number;
  /** Chunk ids in order (dev info). */
  chunks?: string[];
  /** Target run length in seconds [min, max]. */
  lengthSec?: readonly [number, number];
  milestone?: boolean;
  boss?: boolean;
  /** 1-based level number. */
  level?: number;
}

export const LEVELS: LevelDef[] = [
  // ---------------------------------------------------------------- 1
  {
    name: 'First Burger',
    speed: 8.4,
    tutorial: true,
    segments: [
      ['gap', { len: 12 }],
      ['line', { kind: 'lettuce', n: 4 }],
      ['line', { kind: 'patty', x: -1.7, n: 4 }],
      ['line', { kind: 'tomato', x: 1.7, n: 4 }],
      ['line', { kind: 'cheese', x: 0, n: 3 }],
      ['station', { station: 'grill' }],
      ['zigzag', { kinds: ['patty', 'cheese', 'lettuce', 'tomato'], n: 10 }],
      ['twoLines', { left: ['patty', 'patty', 'patty', 'patty'], right: ['pickle', 'lettuce', 'pickle', 'lettuce'] }],
      ['twoLines', { left: ['cheese', 'cheese', 'cheese'], right: ['tomato', 'tomato', 'tomato'] }],
      ['zigzag', { kinds: ['patty', 'lettuce'], n: 8, phase: 3 }],
      ['station', { station: 'grill' }],
      ['zigzag', { kinds: ['cheese', 'tomato', 'lettuce'], n: 9, phase: 1.6 }],
      ['cluster', { kinds: ['patty', 'cheese'], rows: 3, cols: 3 }],
      ['line', { kinds: ['pickle', 'patty', 'pickle'], x: 1.6 }],
      ['station', { station: 'grill' }],
      ['zigzag', { kinds: ['lettuce', 'tomato', 'pickle'], n: 9, amp: 2.2 }],
      ['cluster', { kinds: ['lettuce', 'tomato'], rows: 3, cols: 3 }],
      ['line', { kinds: ['cheese', 'lettuce', 'tomato', 'cheese'], x: -0.8 }],
    ],
  },
  // ---------------------------------------------------------------- 2
  {
    name: 'Double Trouble',
    speed: 9.0,
    segments: [
      ['gap', { len: 10 }],
      ['cluster', { kind: 'patty', rows: 3, cols: 3 }],
      ['line', { kind: 'cheese', x: 1.4, n: 4 }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'x2cheese', gateR: 'add5' }],
      ['zigzag', { kinds: ['patty', 'cheese'], n: 10 }],
      ['knife', { x: -1.6 }],
      ['twoLines', { left: ['patty', 'patty', 'patty', 'patty', 'patty'], right: ['cheese', 'cheese', 'lettuce', 'tomato', 'cheese'] }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'lose', gateR: 'x2patty' }],
      ['line', { kinds: ['cheese', 'tomato', 'cheese', 'lettuce', 'cheese'], x: 0 }],
      ['twoLines', { left: ['cheese', 'cheese', 'cheese', 'cheese'], right: ['patty', 'patty', 'patty', 'patty'] }],
      ['station', { station: 'grill' }],
      ['spoiled', { xs: [1.7] }],
      ['zigzag', { kinds: ['patty', 'cheese', 'pickle'], n: 9, phase: 2 }],
      ['knife', { x: 1.6 }],
      ['cluster', { kinds: ['cheese', 'patty'], rows: 2, cols: 4, x: -1.4 }],
      ['zigzag', { kinds: ['cheese', 'patty', 'lettuce'], n: 10, phase: 1 }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'add5', gateR: 'valueDown' }],
      ['zigzag', { kinds: ['lettuce', 'tomato', 'cheese'], n: 8 }],
    ],
  },
  // ---------------------------------------------------------------- 3
  {
    name: 'Hot Kitchen',
    speed: 9.5,
    start: ['patty'],
    segments: [
      ['gap', { len: 10 }],
      ['zigzag', { kinds: ['patty', 'cheese', 'lettuce'], n: 9 }],
      ['station', { station: 'grill' }],
      // Route choice: lots of raw patties vs fewer patties + a grill
      ['fork', { left: ['patty', 'patty', 'patty', 'patty', 'patty', 'patty'], right: ['patty', 'cheese', 'patty'], rightStation: 'grill' }],
      ['line', { kinds: ['tomato', 'lettuce', 'tomato', 'lettuce'], x: 0 }],
      ['hotplate', { x: -1.8 }],
      ['zigzag', { kinds: ['patty', 'cheese'], n: 8, phase: 1 }],
      // Hot grill burns already-cooked patties; safe grill on the other side
      ['fork', { left: ['cheese', 'patty', 'cheese'], right: ['cheese', 'patty', 'cheese'], leftStation: 'grill', rightStation: 'hotgrill' }],
      ['station', { station: 'sauce' }],
      ['gates', { gateL: 'burn', gateR: 'quality' }],
      ['cluster', { kinds: ['patty', 'cheese', 'lettuce'], rows: 3, cols: 4 }],
      ['hotplate', { x: 1.8 }],
      ['zigzag', { kinds: ['patty', 'tomato', 'cheese'], n: 10, phase: 0.5 }],
      ['spoiled', { xs: [-1.6, 1.0] }],
      ['station', { station: 'hotgrill', x: -1.85, w: 3.5 }],
      ['zigzag', { kinds: ['lettuce', 'tomato', 'cheese', 'pickle'], n: 10, phase: 2.5 }],
      ['knife', { x: -1.6 }],
      ['twoLines', { left: ['patty', 'patty', 'cheese', 'patty'], right: ['tomato', 'lettuce', 'tomato', 'lettuce'] }],
      ['station', { station: 'grill' }],
      ['station', { station: 'sauce' }],
      ['gates', { gateL: 'valueUp', gateR: 'add5' }],
      ['line', { kinds: ['cheese', 'lettuce', 'tomato'], x: 0.5 }],
    ],
  },
  // ---------------------------------------------------------------- 4
  {
    name: 'Bacon Madness',
    speed: 10.0,
    start: ['patty', 'cheese'],
    segments: [
      ['gap', { len: 10 }],
      ['line', { kinds: ['bacon', 'bacon', 'cheese', 'bacon'], x: 0 }],
      ['zigzag', { kinds: ['patty', 'bacon', 'cheese'], n: 9 }],
      ['press', { x: -1.7, phase: 0 }],
      ['station', { station: 'grill' }],
      ['fork', { left: ['bacon', 'bacon', 'bacon', 'bacon', 'bacon'], right: ['patty', 'patty', 'cheese', 'patty', 'patty'], leftHazard: 'press', rightStation: 'grill', phase: 0.5 }],
      ['cluster', { kinds: ['bacon', 'cheese'], rows: 3, cols: 4 }],
      ['cluster', { kinds: ['bacon', 'patty', 'cheese'], rows: 3, cols: 5 }],
      ['station', { station: 'grill' }],
      ['press', { x: 1.7, phase: 0.3 }],
      ['gates', { gateL: 'x2patty', gateR: 'x2cheese' }],
      ['knife', { x: 0, r: 1.5 }],
      ['zigzag', { kinds: ['patty', 'bacon', 'lettuce', 'tomato'], n: 10, amp: 2.3 }],
      ['station', { station: 'grill' }],
      ['fork', { left: ['cheese', 'bacon', 'cheese'], right: ['patty', 'patty', 'patty'], leftHazard: 'knife', rightStation: 'hotgrill' }],
      ['station', { station: 'cheese' }],
      ['spoiled', { xs: [-1.9, 0.4] }],
      ['cluster', { kinds: ['patty', 'bacon'], rows: 4, cols: 4 }],
      ['press', { side: -1, phase: 0.6 }], // 2026-12-04: was centred (user: presses only on a side); 3rd press, alternates
      ['zigzag', { kinds: ['bacon', 'lettuce', 'tomato', 'cheese'], n: 12, phase: 2 }],
      ['knife', { x: -1.6 }],
      ['gates', { gateL: 'quality', gateR: 'valueDown' }],
      ['line', { kinds: ['bacon', 'bacon', 'cheese', 'bacon', 'bacon'], x: 1.2 }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'add5', gateR: 'lose' }],
      ['twoLines', { left: ['bacon', 'bacon', 'bacon', 'bacon'], right: ['lettuce', 'tomato', 'lettuce', 'tomato'] }],
      ['station', { station: 'sauce' }],
      ['zigzag', { kinds: ['cheese', 'bacon', 'pickle'], n: 8 }],
    ],
  },
  // ---------------------------------------------------------------- 5
  {
    name: 'Mega Burger',
    speed: 10.6,
    start: ['patty', 'cheese', 'lettuce'],
    segments: [
      ['gap', { len: 10 }],
      ['cluster', { kinds: ['patty', 'cheese', 'patty'], rows: 3, cols: 4 }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'add5', gateR: 'x2patty' }],
      ['zigzag', { kinds: ['bacon', 'cheese', 'lettuce', 'tomato'], n: 12, amp: 2.3 }],
      ['knife', { x: 1.6 }],
      ['fork', { left: ['patty', 'patty', 'patty', 'patty', 'patty', 'patty'], right: ['patty', 'bacon', 'patty', 'bacon'], rightStation: 'grill' }],
      ['station', { station: 'cheese' }],
      ['press', { x: -1.6, phase: 0.2 }],
      ['cluster', { kinds: ['lettuce', 'tomato', 'cheese', 'bacon'], rows: 4, cols: 5 }],
      ['hotplate', { x: 1.8 }],
      ['gates', { gateL: 'x2cheese', gateR: 'valueUp' }],
      ['zigzag', { kinds: ['patty', 'cheese'], n: 12, phase: 1.2 }],
      ['fork', { left: ['cheese', 'patty', 'cheese', 'patty'], right: ['cheese', 'patty', 'cheese', 'patty'], leftStation: 'hotgrill', rightStation: 'grill' }],
      ['spoiled', { xs: [0, -2.1] }],
      ['station', { station: 'sauce' }],
      ['press', { x: 1.6, phase: 0.7 }],
      ['fork', { left: ['bacon', 'bacon', 'bacon', 'bacon'], right: ['patty', 'patty', 'patty', 'patty'], leftHazard: 'knife', rightStation: 'grill' }],
      ['cluster', { kinds: ['cheese', 'lettuce', 'tomato'], rows: 4, cols: 4 }],
      ['cluster', { kinds: ['patty', 'bacon', 'cheese'], rows: 4, cols: 5 }],
      ['knife', { x: -1.5 }],
      ['hotplate', { x: 1.8 }],
      ['zigzag', { kinds: ['patty', 'bacon', 'cheese'], n: 12, amp: 2.4, phase: 2 }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'x2cheese', gateR: 'lose' }],
      ['station', { station: 'grill' }],
      ['gates', { gateL: 'burn', gateR: 'add5' }],
      ['zigzag', { kinds: ['lettuce', 'tomato', 'pickle', 'cheese'], n: 12, amp: 2.4 }],
      ['press', { side: -1, phase: 0.1 }], // 2026-12-04: was centred; alternates with the right-side press before it
      ['station', { station: 'cheese' }],
      ['station', { station: 'sauce' }],
      ['gates', { gateL: 'valueUp', gateR: 'x2patty' }],
      ['line', { kinds: ['bacon', 'cheese', 'lettuce', 'tomato', 'cheese'], x: 0 }],
    ],
  },
];
