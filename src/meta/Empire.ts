// Restaurant empire: 7 businesses with stages, passive income rate, and the results-screen
// "next goal" helper. UI-free; reads config/economy.ts + content/progression, mutates Save.

import type { Save } from '../core/Save';
import type { Economy } from './Economy';
import { BUSINESSES, UPGRADES_V2, type BusinessId, type BusinessSpec } from '../config/economy';
import { HAZARDS_V2, INGREDIENTS_V2, KITCHENS, RECIPES_V2, STATIONS_V2 } from '../config/content';
import { ENDLESS, MILESTONES } from '../config/progression';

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
  /** ≈ runs of `recentPayout` still needed (0 = affordable now, null = no payout data). */
  runs?: number | null;
}

const BY_ID = new Map<BusinessId, BusinessSpec>(BUSINESSES.map((b) => [b.id, b]));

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
  isUnlocked(id: BusinessId): boolean {
    const s = this.spec(id);
    return s.ownedAtStart || this.save.data.maxLevelReached >= s.unlockLevel;
  }

  /** Price of the next stage (buy price when not owned), null when maxed. */
  nextCost(id: BusinessId): number | null {
    return this.isMaxed(id) ? null : this.spec(id).stages[this.stage(id)].cost;
  }

  canBuy(id: BusinessId): boolean {
    const c = this.nextCost(id);
    return c !== null && this.isUnlocked(id) && this.save.data.money >= c;
  }

  /** Buys the business or its next stage (spends money, writes). Returns the new stage, or 0 on failure. */
  buy(id: BusinessId): number {
    if (!this.canBuy(id)) return 0;
    if (!this.save.spend(this.nextCost(id)!)) return 0;
    this.save.data.businesses[id]++;
    this.save.write();
    return this.stage(id);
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
    return {
      id, name: s.name, stage, maxStage: s.stages.length, unlockLevel: s.unlockLevel, unlocked,
      owned: stage > 0, nextCost,
      affordable: unlocked && nextCost !== null && this.save.data.money >= nextCost,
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
    for (let lv = Math.max(2, nextLevel); lv <= ENDLESS.startsAfterLevel; lv++) {
      const u = unlockNamesAt(lv);
      if (!u.items.length) continue;
      unlock = { kind: u.kitchen ? 'kitchen' : 'unlock', label: u.kitchen ?? u.items[0], level: lv, levelsAway: lv - nextLevel, items: u.items };
      break;
    }

    let buy: NextGoal | null = null;
    for (const b of BUSINESSES) {
      if (!this.isUnlocked(b.id)) continue;
      const cost = this.nextCost(b.id);
      if (cost === null || (buy && cost >= buy.cost!)) continue;
      const stage = this.stage(b.id) + 1;
      buy = { kind: stage === 1 ? 'business' : 'stage', label: stage === 1 ? b.name : `${b.name} stage ${stage}`, businessId: b.id, stage, cost, runs: null };
    }
    if (buy) {
      const missing = buy.cost! - this.save.data.money;
      buy.runs = missing <= 0 ? 0 : recentPayout > 0 ? Math.ceil(missing / recentPayout) : null;
    }

    if (!unlock) return buy;
    if (!buy || buy.runs === null || buy.runs === undefined) return unlock;
    return buy.runs <= unlock.levelsAway! ? buy : unlock;
  }
}
