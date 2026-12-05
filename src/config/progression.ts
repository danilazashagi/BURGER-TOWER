// v0.2 level progression: 100 authored-intent levels + endless. DATA ONLY, not wired yet.
//
// How a level is built (non-milestone):
//   1. LEVEL_ARCS gives the archetype (+ optional teach / debut) for every level 6-100.
//   2. ARCHETYPES[a].slots is a list of chunk roles. Each slot picks a chunk from CHUNKS
//      (role match, minLevel <= level, every referenced id unlocked, difficulty in window,
//      not used in the previous GENERATOR.chunkCooldownLevels levels), weighted, with a
//      deterministic per-level seed. A teach/debut chunk is forced into the 2nd/3rd slot.
//   3. Ingredient slots (@patty, @cheese, @veg, @extra, @new) resolve from the kitchen pools
//      in content.ts with the same seed. Chunks may be mirrored (x -> -x) by seed.
//   4. Fill/trim with collect chunks until the length target is met, then run the existing
//      World fairness validator; on failure reroll with seed + 1000 (max GENERATOR.maxRerolls).
// Levels 1-5 are the approved v0.1 levels (levels.ts, unchanged). Milestones are fixed chunk
// sequences (no RNG) listed in MILESTONES; the `kitchens` filter applies to the generator only,
// so the final level may reuse signature chunks from every kitchen.

import type { GateId, HazardId, IngredientId, KitchenId, StationId } from './content';

// ---------------------------------------------------------------- chunk data types

export type IngredientSlot = '@patty' | '@cheese' | '@veg' | '@extra' | '@new';
export type IngRef = IngredientId | IngredientSlot;

/** Segment builders that already exist in segments.ts. */
export type ExistingSegName =
  | 'gap' | 'line' | 'zigzag' | 'twoLines' | 'cluster' | 'station'
  | 'gates' | 'gate' | 'fork' | 'knife' | 'hotplate' | 'spoiled' | 'press';

/**
 * NEW segment builders to add to segments.ts (param shapes in ChunkParams):
 * dispenser  { station: 'dispenser'|'megaDispenser'|'recipeDispenser', kind?, n?, x?, w? } overhead hopper, len 4 + PAD
 * dispensers { leftKind, rightKind, n? } two dispensers side by side (x = -1.8 / 1.8, w 3.4), both positive
 * spatula    { side?, period?, phase? } barrier arm hinged outside the side -1|1 belt edge (default -1), slams over
 *            that side up to 0.2 past the centre (2026-12-04; was an overhead pendulum)
 * hands      { side: -1|0|1, period?, on?, phase? } hands from the left/right/both counters, reach |x| >= 1.0
 * flambe     { x?, w?, len?, period?, on?, phase? } lane burner (default w 3.2, len 3)
 * claw       { range?, speed?, phase? } rail claw crossing x in [-range, range]
 * laser      { x?, w?, h?, period?, on?, phase? } beam at height h above the plate (default full width, h 2.0)
 * New stations (doubleGrill, toaster, slicer) reuse the existing 'station' segment.
 * fork: leftHazard/rightHazard may also be 'flambe' or 'laser'; leftStation/rightStation any StationId.
 */
export type NewSegName = 'dispenser' | 'dispensers' | 'spatula' | 'hands' | 'flambe' | 'claw' | 'laser';
export type SegName = ExistingSegName | NewSegName;

export interface ChunkParams {
  // same meaning as SegParams in segments.ts
  len?: number;
  x?: number;
  w?: number;
  n?: number;
  gap?: number;
  amp?: number;
  r?: number;
  phase?: number;
  kind?: IngRef;
  kinds?: readonly IngRef[];
  left?: readonly IngRef[];
  right?: readonly IngRef[];
  leftStation?: StationId;
  rightStation?: StationId;
  leftHazard?: HazardId;
  rightHazard?: HazardId;
  gateL?: GateId;
  gateR?: GateId;
  effect?: GateId;
  station?: StationId;
  xs?: readonly number[];
  rows?: number;
  cols?: number;
  cook?: 0 | 1 | 2;
  // new segments
  leftKind?: IngRef;
  rightKind?: IngRef;
  period?: number;
  on?: number;
  h?: number;
  side?: -1 | 0 | 1;
  speed?: number;
  range?: number;
}

export type ChunkSeg = readonly [SegName, ChunkParams?];

export type ChunkRole = 'opener' | 'collect' | 'cook' | 'hazard' | 'choice' | 'teach' | 'finale';

export interface ChunkDef {
  id: string;
  role: ChunkRole;
  /** Design intent, one line. */
  intent: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  minLevel: number;
  /** Restrict to kitchens (flavour chunks). Omitted = any kitchen. */
  kitchens?: readonly KitchenId[];
  /** Relative pick weight (default 1). */
  weight?: number;
  /** May the generator mirror x? (default true) */
  mirror?: boolean;
  segs: readonly ChunkSeg[];
}

// ---------------------------------------------------------------- chunk library

export const CHUNKS: readonly ChunkDef[] = [
  // ---- openers (always first; starts with the intro gap)
  { id: 'op_line', role: 'opener', intent: 'Easy centre line, first layers within 1.5 s.', difficulty: 1, minLevel: 1, segs: [['gap', { len: 10 }], ['line', { kinds: ['@patty', '@cheese', '@veg', '@patty', '@cheese'], x: 0 }]] },
  { id: 'op_zigzag', role: 'opener', intent: 'Gentle zigzag to wake up steering.', difficulty: 1, minLevel: 1, segs: [['gap', { len: 10 }], ['zigzag', { kinds: ['@patty', '@veg', '@cheese'], n: 9 }]] },
  { id: 'op_cluster', role: 'opener', intent: 'Instant pile: big early tower growth.', difficulty: 1, minLevel: 1, segs: [['gap', { len: 10 }], ['cluster', { kinds: ['@patty', '@cheese', '@patty'], rows: 3, cols: 4 }]] },
  { id: 'op_sides', role: 'opener', intent: 'v0.1 L1 pattern: left line then right line.', difficulty: 1, minLevel: 1, segs: [['gap', { len: 10 }], ['line', { kind: '@patty', x: -1.7, n: 4 }], ['line', { kind: '@veg', x: 1.7, n: 4 }]] },

  // ---- collect
  { id: 'col_two_lines', role: 'collect', intent: 'Pick a lane: meat or toppings.', difficulty: 1, minLevel: 1, segs: [['twoLines', { left: ['@patty', '@patty', '@patty', '@patty'], right: ['@veg', '@cheese', '@veg', '@cheese'] }]] },
  { id: 'col_pile', role: 'collect', intent: 'Dense mixed cluster, sweep through it.', difficulty: 1, minLevel: 1, segs: [['cluster', { kinds: ['@patty', '@cheese', '@veg'], rows: 3, cols: 4 }]] },
  { id: 'col_offset_lines', role: 'collect', intent: 'Two short offset lines, one small hop.', difficulty: 1, minLevel: 1, segs: [['line', { kinds: ['@cheese', '@veg', '@cheese'], x: -1.2 }], ['line', { kinds: ['@patty', '@veg', '@patty'], x: 1.2 }]] },
  { id: 'col_zigzag_wide', role: 'collect', intent: 'Wide zigzag, full-belt steering.', difficulty: 2, minLevel: 4, segs: [['zigzag', { kinds: ['@patty', '@cheese', '@veg', '@extra'], n: 12, amp: 2.3 }]] },
  { id: 'col_extra_line', role: 'collect', intent: 'Showcase the kitchen extras (bacon/egg/club bun).', difficulty: 2, minLevel: 4, segs: [['line', { kinds: ['@extra', '@extra', '@cheese', '@extra'], x: 0 }], ['zigzag', { kinds: ['@patty', '@extra', '@cheese'], n: 9 }]] },
  { id: 'col_feast_pile', role: 'collect', intent: 'Power fantasy: 20-item pile.', difficulty: 2, minLevel: 5, weight: 0.7, segs: [['cluster', { kinds: ['@patty', '@cheese', '@veg', '@extra'], rows: 4, cols: 5 }]] },
  { id: 'col_slalom', role: 'collect', intent: 'Long fast slalom for skilled steering.', difficulty: 3, minLevel: 8, segs: [['zigzag', { kinds: ['@veg', '@patty', '@cheese'], n: 12, amp: 2.4, phase: 1.2 }], ['zigzag', { kinds: ['@extra', '@cheese'], n: 8, amp: 2.4, phase: 4 }]] },
  { id: 'col_new_spotlight', role: 'collect', intent: 'Keeps the newest ingredient visible for a few levels.', difficulty: 1, minLevel: 7, weight: 1.5, segs: [['line', { kind: '@new', n: 4, x: 0 }], ['zigzag', { kinds: ['@new', '@patty', '@cheese'], n: 8 }]] },

  // ---- cook (stations)
  { id: 'ck_grill', role: 'cook', intent: 'Raw pile then a full-width grill.', difficulty: 1, minLevel: 1, segs: [['cluster', { kind: '@patty', rows: 3, cols: 3 }], ['station', { station: 'grill' }]] },
  { id: 'ck_half_grill', role: 'cook', intent: 'Grill covers one lane: steer into it.', difficulty: 2, minLevel: 3, segs: [['zigzag', { kinds: ['@patty', '@cheese'], n: 8 }], ['station', { station: 'grill', x: -1.85, w: 3.5 }]] },
  { id: 'ck_hot_or_safe', role: 'cook', intent: 'v0.1 L3 fork: safe grill vs hot grill.', difficulty: 3, minLevel: 3, segs: [['fork', { left: ['@cheese', '@patty', '@cheese'], right: ['@cheese', '@patty', '@cheese'], leftStation: 'grill', rightStation: 'hotgrill' }]] },
  { id: 'ck_grill_melt', role: 'cook', intent: 'Grill then cheese melter: the cooking chain.', difficulty: 2, minLevel: 4, segs: [['line', { kinds: ['@patty', '@patty', '@cheese', '@patty'], x: 0 }], ['station', { station: 'grill' }], ['line', { kind: '@cheese', n: 3, x: 1.4 }], ['station', { station: 'cheese' }]] },
  { id: 'ck_full_line', role: 'cook', intent: 'Grill > melt > sauce back to back.', difficulty: 2, minLevel: 5, segs: [['cluster', { kinds: ['@patty', '@cheese'], rows: 3, cols: 3 }], ['station', { station: 'grill' }], ['station', { station: 'cheese' }], ['station', { station: 'sauce' }]] },
  { id: 'ck_dispense_grill', role: 'cook', intent: 'Patty dispenser feeds a grill.', difficulty: 1, minLevel: 6, segs: [['dispenser', { station: 'dispenser', kind: '@patty', n: 4, x: 0, w: 7.2 }], ['station', { station: 'grill' }]] },
  { id: 'ck_double_grill', role: 'cook', intent: 'Collect raw, Double Grill doubles them.', difficulty: 1, minLevel: 11, segs: [['cluster', { kind: '@patty', rows: 3, cols: 3, cook: 0 }], ['station', { station: 'doubleGrill' }]] },
  { id: 'ck_double_vs_hot', role: 'cook', intent: 'Greedy Double Grill lane vs hot grill lane.', difficulty: 3, minLevel: 12, segs: [['fork', { left: ['@patty', '@patty', '@patty'], right: ['@patty', '@cheese', '@patty'], leftStation: 'doubleGrill', rightStation: 'hotgrill' }]] },
  { id: 'ck_toaster', role: 'cook', intent: 'Toppings then the toaster.', difficulty: 1, minLevel: 23, segs: [['line', { kinds: ['@cheese', '@veg', '@cheese'], x: 0 }], ['station', { station: 'toaster' }]] },
  { id: 'ck_slicer', role: 'cook', intent: 'Veg slalom then the slicer doubles it.', difficulty: 2, minLevel: 42, segs: [['zigzag', { kinds: ['@veg', '@veg', '@cheese'], n: 10 }], ['station', { station: 'slicer' }]] },
  { id: 'ck_bacon_ketchup', role: 'cook', intent: 'Bacon line into the ketchup station (BBQ Smokehouse; was the BBQ smoker).', difficulty: 1, minLevel: 61, segs: [['line', { kinds: ['@extra', '@patty', '@extra'], x: 0 }], ['station', { station: 'sauce' }]] },
  { id: 'ck_mega', role: 'cook', intent: 'Mega dispenser + grill: factory volume.', difficulty: 2, minLevel: 69, segs: [['dispenser', { station: 'megaDispenser', kind: '@patty', n: 8, x: 0, w: 7.2 }], ['station', { station: 'grill' }]] },
  { id: 'ck_recipe_kit', role: 'cook', intent: 'Recipe kit on one lane, veg on the other.', difficulty: 2, minLevel: 85, segs: [['dispenser', { station: 'recipeDispenser', x: -1.8 }], ['line', { kinds: ['@veg', '@veg', '@cheese'], x: 1.8 }]] },

  // ---- hazards
  { id: 'hz_knife_side', role: 'hazard', intent: 'Knife on one lane, reward on the other.', difficulty: 1, minLevel: 2, segs: [['knife', { x: -1.6 }], ['line', { kinds: ['@veg', '@cheese', '@veg'], x: 1.6 }]] },
  { id: 'hz_spoiled_slalom', role: 'hazard', intent: 'Spot the rotten items inside a zigzag.', difficulty: 2, minLevel: 2, segs: [['spoiled', { xs: [-1.6, 1.0] }], ['zigzag', { kinds: ['@patty', '@veg', '@cheese'], n: 9, phase: 2 }]] },
  { id: 'hz_hotplate_lane', role: 'hazard', intent: 'Hot plate lane vs patty lane.', difficulty: 1, minLevel: 3, segs: [['hotplate', { x: 1.8 }], ['line', { kinds: ['@patty', '@cheese', '@patty'], x: -1.8 }]] },
  { id: 'hz_press_side', role: 'hazard', intent: 'Press on one side, timing optional.', difficulty: 2, minLevel: 4, segs: [['press', { x: -1.7, phase: 0 }], ['line', { kinds: ['@patty', '@extra', '@cheese'], x: 1.7 }]] },
  { id: 'hz_press_center', role: 'hazard', intent: 'Wide side press (was centred): dodge to the other side or time it.', difficulty: 3, minLevel: 5, segs: [['press', { side: -1, phase: 0.6 }], ['zigzag', { kinds: ['@extra', '@veg', '@cheese'], n: 9 }]] },
  { id: 'hz_knife_center', role: 'hazard', intent: 'Centre knife splits the belt.', difficulty: 3, minLevel: 6, segs: [['knife', { x: 0, r: 1.5 }], ['twoLines', { left: ['@patty', '@cheese', '@patty'], right: ['@veg', '@veg', '@cheese'] }]] },
  { id: 'hz_spatula', role: 'hazard', intent: 'Single side spatula after a centre line (side alternates via mirroring).', difficulty: 2, minLevel: 13, segs: [['line', { kinds: ['@patty', '@cheese', '@veg'], x: 0 }], ['spatula', { side: -1 }]] },
  { id: 'hz_alley', role: 'hazard', intent: 'Knife left, hot plate right, spoiled centre (>= 1.1 s apart at max K1 speed).', difficulty: 4, minLevel: 18, segs: [['knife', { x: -1.6 }], ['gap', { len: 4 }], ['hotplate', { x: 1.8 }], ['spoiled', { xs: [0] }]] },
  { id: 'hz_spatula_pair', role: 'hazard', intent: 'Two spatulas on opposite sides, out of phase.', difficulty: 4, minLevel: 15, segs: [['spatula', { side: -1, phase: 0 }], ['gap', { len: 4 }], ['spatula', { side: 1, phase: 0.5 }]] },
  { id: 'hz_hands', role: 'hazard', intent: 'Both counters reach; stay centre.', difficulty: 2, minLevel: 27, segs: [['hands', { side: 0, period: 2.4 }], ['line', { kinds: ['@extra', '@cheese', '@extra'], x: 0 }]] },
  { id: 'hz_flambe_pair', role: 'hazard', intent: 'Two lane burners, offset rhythm.', difficulty: 3, minLevel: 43, segs: [['flambe', { x: -1.8, period: 2.2, on: 0.8, phase: 0 }], ['flambe', { x: 1.8, period: 2.2, on: 0.8, phase: 0.5 }]] },
  { id: 'hz_claw', role: 'hazard', intent: 'Rail claw over a zigzag.', difficulty: 3, minLevel: 63, segs: [['claw', { range: 2.4, speed: 3.0 }], ['zigzag', { kinds: ['@patty', '@extra'], n: 8 }]] },
  { id: 'hz_press_claw', role: 'hazard', intent: 'Press then claw: factory rhythm.', difficulty: 5, minLevel: 72, kitchens: ['factory', 'future'], segs: [['press', { x: -1.7 }], ['gap', { len: 4 }], ['claw', { range: 2.4, speed: 3.0, phase: 0.5 }]] },
  // v0.2 balance: lasers cover one lane (w 4.4) instead of the full belt. Speed is fixed, so a full-width
  // timed beam could not be dodged by steering (L92-96 lost 25+ layers in every steering mode).
  { id: 'hz_laser', role: 'hazard', intent: 'Blinking laser over one lane; steer to the free lane.', difficulty: 3, minLevel: 83, segs: [['laser', { x: -1.3, w: 4.4, h: 2.0, period: 2.0, on: 1.0 }], ['line', { kinds: ['@veg', '@cheese', '@veg'], x: 1.8 }]] },

  // ---- choices (forks, gates, dispenser pairs). Gate budget: GENERATOR.maxGateSegments.
  { id: 'ch_gates_good', role: 'choice', intent: 'Two good gates: which boost?', difficulty: 1, minLevel: 2, segs: [['gates', { gateL: 'add5', gateR: 'x2patty' }]] },
  { id: 'ch_gates_risk', role: 'choice', intent: 'Good vs bad gate, readable.', difficulty: 2, minLevel: 2, segs: [['gates', { gateL: 'lose', gateR: 'x2cheese' }]] },
  { id: 'ch_gates_quality', role: 'choice', intent: 'Quality vs Burn: rewards cooking awareness.', difficulty: 2, minLevel: 3, segs: [['gates', { gateL: 'quality', gateR: 'burn' }]] },
  { id: 'ch_fork_greedy', role: 'choice', intent: 'v0.1 L3: many raw patties vs fewer + grill.', difficulty: 2, minLevel: 3, segs: [['fork', { left: ['@patty', '@patty', '@patty', '@patty', '@patty', '@patty'], right: ['@patty', '@cheese', '@patty'], rightStation: 'grill' }]] },
  { id: 'ch_fork_press', role: 'choice', intent: 'v0.1 L4: extras behind a press vs safe grill lane.', difficulty: 3, minLevel: 4, segs: [['fork', { left: ['@extra', '@extra', '@extra', '@extra', '@extra'], right: ['@patty', '@patty', '@cheese', '@patty'], leftHazard: 'press', rightStation: 'grill', phase: 0.5 }]] },
  { id: 'ch_fork_knife', role: 'choice', intent: 'v0.1 L5: rich lane ends in a knife.', difficulty: 3, minLevel: 5, segs: [['fork', { left: ['@extra', '@extra', '@extra', '@extra'], right: ['@patty', '@patty', '@patty', '@patty'], leftHazard: 'knife', rightStation: 'grill' }]] },
  { id: 'ch_dispensers', role: 'choice', intent: 'Two dispensers: patties or cheese (both good).', difficulty: 1, minLevel: 17, segs: [['dispensers', { leftKind: '@patty', rightKind: '@cheese', n: 4 }]] },
  { id: 'ch_fork_toaster', role: 'choice', intent: 'Extras past spoiled food vs toaster lane.', difficulty: 2, minLevel: 24, segs: [['fork', { left: ['@extra', '@extra', '@extra'], right: ['@cheese', '@patty', '@cheese'], leftHazard: 'spoiled', rightStation: 'toaster' }]] },
  { id: 'ch_fork_flambe', role: 'choice', intent: 'Meat lane through flambe vs veg lane into slicer.', difficulty: 4, minLevel: 44, segs: [['fork', { left: ['@patty', '@extra', '@patty', '@extra'], right: ['@veg', '@cheese', '@veg'], leftHazard: 'flambe', rightStation: 'slicer' }]] },
  { id: 'ch_fork_laser', role: 'choice', intent: 'Laser lane with Double Grill payoff vs safe lane.', difficulty: 4, minLevel: 84, segs: [['fork', { left: ['@patty', '@patty', '@patty'], right: ['@veg', '@cheese', '@veg'], leftHazard: 'laser', rightStation: 'doubleGrill' }]] },

  // ---- teach (forced on the unlock level; low density around them)
  { id: 'teach_ingredient', role: 'teach', intent: 'New ingredient alone, then mixed.', difficulty: 1, minLevel: 1, mirror: false, segs: [['line', { kind: '@new', n: 4, x: 0 }], ['gap', { len: 4 }], ['cluster', { kinds: ['@new', '@patty', '@new'], rows: 3, cols: 3 }]] },
  { id: 'teach_dispenser', role: 'teach', intent: 'Full-width dispenser, then a one-lane one.', difficulty: 1, minLevel: 6, mirror: false, segs: [['dispenser', { station: 'dispenser', kind: '@cheese', n: 4, x: 0, w: 7.2 }], ['line', { kinds: ['@veg', '@veg'], x: 0 }], ['dispenser', { station: 'dispenser', kind: '@patty', n: 4, x: -1.8 }]] },
  { id: 'teach_doubleGrill', role: 'teach', intent: 'Four raw patties, Double Grill makes eight.', difficulty: 1, minLevel: 11, mirror: false, segs: [['line', { kind: '@patty', n: 4, x: 0, cook: 0 }], ['station', { station: 'doubleGrill' }]] },
  { id: 'teach_spatula', role: 'teach', intent: 'Slow spatula on the left, then a normal one on the right.', difficulty: 1, minLevel: 13, mirror: false, segs: [['line', { kinds: ['@cheese', '@veg'], x: 0 }], ['spatula', { side: -1, period: 2.8 }], ['gap', { len: 6 }], ['spatula', { side: 1, period: 2.4, phase: 0.3 }]] },
  { id: 'teach_toaster', role: 'teach', intent: 'Full-width toaster after a short line.', difficulty: 1, minLevel: 23, mirror: false, segs: [['line', { kinds: ['@cheese', '@veg', '@cheese'], x: 0 }], ['station', { station: 'toaster' }]] },
  { id: 'teach_hands', role: 'teach', intent: 'One side slowly, then the other.', difficulty: 1, minLevel: 27, mirror: false, segs: [['line', { kinds: ['@extra', '@extra'], x: 0 }], ['hands', { side: -1, period: 2.8 }], ['gap', { len: 6 }], ['hands', { side: 1, period: 2.4, phase: 0.5 }]] },
  { id: 'teach_slicer', role: 'teach', intent: 'Three veg, slicer makes six.', difficulty: 1, minLevel: 42, mirror: false, segs: [['line', { kinds: ['@veg', '@veg', '@veg'], x: 0 }], ['station', { station: 'slicer' }]] },
  { id: 'teach_flambe', role: 'teach', intent: 'Side burner with a free lane, then a centre one.', difficulty: 1, minLevel: 43, mirror: false, segs: [['flambe', { x: -1.8, period: 2.6, on: 0.7 }], ['line', { kinds: ['@patty', '@cheese'], x: 1.8 }], ['gap', { len: 6 }], ['flambe', { x: 0, w: 3.4, period: 2.4, on: 0.8 }]] },
  { id: 'teach_factory_ketchup', role: 'teach', intent: 'Factory opener: bacon line into the ketchup station (sets up BBQ Smokehouse).', difficulty: 1, minLevel: 61, mirror: false, segs: [['line', { kinds: ['@extra', '@patty', '@extra'], x: 0 }], ['station', { station: 'sauce' }]] },
  { id: 'teach_claw', role: 'teach', intent: 'Slow short rail, then full rail.', difficulty: 1, minLevel: 63, mirror: false, segs: [['claw', { range: 1.9, speed: 2.4 }], ['gap', { len: 6 }], ['claw', { range: 2.4, speed: 3.0, phase: 0.4 }]] },
  { id: 'teach_megaDispenser', role: 'teach', intent: 'Eight patties at once into a grill.', difficulty: 1, minLevel: 69, mirror: false, segs: [['dispenser', { station: 'megaDispenser', kind: '@patty', n: 8, x: 0, w: 7.2 }], ['station', { station: 'grill' }]] },
  { id: 'teach_laser', role: 'teach', intent: 'High slow beam over the left lane, then the normal one (same lane).', difficulty: 1, minLevel: 83, mirror: false, segs: [['laser', { x: -1.3, w: 4.4, h: 2.4, period: 2.6, on: 0.9 }], ['gap', { len: 6 }], ['laser', { x: -1.3, w: 4.4, h: 2.0, period: 2.2, on: 1.0, phase: 0.3 }]] },
  { id: 'teach_recipeDispenser', role: 'teach', intent: 'Full-width recipe kit.', difficulty: 1, minLevel: 85, mirror: false, segs: [['dispenser', { station: 'recipeDispenser', x: 0, w: 7.2 }], ['line', { kinds: ['@veg', '@cheese'], x: 0 }]] },

  // ---- finales (always last; the "dress the burger" stretch before the finish)
  { id: 'fin_grill_veg', role: 'finale', intent: 'Last grill, then fresh toppings.', difficulty: 1, minLevel: 1, segs: [['station', { station: 'grill' }], ['zigzag', { kinds: ['@veg', '@cheese', '@veg'], n: 8 }]] },
  { id: 'fin_sauce_gates', role: 'finale', intent: 'v0.1 L3 ending: sauce + two good gates.', difficulty: 1, minLevel: 3, segs: [['station', { station: 'sauce' }], ['gates', { gateL: 'valueUp', gateR: 'add5' }], ['line', { kinds: ['@cheese', '@veg', '@veg'], x: 0.5 }]] },
  { id: 'fin_melt_sauce', role: 'finale', intent: 'v0.1 L5 ending: melt + sauce + value gate.', difficulty: 2, minLevel: 5, segs: [['station', { station: 'cheese' }], ['station', { station: 'sauce' }], ['gate', { effect: 'valueUp', x: 0, w: 3.4 }], ['line', { kinds: ['@extra', '@cheese', '@veg', '@veg', '@cheese'], x: 0 }]] },
  { id: 'fin_toast_sauce', role: 'finale', intent: 'Toast + sauce finish.', difficulty: 1, minLevel: 23, segs: [['station', { station: 'toaster' }], ['station', { station: 'sauce' }], ['line', { kinds: ['@cheese', '@veg', '@extra'], x: 0 }]] },
  { id: 'fin_ketchup_gates', role: 'finale', intent: 'Ketchup + good gates finish (was the BBQ smoker).', difficulty: 1, minLevel: 61, segs: [['station', { station: 'sauce' }], ['gates', { gateL: 'valueUp', gateR: 'x2patty' }], ['line', { kinds: ['@extra', '@cheese', '@veg'], x: 0 }]] },

  // ---- kitchen flavour / combo debuts (forced once on their debut level, then normal pool)
  { id: 'dn_spatula_hands', role: 'hazard', intent: 'Spatula then hands: read two motions.', difficulty: 4, minLevel: 32, kitchens: ['diner'], segs: [['spatula', { side: -1 }], ['gap', { len: 6 }], ['hands', { side: 0, period: 2.4, phase: 0.3 }]] },
  { id: 'dn_counter_rush', role: 'collect', intent: 'Breakfast line past the counter into the toaster.', difficulty: 3, minLevel: 36, kitchens: ['diner'], segs: [['line', { kinds: ['egg', 'bacon', 'egg', 'bacon'], x: 0 }], ['hands', { side: 0, period: 2.2 }], ['station', { station: 'toaster' }]] },
  { id: 'pr_tasting_fork', role: 'choice', intent: 'Wagyu on the hot grill (risk) vs mushroom-swiss on the safe grill.', difficulty: 3, minLevel: 53, kitchens: ['premium'], segs: [['fork', { left: ['wagyu', 'wagyu', 'wagyu'], right: ['mushroom', 'swiss', 'mushroom', 'swiss'], leftStation: 'hotgrill', rightStation: 'grill' }]] },
  { id: 'pr_flambe_slicer', role: 'cook', intent: 'Veg past a burner into the slicer.', difficulty: 3, minLevel: 56, kitchens: ['premium'], segs: [['zigzag', { kinds: ['@veg', '@veg', '@cheese'], n: 9 }], ['flambe', { x: 0, w: 3.2, period: 2.2, on: 0.8 }], ['station', { station: 'slicer' }]] },
  { id: 'fc_assembly', role: 'cook', intent: 'Mega dispenser > press > grill > claw: the assembly line.', difficulty: 4, minLevel: 73, kitchens: ['factory'], segs: [['dispenser', { station: 'megaDispenser', kind: '@patty', n: 8, x: 0, w: 7.2 }], ['press', { side: -1, phase: 0.3 }], ['station', { station: 'grill' }], ['claw', { range: 2.4, speed: 3.2 }]] },
  { id: 'fc_club_tower', role: 'collect', intent: 'Club buns + patties: build a Big Stack.', difficulty: 2, minLevel: 76, kitchens: ['factory', 'future'], segs: [['cluster', { kinds: ['clubBun', '@patty', '@cheese', 'lettuce'], rows: 4, cols: 4 }], ['station', { station: 'grill' }]] },
  { id: 'ft_grid', role: 'hazard', intent: 'Two lasers around a plant-patty slalom.', difficulty: 4, minLevel: 87, kitchens: ['future'], segs: [['laser', { x: -1.3, w: 4.4, h: 2.2, period: 2.0, on: 1.0 }], ['zigzag', { kinds: ['plant', '@veg', '@cheese'], n: 10, amp: 2.3 }], ['laser', { x: 1.3, w: 4.4, h: 2.0, period: 2.0, on: 1.0, phase: 0.5 }]] },
  { id: 'ft_recipe_race', role: 'choice', intent: 'Slicer veg lane vs Double Grill lane, then a recipe kit for everyone.', difficulty: 3, minLevel: 93, kitchens: ['future'], segs: [['fork', { left: ['@veg', '@veg', '@veg', '@veg'], right: ['@patty', '@cheese'], leftStation: 'slicer', rightStation: 'doubleGrill' }], ['dispenser', { station: 'recipeDispenser', x: 0, w: 7.2 }]] },
];

// ---------------------------------------------------------------- archetypes

export type Archetype = 'teach' | 'standard' | 'feast' | 'gauntlet' | 'cook' | 'route' | 'breather' | 'milestone' | 'boss';

export interface ArchetypeSpec {
  /** Chunk roles in order (milestone/boss use MILESTONES instead). */
  slots: readonly ChunkRole[];
  speedOffset: number;
  /** Target run length in seconds [min, max]. */
  lengthSec: readonly [number, number];
  /** Multiplier on the kitchen hazard density (result capped by DIFFICULTY.hazardDensityCap). */
  hazardMult: number;
  intent: string;
}

export const ARCHETYPES: Readonly<Record<Archetype, ArchetypeSpec>> = {
  // v0.3 (Food Empire Rush): runs 25-45 s. Every range is ~0.78x the v0.2 one; max + lengthToleranceSec (3) <= 45.
  // Slot lists unchanged: the composer only pads to the min / trims collect chunks above max + tolerance.
  teach: { slots: ['opener', 'collect', 'teach', 'collect', 'cook', 'collect', 'choice', 'finale'], speedOffset: -0.5, lengthSec: [28, 34], hazardMult: 0.6, intent: 'Introduce one new thing safely, repeat it twice.' },
  standard: { slots: ['opener', 'collect', 'cook', 'hazard', 'collect', 'choice', 'hazard', 'collect', 'cook', 'finale'], speedOffset: 0, lengthSec: [32, 38], hazardMult: 1.0, intent: 'Balanced mix.' },
  feast: { slots: ['opener', 'collect', 'collect', 'cook', 'choice', 'collect', 'hazard', 'collect', 'cook', 'finale'], speedOffset: 0.3, lengthSec: [34, 40], hazardMult: 0.7, intent: 'Huge tower, power fantasy.' },
  gauntlet: { slots: ['opener', 'hazard', 'collect', 'hazard', 'hazard', 'collect', 'hazard', 'cook', 'finale'], speedOffset: -0.3, lengthSec: [28, 34], hazardMult: 1.4, intent: 'Skill test; protection and dodging pay off.' },
  cook: { slots: ['opener', 'collect', 'cook', 'collect', 'cook', 'hazard', 'cook', 'collect', 'cook', 'finale'], speedOffset: -0.2, lengthSec: [32, 38], hazardMult: 0.8, intent: 'Station chains and recipes; the cooking pillar.' },
  route: { slots: ['opener', 'choice', 'collect', 'choice', 'hazard', 'choice', 'collect', 'finale'], speedOffset: 0, lengthSec: [30, 36], hazardMult: 1.0, intent: 'Forks and greedy-vs-safe decisions.' },
  breather: { slots: ['opener', 'collect', 'cook', 'collect', 'choice', 'finale'], speedOffset: -0.4, lengthSec: [25, 30], hazardMult: 0.5, intent: 'Short, generous, fast payout after a hard level.' },
  // Milestones/bosses are fixed lists: only padded up to the min, never trimmed (their authored length wins).
  milestone: { slots: [], speedOffset: 0.2, lengthSec: [35, 40], hazardMult: 1.1, intent: 'Hand-authored big order (x0 levels).' },
  boss: { slots: [], speedOffset: 0.3, lengthSec: [38, 42], hazardMult: 1.2, intent: 'Kitchen finale: everything taught in the kitchen, ends with a giant tower.' },
};

// ---------------------------------------------------------------- difficulty curve

export interface KitchenCurve {
  /** Authored speed lerps from start (first level of kitchen) to end (last), plus archetype offset.
   *  Runtime speed = authored x BALANCE.track.speedScale (1.2, 2026-12-04). */
  speed: readonly [number, number];
  /** Hazards per 100 authored units of track, same lerp (per second unchanged by the speed/zScale knobs). */
  hazardDensity: readonly [number, number];
  /** Chunk difficulty window grows inside the kitchen: [min, max] at start and at end. */
  difficultyStart: readonly [number, number];
  difficultyEnd: readonly [number, number];
}

export const KITCHEN_CURVES: Readonly<Record<KitchenId, KitchenCurve>> = {
  classic: { speed: [9.2, 11.0], hazardDensity: [0.8, 2.0], difficultyStart: [1, 2], difficultyEnd: [2, 4] },
  diner: { speed: [10.0, 11.6], hazardDensity: [1.6, 2.4], difficultyStart: [1, 3], difficultyEnd: [2, 4] },
  premium: { speed: [10.4, 12.0], hazardDensity: [1.8, 2.6], difficultyStart: [1, 3], difficultyEnd: [3, 5] },
  factory: { speed: [10.8, 12.4], hazardDensity: [2.0, 2.8], difficultyStart: [2, 4], difficultyEnd: [3, 5] },
  future: { speed: [11.2, 12.8], hazardDensity: [2.2, 3.0], difficultyStart: [2, 4], difficultyEnd: [3, 5] },
};

export const DIFFICULTY = {
  /** v0.1 levels 1-5 keep their own authored speeds (8.4, 9.0, 9.5, 10.0, 10.6; x speedScale 1.2 at build). */
  v01Levels: 5,
  hazardDensityCap: 3.0,
  /** Minimum pickups per 100 authored units (food pillar; v0.1 L1 has ~33). The runtime track is
   *  BALANCE.track.zScale longer, so the validator divides this by zScale for world units. */
  pickupsPer100Min: 18,
} as const;

// ---------------------------------------------------------------- per-level arcs (levels 6-100)

export type TeachRef = `i:${IngredientId}` | `s:${StationId}` | `h:${HazardId}`;

export interface LevelStep {
  a: Archetype;
  /** Unlock taught on this level (its teach chunk is forced in). Ingredients use teach_ingredient. */
  teach?: TeachRef;
  /** Chunk id that debuts on this level (forced in once). */
  debut?: string;
  /** Short note for the designer/QA. */
  note?: string;
}

/** Index 0 = level 1. Levels 1-5 are v0.1 (levels.ts). Every x0 level is a milestone/boss. */
export const LEVEL_ARCS: readonly LevelStep[] = [
  // ---- Classic Burger Kitchen 1-20
  { a: 'standard', note: 'v0.1 L1 First Burger' },
  { a: 'standard', note: 'v0.1 L2 Double Trouble' },
  { a: 'standard', note: 'v0.1 L3 Hot Kitchen' },
  { a: 'standard', note: 'v0.1 L4 Bacon Madness' },
  { a: 'milestone', note: 'v0.1 L5 Mega Burger' },
  { a: 'teach', teach: 's:dispenser' },
  { a: 'feast', teach: 'i:onion' },
  { a: 'standard', note: 'Food Truck unlocks' },
  { a: 'cook', note: 'Onion Crunch recipe' },
  { a: 'milestone' },
  { a: 'teach', teach: 's:doubleGrill' },
  { a: 'route', debut: 'ck_double_vs_hot' },
  { a: 'teach', teach: 'h:spatula' },
  { a: 'feast' },
  { a: 'gauntlet', debut: 'hz_spatula_pair' },
  { a: 'cook' },
  { a: 'route', debut: 'ch_dispensers' },
  { a: 'standard', debut: 'hz_alley' },
  { a: 'breather' },
  { a: 'boss' },
  // ---- American Diner 21-40
  { a: 'teach', teach: 'i:chicken', note: 'new kitchen, Fast Food unlocks' },
  { a: 'cook', note: 'Crispy Chicken recipe' },
  { a: 'teach', teach: 's:toaster' },
  { a: 'standard', debut: 'ch_fork_toaster' },
  { a: 'teach', teach: 'i:egg' },
  { a: 'cook', note: 'Diner Breakfast recipe' },
  { a: 'teach', teach: 'h:hands' },
  { a: 'route' },
  { a: 'feast', teach: 'i:swiss' },
  { a: 'milestone' },
  { a: 'breather', note: 'Drive-Thru unlocks' },
  { a: 'gauntlet', debut: 'dn_spatula_hands' },
  { a: 'feast', teach: 'i:jalapeno' },
  { a: 'standard' },
  { a: 'cook', note: 'Spicy Chicken recipe' },
  { a: 'route', debut: 'dn_counter_rush' },
  { a: 'gauntlet' },
  { a: 'feast' },
  { a: 'breather' },
  { a: 'boss' },
  // ---- Premium Restaurant 41-60
  { a: 'feast', note: 'new kitchen, Brioche bun, Premium House unlocks' },
  { a: 'teach', teach: 's:slicer' },
  { a: 'teach', teach: 'h:flambe' },
  { a: 'route', debut: 'ch_fork_flambe' },
  { a: 'teach', teach: 'i:wagyu' },
  { a: 'cook', note: 'Wagyu Deluxe recipe' },
  { a: 'standard' },
  { a: 'teach', teach: 'i:mushroom' },
  { a: 'cook', note: 'Mushroom Swiss recipe' },
  { a: 'milestone' },
  { a: 'breather' },
  { a: 'gauntlet' },
  { a: 'route', debut: 'pr_tasting_fork' },
  { a: 'feast' },
  { a: 'standard' },
  { a: 'cook', debut: 'pr_flambe_slicer' },
  { a: 'gauntlet' },
  { a: 'feast' },
  { a: 'breather' },
  { a: 'boss' },
  // ---- Burger Factory 61-80
  { a: 'teach', teach: 's:sauce', note: 'new kitchen, Burger Factory unlocks; ketchup line for BBQ Smokehouse (BBQ smoker removed 2026-12-05)' },
  { a: 'cook', note: 'BBQ Smokehouse recipe' },
  { a: 'teach', teach: 'h:claw' },
  { a: 'standard' },
  { a: 'route' },
  { a: 'teach', teach: 'i:clubBun' },
  { a: 'cook', note: 'Big Stack recipe' },
  { a: 'gauntlet' },
  { a: 'teach', teach: 's:megaDispenser' },
  { a: 'milestone' },
  { a: 'breather' },
  { a: 'gauntlet', debut: 'hz_press_claw' },
  { a: 'cook', debut: 'fc_assembly' },
  { a: 'feast' },
  { a: 'standard' },
  { a: 'feast', debut: 'fc_club_tower' },
  { a: 'gauntlet' },
  { a: 'route' },
  { a: 'breather' },
  { a: 'boss' },
  // ---- Future Kitchen 81-100
  { a: 'teach', teach: 'i:plant', note: 'new kitchen, Charcoal bun, Franchise unlocks' },
  { a: 'cook', note: 'Green Future recipe' },
  { a: 'teach', teach: 'h:laser' },
  { a: 'route', debut: 'ch_fork_laser' },
  { a: 'teach', teach: 's:recipeDispenser' },
  { a: 'standard' },
  { a: 'gauntlet', debut: 'ft_grid' },
  { a: 'feast' },
  { a: 'breather' },
  { a: 'milestone' },
  { a: 'standard' },
  { a: 'cook' },
  { a: 'route', debut: 'ft_recipe_race' },
  { a: 'gauntlet' },
  { a: 'feast' },
  { a: 'standard' },
  { a: 'gauntlet' },
  { a: 'cook' },
  { a: 'breather' },
  { a: 'boss' },
];

/** Teach chunk per unlock; ingredients default to teach_ingredient. */
export const TEACH_CHUNKS: Readonly<Partial<Record<TeachRef, string>>> = {
  's:dispenser': 'teach_dispenser',
  's:doubleGrill': 'teach_doubleGrill',
  'h:spatula': 'teach_spatula',
  's:toaster': 'teach_toaster',
  'h:hands': 'teach_hands',
  's:slicer': 'teach_slicer',
  'h:flambe': 'teach_flambe',
  's:sauce': 'teach_factory_ketchup', // L61 only (L1-5 are authored)
  'h:claw': 'teach_claw',
  's:megaDispenser': 'teach_megaDispenser',
  'h:laser': 'teach_laser',
  's:recipeDispenser': 'teach_recipeDispenser',
};

// ---------------------------------------------------------------- milestones (fixed sequences, no RNG)

export interface MilestoneDef {
  level: number;
  name: string;
  boss: boolean;
  concept: string;
  /** 'v01' = use levels.ts index level-1 unchanged. Otherwise chunk ids in order. */
  source: 'v01' | 'chunks';
  chunks: readonly string[];
}

export const MILESTONES: readonly MilestoneDef[] = [
  { level: 5, name: 'Mega Burger', boss: false, concept: 'v0.1 finale, unchanged.', source: 'v01', chunks: [] },
  // v0.2 balance: non-boss milestones swap the 20-item feast pile for a normal collect chunk; bosses keep it
  // (giant tower) but swap col_slalom -> col_offset_lines; ck_full_line -> ck_grill_melt where the finale
  // already has sauce (one sauce + one value gate per milestone).
  // Re-sim outliers (L10 2.4x, L90 3.7x, L100 2.45x): these three end on the plain fin_grill_veg (no sauce
  // + value gate, about x1.4 less). L10 also drops ch_gates_good (x2 patties) and keeps one sauce via
  // ck_full_line. L90 drops ch_dispensers.
  { level: 10, name: 'Lunch Rush', boss: false, concept: 'Big order with dispensers and the cooking chain.', source: 'chunks', chunks: ['op_cluster', 'ck_dispense_grill', 'col_zigzag_wide', 'hz_knife_side', 'col_extra_line', 'ck_full_line', 'hz_press_side', 'col_slalom', 'fin_grill_veg'] },
  { level: 20, name: 'Classic Finale', boss: true, concept: 'Every Classic hazard and station; ends with a giant tower.', source: 'chunks', chunks: ['op_sides', 'ck_double_grill', 'hz_spatula', 'ch_fork_greedy', 'col_feast_pile', 'hz_alley', 'ck_hot_or_safe', 'col_offset_lines', 'hz_spatula_pair', 'ch_dispensers', 'ck_grill_melt', 'fin_melt_sauce'] },
  { level: 30, name: 'Diner Rush Hour', boss: false, concept: 'Breakfast and chicken orders; toaster twice.', source: 'chunks', chunks: ['op_line', 'ck_toaster', 'col_extra_line', 'hz_hands', 'ch_fork_toaster', 'col_zigzag_wide', 'hz_spatula', 'ck_grill_melt', 'ch_gates_good', 'fin_toast_sauce'] },
  { level: 40, name: 'Diner Showdown', boss: true, concept: 'Hands, spatulas and forks at Diner top speed.', source: 'chunks', chunks: ['op_cluster', 'ck_double_grill', 'dn_spatula_hands', 'col_offset_lines', 'ch_fork_press', 'dn_counter_rush', 'hz_alley', 'col_feast_pile', 'ch_dispensers', 'ck_grill_melt', 'hz_hands', 'fin_toast_sauce'] },
  { level: 50, name: "Chef's Table", boss: false, concept: 'Premium tasting menu: wagyu, mushrooms, slicer.', source: 'chunks', chunks: ['op_zigzag', 'ck_slicer', 'col_new_spotlight', 'hz_flambe_pair', 'ck_hot_or_safe', 'col_zigzag_wide', 'ch_fork_flambe', 'ck_grill_melt', 'ch_gates_quality', 'fin_melt_sauce'] },
  { level: 60, name: 'Michelin Night', boss: true, concept: 'Precision: flambe rhythms and risky premium forks.', source: 'chunks', chunks: ['op_line', 'pr_tasting_fork', 'hz_flambe_pair', 'col_offset_lines', 'pr_flambe_slicer', 'hz_spatula_pair', 'ch_fork_flambe', 'col_feast_pile', 'hz_hands', 'ck_grill_melt', 'ch_gates_good', 'fin_toast_sauce'] },
  { level: 70, name: 'Assembly Line', boss: false, concept: 'Volume: mega dispensers, ketchup, Big Stack.', source: 'chunks', chunks: ['op_cluster', 'ck_mega', 'hz_claw', 'col_extra_line', 'ck_bacon_ketchup', 'ch_fork_press', 'col_zigzag_wide', 'hz_press_center', 'ck_double_grill', 'fin_ketchup_gates'] },
  { level: 80, name: 'Overdrive', boss: true, concept: 'Factory at full speed; claws over presses.', source: 'chunks', chunks: ['op_sides', 'fc_assembly', 'hz_press_claw', 'col_offset_lines', 'ck_double_vs_hot', 'fc_club_tower', 'hz_claw', 'ch_fork_knife', 'col_feast_pile', 'hz_flambe_pair', 'ck_mega', 'fin_ketchup_gates'] },
  { level: 90, name: 'Orbit Diner', boss: false, concept: 'Future feast: recipe kits and plant patties.', source: 'chunks', chunks: ['op_zigzag', 'ck_recipe_kit', 'hz_laser', 'col_new_spotlight', 'ch_fork_laser', 'col_zigzag_wide', 'hz_claw', 'ck_slicer', 'col_offset_lines', 'fin_grill_veg'] },
  { level: 100, name: 'Burger Galaxy', boss: true, concept: 'Final: one signature chunk from every kitchen, then the tallest tower.', source: 'chunks', chunks: ['op_cluster', 'ck_double_grill', 'hz_spatula_pair', 'dn_counter_rush', 'pr_tasting_fork', 'hz_flambe_pair', 'fc_assembly', 'fc_club_tower', 'ft_grid', 'ft_recipe_race', 'col_feast_pile', 'fin_grill_veg'] },
];

// ---------------------------------------------------------------- generator rules

export const GENERATOR = {
  /** seed = (seedBase ^ Math.imul(level, 2654435761)) >>> 0, RNG = mulberry32. Same level = same layout. */
  seedBase: 0x5eed_b0b0,
  chunkCooldownLevels: 2,
  noRepeatInLevel: true,
  maxRerolls: 5,
  /** Reaction-time rule: forced lane changes at least this far apart (seconds at level speed). */
  minReactionSec: 1.0,
  targetReactionSec: 1.25,
  /** Food first: gates never dominate. */
  maxGateSegments: 4,
  maxGateShareOfLength: 0.15,
  /** Newest pickup ingredient counts as '@new' for this many levels after its unlock, then '@new' = '@extra'. */
  newIngredientSpotlightLevels: 5,
  /** Allowed overshoot of the length target before trimming the last collect chunk. */
  lengthToleranceSec: 3,
} as const;

// ---------------------------------------------------------------- endless mode

export const ENDLESS = {
  startsAfterLevel: 100,
  /** Visual kitchen rotates every N levels (all content unlocked; pools of the shown kitchen). */
  kitchenRotation: ['classic', 'diner', 'premium', 'factory', 'future'] as readonly KitchenId[],
  levelsPerKitchen: 5,
  archetypeCycle: ['standard', 'feast', 'gauntlet', 'route', 'cook', 'standard', 'breather', 'feast', 'gauntlet'] as readonly Archetype[],
  /** Every 10th endless level replays a milestone/boss from MILESTONES (chunks source), at endless speed. */
  remixMilestoneEvery: 10,
  /** Authored: runtime is x BALANCE.track.speedScale, i.e. 14.4 + 0.024/level, cap 16.2 u/s. */
  speedStart: 12.0,
  speedPerLevel: 0.02,
  speedMax: 13.5,
  hazardDensity: 2.8,
  difficultyWindow: [3, 5] as readonly [number, number],
  /** Payout scaling lives in economy.ts PAYOUT.endless. */
} as const;

// ---------------------------------------------------------------- pure helpers

export function levelStep(level: number): LevelStep | undefined {
  return LEVEL_ARCS[level - 1];
}

export function milestoneFor(level: number): MilestoneDef | undefined {
  return MILESTONES.find((m) => m.level === level);
}

function kitchenIdFor(level: number): KitchenId {
  if (level <= 20) return 'classic';
  if (level <= 40) return 'diner';
  if (level <= 60) return 'premium';
  if (level <= 80) return 'factory';
  return 'future';
}

/** 0..1 position inside the kitchen (level 1 -> 0, level 20 -> 1). */
function kitchenT(level: number): number {
  return (((level - 1) % 20) / 19);
}

/** Planned speed for levels 6-100 (levels 1-5 use levels.ts). */
export function plannedSpeed(level: number): number {
  const step = levelStep(level);
  const c = KITCHEN_CURVES[kitchenIdFor(level)];
  const t = kitchenT(level);
  const base = c.speed[0] + (c.speed[1] - c.speed[0]) * t;
  return base + (step ? ARCHETYPES[step.a].speedOffset : 0);
}

/** Planned hazards per 100 units for levels 6-100. */
export function plannedHazardDensity(level: number): number {
  const step = levelStep(level);
  const c = KITCHEN_CURVES[kitchenIdFor(level)];
  const t = kitchenT(level);
  const base = c.hazardDensity[0] + (c.hazardDensity[1] - c.hazardDensity[0]) * t;
  return Math.min(DIFFICULTY.hazardDensityCap, base * (step ? ARCHETYPES[step.a].hazardMult : 1));
}
