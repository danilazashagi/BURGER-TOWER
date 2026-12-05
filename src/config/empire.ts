// Food Empire Rush v0.3: product economy of district 1 (Burger Street). DATA ONLY.
// Schema = lead-owned contract (src/game/empire + src/meta/EmpireSim read it). Numbers = game-designer-owned.
// Positions live in district1.json. Money is whole dollars. Times in seconds.

export type ProductId = 'burger' | 'fries' | 'lemonade' | 'donut';
export type BizId = 'burgerStand' | 'fries' | 'lemonade' | 'donut';
/** Per-business upgrade tracks. */
export type BizUpgradeKey = 'showcase' | 'saleSpeed' | 'price' | 'worker' | 'autoProd';
/** District-wide upgrade tracks (pads near the warehouse). */
export type GlobalUpgradeKey = 'warehouse' | 'carry';

export interface ProductDef {
  id: ProductId;
  name: string;
  /** Plural shown in "+15 Burgers". */
  plural: string;
  /**
   * 'warehouse': produced by runs (and the business's auto-production) into the shared warehouse; a carrier
   * (player or worker) moves it to the vitrine. 'self': the mini stand's own machine fills its vitrine directly.
   */
  supply: 'warehouse' | 'self';
}

/** One level of an upgrade track: its price and the value the track has once bought. */
export interface UpgradeLevel { cost: number; value: number }

export interface UpgradeTrack {
  key: BizUpgradeKey | GlobalUpgradeKey;
  /** Short pad label, e.g. "Bigger Showcase". */
  name: string;
  /** Unit for the pad / toast ("slots", "$", "s", "boxes"). */
  unit: string;
  /** Value before any purchase (level 0). */
  base: number;
  levels: UpgradeLevel[];
  /** Pad index (district1.json `pads[i]` of the business; global tracks have their own pad). */
  pad: number;
  /** Shown only after these are owned (track key → level ≥ n of the same business). */
  requires?: Partial<Record<BizUpgradeKey, number>>;
  /** The pad appears only once the player has earned this much in total and / or owns this business (keeps the
   *  first visits focused; the next-goal strip only names visible pads). */
  showAfter?: { totalEarned?: number; owned?: BizId };
}

export interface BizDef {
  id: BizId;
  /** Fictional brand on the sign (no real brands). */
  brand: string;
  /** Short generic name for toasts / goals. */
  name: string;
  kind: 'big' | 'mini';
  product: ProductId;
  /** Price of the business itself (0 = owned from the start). */
  buyCost: number;
  /** The buy pad appears once this is true (null = always). */
  unlock: { owned?: BizId; totalEarned?: number } | null;
  /** Customer walk-in cadence: a new customer comes at most every `customerGap` s while stock exists. */
  customerGap: number;
  /** 'self' supply only: seconds per item the stand's machine makes (straight into the vitrine), level 0. */
  selfProdTime?: number;
  /** Upgrade tracks (showcase = vitrine slots, saleSpeed = s per sale, price = $ per item, worker = carried per
   *  trip (0 = no worker), autoProd = s per item into the warehouse (0 = off)). */
  tracks: UpgradeTrack[];
}

export const PRODUCTS: Readonly<Record<ProductId, ProductDef>> = {
  burger: { id: 'burger', name: 'Burger', plural: 'Burgers', supply: 'warehouse' },
  fries: { id: 'fries', name: 'Fries', plural: 'Fries', supply: 'warehouse' },
  lemonade: { id: 'lemonade', name: 'Lemonade', plural: 'Lemonades', supply: 'self' },
  donut: { id: 'donut', name: 'Donut', plural: 'Donuts', supply: 'self' },
};

// ---------------------------------------------------------------- NUMBERS (game-designer, v0.3 pass 1; estimates, not simulated)
// Design notes (pacing table + assumptions: lead's GAME_DESIGN "Food Empire economy v0.3"):
// - Burger $10 → $15 → $25. First run = 10 Burgers = $100: Bigger Showcase ($50) at ~50 s, Lemonade ($80) is the
//   next goal and needs run 2. Then one purchase every ~30-90 s; Fries Shop ($1500) at ~13 min.
// - Burger Stand sells one burger per max(customerGap, saleSpeed) = 2.0 s (1.5 s after Faster Service).
// - Track order inside a shared pad = intended buy order (dependent track first). Assumed pad rule: the pad offers
//   the cheapest next level among its eligible tracks (list order as tie-break); list order gives the same order.
// - Minis ('self'): sale interval = max(saleSpeed, customerGap, selfProdTime). selfProdTime is kept <= every
//   saleSpeed level so the machine never limits sales and keeps the vitrine full; saleSpeed ("Faster Squeeze /
//   Fryer") is the real rate. A mini's vitrine size cannot change income in steady state, so its showcase track
//   has no levels (fixed slot count, no pad). Minis stay small on purpose: runs must out-earn automation >= 3x.

export const BUSINESSES: Readonly<Record<BizId, BizDef>> = {
  burgerStand: {
    id: 'burgerStand', brand: 'Bun Bros', name: 'Burger Stand', kind: 'big', product: 'burger', buyCost: 0, unlock: null,
    customerGap: 1.5,
    tracks: [
      { key: 'showcase', name: 'Bigger Showcase', unit: 'slots', base: 5, pad: 0, levels: [{ cost: 50, value: 8 }, { cost: 250, value: 12 }] },
      { key: 'saleSpeed', name: 'Faster Service', unit: 's', base: 2.0, pad: 1, requires: { price: 1 }, levels: [{ cost: 250, value: 1.5 }] },
      { key: 'price', name: 'Tastier Burgers', unit: '$', base: 10, pad: 1, showAfter: { owned: 'lemonade' }, levels: [{ cost: 150, value: 15 }, { cost: 600, value: 25 }] },
      // Auto Grill: 2 then 3 burgers/min into the warehouse (runs: ~25 per ~67 s run + empire cycle ≈ 22/min, ~7x more).
      { key: 'autoProd', name: 'Auto Grill', unit: 's', base: 0, pad: 2, requires: { worker: 1 }, levels: [{ cost: 400, value: 30 }, { cost: 1000, value: 20 }] },
      // Worker: 3 boxes per trip (~4.7 s round trip ≈ 0.64/s ≈ the 1.5 s sale rate); 6 removes any shortfall.
      { key: 'worker', name: 'Hire Worker', unit: 'boxes', base: 0, pad: 2, requires: { showcase: 1 }, showAfter: { totalEarned: 400 }, levels: [{ cost: 200, value: 4 }, { cost: 600, value: 8 }] },
    ],
  },
  fries: {
    id: 'fries', brand: 'Golden Crunch', name: 'Fries Shop', kind: 'big', product: 'fries', buyCost: 1500, unlock: { owned: 'donut' },
    customerGap: 1.5,
    tracks: [
      { key: 'showcase', name: 'Bigger Showcase', unit: 'slots', base: 6, pad: 0, requires: { autoProd: 1 }, levels: [{ cost: 600, value: 10 }] },
      // Fryer runs from purchase: 6 fries/min into the warehouse; hand-carried until the worker.
      { key: 'autoProd', name: 'Fryer', unit: 's', base: 10, pad: 0, levels: [{ cost: 800, value: 6 }] },
      { key: 'saleSpeed', name: 'Faster Service', unit: 's', base: 2.0, pad: 1, requires: { price: 1 }, levels: [{ cost: 1200, value: 1.5 }] },
      { key: 'price', name: 'Crispier Fries', unit: '$', base: 20, pad: 1, levels: [{ cost: 1000, value: 30 }] },
      { key: 'worker', name: 'Hire Worker', unit: 'boxes', base: 0, pad: 2, levels: [{ cost: 1000, value: 5 }] },
    ],
  },
  lemonade: {
    // Appears once the first sales come in (TE $50 ≈ the first upgrade), so the first visit shows one pad.
    id: 'lemonade', brand: 'Sunny Squeeze', name: 'Lemonade Stand', kind: 'mini', product: 'lemonade', buyCost: 80, unlock: { totalEarned: 50 },
    customerGap: 3.0, selfProdTime: 3,
    tracks: [
      { key: 'showcase', name: 'More Cups', unit: 'slots', base: 6, pad: 0, levels: [] },
      { key: 'saleSpeed', name: 'Faster Squeeze', unit: 's', base: 5.0, pad: 0, requires: { price: 1 }, levels: [{ cost: 200, value: 4.0 }] },
      // $24 → $36 → $45 per min.
      { key: 'price', name: 'Fresh Lemons', unit: '$', base: 2, pad: 0, levels: [{ cost: 120, value: 3 }] },
    ],
  },
  donut: {
    id: 'donut', brand: 'Holey Moly', name: 'Donut Stand', kind: 'mini', product: 'donut', buyCost: 250, unlock: { owned: 'lemonade' },
    customerGap: 3.0, selfProdTime: 3,
    tracks: [
      { key: 'showcase', name: 'More Donuts', unit: 'slots', base: 6, pad: 0, levels: [] },
      { key: 'saleSpeed', name: 'Faster Fryer', unit: 's', base: 6.0, pad: 0, requires: { price: 1 }, levels: [{ cost: 400, value: 5.0 }] },
      // $40 → $50 → $60 per min.
      { key: 'price', name: 'Sprinkles', unit: '$', base: 4, pad: 0, levels: [{ cost: 250, value: 5 }] },
    ],
  },
};

export const GLOBAL_TRACKS: Readonly<Record<GlobalUpgradeKey, UpgradeTrack>> = {
  // One run (10-39 Burgers early) fits; the cap mainly limits auto-production while nobody restocks.
  warehouse: { key: 'warehouse', name: 'Bigger Warehouse', unit: 'boxes', base: 40, pad: 0, showAfter: { totalEarned: 1200 }, levels: [{ cost: 250, value: 60 }, { cost: 700, value: 100 }] },
  // Carry = one vitrine fill: 5 / 8 / 12 matches showcase 5 / 8 / 12.
  carry: { key: 'carry', name: 'Stronger Arms', unit: 'boxes', base: 5, pad: 0, showAfter: { totalEarned: 150 }, levels: [{ cost: 80, value: 8 }, { cost: 350, value: 12 }] },
};

/** Run → products. Burgers = clamp(round(runValue / valuePerItem), min, max); runValue = the v0.1 payout total
 *  (layers + cooked + recipes + height, × Burger Value etc.; no kitchen multiplier).
 *  Estimates (bot, 0 upgrades, v0.3 lengths): L1 ~245 → 8 (10 on the first run), L2 ~580 → 19, L3 ~510 → 17,
 *  L4 ~540 → 18, L5 ~1150 → 38, L6+ ~750 → ~25. */
export const RUN_YIELD = {
  valuePerItem: 30,
  /** A very bad run still delivers one base vitrine fill. */
  min: 5,
  max: 99,
  /** First run (tutorial, clean save): never below this. 10 = two vitrine fills = $100. */
  firstRunMin: 10,
};

/** Carrying / pads / customers feel. */
export const EMPIRE_FEEL = {
  /** Boxes per second flying warehouse → hands and hands → vitrine (a 5-box load ≈ 0.6 s, 12 ≈ 1.5 s). */
  transferRate: 8,
  /** Dwell in a zone before transfers start (s). */
  transferDwell: 0.15,
  /** Worker walking speed (m/s). */
  workerSpeed: 2.2, // lead: 3.2 played the walk clip at ~5.9x; slower + more boxes per trip keeps the throughput
  /** Customer walking speed (m/s): a natural pace (people.glb walk clip ≈ 3× at the empire scale). Customers walk
   *  in through their business's own wall gap (8-12 m) and wait at the counter even before it is stocked. */
  customerSpeed: 1.6,
};

/** Offline: the automated part of the empire keeps earning while away, at this share of its sustainable online
 *  rate, capped. Online the simulation itself earns (no separate passive accrual: no double credit). */
export const OFFLINE = { factor: 0.2, capHours: 4, minAwaySec: 120 };
