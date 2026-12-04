// v0.2 economy data: upgrades, payout multipliers, restaurant empire, passive/offline income.
// DATA ONLY, not wired yet. v0.1 upgrade numbers (balance.ts) are mirrored unchanged.
// All $ values are before the Burger Value upgrade unless stated otherwise.

import type { KitchenId } from './content';

// ---------------------------------------------------------------- upgrades

export type UpgradeIdV2 = 'startIngredients' | 'burgerValue' | 'multiplier' | 'protection' | 'businessIncome';

export interface UpgradeSpec {
  id: UpgradeIdV2;
  name: string;
  max: number;
  baseCost: number;
  growth: number;
  /** Effect per level: items, or a fraction (0.15 = +15%). */
  perLevel: number;
  unlock: { level?: number; businessesOwned?: number };
  /** What the player sees change (card text + in-game feedback). */
  visible: string;
  v01: boolean;
}

export const UPGRADES_V2: Readonly<Record<UpgradeIdV2, UpgradeSpec>> = {
  startIngredients: { id: 'startIngredients', name: 'Starting Ingredients', max: 12, baseCost: 120, growth: 1.42, perLevel: 1, unlock: { level: 1 }, visible: 'Extra layers fly onto the bun at the start.', v01: true },
  // v0.2 balance: max 15 -> 25. Levels 1-15 cost exactly v0.1; levels 16-25 ($39.5k-$1.12M) are the late/endless sink.
  burgerValue: { id: 'burgerValue', name: 'Burger Value', max: 25, baseCost: 150, growth: 1.45, perLevel: 0.15, unlock: { level: 1 }, visible: 'HUD value multiplier and results row.', v01: true },
  multiplier: { id: 'multiplier', name: 'Ingredient Multiplier', max: 10, baseCost: 200, growth: 1.5, perLevel: 0.1, unlock: { level: 1 }, visible: '"x2" pop on doubled pickups.', v01: true },
  // Reduces layers lost/damaged by hazards. Never below PROTECTION.minLayers; red gates are not affected.
  protection: { id: 'protection', name: 'Obstacle Protection', max: 8, baseCost: 300, growth: 1.6, perLevel: 0.05, unlock: { level: 3 }, visible: 'Shield flash on hit + "Saved N!" popup; results row "Protected layers".', v01: false },
  // Multiplies all passive (online + offline) income. v0.2 balance: unlock at 3 businesses, +7%/level,
  // gentler growth (old: 2 businesses, +5%, $1000 x 1.75^n, max 10). Max x1.84; total to max ~$515k.
  businessIncome: { id: 'businessIncome', name: 'Business Income', max: 12, baseCost: 2000, growth: 1.5, perLevel: 0.07, unlock: { businessesOwned: 3 }, visible: 'Empire $/min counter grows; card shows new $/min.', v01: false },
};

/** Same formula as v0.1 upgradeCost(): rounded to $5. */
export function upgradeCostV2(id: UpgradeIdV2, level: number): number {
  const u = UPGRADES_V2[id];
  return Math.round((u.baseCost * Math.pow(u.growth, level)) / 5) * 5;
}

export const PROTECTION = {
  /** Layers actually lost = max(minLayers, round(base * (1 - level * perLevel))). Max 40% saved. */
  minLayers: 1,
  /** Only hazards (HazardSpec.protectable). Red gates (lose/valueDown/burn) are choices and stay full. */
  appliesToGates: false,
} as const;

// ---------------------------------------------------------------- run payout

/**
 * v0.2 payout = v0.1 payout * kitchenMenuMult * milestoneMult.
 * v0.1 payout = (ingredients + recipes + quality + height) * stackMult * burgerValueUpgrade.
 * Levels 1-5 are Classic (x1) and not milestone-scaled, so v0.1 numbers stay identical.
 */
export const PAYOUT = {
  // v0.2 balance: x2/4/7/12 -> x1.6/3.2/5.6/10 (sim money ran ~40-50% ahead of plan).
  kitchenMenuMult: { classic: 1, diner: 1.6, premium: 3.2, factory: 5.6, future: 10 } as Readonly<Record<KitchenId, number>>,
  // v0.2 balance: milestone bonus removed (was x1.25 from L10; milestones paid 2-4x their neighbours).
  // The bigger authored burger is the reward. fromLevel = 1e9 disables the bonus and its results row.
  milestoneMult: 1,
  milestoneMultFromLevel: 1e9,
  /** Endless: payout uses the Future multiplier regardless of the visual kitchen, growing slowly. */
  endless: { baseMenuMult: 10, growthPer10Levels: 0.05, maxExtraMult: 2 },
  /**
   * Compensation for the -30% track pickup density (2026-12-04, BALANCE.track.pickupDensity): scales the run's
   * value sum (layers, recipes, cooked, height rows) before the multipliers, so money per run and campaign pacing
   * stay where they were. Calibrated with the 110-level bot sim and debugCampaign(110).
   */
  densityPayoutComp: 1.29,
} as const;

// ---------------------------------------------------------------- restaurant empire

export type BusinessId = 'stand' | 'truck' | 'fastFood' | 'driveThru' | 'premiumHouse' | 'factory' | 'franchise';

export interface BusinessStage {
  /** Stage 1 cost = purchase price. */
  cost: number;
  /** Base $/min at this stage (before Business Income upgrade). */
  incomePerMin: number;
  /** Art hint: what is added at this stage. */
  visual: string;
}

export interface BusinessSpec {
  id: BusinessId;
  name: string;
  /** Level the player must have reached (current level >= this) for the card to become buyable. */
  unlockLevel: number;
  ownedAtStart: boolean;
  stages: readonly BusinessStage[];
}

// v0.2 balance pricing rule: a new business's S1 costs about 1.5-2 runs at its unlock level and sits
// below the previous business's upper stages, so it is bought soon after unlocking; stages 2-4 are the
// long goals. Stage counts are fixed by the Empire art (do not add stages here).
export const BUSINESSES: readonly BusinessSpec[] = [
  {
    id: 'stand', name: 'Burger Stand', unlockLevel: 1, ownedAtStart: true,
    stages: [
      { cost: 0, incomePerMin: 15, visual: 'v0.1 kiosk tier 0 (this is the finish-line kiosk)' },
      { cost: 400, incomePerMin: 40, visual: 'v0.1 kiosk tier 1' },
      { cost: 1200, incomePerMin: 70, visual: 'v0.1 kiosk tier 2' },
      { cost: 2800, incomePerMin: 110, visual: 'v0.1 kiosk tier 3' },
      { cost: 6000, incomePerMin: 160, visual: 'v0.1 kiosk tier 4' },
    ],
  },
  {
    id: 'truck', name: 'Food Truck', unlockLevel: 8, ownedAtStart: false,
    stages: [
      { cost: 3000, incomePerMin: 80, visual: 'plain truck, serving hatch' },
      { cost: 4500, incomePerMin: 110, visual: 'paint job + roof burger' },
      { cost: 8000, incomePerMin: 150, visual: 'awning, folding tables, queue of 2' },
      { cost: 13000, incomePerMin: 200, visual: 'string lights, second hatch, queue of 4' },
    ],
  },
  {
    id: 'fastFood', name: 'Fast Food Restaurant', unlockLevel: 21, ownedAtStart: false,
    stages: [
      { cost: 8000, incomePerMin: 150, visual: 'small diner-style building, counter' },
      { cost: 14000, incomePerMin: 200, visual: 'pole sign, outdoor tables' },
      { cost: 22000, incomePerMin: 260, visual: 'extended dining room, customers inside' },
      { cost: 34000, incomePerMin: 330, visual: 'neon roof sign, mascot statue' },
    ],
  },
  {
    id: 'driveThru', name: 'Drive-Thru', unlockLevel: 31, ownedAtStart: false,
    stages: [
      { cost: 12000, incomePerMin: 250, visual: 'booth + one lane, 1 car' },
      { cost: 28000, incomePerMin: 330, visual: 'menu board with speaker, 2 cars' },
      { cost: 42000, incomePerMin: 420, visual: 'second lane, 4 cars' },
      { cost: 62000, incomePerMin: 520, visual: 'canopy, big arrow sign, 6 cars' },
    ],
  },
  {
    id: 'premiumHouse', name: 'Premium Burger House', unlockLevel: 41, ownedAtStart: false,
    stages: [
      { cost: 25000, incomePerMin: 600, visual: 'brick facade, brass sign' },
      { cost: 60000, incomePerMin: 780, visual: 'terrace with umbrellas' },
      { cost: 95000, incomePerMin: 1000, visual: 'red carpet + doorman' },
      { cost: 140000, incomePerMin: 1250, visual: 'rooftop garden, gold logo' },
    ],
  },
  {
    id: 'factory', name: 'Burger Factory', unlockLevel: 61, ownedAtStart: false,
    stages: [
      { cost: 60000, incomePerMin: 1050, visual: 'one hall, chimney' },
      { cost: 140000, incomePerMin: 1350, visual: 'second hall, conveyor bridge' },
      { cost: 220000, incomePerMin: 1700, visual: 'delivery trucks, water tower logo' },
      { cost: 320000, incomePerMin: 2200, visual: 'giant rotating burger on the roof' },
    ],
  },
  {
    id: 'franchise', name: 'International Franchise', unlockLevel: 81, ownedAtStart: false,
    stages: [
      { cost: 130000, incomePerMin: 2000, visual: 'HQ tower' },
      { cost: 300000, incomePerMin: 2500, visual: 'globe with 3 country pins' },
      { cost: 550000, incomePerMin: 3000, visual: 'airship ad, 8 pins' },
      { cost: 900000, incomePerMin: 3500, visual: 'globe fully lit, fireworks' },
    ],
  },
];

// ---------------------------------------------------------------- passive / offline income

export const PASSIVE = {
  /** passive $/min = sum(stage incomePerMin) * (1 + businessIncome level * 0.05). */
  /** Online: accrue on a monotonic clock (performance.now) while the tab is visible, in every game state. */
  accrueWhileHidden: false,
  /** Fractional accumulator is credited to money every N seconds (and on results / empire screens). */
  autoCreditSec: 5,
  offline: {
    offlineCapHours: 4,
    /** Offline earns this share of the online rate. */
    efficiency: 0.2,
    /** Shorter absences are credited silently (no popup). */
    minAwaySecForPopup: 120,
    /** Absences shorter than this credit nothing (tab switches are covered by online accrual rules). */
    minAwaySecToCredit: 30,
  },
  antiExploit: {
    /** Save lastSeenWallMs (Date.now) every N s and on visibilitychange/pagehide. */
    heartbeatSec: 10,
    /** Clamp each online accrual step (monotonic delta) to this, so throttled/frozen tabs cannot burst. */
    maxOnlineStepSec: 2,
    /** Offline delta is measured from max(lastSeenWallMs, highWaterWallMs). highWater = max Date.now ever saved. */
    useHighWaterMark: true,
    /** now < reference - tolerance => clock rollback: credit 0 and do not move highWater back. */
    rollbackToleranceMs: 120000,
    /** Offline claim is persisted as a pending token {seq, amount, fromMs, toMs} BEFORE showing the popup;
     *  lastSeen/highWater advance at the same write. Claim credits only if seq > lastClaimedSeq. */
    claimToken: true,
    /** Only the tab holding a fresh localStorage lock accrues passive income. */
    sessionLockStaleMs: 20000,
    /** Save validation: non-finite or negative numbers -> fall back to the backup save, else defaults. */
    moneyMax: 1e15,
    backupEveryWrites: 10,
  },
  /** Safety net: passive $/min can never exceed this share of the player's recent active $/min. */
  safetyCap: { enabled: false, maxShareOfActive: 0.3, recentRuns: 5 },
} as const;

// ---------------------------------------------------------------- targets (estimates for QA sims)

/**
 * Typical-player numbers around each level (ESTIMATES for the v0.2 balance pass, not measured):
 * the measured 110-run campaign (0.8 x bot, 1.1 min/run, cheapest-first) scaled by the new knobs.
 * payout = 9-run band average with upgrades. activePerMin = payout / 1.1. passivePerMin = owned stages x BI.
 */
export const ECONOMY_TARGETS: readonly { level: number; payout: number; activePerMin: number; passivePerMin: number }[] = [
  { level: 10, payout: 2000, activePerMin: 1800, passivePerMin: 70 },
  { level: 20, payout: 3900, activePerMin: 3550, passivePerMin: 190 },
  { level: 30, payout: 6100, activePerMin: 5550, passivePerMin: 500 },
  { level: 40, payout: 10200, activePerMin: 9300, passivePerMin: 1100 },
  { level: 50, payout: 20000, activePerMin: 18200, passivePerMin: 2200 },
  { level: 60, payout: 24600, activePerMin: 22400, passivePerMin: 2700 },
  { level: 70, payout: 31100, activePerMin: 28300, passivePerMin: 5200 },
  { level: 80, payout: 32500, activePerMin: 29500, passivePerMin: 5800 },
  { level: 90, payout: 47800, activePerMin: 43500, passivePerMin: 10700 },
  { level: 100, payout: 61000, activePerMin: 55400, passivePerMin: 12300 },
];

/** QA pass/fail thresholds for economy sims. */
export const ECONOMY_RULES = {
  /** Planned curve: active $/min >= 4x passive $/min at every band. */
  minActiveToPassive: 4,
  /** Worst case (every unlocked stage bought, Business Income max, typical play): >= 3x. */
  minActiveToPassiveWorstCase: 3,
  /** Full 4 h offline claim should be worth about this many runs of current payout. */
  offlineClaimRuns: [1, 10] as readonly [number, number],
  /** First run (careless $280) must afford at least one upgrade. */
  firstRunMinPayout: 120,
  /** No single purchase target should need more than this many runs at the level it unlocks (endless excluded). */
  maxRunsPerTarget: 7,
} as const;
