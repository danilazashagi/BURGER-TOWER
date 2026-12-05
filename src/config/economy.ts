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
  unlock: { level?: number; businessesOwned?: number; bigOwned?: number };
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
  // Multiplies all passive (online + offline) income. v0.2 balance: +7%/level, gentler growth (old: 2 businesses,
  // +5%, $1000 x 1.75^n, max 10). Max x1.84; total to max ~$515k. Empire v2 (user 2026-12-05): unlocks at 3 BIG
  // businesses owned (minis don't count, so it keeps the old ≈ L21 timing).
  businessIncome: { id: 'businessIncome', name: 'Business Income', max: 12, baseCost: 2000, growth: 1.5, perLevel: 0.07, unlock: { bigOwned: 3 }, visible: 'Empire $/min counter grows; card shows new $/min.', v01: false },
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

// Burger Plaza roster (Empire v2, user-approved 2026-12-05): 36 businesses in 6 zones (ECONOMY.md). The 7 original
// ids (stand, truck, fastFood, driveThru, premiumHouse, factory, franchise) keep their unlock levels, stage costs
// and $/min, so v3 saves load 1:1. Big businesses have 4 stages (the Stand 5), minis 3. Lot / pad positions live
// in config/plazaLayout.ts; zones in config/town.ts.
export type BusinessId =
  | 'stand' | 'soda' | 'hotdog' | 'truck' | 'popcorn' | 'burgerJoint' | 'icecream'
  | 'coffee' | 'fastFood' | 'shake' | 'cafe' | 'donut' | 'driveThru' | 'cotton'
  | 'juice' | 'premiumHouse' | 'pizza' | 'gelato' | 'bakery' | 'pretzel'
  | 'fries' | 'factory' | 'noodle' | 'smoothie' | 'taco' | 'churro'
  | 'franchise' | 'bubbletea' | 'skyLounge' | 'roboVend' | 'froyo'
  | 'waffle' | 'burgerPier' | 'candyApple' | 'lemonade' | 'goldTower';

export type BusinessKind = 'big' | 'mini';

export interface BusinessStage {
  /** Stage 1 cost = purchase price. */
  cost: number;
  /** Base $/min at this stage (before Business Income upgrade). */
  incomePerMin: number;
}

export interface BusinessSpec {
  id: BusinessId;
  name: string;
  kind: BusinessKind;
  /** Plaza zone 1..6 (config/town.ts ZONES). */
  zone: number;
  /** Level the player must have reached for the pad to unlock (never before its zone opens). */
  unlockLevel: number;
  ownedAtStart: boolean;
  stages: readonly BusinessStage[];
}

const biz = (zone: number, id: BusinessId, name: string, kind: BusinessKind, unlockLevel: number, costs: number[], incomes: number[]): BusinessSpec => ({
  id, name, kind, zone, unlockLevel, ownedAtStart: id === 'stand', stages: costs.map((cost, i) => ({ cost, incomePerMin: incomes[i] })),
});

// Pricing rule (ECONOMY.md): S1 ≈ 1-2 runs of payout at its unlock level; no price above $900k (≈ 7 min of late
// income), so no purchase gap exceeds 10 min. Late incomes are small on purpose (active stays >= 3x passive).
export const BUSINESSES: readonly BusinessSpec[] = [
  biz(1, 'stand', 'Burger Stand', 'big', 1, [0, 400, 1200, 2800, 6000], [15, 40, 70, 110, 160]),
  biz(1, 'soda', 'Soda Vending', 'mini', 5, [200, 600, 1500], [4, 8, 14]),
  biz(1, 'hotdog', 'Hot-Dog Cart', 'mini', 7, [800, 2000, 4500], [12, 22, 36]),
  biz(1, 'truck', 'Food Truck', 'big', 8, [3000, 4500, 8000, 13000], [80, 110, 150, 200]),
  biz(1, 'popcorn', 'Popcorn Cart', 'mini', 11, [2000, 4500, 9000], [25, 40, 60]),
  biz(1, 'burgerJoint', 'Burger Joint', 'big', 14, [8000, 14000, 22000, 32000], [100, 130, 165, 200]),
  biz(1, 'icecream', 'Ice-Cream Machine', 'mini', 17, [5000, 10000, 17000], [50, 75, 100]),
  biz(2, 'coffee', 'Coffee Stand', 'mini', 21, [4000, 8000, 14000], [50, 75, 100]),
  biz(2, 'fastFood', 'Fast Food Restaurant', 'big', 21, [8000, 14000, 22000, 34000], [150, 200, 260, 330]),
  biz(2, 'shake', 'Milkshake Bar', 'mini', 24, [6000, 12000, 20000], [60, 85, 115]),
  biz(2, 'cafe', 'Sunny Café', 'big', 26, [12000, 20000, 32000, 48000], [120, 160, 200, 240]),
  biz(2, 'donut', 'Donut Kiosk', 'mini', 29, [9000, 17000, 28000], [70, 95, 125]),
  biz(2, 'driveThru', 'Drive-Thru', 'big', 31, [12000, 28000, 42000, 62000], [250, 330, 420, 520]),
  biz(2, 'cotton', 'Cotton Candy Cart', 'mini', 35, [14000, 26000, 42000], [90, 120, 150]),
  biz(3, 'juice', 'Juice Kiosk', 'mini', 41, [20000, 38000, 60000], [90, 130, 170]),
  biz(3, 'premiumHouse', 'Premium Burger House', 'big', 41, [25000, 60000, 95000, 140000], [600, 780, 1000, 1250]),
  biz(3, 'pizza', 'Pizza Forno', 'big', 44, [40000, 70000, 110000, 160000], [260, 330, 400, 470]),
  biz(3, 'gelato', 'Gelato Cart', 'mini', 47, [30000, 55000, 85000], [120, 160, 200]),
  biz(3, 'bakery', 'Sweet Bakery', 'big', 50, [60000, 100000, 150000, 220000], [340, 420, 500, 580]),
  biz(3, 'pretzel', 'Pretzel Stand', 'mini', 55, [45000, 80000, 120000], [140, 185, 230]),
  biz(4, 'fries', 'Fries Stand', 'mini', 61, [70000, 120000, 180000], [160, 210, 260]),
  biz(4, 'factory', 'Burger Factory', 'big', 61, [60000, 140000, 220000, 320000], [1050, 1350, 1700, 2200]),
  biz(4, 'noodle', 'Noodle Lantern', 'big', 64, [110000, 180000, 270000, 380000], [420, 520, 620, 720]),
  biz(4, 'smoothie', 'Smoothie Machine', 'mini', 67, [90000, 150000, 230000], [180, 235, 290]),
  biz(4, 'taco', 'Taco Fiesta', 'big', 70, [150000, 240000, 350000, 500000], [520, 630, 740, 850]),
  biz(4, 'churro', 'Churro Cart', 'mini', 75, [120000, 200000, 300000], [200, 260, 320]),
  biz(5, 'franchise', 'International Franchise', 'big', 81, [130000, 300000, 550000, 900000], [2000, 2500, 3000, 3500]),
  biz(5, 'bubbletea', 'Bubble Tea Kiosk', 'mini', 83, [150000, 240000, 360000], [260, 330, 400]),
  biz(5, 'skyLounge', 'Sky Lounge', 'big', 86, [250000, 420000, 620000, 850000], [600, 720, 840, 960]),
  biz(5, 'roboVend', 'Robo Vending', 'mini', 89, [170000, 280000, 420000], [280, 350, 420]),
  biz(5, 'froyo', 'Froyo Bar', 'mini', 95, [200000, 320000, 480000], [300, 370, 440]),
  biz(6, 'waffle', 'Waffle Stand', 'mini', 101, [120000, 200000, 300000], [150, 190, 230]),
  biz(6, 'burgerPier', 'Burger Pier', 'big', 105, [220000, 360000, 520000, 700000], [300, 380, 460, 540]),
  biz(6, 'candyApple', 'Candy Apple Cart', 'mini', 110, [150000, 240000, 350000], [160, 200, 240]),
  biz(6, 'lemonade', 'Lemonade Boat', 'mini', 115, [180000, 280000, 400000], [170, 210, 250]),
  biz(6, 'goldTower', 'Golden Burger Tower', 'big', 125, [280000, 380000, 500000, 600000], [320, 400, 480, 560]),
];

/** Big businesses owned (Business Income unlock). */
export const BIG_IDS: readonly BusinessId[] = BUSINESSES.filter((b) => b.kind === 'big').map((b) => b.id);

// ---------------------------------------------------------------- passive / offline income

export const PASSIVE = {
  /** passive $/min = sum(stage incomePerMin) * (1 + businessIncome level * 0.07). */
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
