// Level composer: turns progression.ts (arcs, archetypes, chunks, milestones, endless rules)
// into LevelDefs. levelDef(index) is deterministic (seeded per level) and cached.
//
//   L1-5    v0.1 levels from levels.ts, unchanged (Classic kitchen).
//   L6-100  LEVEL_ARCS archetype -> slot roles -> weighted chunk picks (eligibility: role, minLevel,
//           referenced ids unlocked, kitchen filter, difficulty window, 2-level cooldown, no repeat
//           in a level, gate budget). Teach/debut chunks are forced in. Ingredient slots resolve from
//           the kitchen pools; chunks may be mirrored. Hazard density and length are then nudged to
//           the plan by swapping/adding/removing collect and hazard chunks. The fairness validator
//           runs last; failures reroll with seed + 1000 (max GENERATOR.maxRerolls, best attempt kept).
//   Milestones / bosses (x0 levels): fixed chunk lists (no RNG except deterministic slot resolution).
//   Endless (L101+): visual kitchen rotates every 5 levels, archetypes cycle, every 10th level remixes
//           a milestone, speed 12.0 + 0.02/level (max 13.5), hazard density 2.8, all content unlocked.
//
// Units: composition (lengths, pacing, density, reaction gaps) runs in authored units at the authored speed.
// The finished LevelDef carries the runtime speed (authored x BALANCE.track.speedScale); expandLevel scales the
// distances by BALANCE.track.zScale (2026-12-04: +20% speed with the same timing).

import {
  HAZARDS_V2, INGREDIENTS_V2, KITCHENS, STATIONS_V2, kitchenForLevel,
  type IngredientId, type KitchenId, type KitchenSpec, type PoolEntry,
} from '../config/content';
import { KIND_BY_ID, type Kind } from '../config/ingredients';
import { LEVELS, type LevelDef, type SegmentCall } from '../config/levels';
import {
  ARCHETYPES, CHUNKS, DIFFICULTY, ENDLESS, GENERATOR, KITCHEN_CURVES, LEVEL_ARCS, MILESTONES, TEACH_CHUNKS,
  plannedHazardDensity, plannedSpeed,
  type Archetype, type ChunkDef, type ChunkParams, type ChunkRole, type IngRef, type IngredientSlot,
} from '../config/progression';
import { SEGMENTS, mirrorSpec, type EntitySpec, type SegParams } from '../config/segments';
import { BALANCE } from '../config/balance';
import { FINISH_PAD, expandLevel, hazardDensity, segmentLength, validateLevel } from './LevelCheck';

const LAST_LEVEL = ENDLESS.startsAfterLevel; // 100
const HAZARD_SEGS = new Set(['knife', 'hotplate', 'spoiled', 'press', 'spatula', 'hands', 'flambe', 'claw', 'laser']);
const GATE_SEGS = new Set(['gates', 'gate']);

// ---------------------------------------------------------------- rng

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function levelSeed(level: number): number {
  return (GENERATOR.seedBase ^ Math.imul(level, 2654435761)) >>> 0;
}

function pickWeighted<T>(items: readonly T[], weight: (t: T) => number, rnd: () => number): T | undefined {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return items[0];
  let r = rnd() * total;
  for (const it of items) { r -= Math.max(0, weight(it)); if (r <= 0) return it; }
  return items[items.length - 1];
}

// ---------------------------------------------------------------- unlocks

const ING_UNLOCK = new Map<string, number>(INGREDIENTS_V2.map((i) => [i.id, i.unlockLevel]));
const STATION_UNLOCK = new Map<string, number>(STATIONS_V2.map((s) => [s.id, s.unlockLevel]));
const HAZARD_UNLOCK = new Map<string, number>(HAZARDS_V2.map((h) => [h.id, h.unlockLevel]));

interface ChunkInfo {
  def: ChunkDef;
  /** Level from which every referenced id is unlocked (and minLevel). */
  unlock: number;
  hazards: number;
  gates: number;
  /** Length in units (segment lengths, independent of slot resolution). */
  len: number;
}

function chunkInfo(c: ChunkDef): ChunkInfo {
  let unlock = c.minLevel;
  let hazards = 0, gates = 0, len = 0;
  const ing = (r?: IngRef) => { if (r && !r.startsWith('@')) unlock = Math.max(unlock, ING_UNLOCK.get(r) ?? 1); };
  for (const [name, p] of c.segs) {
    len += segmentLength(name, p as SegParams | undefined);
    if (HAZARD_SEGS.has(name)) { hazards += name === 'spoiled' ? (p?.xs?.length ?? 1) : 1; unlock = Math.max(unlock, HAZARD_UNLOCK.get(name) ?? 1); }
    if (GATE_SEGS.has(name)) gates++;
    if (!p) continue;
    for (const s of [p.station, p.leftStation, p.rightStation]) if (s) unlock = Math.max(unlock, STATION_UNLOCK.get(s) ?? 1);
    for (const h of [p.leftHazard, p.rightHazard]) if (h) { hazards++; unlock = Math.max(unlock, HAZARD_UNLOCK.get(h) ?? 1); }
    ing(p.kind); ing(p.leftKind); ing(p.rightKind);
    for (const list of [p.kinds, p.left, p.right]) if (list) for (const k of list) ing(k);
  }
  return { def: c, unlock, hazards, gates, len };
}

const INFO = new Map<string, ChunkInfo>(CHUNKS.map((c) => [c.id, chunkInfo(c)]));

// ---------------------------------------------------------------- level context

interface Ctx {
  level: number;
  kitchen: KitchenSpec;
  /** Content unlock horizon (level, or 100 in endless). */
  unlockAt: number;
  archetype: Archetype;
  speed: number;
  density: number;
  diff: readonly [number, number];
  endless: boolean;
  /** Chunk ids used by the previous levels (cooldown). */
  cooldown: Set<string>;
}

function kitchenById(id: KitchenId): KitchenSpec {
  return KITCHENS.find((k) => k.id === id) ?? KITCHENS[0];
}

/** Visual/content kitchen for a 1-based level (endless rotates every 5 levels). */
export function kitchenOfLevel(level: number): KitchenSpec {
  if (level <= LAST_LEVEL) return kitchenForLevel(level);
  const n = level - LAST_LEVEL;
  const rot = ENDLESS.kitchenRotation;
  return kitchenById(rot[Math.floor((n - 1) / ENDLESS.levelsPerKitchen) % rot.length]);
}

function difficultyWindow(level: number, kitchen: KitchenSpec): readonly [number, number] {
  const c = KITCHEN_CURVES[kitchen.id];
  const t = ((level - 1) % 20) / 19;
  return [Math.round(c.difficultyStart[0] + (c.difficultyEnd[0] - c.difficultyStart[0]) * t),
    Math.round(c.difficultyStart[1] + (c.difficultyEnd[1] - c.difficultyStart[1]) * t)];
}

function makeCtx(level: number, cooldown: Set<string>): Ctx {
  if (level > LAST_LEVEL) {
    const n = level - LAST_LEVEL;
    const cyc = ENDLESS.archetypeCycle;
    const archetype = n % ENDLESS.remixMilestoneEvery === 0 ? 'milestone' : cyc[(n - 1) % cyc.length];
    return {
      level, kitchen: kitchenOfLevel(level), unlockAt: LAST_LEVEL, archetype,
      speed: Math.min(ENDLESS.speedMax, ENDLESS.speedStart + ENDLESS.speedPerLevel * n),
      density: ENDLESS.hazardDensity, diff: ENDLESS.difficultyWindow, endless: true, cooldown,
    };
  }
  const kitchen = kitchenForLevel(level);
  const step = LEVEL_ARCS[level - 1];
  return {
    level, kitchen, unlockAt: level, archetype: step.a, speed: plannedSpeed(level), density: plannedHazardDensity(level),
    diff: difficultyWindow(level, kitchen), endless: false, cooldown,
  };
}

// ---------------------------------------------------------------- slot resolution

function pool(ctx: Ctx, entries: readonly PoolEntry[]): PoolEntry[] {
  return entries.filter(([id]) => (ING_UNLOCK.get(id) ?? 1) <= ctx.unlockAt && KIND_BY_ID[id] !== undefined);
}

/** Newest pickup ingredient still in its spotlight window, or undefined. */
function newestIngredient(ctx: Ctx): IngredientId | undefined {
  if (ctx.endless) return undefined;
  let best: { id: IngredientId; lv: number } | undefined;
  for (const i of INGREDIENTS_V2) {
    if (i.form !== 'pickup' || i.unlockLevel > ctx.level || KIND_BY_ID[i.id] === undefined) continue;
    if (!best || i.unlockLevel > best.lv) best = { id: i.id, lv: i.unlockLevel };
  }
  if (!best || ctx.level - best.lv >= GENERATOR.newIngredientSpotlightLevels) return undefined;
  return best.id;
}

const FALLBACK_SLOT: Record<Exclude<IngredientSlot, '@new'>, IngredientId> = { '@patty': 'patty', '@cheese': 'cheese', '@veg': 'lettuce', '@extra': 'bacon' };

function resolveSlots(ctx: Ctx, rnd: () => number): (r: IngRef) => Kind {
  const map = new Map<string, Kind>();
  const k = ctx.kitchen;
  const pick = (slot: Exclude<IngredientSlot, '@new'>): Kind => {
    const src = slot === '@patty' ? k.pools.patty : slot === '@cheese' ? k.pools.cheese : slot === '@veg' ? k.pools.veg : k.pools.extra;
    const p = pool(ctx, src);
    const e = pickWeighted(p, (x) => x[1], rnd);
    return KIND_BY_ID[e ? e[0] : FALLBACK_SLOT[slot]] ?? 'patty';
  };
  return (r: IngRef) => {
    if (!r.startsWith('@')) return KIND_BY_ID[r as IngredientId] ?? 'patty';
    let v = map.get(r);
    if (!v) {
      if (r === '@new') {
        const n = newestIngredient(ctx);
        v = n ? KIND_BY_ID[n]! : (map.get('@extra') ?? pick('@extra'));
      } else v = pick(r as Exclude<IngredientSlot, '@new'>);
      map.set(r, v);
    }
    return v;
  };
}

function toCalls(c: ChunkDef, ctx: Ctx, rnd: () => number, allowMirror: boolean): SegmentCall[] {
  const res = resolveSlots(ctx, rnd);
  const mirrored = allowMirror && c.mirror !== false && rnd() < 0.5;
  return c.segs.map(([name, p]) => {
    const out: SegParams = {};
    if (p) {
      const q = p as ChunkParams;
      for (const key in q) {
        const v = q[key as keyof ChunkParams];
        if (key === 'kind' || key === 'leftKind' || key === 'rightKind') (out as Record<string, unknown>)[key] = res(v as IngRef);
        else if (key === 'kinds' || key === 'left' || key === 'right') (out as Record<string, unknown>)[key] = (v as IngRef[]).map(res);
        else if (key === 'xs') (out as Record<string, unknown>)[key] = [...(v as number[])];
        else (out as Record<string, unknown>)[key] = v;
      }
    }
    return [name, out, mirrored] as SegmentCall;
  });
}

// ---------------------------------------------------------------- chunk selection

interface Slot { role: ChunkRole; chunk: ChunkInfo; forced: boolean }

function eligible(ctx: Ctx, role: ChunkRole, used: Set<string>, gatesLeft: number, relax: number): ChunkInfo[] {
  const out: ChunkInfo[] = [];
  for (const info of INFO.values()) {
    const c = info.def;
    if (c.role !== role || info.unlock > ctx.unlockAt) continue;
    if (role === 'teach') continue; // teach chunks are only forced
    if (c.kitchens && !c.kitchens.includes(ctx.kitchen.id)) continue;
    if (info.gates > gatesLeft) continue;
    // relaxation ladder: 0 strict, 1 ignore cooldown, 2 ignore difficulty floor, 3 ignore ceiling, 4 allow repeats
    if (relax < 1 && ctx.cooldown.has(c.id)) continue;
    const lo = role === 'hazard' || role === 'choice' ? ctx.diff[0] : 1;
    if (relax < 2 && c.difficulty < lo) continue;
    if (relax < 3 && c.difficulty > ctx.diff[1]) continue;
    if (relax < 4 && used.has(c.id)) continue;
    out.push(info);
  }
  return out;
}

function pickChunk(ctx: Ctx, role: ChunkRole, used: Set<string>, gatesLeft: number, rnd: () => number): ChunkInfo | undefined {
  for (let relax = 0; relax <= 4; relax++) {
    const list = eligible(ctx, role, used, gatesLeft, relax);
    if (list.length) {
      const kStart = ctx.kitchen.levels[0];
      return pickWeighted(list, (i) => (i.def.weight ?? 1) * (i.unlock >= kStart && !ctx.endless ? 1.5 : 1), rnd);
    }
  }
  return undefined;
}

function forcedChunks(ctx: Ctx): { teach?: ChunkInfo; debut?: ChunkInfo } {
  if (ctx.endless) return {};
  const step = LEVEL_ARCS[ctx.level - 1];
  const out: { teach?: ChunkInfo; debut?: ChunkInfo } = {};
  if (step.teach) out.teach = INFO.get(TEACH_CHUNKS[step.teach] ?? 'teach_ingredient');
  else if (step.a === 'teach') out.teach = INFO.get('teach_ingredient');
  if (step.debut) out.debut = INFO.get(step.debut);
  return out;
}

function slotsLength(slots: Slot[]): number {
  let n = FINISH_PAD;
  for (const s of slots) n += s.chunk.len;
  return n;
}

function slotsHazards(slots: Slot[]): number {
  let n = 0;
  for (const s of slots) n += s.chunk.hazards;
  return n;
}

function composeSlots(ctx: Ctx, rnd: () => number): Slot[] {
  const A = ARCHETYPES[ctx.archetype];
  const roles = [...A.slots];
  const forced = forcedChunks(ctx);
  const slots: Array<Slot | null> = roles.map(() => null);
  const used = new Set<string>();
  let gatesLeft: number = GENERATOR.maxGateSegments;
  const place = (info: ChunkInfo, at: number) => {
    slots[at] = { role: info.def.role, chunk: info, forced: true };
    used.add(info.def.id);
    gatesLeft -= info.gates;
  };
  if (forced.teach) {
    let at = roles.indexOf('teach');
    if (at < 0) at = Math.min(2, roles.length - 2);
    place(forced.teach, at);
  }
  if (forced.debut) {
    let at = -1;
    for (let i = 1; i < roles.length - 1; i++) if (!slots[i] && roles[i] === forced.debut.def.role) { at = i; break; }
    if (at < 0) {
      at = Math.min(slots[2] ? 3 : 2, roles.length - 2);
      if (slots[at]) { roles.splice(at, 0, forced.debut.def.role); slots.splice(at, 0, null); }
    }
    place(forced.debut, at);
  }
  for (let i = 0; i < roles.length; i++) {
    if (slots[i]) continue;
    const role: ChunkRole = roles[i] === 'teach' ? 'collect' : roles[i];
    const info = pickChunk(ctx, role, used, gatesLeft, rnd) ?? pickChunk(ctx, 'collect', used, gatesLeft, rnd)!;
    slots[i] = { role, chunk: info, forced: false };
    used.add(info.def.id);
    gatesLeft -= info.gates;
  }
  const out = slots as Slot[];

  // ---- hazard density toward the plan (swap collect <-> hazard chunks, never forced/opener/finale)
  const target = ctx.density;
  for (let iter = 0; iter < 8; iter++) {
    const len = slotsLength(out);
    const dens = (slotsHazards(out) / len) * 100;
    if (dens < target * 0.8) {
      const idx = out.findIndex((s, i) => i > 0 && i < out.length - 1 && !s.forced && s.role === 'collect');
      const h = pickChunk(ctx, 'hazard', used, 0, rnd);
      if (idx < 0 || !h) {
        if (!h) break;
        out.splice(out.length - 1, 0, { role: 'hazard', chunk: h, forced: false }); // no collect to swap: add one
      } else out[idx] = { role: 'hazard', chunk: h, forced: false };
      used.add(h.def.id);
    } else if (dens > target * 1.25) {
      const idx = out.findIndex((s, i) => i > 0 && i < out.length - 1 && !s.forced && s.role === 'hazard');
      const c = pickChunk(ctx, 'collect', used, 0, rnd);
      if (idx < 0 || !c) break;
      out[idx] = { role: 'collect', chunk: c, forced: false };
      used.add(c.def.id);
    } else break;
  }

  // ---- length toward the archetype target (seconds at level speed)
  const minU = A.lengthSec[0] * ctx.speed;
  const maxU = (A.lengthSec[1] + GENERATOR.lengthToleranceSec) * ctx.speed;
  for (let iter = 0; iter < 12 && slotsLength(out) < minU; iter++) {
    // alternate collect and (if under density) hazard fillers so long levels keep their rhythm
    const dens = (slotsHazards(out) / slotsLength(out)) * 100;
    const role: ChunkRole = dens < target ? 'hazard' : 'collect';
    const c = pickChunk(ctx, role, used, 0, rnd) ?? pickChunk(ctx, 'collect', used, 0, rnd);
    if (!c) break;
    const at = Math.max(1, out.length - 1 - (iter % 3));
    out.splice(at, 0, { role, chunk: c, forced: false });
    used.add(c.def.id);
  }
  for (let iter = 0; iter < 12 && slotsLength(out) > maxU; iter++) {
    // remove the collect (else hazard, else cook) chunk whose removal keeps the level >= min
    let removed = false;
    for (const role of ['collect', 'hazard', 'cook', 'choice'] as ChunkRole[]) {
      const idx = out.findIndex((s, i) => i > 0 && i < out.length - 1 && !s.forced && s.role === role && slotsLength(out) - s.chunk.len >= minU);
      if (idx >= 0) { out.splice(idx, 1); removed = true; break; }
    }
    if (!removed) break;
  }
  return out;
}

// ---------------------------------------------------------------- level build

function finishDef(ctx: Ctx, name: string, calls: SegmentCall[], chunks: string[], extra: Partial<LevelDef>): LevelDef {
  return {
    name, speed: ctx.speed * BALANCE.track.speedScale, segments: calls, kitchen: ctx.kitchen.id, archetype: ctx.archetype,
    hazardDensity: ctx.density, chunks, lengthSec: ARCHETYPES[ctx.archetype].lengthSec, level: ctx.level, ...extra,
  };
}

/**
 * Reaction-time pacing: if the first lateral hazard of a segment would sit on the opposite side of
 * the previous lateral hazard closer than speed x GENERATOR.minReactionSec, a short gap is inserted
 * before the segment (same rule as the validator). Hazards inside one segment are left as authored.
 */
type LateralSpec = Extract<EntitySpec, { t: 'knife' | 'hotplate' | 'press' | 'flambe' | 'spatula' }>;
function isLateral(e: EntitySpec): e is LateralSpec {
  return e.t === 'knife' || e.t === 'hotplate' || e.t === 'press' || e.t === 'flambe' || e.t === 'spatula';
}

function pace(calls: SegmentCall[], speed: number): SegmentCall[] {
  const minGap = Math.max(8, speed * GENERATOR.minReactionSec);
  const out: SegmentCall[] = [];
  let cursor = 0;
  let lastD = -1e9, lastX = 0;
  for (const c of calls) {
    const seg = SEGMENTS[c[0]];
    if (!seg) { out.push(c); continue; }
    const s = seg(c[1] ?? {});
    let firstD = Infinity, firstX = 0, endD = -1e9, endX = 0;
    for (const it of s.items) {
      if (!isLateral(it)) continue;
      const e = (c[2] ? mirrorSpec(it) : it) as LateralSpec;
      if (e.d < firstD) { firstD = e.d; firstX = e.x; }
      if (e.d >= endD) { endD = e.d; endX = e.x; }
    }
    if (firstD !== Infinity) {
      const gap = cursor + firstD - lastD;
      if (gap < minGap && firstX !== 0 && Math.sign(firstX) !== Math.sign(lastX)) {
        const pad = Math.ceil(minGap - gap + 0.5);
        out.push(['gap', { len: pad }]);
        cursor += pad;
      }
      lastD = cursor + endD; lastX = endX;
    }
    out.push(c);
    cursor += s.len;
  }
  return out;
}

function composeMilestone(ctx: Ctx, m: { name: string; boss: boolean; chunks: readonly string[] }): LevelDef {
  const rnd = mulberry32(levelSeed(ctx.level));
  const infos: ChunkInfo[] = [];
  for (const id of m.chunks) {
    const info = INFO.get(id);
    if (!info) { console.warn(`milestone chunk ${id} missing`); continue; }
    infos.push(info);
  }
  // The authored lists run short at milestone speed: pad with kitchen collect chunks (authored
  // order kept, fillers spread before the finale) up to the archetype's minimum length.
  const used = new Set(m.chunks);
  const minU = ARCHETYPES[ctx.archetype].lengthSec[0] * ctx.speed;
  const lenOf = () => infos.reduce((n, i) => n + i.len, FINISH_PAD);
  for (let iter = 0; iter < 12 && lenOf() < minU; iter++) {
    const c = pickChunk(ctx, 'collect', used, 0, rnd);
    if (!c) break;
    const at = Math.max(1, infos.length - 1 - (iter % 4) * 2);
    infos.splice(at, 0, c);
    used.add(c.def.id);
  }
  const calls: SegmentCall[] = [];
  for (const info of infos) calls.push(...toCalls(info.def, ctx, rnd, false));
  return finishDef(ctx, m.name, pace(calls, ctx.speed), infos.map((i) => i.def.id), { milestone: true, boss: m.boss });
}

function composeGenerated(ctx: Ctx): LevelDef {
  let best: { def: LevelDef; warnings: number } | null = null;
  for (let attempt = 0; attempt <= GENERATOR.maxRerolls; attempt++) {
    const rnd = mulberry32(levelSeed(ctx.level) + attempt * 1000);
    const slots = composeSlots(ctx, rnd);
    const calls: SegmentCall[] = [];
    for (const s of slots) calls.push(...toCalls(s.chunk.def, ctx, rnd, true));
    calls.splice(0, calls.length, ...pace(calls, ctx.speed));
    const name = ctx.endless ? `Endless ${ctx.level - LAST_LEVEL}` : `Level ${ctx.level}`;
    const def = finishDef(ctx, name, calls, slots.map((s) => s.chunk.def.id), {});
    const { specs, length } = expandLevel(def);
    const w = validateLevel(def, specs, length).length;
    if (!best || w < best.warnings) best = { def, warnings: w };
    if (w === 0) break;
  }
  return best!.def;
}

const cache = new Map<number, LevelDef>();

function composeLevel(level: number, cooldown: Set<string>): LevelDef {
  const ctx = makeCtx(level, cooldown);
  if (!ctx.endless) {
    const m = MILESTONES.find((x) => x.level === level);
    if (m && m.source === 'chunks') return composeMilestone(ctx, m);
    return composeGenerated(ctx);
  }
  const n = level - LAST_LEVEL;
  if (n % ENDLESS.remixMilestoneEvery === 0) {
    const list = MILESTONES.filter((x) => x.source === 'chunks');
    const m = list[(n / ENDLESS.remixMilestoneEvery - 1) % list.length];
    return composeMilestone(ctx, { name: `${m.name} Remix`, boss: m.boss, chunks: m.chunks });
  }
  return composeGenerated(ctx);
}

function cooldownFrom(prev: Array<LevelDef | undefined>): Set<string> {
  const s = new Set<string>();
  for (const d of prev) if (d?.chunks) for (const c of d.chunks) s.add(c);
  return s;
}

const shallowCache = new Map<number, LevelDef>();
function shallowDef(level: number): LevelDef {
  let d = shallowCache.get(level);
  if (!d) { d = composeLevel(level, new Set()); shallowCache.set(level, d); }
  return d;
}

/** 1-based level -> definition. */
function defForLevel(level: number): LevelDef {
  const hit = cache.get(level);
  if (hit) return hit;
  let def: LevelDef;
  if (level <= DIFFICULTY.v01Levels) {
    const v01 = LEVELS[level - 1];
    def = { ...v01, speed: v01.speed * BALANCE.track.speedScale, kitchen: 'classic', level, archetype: level === 5 ? 'milestone' : 'standard', milestone: level === 5 };
  } else {
    // Cooldown needs the previous levels. Levels 6-100 use the real chain (computed in order);
    // endless levels use the previous levels composed without cooldown ("shallow"), so any endless
    // level is a pure function of its number, independent of call order and O(1) to compute.
    const back = GENERATOR.chunkCooldownLevels;
    const prev: Array<LevelDef | undefined> = [];
    if (level <= LAST_LEVEL) {
      for (let l = DIFFICULTY.v01Levels + 1; l < level; l++) if (!cache.has(l)) defForLevel(l);
      for (let b = 1; b <= back; b++) prev.push(cache.get(level - b));
    } else {
      for (let b = 1; b <= back; b++) prev.push(level - b <= LAST_LEVEL ? defForLevel(level - b) : shallowDef(level - b));
    }
    def = composeLevel(level, cooldownFrom(prev));
  }
  cache.set(level, def);
  return def;
}

/** Level definition for a 0-based level index (Game.levelIndex). Deterministic, cached. */
export function levelDef(index: number): LevelDef {
  return defForLevel(Math.max(0, Math.floor(index)) + 1);
}

/** Expanded hazard density of a definition (dev info). */
export function levelHazardDensity(def: LevelDef): number {
  const { specs, length } = expandLevel(def);
  return hazardDensity(specs, length);
}
