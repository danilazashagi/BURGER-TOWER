// Persistent player save (schema v5). Never throws: every field is validated on load,
// corrupted saves fall back to a backup key, then to a per-field salvage, then to defaults.
// v5 (Food Empire Rush v0.3, 2026-12-05) is a NEW GAME: `empire` (district 1: warehouse, carried stack, businesses,
// upgrade levels, pad deposits) starts fresh (money 0, Burger Stand owned, empty warehouse). From an older save
// (v4 → v1 keys) only the settings carry over (sound / music toggles and volumes); nothing economic, no level.
// Old keys are left untouched (rollback). The v0.2 fields (upgrades, businesses, town) stay in the schema at
// their defaults so the v0.2 meta code keeps working; nothing in v0.3 earns into them.

import type { Platform } from '../platform/Platform';
import { BUSINESSES, PASSIVE, UPGRADES_V2, type BusinessId, type UpgradeIdV2 } from '../config/economy';
import { ZONES } from '../config/town';
import { defaultEmpire, readEmpire, type EmpireState } from '../meta/EmpireState';
import { OFFLINE } from '../config/empire';

/** Offline income waiting for the player to press "Claim". */
export interface PendingOffline {
  seq: number;
  amount: number;
  awayMs: number;
}

export interface PassiveState {
  /** Date.now() at the last heartbeat / hide / load. */
  lastSeenWallMs: number;
  /** Largest Date.now() ever saved. Never decreases. */
  highWaterWallMs: number;
  pending: PendingOffline | null;
  lastClaimedSeq: number;
  /** Last issued claim seq. */
  seq: number;
  /** Accrued passive $ not yet credited to money (fraction carried between credits). */
  remainder: number;
}

export interface RecentRun {
  payout: number;
  sec: number;
}

/** Burger Plaza (v3 town, v4 zones). */
export interface TownState {
  /** Partial payments on the next stage of each business (saved, never refunded): 0 <= deposit < next stage cost. */
  deposits: Record<BusinessId, number>;
  /** Bit i set = the opening moment of ZONES[i] has been played (or skipped). */
  districtsSeen: number;
  /** The first visit (joystick / WASD hint) happened. */
  firstVisitDone: boolean;
  /** Last player position on the map, or null (spawn at the default point). */
  pos: [number, number] | null;
}

export interface SaveData {
  version: 5;
  /** 0-based index of the next level to play (unbounded; > 99 = endless). */
  level: number;
  /** 1-based highest level the player has reached. Kept >= level + 1 on every write. */
  maxLevelReached: number;
  money: number;
  totalEarned: number;
  upgrades: Record<UpgradeIdV2, number>;
  /** Business stage, 0 = not owned. The Burger Stand is always >= 1. */
  businesses: Record<BusinessId, number>;
  /** On/off toggles (v1 names kept for Game.ts compatibility). */
  sound: boolean;
  music: boolean;
  settings: { sfxVolume: number; musicVolume: number };
  passive: PassiveState;
  /** Unlock ids already announced ("i:onion", "s:dispenser", ...). */
  seenUnlocks: string[];
  /** Tutorial tips already shown (folded in from `burgerTower.tips`). */
  tips: string[];
  stats: { runs: number; bestTower: number; bestPayout: number; recent: RecentRun[] };
  town: TownState;
  /** v0.3 empire (district 1). */
  empire: EmpireState;
}

/** 'legacy' = no v5 save yet: settings taken from the newest older save (v4 → v1), everything else fresh. */
export type SaveSource = 'main' | 'backup' | 'salvage' | 'legacy' | 'defaults';

type Storage = Pick<Platform, 'getItem' | 'setItem'>;

const MONEY_MAX = PASSIVE.antiExploit.moneyMax;
const BACKUP_EVERY = PASSIVE.antiExploit.backupEveryWrites;
const RECENT_RUNS = PASSIVE.safetyCap.recentRuns;
const LEVEL_MAX = 1_000_000;
const WALL_MAX = 8.64e15; // max valid JS Date
const LIST_MAX = 500;

export const SAVE_KEYS = {
  main: 'burgerTower.save.v5',
  backup: 'burgerTower.save.v5.bak',
  v4: 'burgerTower.save.v4',
  v4backup: 'burgerTower.save.v4.bak',
  v3: 'burgerTower.save.v3',
  v3backup: 'burgerTower.save.v3.bak',
  v2: 'burgerTower.save.v2',
  v2backup: 'burgerTower.save.v2.bak',
  v1: 'burgerTower.save.v1',
  tips: 'burgerTower.tips',
} as const;

const UPGRADE_IDS = Object.keys(UPGRADES_V2) as UpgradeIdV2[];

function defaultBusinesses(): Record<BusinessId, number> {
  const b = {} as Record<BusinessId, number>;
  for (const s of BUSINESSES) b[s.id] = s.ownedAtStart ? 1 : 0;
  return b;
}

function zeroBusinesses(): Record<BusinessId, number> {
  const b = {} as Record<BusinessId, number>;
  for (const s of BUSINESSES) b[s.id] = 0;
  return b;
}

const DISTRICT_MASK = (1 << ZONES.length) - 1;
const POS_MAX = 1000;

export function defaultSave(): SaveData {
  const upgrades = {} as Record<UpgradeIdV2, number>;
  for (const id of UPGRADE_IDS) upgrades[id] = 0;
  return {
    version: 5,
    level: 0,
    maxLevelReached: 1,
    money: 0,
    totalEarned: 0,
    upgrades,
    businesses: defaultBusinesses(),
    sound: true,
    music: true,
    settings: { sfxVolume: 1, musicVolume: 1 },
    passive: { lastSeenWallMs: 0, highWaterWallMs: 0, pending: null, lastClaimedSeq: 0, seq: 0, remainder: 0 },
    seenUnlocks: [],
    tips: [],
    stats: { runs: 0, bestTower: 0, bestPayout: 0, recent: [] },
    town: { deposits: zeroBusinesses(), districtsSeen: 0, firstVisitDone: false, pos: null },
    empire: defaultEmpire(),
  };
}

/** Clamps every deposit to [0, next stage cost - 1] (0 for a maxed business). Returns true if anything changed. */
export function clampDeposits(d: SaveData): boolean {
  let changed = false;
  for (const s of BUSINESSES) {
    const st = d.businesses[s.id];
    const cost = st < s.stages.length ? s.stages[st].cost : 0;
    const v = d.town.deposits[s.id];
    const c = !Number.isFinite(v) || v < 0 ? 0 : Math.min(Math.floor(v), Math.max(0, cost - 1));
    if (c !== v) { d.town.deposits[s.id] = c; changed = true; }
  }
  return changed;
}

/** Legacy v0.1 rule, used only to migrate v1 saves: total upgrade levels needed per kiosk tier. */
const V1_KIOSK_TIERS = [0, 3, 7, 12, 18] as const;

/** v1 kiosk tier from total upgrade levels (migration only; v0.2 kiosk = Burger Stand stage). */
export function v1KioskTier(totalUpgradeLevels: number): number {
  let tier = 0;
  V1_KIOSK_TIERS.forEach((need, i) => { if (totalUpgradeLevels >= need) tier = i; });
  return tier;
}

// ---------------------------------------------------------------- validation

/**
 * Field reader. A present field of the wrong type, non-finite or negative marks the save
 * as corrupt (=> try the backup); a missing field silently takes its default.
 */
class Reader {
  corrupt = false;
  obj(v: unknown): Record<string, unknown> | null {
    if (v === undefined) return null;
    if (v === null || typeof v !== 'object' || Array.isArray(v)) { this.corrupt = true; return null; }
    return v as Record<string, unknown>;
  }
  /** Finite number >= 0, clamped to max (clamping is not corruption). */
  num(v: unknown, def: number, max: number, int = false): number {
    if (v === undefined) return def;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) { this.corrupt = true; return def; }
    const n = int ? Math.floor(v) : v;
    return n > max ? max : n;
  }
  bool(v: unknown, def: boolean): boolean {
    if (v === undefined) return def;
    if (typeof v !== 'boolean') { this.corrupt = true; return def; }
    return v;
  }
  strings(v: unknown): string[] {
    if (v === undefined) return [];
    if (!Array.isArray(v)) { this.corrupt = true; return []; }
    const out: string[] = [];
    for (const s of v) if (typeof s === 'string' && s.length <= 64 && !out.includes(s)) out.push(s);
    return out.slice(0, LIST_MAX);
  }
}

function readCommon(r: Reader, o: Record<string, unknown>, d: SaveData): void {
  d.level = r.num(o.level, 0, LEVEL_MAX, true);
  d.money = Math.floor(r.num(o.money, 0, MONEY_MAX));
  d.totalEarned = Math.floor(r.num(o.totalEarned, 0, MONEY_MAX));
  const up = r.obj(o.upgrades);
  if (up) for (const id of UPGRADE_IDS) d.upgrades[id] = r.num(up[id], 0, UPGRADES_V2[id].max, true);
  d.sound = r.bool(o.sound, true);
  d.music = r.bool(o.music, true);
}

/** Parses a v5 save (v2–v4 shaped objects under the v5 key parse too: a missing `empire` = fresh). */
function parseV5(o: Record<string, unknown>): { data: SaveData; corrupt: boolean } {
  const r = new Reader();
  const d = defaultSave();
  readCommon(r, o, d);
  d.maxLevelReached = r.num(o.maxLevelReached, 1, LEVEL_MAX + 1, true);
  const biz = r.obj(o.businesses);
  if (biz) for (const s of BUSINESSES) d.businesses[s.id] = r.num(biz[s.id], s.ownedAtStart ? 1 : 0, s.stages.length, true);
  for (const s of BUSINESSES) if (s.ownedAtStart && d.businesses[s.id] < 1) d.businesses[s.id] = 1;
  const st = r.obj(o.settings);
  if (st) {
    d.settings.sfxVolume = r.num(st.sfxVolume, 1, 1);
    d.settings.musicVolume = r.num(st.musicVolume, 1, 1);
  }
  const p = r.obj(o.passive);
  if (p) {
    const ps = d.passive;
    ps.lastSeenWallMs = r.num(p.lastSeenWallMs, 0, WALL_MAX);
    ps.highWaterWallMs = r.num(p.highWaterWallMs, 0, WALL_MAX);
    ps.lastClaimedSeq = r.num(p.lastClaimedSeq, 0, Number.MAX_SAFE_INTEGER, true);
    ps.seq = Math.max(ps.lastClaimedSeq, r.num(p.seq, 0, Number.MAX_SAFE_INTEGER, true));
    ps.remainder = r.num(p.remainder, 0, MONEY_MAX);
    if (p.pending !== undefined && p.pending !== null) {
      const pe = r.obj(p.pending);
      if (pe) {
        const seq = r.num(pe.seq, 0, Number.MAX_SAFE_INTEGER, true);
        const amount = Math.floor(r.num(pe.amount, 0, MONEY_MAX));
        const awayMs = r.num(pe.awayMs, 0, Math.max(PASSIVE.offline.offlineCapHours, OFFLINE.capHours) * 3600_000);
        // A token that is already claimed (or from the future) is dropped.
        if (seq > ps.lastClaimedSeq && seq <= ps.seq) ps.pending = { seq, amount, awayMs };
      }
    }
  }
  d.seenUnlocks = r.strings(o.seenUnlocks);
  d.tips = r.strings(o.tips);
  const s = r.obj(o.stats);
  if (s) {
    d.stats.runs = r.num(s.runs, 0, Number.MAX_SAFE_INTEGER, true);
    d.stats.bestTower = r.num(s.bestTower, 0, 100_000, true);
    d.stats.bestPayout = Math.floor(r.num(s.bestPayout, 0, MONEY_MAX));
    if (s.recent !== undefined) {
      if (!Array.isArray(s.recent)) r.corrupt = true;
      else for (const e of s.recent.slice(-RECENT_RUNS)) {
        const eo = r.obj(e);
        if (eo) d.stats.recent.push({ payout: r.num(eo.payout, 0, MONEY_MAX), sec: r.num(eo.sec, 0, 3600) });
      }
    }
  }
  d.maxLevelReached = Math.max(d.maxLevelReached, d.level + 1);
  const t = r.obj(o.town);
  if (t) {
    const dep = r.obj(t.deposits);
    if (dep) for (const s of BUSINESSES) d.town.deposits[s.id] = Math.floor(r.num(dep[s.id], 0, MONEY_MAX));
    d.town.districtsSeen = r.num(t.districtsSeen, 0, DISTRICT_MASK, true) & DISTRICT_MASK;
    d.town.firstVisitDone = r.bool(t.firstVisitDone, false);
    if (Array.isArray(t.pos) && t.pos.length === 2 && t.pos.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= POS_MAX)) {
      d.town.pos = [t.pos[0] as number, t.pos[1] as number];
    } else if (t.pos !== undefined && t.pos !== null) r.corrupt = true;
  }
  clampDeposits(d); // over-range deposits (stage changed, bad edit) clamp; that is not corruption
  d.empire = readEmpire(r, o.empire);
  return { data: d, corrupt: r.corrupt };
}

/** Accepted schema versions in a save object under the v5 keys. */
const isSave = (v: Record<string, unknown> | null | 'bad'): v is Record<string, unknown> => !!v && v !== 'bad' && typeof v.version === 'number' && v.version >= 2 && v.version <= 5;

/** Older keys, newest first: a v0.3 save takes only their settings. */
const LEGACY_KEYS = [SAVE_KEYS.v4, SAVE_KEYS.v4backup, SAVE_KEYS.v3, SAVE_KEYS.v3backup, SAVE_KEYS.v2, SAVE_KEYS.v2backup, SAVE_KEYS.v1] as const;

/** Copies sound / music toggles and volumes from an older save object into fresh defaults (invalid values skipped). */
function settingsFrom(o: Record<string, unknown>, d: SaveData): void {
  if (typeof o.sound === 'boolean') d.sound = o.sound;
  if (typeof o.music === 'boolean') d.music = o.music;
  const st = o.settings;
  if (st && typeof st === 'object' && !Array.isArray(st)) {
    const v = st as Record<string, unknown>;
    for (const k of ['sfxVolume', 'musicVolume'] as const) {
      const x = v[k];
      if (typeof x === 'number' && Number.isFinite(x)) d.settings[k] = Math.max(0, Math.min(1, x));
    }
  }
}

function parseJson(raw: string | null): Record<string, unknown> | null | 'bad' {
  if (raw === null || raw === '') return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return 'bad';
    return v as Record<string, unknown>;
  } catch {
    return 'bad';
  }
}

// ---------------------------------------------------------------- Save

export class Save {
  data: SaveData;
  /** Where the data came from on the last load (diagnostics / tests). */
  loadedFrom: SaveSource = 'defaults';
  private storage: Storage;
  private writes = 0;

  constructor(platform: Storage) {
    this.storage = platform;
    this.data = defaultSave();
    this.load();
  }

  /** (Re)loads from storage. Used on start and when another tab may have written. */
  load(): void {
    let mustWrite = false;
    try {
      const main = parseJson(this.storage.getItem(SAVE_KEYS.main));
      const mainRes = isSave(main) ? parseV5(main) : null;
      if (mainRes && !mainRes.corrupt) {
        this.data = mainRes.data;
        this.loadedFrom = 'main';
      } else {
        const bak = parseJson(this.storage.getItem(SAVE_KEYS.backup));
        const bakRes = isSave(bak) ? parseV5(bak) : null;
        if (bakRes && !bakRes.corrupt) {
          this.data = bakRes.data;
          this.loadedFrom = 'backup';
        } else if (mainRes) {
          this.data = mainRes.data; // keep every valid field, defaults for the bad ones
          this.loadedFrom = 'salvage';
        } else if (bakRes) {
          this.data = bakRes.data;
          this.loadedFrom = 'salvage';
        } else {
          this.data = defaultSave();
          this.loadedFrom = 'defaults';
          // no v5 save at all: a new game; only the settings of the newest older save carry over
          if (main === null && bak === null) {
            for (const k of LEGACY_KEYS) {
              const o = parseJson(this.storage.getItem(k));
              if (!o || o === 'bad') continue;
              settingsFrom(o, this.data);
              this.loadedFrom = 'legacy';
              break;
            }
          }
        }
        // Repair/persist unless this is a brand-new player with nothing stored.
        mustWrite = main !== null || this.loadedFrom !== 'defaults';
      }
    } catch {
      this.data = defaultSave();
      this.loadedFrom = 'defaults';
    }
    this.mergeLegacyTips();
    if (mustWrite) this.write(true);
  }

  /** Persists the save. Every BACKUP_EVERY writes (and the first one) also refreshes the backup. */
  write(forceBackup = false): void {
    const d = this.data;
    d.money = clampMoney(d.money);
    d.totalEarned = clampMoney(d.totalEarned);
    d.maxLevelReached = Math.max(d.maxLevelReached, d.level + 1);
    let json: string;
    try { json = JSON.stringify(d); } catch { return; }
    this.storage.setItem(SAVE_KEYS.main, json);
    if (forceBackup || this.writes % BACKUP_EVERY === 0) this.storage.setItem(SAVE_KEYS.backup, json);
    this.writes++;
  }

  reset(): void {
    this.data = defaultSave();
    // The legacy v0.1 tips key would be merged back in on the next load.
    try { this.storage.setItem(SAVE_KEYS.tips, '[]'); } catch { /* ignore */ }
    this.write(true);
  }

  // ------------------------------------------------------------ money

  /** Adds earned money (clamped, non-finite ignored). Does not write. */
  addMoney(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.data.money = clampMoney(this.data.money + amount);
    this.data.totalEarned = clampMoney(this.data.totalEarned + amount);
  }

  /** Moves `amount` from money into the deposit of a business (all or nothing). Does not write. */
  depositInto(id: BusinessId, amount: number): boolean {
    if (!Number.isFinite(amount) || amount <= 0 || this.data.money < amount) return false;
    this.data.money -= amount;
    this.data.town.deposits[id] += amount;
    return true;
  }

  /** Spends money if affordable. Does not write. */
  spend(cost: number): boolean {
    if (!Number.isFinite(cost) || cost < 0 || this.data.money < cost) return false;
    this.data.money -= cost;
    return true;
  }

  /**
   * Finished run: updates stats and recent runs, writes. v0.3: runs earn no money (they produce boxes for the
   * empire warehouse); `payout` is the run's value, kept for the stats only.
   */
  recordRun(payout: number, sec: number, towerLayers: number): void {
    const p = Number.isFinite(payout) && payout > 0 ? Math.round(payout) : 0;
    const s = this.data.stats;
    s.runs++;
    s.bestPayout = Math.max(s.bestPayout, p);
    if (Number.isFinite(towerLayers)) s.bestTower = Math.max(s.bestTower, Math.floor(towerLayers));
    s.recent.push({ payout: p, sec: Number.isFinite(sec) && sec > 0 ? Math.min(sec, 3600) : 0 });
    if (s.recent.length > RECENT_RUNS) s.recent.splice(0, s.recent.length - RECENT_RUNS);
    this.write();
  }

  /** Average payout of the recent runs (0 if none). */
  get recentPayout(): number {
    const r = this.data.stats.recent;
    if (!r.length) return 0;
    let sum = 0;
    for (const e of r) sum += e.payout;
    return sum / r.length;
  }

  /** Recent active $/min (0 if no timed runs). */
  get activePerMin(): number {
    let pay = 0, sec = 0;
    for (const e of this.data.stats.recent) { pay += e.payout; sec += e.sec; }
    return sec > 0 ? (pay / sec) * 60 : 0;
  }

  // ------------------------------------------------------------ flags

  hasTip(id: string): boolean { return this.data.tips.includes(id); }
  markTip(id: string): void { if (!this.hasTip(id)) { this.data.tips.push(id); this.write(); } }
  isUnlockSeen(id: string): boolean { return this.data.seenUnlocks.includes(id); }
  markUnlockSeen(id: string): void { if (!this.isUnlockSeen(id)) { this.data.seenUnlocks.push(id); this.write(); } }

  // ------------------------------------------------------------ derived

  get totalUpgradeLevels(): number {
    let n = 0;
    for (const id of UPGRADE_IDS) n += this.data.upgrades[id];
    return n;
  }

  /** Kiosk visual tier (0..4) = Burger Stand stage - 1. */
  get kioskTier(): number {
    return Math.max(0, this.data.businesses.stand - 1);
  }

  private mergeLegacyTips(): void {
    try {
      const raw = this.storage.getItem(SAVE_KEYS.tips);
      if (!raw) return;
      const v: unknown = JSON.parse(raw);
      if (!Array.isArray(v)) return;
      for (const s of v) if (typeof s === 'string' && s.length <= 64 && !this.data.tips.includes(s) && this.data.tips.length < LIST_MAX) this.data.tips.push(s);
    } catch { /* ignore */ }
  }
}

function clampMoney(v: number): number {
  if (!Number.isFinite(v) || v < 0) return 0;
  return v > MONEY_MAX ? MONEY_MAX : v;
}
