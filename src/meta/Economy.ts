// Upgrades (5) and run payout multipliers. UI-free; reads config/economy.ts, mutates Save.

import type { Save } from '../core/Save';
import { BIG_IDS, PAYOUT, PROTECTION, UPGRADES_V2, upgradeCostV2, type UpgradeIdV2, type UpgradeSpec } from '../config/economy';
import { kitchenForLevel } from '../config/content';
import { milestoneFor, ENDLESS } from '../config/progression';

export const UPGRADE_ORDER: readonly UpgradeIdV2[] = ['startIngredients', 'burgerValue', 'multiplier', 'protection', 'businessIncome'];

export interface UpgradeInfo {
  id: UpgradeIdV2;
  name: string;
  level: number;
  max: number;
  /** null when maxed. */
  cost: number | null;
  unlocked: boolean;
  affordable: boolean;
  /** Effect at the current level and after the next purchase (items or fraction, see UpgradeSpec.perLevel). */
  effect: number;
  nextEffect: number | null;
  /** Short unlock condition for locked cards ("Level 3", "Own 2 businesses"). */
  lockText: string;
}

// ---------------------------------------------------------------- payout (pure)

/** True for milestone/boss levels that get the ×1.25 payout (L10, 20, … and every 10th endless level). */
export function isPayoutMilestone(level: number): boolean {
  if (level < PAYOUT.milestoneMultFromLevel) return false;
  if (level <= ENDLESS.startsAfterLevel) return milestoneFor(level) !== undefined;
  return level % 10 === 0;
}

/** Kitchen menu multiplier for a 1-based level (endless: ×12 growing 5% per 10 endless levels, capped). */
export function kitchenMenuMultiplier(level: number): number {
  if (level > ENDLESS.startsAfterLevel) {
    const e = PAYOUT.endless;
    const n = level - ENDLESS.startsAfterLevel;
    return e.baseMenuMult * Math.min(e.maxExtraMult, 1 + e.growthPer10Levels * Math.floor(n / 10));
  }
  return PAYOUT.kitchenMenuMult[kitchenForLevel(level).id];
}

/** v0.2 payout multiplier for a 0-based level index (Game.levelIndex). L1–5 = exactly 1. */
export function payoutMultiplier(levelIndex: number): number {
  const level = Math.max(1, Math.floor(levelIndex) + 1);
  return kitchenMenuMultiplier(level) * (isPayoutMilestone(level) ? PAYOUT.milestoneMult : 1);
}

/** v0.1 payout (already including the Burger Value upgrade) → v0.2 payout. */
export function applyPayoutMultiplier(v01Payout: number, levelIndex: number): number {
  return Math.max(1, Math.round(v01Payout * payoutMultiplier(levelIndex)));
}

// ---------------------------------------------------------------- upgrades

export class Economy {
  readonly save: Save;
  constructor(save: Save) { this.save = save; }

  spec(id: UpgradeIdV2): UpgradeSpec { return UPGRADES_V2[id]; }
  level(id: UpgradeIdV2): number { return this.save.data.upgrades[id]; }
  isMaxed(id: UpgradeIdV2): boolean { return this.level(id) >= UPGRADES_V2[id].max; }

  /** Cost of buying level+1 when at `level` (defaults to the current level). Same formula as v0.1. */
  cost(id: UpgradeIdV2, level = this.level(id)): number { return upgradeCostV2(id, level); }
  nextCost(id: UpgradeIdV2): number | null { return this.isMaxed(id) ? null : this.cost(id); }

  businessesOwned(): number {
    let n = 0;
    const b = this.save.data.businesses;
    for (const k in b) if (b[k as keyof typeof b] > 0) n++;
    return n;
  }

  /** Big businesses owned (Empire v2: the Business Income unlock counts only these). */
  bigOwned(): number {
    let n = 0;
    const b = this.save.data.businesses;
    for (const id of BIG_IDS) if (b[id] > 0) n++;
    return n;
  }

  isUnlocked(id: UpgradeIdV2): boolean {
    const u = UPGRADES_V2[id].unlock;
    if (u.level !== undefined && this.save.data.maxLevelReached < u.level) return false;
    if (u.businessesOwned !== undefined && this.businessesOwned() < u.businessesOwned) return false;
    if (u.bigOwned !== undefined && this.bigOwned() < u.bigOwned) return false;
    return true;
  }

  canBuy(id: UpgradeIdV2): boolean {
    const c = this.nextCost(id);
    return c !== null && this.isUnlocked(id) && this.save.data.money >= c;
  }

  /** Buys one level (spends money, writes the save). Returns false if not possible. */
  buy(id: UpgradeIdV2): boolean {
    if (!this.canBuy(id)) return false;
    if (!this.save.spend(this.cost(id))) return false;
    this.save.data.upgrades[id]++;
    this.save.write();
    return true;
  }

  // ------------------------------------------------------------ effects

  /** Extra items on the bun at the start. */
  startIngredients(): number { return this.level('startIngredients') * UPGRADES_V2.startIngredients.perLevel; }
  /** Burger Value multiplier (1 + 15%/level). */
  valueMultiplier(): number { return 1 + this.level('burgerValue') * UPGRADES_V2.burgerValue.perLevel; }
  /** Chance (0..1) that a pickup comes in double. */
  doubleChance(): number { return Math.min(1, this.level('multiplier') * UPGRADES_V2.multiplier.perLevel); }
  /** Share of hazard layer losses prevented (0..0.4). */
  protectionFraction(): number { return this.level('protection') * UPGRADES_V2.protection.perLevel; }
  /** Passive income multiplier (1 + 5%/level). */
  businessIncomeMultiplier(): number { return 1 + this.level('businessIncome') * UPGRADES_V2.businessIncome.perLevel; }

  /**
   * Layers a hazard actually removes/damages when it would hit `n` layers.
   * max(PROTECTION.minLayers (1), round(n × (1 − protection))) for n ≥ 1; 0 stays 0. Red gates must NOT use this.
   * "Saved N" = n − protectedLoss(n).
   */
  protectedLoss(n: number): number {
    return protectedLoss(n, this.level('protection'));
  }

  effectAt(id: UpgradeIdV2, level: number): number {
    const s = UPGRADES_V2[id];
    return id === 'burgerValue' || id === 'businessIncome' ? 1 + level * s.perLevel : level * s.perLevel;
  }

  info(id: UpgradeIdV2): UpgradeInfo {
    const s = UPGRADES_V2[id];
    const level = this.level(id);
    const cost = this.nextCost(id);
    const unlocked = this.isUnlocked(id);
    return {
      id, name: s.name, level, max: s.max, cost, unlocked,
      affordable: unlocked && cost !== null && this.save.data.money >= cost,
      effect: this.effectAt(id, level),
      nextEffect: cost === null ? null : this.effectAt(id, level + 1),
      lockText: s.unlock.level !== undefined ? `Level ${s.unlock.level}` : s.unlock.bigOwned !== undefined ? `Own ${s.unlock.bigOwned} big businesses` : `Own ${s.unlock.businessesOwned ?? 0} businesses`,
    };
  }

  /** All 5 cards in display order. */
  infos(): UpgradeInfo[] { return UPGRADE_ORDER.map((id) => this.info(id)); }
}

/** Pure form of Economy.protectedLoss (integer percent math, half rounds up). */
export function protectedLoss(n: number, protectionLevel: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const layers = Math.floor(n);
  const savedPct = Math.min(100, Math.round(protectionLevel * UPGRADES_V2.protection.perLevel * 100));
  return Math.max(PROTECTION.minLayers, Math.min(layers, Math.round((layers * (100 - savedPct)) / 100)));
}
