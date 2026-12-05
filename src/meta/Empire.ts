// Restaurant empire (shown as Burger Plaza): 36 businesses with stages, pad deposits, passive income rate, and the
// results-screen "next goal" helper. UI-free; reads config/economy.ts + town.ts + content/progression, mutates Save.

import type { Save } from '../core/Save';
import type { Economy } from './Economy';
import { BUSINESSES, UPGRADES_V2, type BusinessId, type BusinessSpec } from '../config/economy';
import { HAZARDS_V2, INGREDIENTS_V2, KITCHENS, RECIPES_V2, STATIONS_V2 } from '../config/content';
import { ENDLESS, MILESTONES } from '../config/progression';
import { zoneSpec } from '../config/town';

export interface BusinessInfo {
  id: BusinessId;
  name: string;
  /** 0 = not owned. */
  stage: number;
  maxStage: number;
  unlockLevel: number;
  unlocked: boolean;
  owned: boolean;
  /** Price of the next stage (stage 0 → buy price); null when maxed. */
  nextCost: number | null;
  /** Already paid into the next stage on its pad (saved deposit). */
  deposit: number;
  /** nextCost − deposit (null when maxed). */
  remaining: number | null;
  affordable: boolean;
  /** Base $/min now and after the next stage (before the Business Income upgrade). */
  incomePerMin: number;
  nextIncomePerMin: number | null;
}

export type GoalKind = 'unlock' | 'kitchen' | 'business' | 'stage';

export interface NextGoal {
  kind: GoalKind;
  /** Main text, e.g. "American Diner", "Onion Rings", "Food Truck", "Burger Stand stage 3". */
  label: string;
  /** unlock / kitchen: 1-based level and how many levels until it (0 = the next level). */
  level?: number;
  levelsAway?: number;
  /** unlock / kitchen: every item that arrives at that level. */
  items?: string[];
  /** business / stage. */
  businessId?: BusinessId;
  stage?: number;
  cost?: number;
  /** business / stage: cost − deposit already on the pad. */
  remaining?: number;
  /** ≈ runs of `recentPayout` still needed (0 = affordable now, null = no payout data). */
  runs?: number | null;
}

const BY_ID = new Map<BusinessId, BusinessSpec>(BUSINESSES.map((b) => [b.id, b]));
/** Last level that unlocks anything (zone 6 businesses reach into endless). */
const LAST_UNLOCK = Math.max(ENDLESS.startsAfterLevel, ...BUSINESSES.map((b) => b.unlockLevel));

/** Names of everything that first appears at a 1-based level (kitchen first, then business, content, upgrades, milestone). */
export function unlockNamesAt(level: number): { kitchen: string | null; items: string[] } {
  const items: string[] = [];
  const kitchen = KITCHENS.find((k) => k.levels[0] === level && level > 1)?.name ?? null;
  if (kitchen) items.push(kitchen);
  for (const b of BUSINESSES) if (!b.ownedAtStart && b.unlockLevel === level) items.push(b.name);
  for (const i of INGREDIENTS_V2) if (i.unlockLevel === level) items.push(i.name);
  for (const s of STATIONS_V2) if (s.unlockLevel === level) items.push(s.name);
  for (const h of HAZARDS_V2) if (h.unlockLevel === level) items.push(h.name);
  for (const r of RECIPES_V2) if (r.unlockLevel === level) items.push(r.name);
  for (const u of Object.values(UPGRADES_V2)) if (u.unlock.level === level && level > 1) items.push(u.name);
  for (const m of MILESTONES) if (m.level === level) items.push(m.name);
  return { kitchen, items };
}

export class Empire {
  readonly save: Save;
  readonly economy: Economy;
  constructor(save: Save, economy: Economy) {
    this.save = save;
    this.economy = economy;
  }

  spec(id: BusinessId): BusinessSpec { return BY_ID.get(id)!; }
  stage(id: BusinessId): number { return this.save.data.businesses[id]; }
  maxStage(id: BusinessId): number { return this.spec(id).stages.length; }
  isOwned(id: BusinessId): boolean { return this.stage(id) > 0; }
  isMaxed(id: BusinessId): boolean { return this.stage(id) >= this.maxStage(id); }
  /** Level at which the business can be bought: its own unlock, but never before its plaza zone opens. */
  unlockLevel(id: BusinessId): number { return Math.max(this.spec(id).unlockLevel, zoneSpec(this.spec(id).zone).openLevel); }
  isUnlocked(id: BusinessId): boolean { return this.save.data.maxLevelReached >= this.unlockLevel(id); }

  /** Paid so far into the next stage (0 when maxed). */
  deposited(id: BusinessId): number { return this.isMaxed(id) ? 0 : this.save.data.town.deposits[id]; }

  /** Still to pay for the next stage (null when maxed). */
  remaining(id: BusinessId): number | null {
    const c = this.nextCost(id);
    return c === null ? null : Math.max(0, c - this.deposited(id));
  }

  /**
   * Pad payment: moves up to `amount` whole dollars from money into the next stage of `id` (never more than the
   * remaining price or the balance). When the deposit reaches the price the stage is bought. Writes only on a
   * purchase or when `write` is set (callers batch the drain writes). Returns the dollars moved and the new stage
   * (0 = no purchase).
   */
  deposit(id: BusinessId, amount: number, write = false): { paid: number; stage: number } {
    const rem = this.remaining(id);
    if (rem === null || !this.isUnlocked(id) || !Number.isFinite(amount)) return { paid: 0, stage: 0 };
    const pay = Math.min(Math.floor(amount), rem, Math.floor(this.save.data.money));
    if (pay > 0 && !this.save.depositInto(id, pay)) return { paid: 0, stage: 0 };
    const paid = Math.max(0, pay);
    if (this.save.data.town.deposits[id] >= this.nextCost(id)!) {
      this.save.data.town.deposits[id] = 0;
      this.save.data.businesses[id]++;
      this.save.write();
      return { paid, stage: this.stage(id) };
    }
    if (write && paid > 0) this.save.write();
    return { paid, stage: 0 };
  }

  /** Price of the next stage (buy price when not owned), null when maxed. */
  nextCost(id: BusinessId): number | null {
    return this.isMaxed(id) ? null : this.spec(id).stages[this.stage(id)].cost;
  }

  canBuy(id: BusinessId): boolean {
    const r = this.remaining(id);
    return r !== null && this.isUnlocked(id) && this.save.data.money >= r;
  }

  /** Buys the business or its next stage at once (pays the remaining price, writes). Returns the new stage, or 0. */
  buy(id: BusinessId): number {
    if (!this.canBuy(id)) return 0;
    return this.deposit(id, this.remaining(id)!).stage;
  }

  ownedCount(): number { return this.economy.businessesOwned(); }

  /** Base $/min of one business at its current stage (0 if not owned). */
  baseIncomePerMin(id: BusinessId): number {
    const st = this.stage(id);
    return st > 0 ? this.spec(id).stages[st - 1].incomePerMin : 0;
  }

  /** Σ base $/min of all owned stages. */
  totalBaseIncomePerMin(): number {
    let sum = 0;
    for (const b of BUSINESSES) sum += this.baseIncomePerMin(b.id);
    return sum;
  }

  /** Passive $/min incl. the Business Income upgrade (online rate, before any safety cap). */
  incomePerMin(): number {
    return this.totalBaseIncomePerMin() * this.economy.businessIncomeMultiplier();
  }

  /** Kiosk visual tier = Burger Stand stage − 1. */
  get standTier(): number { return Math.max(0, this.stage('stand') - 1); }

  info(id: BusinessId): BusinessInfo {
    const s = this.spec(id);
    const stage = this.stage(id);
    const nextCost = this.nextCost(id);
    const unlocked = this.isUnlocked(id);
    const deposit = this.deposited(id);
    const remaining = this.remaining(id);
    return {
      id, name: s.name, stage, maxStage: s.stages.length, unlockLevel: this.unlockLevel(id), unlocked,
      owned: stage > 0, nextCost, deposit, remaining,
      affordable: unlocked && remaining !== null && this.save.data.money >= remaining,
      incomePerMin: this.baseIncomePerMin(id),
      nextIncomePerMin: nextCost === null ? null : s.stages[stage].incomePerMin,
    };
  }

  infos(): BusinessInfo[] { return BUSINESSES.map((b) => this.info(b.id)); }

  /**
   * The single nearest goal for the results screen. Compares "levels until the next unlock"
   * with "runs until the cheapest unlocked business/stage is affordable"; a purchase wins ties.
   * `recentPayout` defaults to the save's recent average payout.
   */
  nextGoal(recentPayout = this.save.recentPayout): NextGoal | null {
    const nextLevel = this.save.data.level + 1; // 1-based level the player plays next
    let unlock: NextGoal | null = null;
    for (let lv = Math.max(2, nextLevel); lv <= LAST_UNLOCK; lv++) {
      const u = unlockNamesAt(lv);
      if (!u.items.length) continue;
      unlock = { kind: u.kitchen ? 'kitchen' : 'unlock', label: u.kitchen ?? u.items[0], level: lv, levelsAway: lv - nextLevel, items: u.items };
      break;
    }

    let buy: NextGoal | null = null;
    for (const b of BUSINESSES) {
      if (!this.isUnlocked(b.id)) continue;
      const cost = this.nextCost(b.id);
      const rem = this.remaining(b.id);
      if (cost === null || rem === null || (buy && rem >= buy.remaining!)) continue;
      const stage = this.stage(b.id) + 1;
      buy = { kind: stage === 1 ? 'business' : 'stage', label: stage === 1 ? b.name : `${b.name} stage ${stage}`, businessId: b.id, stage, cost, remaining: rem, runs: null };
    }
    if (buy) {
      const missing = buy.remaining! - this.save.data.money;
      buy.runs = missing <= 0 ? 0 : recentPayout > 0 ? Math.ceil(missing / recentPayout) : null;
    }

    if (!unlock) return buy;
    if (!buy || buy.runs === null || buy.runs === undefined) return unlock;
    return buy.runs <= unlock.levelsAway! ? buy : unlock;
  }
}
