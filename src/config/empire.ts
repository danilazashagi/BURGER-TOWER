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

// ---------------------------------------------------------------- PLACEHOLDER NUMBERS (game-designer tunes)

export const BUSINESSES: Readonly<Record<BizId, BizDef>> = {
  burgerStand: {
    id: 'burgerStand', brand: 'Bun Bros', name: 'Burger Stand', kind: 'big', product: 'burger', buyCost: 0, unlock: null,
    customerGap: 1.2,
    tracks: [
      { key: 'showcase', name: 'Bigger Showcase', unit: 'slots', base: 5, pad: 0, levels: [{ cost: 30, value: 8 }, { cost: 150, value: 12 }] },
      { key: 'price', name: 'Tastier Burgers', unit: '$', base: 5, pad: 1, levels: [{ cost: 60, value: 6 }, { cost: 200, value: 8 }] },
      { key: 'saleSpeed', name: 'Faster Service', unit: 's', base: 2.0, pad: 1, requires: { price: 1 }, levels: [{ cost: 120, value: 1.5 }] },
      { key: 'worker', name: 'Hire Worker', unit: 'boxes', base: 0, pad: 2, requires: { showcase: 1 }, levels: [{ cost: 250, value: 4 }, { cost: 600, value: 8 }] },
      { key: 'autoProd', name: 'Auto Grill', unit: 's', base: 0, pad: 2, requires: { worker: 1 }, levels: [{ cost: 500, value: 8 }, { cost: 1500, value: 5 }] },
    ],
  },
  fries: {
    id: 'fries', brand: 'Golden Crunch', name: 'Fries Shop', kind: 'big', product: 'fries', buyCost: 2500, unlock: { owned: 'donut' },
    customerGap: 1.2,
    tracks: [
      { key: 'autoProd', name: 'Fryer', unit: 's', base: 6, pad: 0, levels: [{ cost: 800, value: 4 }] },
      { key: 'showcase', name: 'Bigger Showcase', unit: 'slots', base: 6, pad: 0, requires: { autoProd: 1 }, levels: [{ cost: 1200, value: 10 }] },
      { key: 'price', name: 'Crispier Fries', unit: '$', base: 12, pad: 1, levels: [{ cost: 1500, value: 15 }] },
      { key: 'saleSpeed', name: 'Faster Service', unit: 's', base: 2.0, pad: 1, requires: { price: 1 }, levels: [{ cost: 2000, value: 1.5 }] },
      { key: 'worker', name: 'Hire Worker', unit: 'boxes', base: 0, pad: 2, levels: [{ cost: 2000, value: 6 }] },
    ],
  },
  lemonade: {
    id: 'lemonade', brand: 'Sunny Squeeze', name: 'Lemonade Stand', kind: 'mini', product: 'lemonade', buyCost: 40, unlock: null,
    customerGap: 2.0, selfProdTime: 4,
    tracks: [
      { key: 'showcase', name: 'More Cups', unit: 'slots', base: 4, pad: 0, levels: [{ cost: 80, value: 6 }] },
      { key: 'price', name: 'Fresh Lemons', unit: '$', base: 3, pad: 0, requires: { showcase: 1 }, levels: [{ cost: 160, value: 4 }] },
      { key: 'saleSpeed', name: 'Faster Squeeze', unit: 's', base: 2.0, pad: 0, requires: { price: 1 }, levels: [{ cost: 300, value: 1.4 }] },
    ],
  },
  donut: {
    id: 'donut', brand: 'Holey Moly', name: 'Donut Stand', kind: 'mini', product: 'donut', buyCost: 400, unlock: { owned: 'lemonade' },
    customerGap: 2.0, selfProdTime: 4,
    tracks: [
      { key: 'showcase', name: 'More Donuts', unit: 'slots', base: 4, pad: 0, levels: [{ cost: 500, value: 6 }] },
      { key: 'price', name: 'Sprinkles', unit: '$', base: 6, pad: 0, requires: { showcase: 1 }, levels: [{ cost: 700, value: 8 }] },
      { key: 'saleSpeed', name: 'Faster Fryer', unit: 's', base: 2.0, pad: 0, requires: { price: 1 }, levels: [{ cost: 900, value: 1.4 }] },
    ],
  },
};

export const GLOBAL_TRACKS: Readonly<Record<GlobalUpgradeKey, UpgradeTrack>> = {
  warehouse: { key: 'warehouse', name: 'Bigger Warehouse', unit: 'boxes', base: 40, pad: 0, levels: [{ cost: 150, value: 60 }, { cost: 500, value: 100 }] },
  carry: { key: 'carry', name: 'Stronger Arms', unit: 'boxes', base: 5, pad: 0, levels: [{ cost: 50, value: 8 }, { cost: 300, value: 12 }] },
};

/** Run → products. Burgers = clamp(round(runValue / valuePerItem), min, max); runValue = the v0.1 payout total
 *  (layers + cooked + recipes + height, × Burger Value etc.; no kitchen multiplier). */
export const RUN_YIELD = {
  valuePerItem: 30,
  min: 3,
  max: 99,
  /** First run (tutorial, clean save): never below this. */
  firstRunMin: 8,
};

/** Carrying / pads / customers feel. */
export const EMPIRE_FEEL = {
  /** Boxes per second flying warehouse → hands and hands → vitrine. */
  transferRate: 8,
  /** Dwell in a zone before transfers start (s). */
  transferDwell: 0.15,
  /** Worker walking speed (m/s). */
  workerSpeed: 3.2,
  /** Customer walking speed (m/s). */
  customerSpeed: 2.2,
};

/** Offline: the automated part of the empire keeps earning while away, at this share of its sustainable online
 *  rate, capped. Online the simulation itself earns (no separate passive accrual: no double credit). */
export const OFFLINE = { factor: 0.2, capHours: 4, minAwaySec: 120 };
