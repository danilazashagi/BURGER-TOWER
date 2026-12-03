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
  burgerValue: { id: 'burgerValue', name: 'Burger Value', max: 15, baseCost: 150, growth: 1.45, perLevel: 0.15, unlock: { level: 1 }, visible: 'HUD value multiplier and results row.', v01: true },
  multiplier: { id: 'multiplier', name: 'Ingredient Multiplier', max: 10, baseCost: 200, growth: 1.5, perLevel: 0.1, unlock: { level: 1 }, visible: '"x2" pop on doubled pickups.', v01: true },
  // Reduces layers lost/damaged by hazards. Never below PROTECTION.minLayers; red gates are not affected.
  protection: { id: 'protection', name: 'Obstacle Protection', max: 8, baseCost: 300, growth: 1.6, perLevel: 0.05, unlock: { level: 3 }, visible: 'Shield flash on hit + "Saved N!" popup; results row "Protected layers".', v01: false },
  // Multiplies all passive (online + offline) income.
  businessIncome: { id: 'businessIncome', name: 'Business Income', max: 10, baseCost: 1000, growth: 1.75, perLevel: 0.05, unlock: { businessesOwned: 2 }, visible: 'Empire $/min counter grows; card shows new $/min.', v01: false },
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
  kitchenMenuMult: { classic: 1, diner: 2, premium: 4, factory: 7, future: 12 } as Readonly<Record<KitchenId, number>>,
  milestoneMult: 1.25,
  milestoneMultFromLevel: 10,
  /** Endless: payout uses the Future multiplier regardless of the visual kitchen, growing slowly. */
  endless: { baseMenuMult: 12, growthPer10Levels: 0.05, maxExtraMult: 2 },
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
      { cost: 2500, incomePerMin: 80, visual: 'plain truck, serving hatch' },
      { cost: 4500, incomePerMin: 110, visual: 'paint job + roof burger' },
      { cost: 8000, incomePerMin: 150, visual: 'awning, folding tables, queue of 2' },
      { cost: 13000, incomePerMin: 200, visual: 'string lights, second hatch, queue of 4' },
    ],
  },
  {
    id: 'fastFood', name: 'Fast Food Restaurant', unlockLevel: 21, ownedAtStart: false,
    stages: [
      { cost: 10000, incomePerMin: 150, visual: 'small diner-style building, counter' },
      { cost: 16000, incomePerMin: 200, visual: 'pole sign, outdoor tables' },
      { cost: 25000, incomePerMin: 260, visual: 'extended dining room, customers inside' },
      { cost: 38000, incomePerMin: 330, visual: 'neon roof sign, mascot statue' },
    ],
  },
  {
    id: 'driveThru', name: 'Drive-Thru', unlockLevel: 31, ownedAtStart: false,
    stages: [
      { cost: 20000, incomePerMin: 250, visual: 'booth + one lane, 1 car' },
      { cost: 32000, incomePerMin: 330, visual: 'menu board with speaker, 2 cars' },
      { cost: 48000, incomePerMin: 420, visual: 'second lane, 4 cars' },
      { cost: 70000, incomePerMin: 520, visual: 'canopy, big arrow sign, 6 cars' },
    ],
  },
  {
    id: 'premiumHouse', name: 'Premium Burger House', unlockLevel: 41, ownedAtStart: false,
    stages: [
      { cost: 55000, incomePerMin: 600, visual: 'brick facade, brass sign' },
      { cost: 80000, incomePerMin: 780, visual: 'terrace with umbrellas' },
      { cost: 115000, incomePerMin: 1000, visual: 'red carpet + doorman' },
      { cost: 160000, incomePerMin: 1250, visual: 'rooftop garden, gold logo' },
    ],
  },
  {
    id: 'factory', name: 'Burger Factory', unlockLevel: 61, ownedAtStart: false,
    stages: [
      { cost: 120000, incomePerMin: 1300, visual: 'one hall, chimney' },
      { cost: 170000, incomePerMin: 1700, visual: 'second hall, conveyor bridge' },
      { cost: 240000, incomePerMin: 2150, visual: 'delivery trucks, water tower logo' },
      { cost: 330000, incomePerMin: 2700, visual: 'giant rotating burger on the roof' },
    ],
  },
  {
    id: 'franchise', name: 'International Franchise', unlockLevel: 81, ownedAtStart: false,
    stages: [
      { cost: 250000, incomePerMin: 2500, visual: 'HQ tower' },
      { cost: 400000, incomePerMin: 3100, visual: 'globe with 3 country pins' },
      { cost: 600000, incomePerMin: 3800, visual: 'airship ad, 8 pins' },
      { cost: 850000, incomePerMin: 4600, visual: 'globe fully lit, fireworks' },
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
 * Planned typical-player numbers per band end (estimates, not measured).
 * typical = 0.8 x bot. activePerMin = payout / 1.1 min (run + finish + results).
 * passivePerMin = planned owned stages x Business Income multiplier.
 */
export const ECONOMY_TARGETS: readonly { level: number; payout: number; activePerMin: number; passivePerMin: number }[] = [
  { level: 10, payout: 1300, activePerMin: 1190, passivePerMin: 40 },
  { level: 20, payout: 2550, activePerMin: 2300, passivePerMin: 190 },
  { level: 30, payout: 5200, activePerMin: 4700, passivePerMin: 460 },
  { level: 40, payout: 6650, activePerMin: 6050, passivePerMin: 870 },
  { level: 50, payout: 13300, activePerMin: 12100, passivePerMin: 1190 },
  { level: 60, payout: 17000, activePerMin: 15400, passivePerMin: 2220 },
  { level: 70, payout: 26600, activePerMin: 24200, passivePerMin: 4440 },
  { level: 80, payout: 31200, activePerMin: 28400, passivePerMin: 5470 },
  { level: 90, payout: 48300, activePerMin: 43900, passivePerMin: 9660 },
  { level: 100, payout: 56100, activePerMin: 51000, passivePerMin: 11110 },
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
