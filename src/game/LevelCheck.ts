// Pure level helpers shared by World (runtime) and LevelComposer (generation):
// segment expansion into absolute entity specs and the fairness validator.

import { BALANCE, KITCHEN_HAZARDS } from '../config/balance';
import type { LevelDef } from '../config/levels';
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
  if (per100 < DIFFICULTY.pickupsPer100Min) warn.push(`${def.name}: only ${per100.toFixed(1)} pickups per 100u`);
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
