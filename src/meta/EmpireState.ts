// Food Empire Rush v0.3: the saved empire state (district 1) + its validation. Pure data, UI-free, no clocks.
// Economy numbers come from src/config/empire.ts; nothing here hard-codes a balance value.
// Validation never throws: a present field of the wrong type marks the state corrupt (Save then tries the backup),
// over-range values clamp (stock above a capacity, a deposit above its price).

import { BUSINESSES, GLOBAL_TRACKS, PRODUCTS, type BizId, type BizUpgradeKey, type GlobalUpgradeKey, type ProductId, type UpgradeTrack } from '../config/empire';

export const PRODUCT_IDS = Object.keys(PRODUCTS) as ProductId[];
export const BIZ_IDS = Object.keys(BUSINESSES) as BizId[];
export const GLOBAL_KEYS = Object.keys(GLOBAL_TRACKS) as GlobalUpgradeKey[];
export const BIZ_KEYS: readonly BizUpgradeKey[] = ['showcase', 'saleSpeed', 'price', 'worker', 'autoProd'];

export interface EmpireBizState {
  owned: boolean;
  /** Levels bought per track (0 = base). Keys the business has no track for stay 0. */
  levels: Record<BizUpgradeKey, number>;
  /** Items on the vitrine (0..showcase). */
  vitrine: number;
  /** Boxes the worker carries right now (kept across reloads so nothing is lost mid-trip). */
  workerCarry: number;
}

export interface EmpireState {
  /** Boxes in the warehouse per product (each product up to the 'warehouse' capacity). */
  warehouse: Record<ProductId, number>;
  /** The player's carried stack, bottom first (up to the 'carry' capacity). */
  carried: ProductId[];
  biz: Record<BizId, EmpireBizState>;
  /** Levels of the district-wide tracks. */
  global: Record<GlobalUpgradeKey, number>;
  /** Partial pad payments: `buy.<biz>`, `<biz>.<track>`, `g.<track>` → $ (0 <= deposit < price). */
  deposits: Record<string, number>;
  /** Onboarding hint stage (EmpireUI state machine; 0 = before the first run). */
  tut: number;
  /** Last player position in the district, or null (spawn). */
  pos: [number, number] | null;
}

const POS_MAX = 100;
const STOCK_MAX = 100_000;

/** Value of a track at a level (0 = base). */
export function trackValue(t: UpgradeTrack, level: number): number {
  return level <= 0 ? t.base : t.levels[Math.min(level, t.levels.length) - 1].value;
}

/** The track `key` of a business, or undefined. */
export function bizTrack(id: BizId, key: BizUpgradeKey): UpgradeTrack | undefined {
  return BUSINESSES[id].tracks.find((t) => t.key === key);
}

/** Track value of a business, or `def` if the business has no such track. */
export function bizValue(s: EmpireState, id: BizId, key: BizUpgradeKey, def = 0): number {
  const t = bizTrack(id, key);
  return t ? trackValue(t, s.biz[id].levels[key]) : def;
}

export function globalValue(s: EmpireState, key: GlobalUpgradeKey): number {
  return trackValue(GLOBAL_TRACKS[key], s.global[key]);
}

export function defaultEmpire(): EmpireState {
  const warehouse = {} as Record<ProductId, number>;
  for (const p of PRODUCT_IDS) warehouse[p] = 0;
  const biz = {} as Record<BizId, EmpireBizState>;
  for (const id of BIZ_IDS) {
    const levels = {} as Record<BizUpgradeKey, number>;
    for (const k of BIZ_KEYS) levels[k] = 0;
    biz[id] = { owned: BUSINESSES[id].buyCost <= 0, levels, vitrine: 0, workerCarry: 0 };
  }
  const global = {} as Record<GlobalUpgradeKey, number>;
  for (const k of GLOBAL_KEYS) global[k] = 0;
  return { warehouse, carried: [], biz, global, deposits: {}, tut: 0, pos: null };
}

/** Price of the next purchase behind a deposit key (null = unknown key or maxed / owned). */
export function depositPrice(s: EmpireState, key: string): number | null {
  const [a, b] = key.split('.');
  if (a === 'buy') {
    const id = b as BizId;
    return id in BUSINESSES && !s.biz[id].owned && BUSINESSES[id].buyCost > 0 ? BUSINESSES[id].buyCost : null;
  }
  if (a === 'g') {
    const t = GLOBAL_TRACKS[b as GlobalUpgradeKey];
    if (!t) return null;
    const lv = s.global[t.key as GlobalUpgradeKey];
    return lv < t.levels.length ? t.levels[lv].cost : null;
  }
  if (!(a in BUSINESSES)) return null;
  const t = bizTrack(a as BizId, b as BizUpgradeKey);
  if (!t) return null;
  const lv = s.biz[a as BizId].levels[t.key as BizUpgradeKey];
  return lv < t.levels.length ? t.levels[lv].cost : null;
}

/**
 * Clamps stocks to their capacities and deposits to [0, price − 1]. Returns true if anything changed. The warehouse
 * may hold more than its capacity (runs never lose products); only its sanity limit applies.
 */
export function clampEmpire(s: EmpireState): boolean {
  let changed = false;
  for (const p of PRODUCT_IDS) {
    const v = Math.min(Math.floor(s.warehouse[p]), PRODUCTS[p].supply === 'warehouse' ? STOCK_MAX : 0);
    if (v !== s.warehouse[p]) { s.warehouse[p] = Math.max(0, v); changed = true; }
  }
  const ccap = globalValue(s, 'carry');
  if (s.carried.length > ccap) { s.carried.length = ccap; changed = true; }
  for (const id of BIZ_IDS) {
    const b = s.biz[id];
    const cap = b.owned ? bizValue(s, id, 'showcase') : 0;
    if (b.vitrine > cap) { b.vitrine = cap; changed = true; }
    const wk = b.owned ? bizValue(s, id, 'worker') : 0;
    if (b.workerCarry > wk) { b.workerCarry = wk; changed = true; }
  }
  for (const k of Object.keys(s.deposits)) {
    const price = depositPrice(s, k);
    const v = s.deposits[k];
    if (price === null || !(v > 0)) { delete s.deposits[k]; changed = true; continue; }
    const c = Math.min(Math.floor(v), price - 1);
    if (c !== v) { s.deposits[k] = c; changed = true; }
  }
  return changed;
}

/** Minimal field reader contract (Save's Reader). */
export interface FieldReader {
  corrupt: boolean;
  obj(v: unknown): Record<string, unknown> | null;
  num(v: unknown, def: number, max: number, int?: boolean): number;
  bool(v: unknown, def: boolean): boolean;
}

/** Reads a saved empire object into a fresh default state (missing fields = defaults, then clamped). */
export function readEmpire(r: FieldReader, raw: unknown): EmpireState {
  const s = defaultEmpire();
  const o = r.obj(raw);
  if (!o) return s;
  const wh = r.obj(o.warehouse);
  if (wh) for (const p of PRODUCT_IDS) s.warehouse[p] = r.num(wh[p], 0, STOCK_MAX, true);
  if (o.carried !== undefined) {
    if (!Array.isArray(o.carried)) r.corrupt = true;
    else for (const p of o.carried.slice(0, 1000)) {
      if (typeof p === 'string' && p in PRODUCTS && PRODUCTS[p as ProductId].supply === 'warehouse') s.carried.push(p as ProductId);
      else r.corrupt = true;
    }
  }
  const gl = r.obj(o.global);
  if (gl) for (const k of GLOBAL_KEYS) s.global[k] = r.num(gl[k], 0, GLOBAL_TRACKS[k].levels.length, true);
  const bz = r.obj(o.biz);
  if (bz) for (const id of BIZ_IDS) {
    const b = r.obj(bz[id]);
    if (!b) continue;
    const d = s.biz[id];
    d.owned = r.bool(b.owned, d.owned) || BUSINESSES[id].buyCost <= 0;
    const lv = r.obj(b.levels);
    if (lv) for (const k of BIZ_KEYS) { const t = bizTrack(id, k); d.levels[k] = t ? r.num(lv[k], 0, t.levels.length, true) : 0; }
    d.vitrine = r.num(b.vitrine, 0, STOCK_MAX, true);
    d.workerCarry = r.num(b.workerCarry, 0, STOCK_MAX, true);
    if (!d.owned) { d.vitrine = 0; d.workerCarry = 0; for (const k of BIZ_KEYS) d.levels[k] = 0; }
  }
  const dep = r.obj(o.deposits);
  if (dep) for (const k of Object.keys(dep).slice(0, 200)) {
    if (k.length > 40) continue;
    const v = r.num(dep[k], 0, 1e15, true);
    if (v > 0) s.deposits[k] = v;
  }
  s.tut = r.num(o.tut, 0, 99, true);
  if (Array.isArray(o.pos) && o.pos.length === 2 && o.pos.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= POS_MAX)) s.pos = [o.pos[0] as number, o.pos[1] as number];
  else if (o.pos !== undefined && o.pos !== null) r.corrupt = true;
  clampEmpire(s);
  return s;
}
