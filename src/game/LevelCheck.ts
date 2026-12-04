// Pure level helpers shared by World (runtime) and LevelComposer (generation):
// segment expansion into absolute entity specs and the fairness validator.

import { BALANCE, KITCHEN_HAZARDS, KITCHEN_STATIONS } from '../config/balance';
import type { LevelDef } from '../config/levels';
import { FEEL } from '../config/feel';
import { GENERATOR, DIFFICULTY } from '../config/progression';
import { SEGMENTS, mirrorSpec, type EntitySpec } from '../config/segments';

export const FINISH_PAD = 4;
/** Allowed run length (seconds at level speed) for composed levels. */
export const RUN_SEC = [30, 60] as const;

export const HAZARD_TYPES = new Set<EntitySpec['t']>(['knife', 'hotplate', 'spoiled', 'press', 'spatula', 'hands', 'flambe', 'claw', 'laser']);

/** Expands a level definition into absolute-distance entity specs. */
export function expandLevel(def: LevelDef): { specs: EntitySpec[]; length: number } {
  const specs: EntitySpec[] = [];
  let cursor = 0;
  for (const [name, params, mirrored] of def.segments) {
    const seg = SEGMENTS[name];
    if (!seg) { console.warn(`Unknown segment "${name}"`); continue; }
    const s = seg(params ?? {});
    for (const it of s.items) {
      const e = mirrored ? mirrorSpec(it) : it;
      specs.push({ ...e, d: e.d + cursor } as EntitySpec);
    }
    cursor += s.len;
  }
  return { specs, length: cursor + FINISH_PAD };
}

/** Length in units of one segment call (without expanding the whole level). */
export function segmentLength(name: string, params?: object): number {
  const seg = SEGMENTS[name];
  return seg ? seg(params ?? {}).len : 0;
}

/** Safe seconds per cycle of a timed hazard after the fairness clamp World applies. */
export function safeWindow(period: number, on: number): number {
  return period - Math.min(on, period - KITCHEN_HAZARDS.minSafeWindow);
}

interface Lateral { t: EntitySpec['t']; x: number; d: number; span: number }

/**
 * Dev-time fairness check: warns if hazards fully block the belt or crowd each other.
 * v0.1 levels (1-5) keep exactly the v0.1 rules; composed levels add the v0.2 rules
 * (reaction time at level speed, timed-hazard safe window, pickup density, gate budget, length).
 */
export function validateLevel(def: LevelDef, specs: EntitySpec[], levelLength?: number): string[] {
  const warn: string[] = [];
  const half = BALANCE.track.width / 2;
  const v02 = (def.level ?? 0) > DIFFICULTY.v01Levels;
  const inFork = (d: number) => specs.some((s) => s.t === 'divider' && d >= s.d && d <= s.d + s.len);
  // static hazards that occupy part of the belt (v0.1 set + lane flambe; lasers/hands/moving ones are timed or open)
  const lateral: Lateral[] = [];
  for (const s of specs) {
    if (s.t === 'knife') lateral.push({ t: s.t, x: s.x, d: s.d, span: s.r });
    else if (s.t === 'hotplate' || s.t === 'press') lateral.push({ t: s.t, x: s.x, d: s.d, span: s.w / 2 });
    else if (v02 && s.t === 'flambe') lateral.push({ t: s.t, x: s.x, d: s.d, span: s.w / 2 });
  }
  for (const h of lateral) {
    const freeL = (h.x - h.span) + half;
    const freeR = half - (h.x + h.span);
    if (!inFork(h.d) && Math.max(freeL, freeR) < 1.9) warn.push(`${def.name}: hazard ${h.t} at d=${h.d.toFixed(0)} leaves no free lane`);
  }
  const minGap = v02 ? Math.max(8, def.speed * GENERATOR.minReactionSec) : 8;
  const ordered = [...lateral].sort((a, b) => a.d - b.d);
  for (let i = 1; i < ordered.length; i++) {
    const gap = ordered[i].d - ordered[i - 1].d;
    if (gap < minGap && Math.sign(ordered[i].x) !== Math.sign(ordered[i - 1].x) && ordered[i].x !== 0) {
      warn.push(`${def.name}: hazards at d=${ordered[i - 1].d.toFixed(0)} and ${ordered[i].d.toFixed(0)} alternate sides too fast`);
    }
  }
  if (!v02) return warn;

  // ---- v0.2 rules
  let pickups = 0, gates = 0;
  let lastGateD = -1;
  let length = 0;
  for (const s of specs) {
    length = Math.max(length, s.d);
    if (s.t === 'pickup') pickups++;
    else if (s.t === 'gate') { if (Math.abs(s.d - lastGateD) > 0.01) gates++; lastGateD = s.d; }
    else if (s.t === 'hands' || s.t === 'flambe' || s.t === 'laser') {
      if (safeWindow(s.period, s.on) < KITCHEN_HAZARDS.minSafeWindow - 1e-6) warn.push(`${def.name}: ${s.t} at d=${s.d.toFixed(0)} safe window < ${KITCHEN_HAZARDS.minSafeWindow}s`);
    }
  }
  const len = Math.max(1, levelLength ?? length + FINISH_PAD);
  const sec = len / def.speed;
  if (sec < RUN_SEC[0] || sec > RUN_SEC[1]) warn.push(`${def.name}: run length ${sec.toFixed(1)}s outside ${RUN_SEC[0]}-${RUN_SEC[1]}s`);
  const per100 = (pickups / len) * 100;
  if (per100 < DIFFICULTY.pickupsPer100Min * BALANCE.track.pickupDensity) warn.push(`${def.name}: only ${per100.toFixed(1)} pickups per 100u`);
  if (gates > GENERATOR.maxGateSegments) warn.push(`${def.name}: ${gates} gate segments (max ${GENERATOR.maxGateSegments})`);
  if ((gates * 9) / len > GENERATOR.maxGateShareOfLength) warn.push(`${def.name}: gates take more than ${GENERATOR.maxGateShareOfLength * 100}% of the length`);
  return warn;
}

/** Hazard entities per 100 units of track. */
export function hazardDensity(specs: EntitySpec[], length: number): number {
  let n = 0;
  for (const s of specs) if (HAZARD_TYPES.has(s.t)) n++;
  return (n / Math.max(1, length)) * 100;
}

/** Features of a level that predict how tall a good run gets (visual growth curve; see expectedRunLayers). */
export interface GrowthFeatures {
  /** Track pickups one lane-sized band can reach (best band per 3 u window; forks/lanes count once). */
  reach: number;
  /** Items dropped by stations on the best side (dispensers, printer, Double Grill bonus, slicer). */
  drops: number;
  /** Good gate groups taken: +5, x2 patties, x2 cheese. */
  add5: number;
  x2patty: number;
  x2cheese: number;
}

export function growthFeatures(specs: EntitySpec[]): GrowthFeatures {
  const KS = KITCHEN_STATIONS;
  const band = 2 * (BALANCE.player.hitRadius + 0.35); // World.pickupsAt reach on both sides
  const ps = specs.filter((s): s is Extract<EntitySpec, { t: 'pickup' }> => s.t === 'pickup').sort((a, b) => a.d - b.d);
  let reach = 0;
  for (let i = 0; i < ps.length;) {
    let j = i;
    while (j < ps.length && ps[j].d < ps[i].d + 3) j++;
    let best = 0;
    for (let a = i; a < j; a++) {
      let c = 0;
      for (let b = i; b < j; b++) if (ps[b].x >= ps[a].x - 1e-6 && ps[b].x < ps[a].x + band) c++;
      if (c > best) best = c;
    }
    reach += best;
    i = j;
  }
  // stations and gates side by side (same d) are alternatives: count the best one of each group
  const f: GrowthFeatures = { reach, drops: 0, add5: 0, x2patty: 0, x2cheese: 0 };
  const drop = (s: Extract<EntitySpec, { t: 'station' }>): number => {
    switch (s.s) {
      case 'dispenser': return s.n ?? KITCHEN_HAZARDS.dispenserCount;
      case 'megaDispenser': return s.n ?? KITCHEN_HAZARDS.megaDispenserCount;
      case 'recipeDispenser': return KS.recipeKitMaxItems;
      case 'doubleGrill': return KS.doubleGrillMaxBonus;
      case 'slicer': return KS.slicerMaxExtra;
      default: return 0;
    }
  };
  const gateRank = (e: string) => (e === 'x2patty' ? 3 : e === 'add5' ? 2 : e === 'x2cheese' ? 1 : 0);
  const sts = specs.filter((s): s is Extract<EntitySpec, { t: 'station' }> => s.t === 'station').sort((a, b) => a.d - b.d);
  for (let i = 0; i < sts.length;) {
    let j = i, best = 0;
    for (; j < sts.length && sts[j].d < sts[i].d + 1.5; j++) best = Math.max(best, drop(sts[j]));
    f.drops += best;
    i = j;
  }
  const gs = specs.filter((s): s is Extract<EntitySpec, { t: 'gate' }> => s.t === 'gate').sort((a, b) => a.d - b.d);
  for (let i = 0; i < gs.length;) {
    let j = i, best = 0;
    for (; j < gs.length && gs[j].d < gs[i].d + 1.5; j++) best = Math.max(best, gateRank(gs[j].effect));
    if (best === 3) f.x2patty++;
    else if (best === 2) f.add5++;
    else if (best === 1) f.x2cheese++;
    i = j;
  }
  return f;
}

/**
 * Expected real layers above the bun at the finish of a good run (the bot is the proxy), from the level spec and
 * the run's start items and Ingredient Multiplier chance. Visual only: it shapes the growth curve (Stack).
 */
export function expectedRunLayers(f: GrowthFeatures, start: number, doubleChance: number): number {
  const G = FEEL.tower.growth;
  const picks = f.reach * G.reach * (1 + doubleChance * G.double);
  const e = start + picks + f.drops * G.drops + f.add5 * G.add5 + f.x2cheese * G.x2cheese;
  return Math.min(BALANCE.stack.maxLayers - 1, e * (1 + f.x2patty * G.x2patty));
}
