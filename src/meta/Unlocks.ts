// "NEW!" announcements: everything that becomes available by reaching a level (kitchens,
// businesses, ingredients, stations, obstacles, level-gated upgrades). UI-free; reads config,
// reads/writes Save.seenUnlocks. Ids: "k:diner", "b:truck", "i:onion", "s:dispenser", "h:spatula", "u:protection".

import type { Save } from '../core/Save';
import { HAZARDS_V2, INGREDIENTS_V2, KITCHENS, STATIONS_V2, type IngredientId } from '../config/content';
import { BUSINESSES, UPGRADES_V2 } from '../config/economy';
import { BUN_SKINS, KIND_BY_ID, variantFor } from '../config/ingredients';

export type UnlockKind = 'kitchen' | 'business' | 'ingredient' | 'station' | 'hazard' | 'upgrade';

export interface UnlockEntry {
  id: string;
  kind: UnlockKind;
  name: string;
  /** 1-based level at which it becomes available. */
  level: number;
  /** Ingredient variant to render as icon (UI falls back to the variant's fallback base, then emoji). */
  variant?: string;
  emoji: string;
  /** One short line for the popup. */
  text: string;
}

/** Marker stored in seenUnlocks once older progress has been folded in (no flood for existing saves). */
export const UNLOCK_SEED_ID = '_seeded';

const KITCHEN_EMOJI: Record<string, string> = { classic: '🍔', diner: '🥤', premium: '🍷', factory: '🏭', future: '🚀' };
export const BUSINESS_EMOJI: Record<string, string> = {
  stand: '🍔', truck: '🚚', fastFood: '🍟', driveThru: '🚗', premiumHouse: '🎩', factory: '🏭', franchise: '🌍',
  soda: '🥤', hotdog: '🌭', popcorn: '🍿', burgerJoint: '🍔', icecream: '🍦', coffee: '☕', shake: '🥛', cafe: '🧁',
  donut: '🍩', cotton: '🍭', juice: '🍊', pizza: '🍕', gelato: '🍨', bakery: '🎂', pretzel: '🥨', fries: '🍟',
  noodle: '🍜', smoothie: '🍓', taco: '🌮', churro: '🥖', bubbletea: '🧋', skyLounge: '🍸', roboVend: '🤖', froyo: '🍦',
  waffle: '🧇', burgerPier: '🎡', candyApple: '🍎', lemonade: '🍋', goldTower: '👑',
};
const STATION_EMOJI: Record<string, string> = {
  grill: '🔥', hotgrill: '🔥', sauce: '🍅', cheese: '🧀', dispenser: '📦', doubleGrill: '🔥', toaster: '🍞', slicer: '🥬',
  bbq: '🍖', megaDispenser: '📦', recipeDispenser: '🧾',
};
const HAZARD_EMOJI: Record<string, string> = {
  knife: '🔪', spoiled: '🤢', hotplate: '♨️', press: '⚙️', spatula: '🍳', hands: '🙌', flambe: '🔥', claw: '🦾', laser: '⚡',
};
const UPGRADE_EMOJI: Record<string, string> = { protection: '🛡️', businessIncome: '📈' };

function ingredientVariant(id: IngredientId): string | undefined {
  const kind = KIND_BY_ID[id];
  if (kind) return variantFor(kind, 1);
  const skin = BUN_SKINS[id];
  if (skin) return skin.top;
  if (id === 'ketchup') return 'sauce';
  if (id === 'bbq') return 'bbq';
  return undefined;
}

let cache: UnlockEntry[] | null = null;

/** Every level-gated unlock after level 1, sorted by level (kitchen, business, then content). */
export function allUnlocks(): readonly UnlockEntry[] {
  if (cache) return cache;
  const out: UnlockEntry[] = [];
  for (const k of KITCHENS) {
    if (k.levels[0] <= 1) continue;
    out.push({ id: `k:${k.id}`, kind: 'kitchen', name: k.name, level: k.levels[0], emoji: KITCHEN_EMOJI[k.id] ?? '🏪', text: 'New look, new food, bigger prices!' });
  }
  for (const b of BUSINESSES) {
    if (b.ownedAtStart || b.unlockLevel <= 1) continue;
    out.push({ id: `b:${b.id}`, kind: 'business', name: b.name, level: b.unlockLevel, emoji: BUSINESS_EMOJI[b.id] ?? '🏪', text: b.kind === 'mini' ? 'A new mini business on Burger Plaza.' : 'Build it on Burger Plaza.' });
  }
  for (const i of INGREDIENTS_V2) {
    if (i.unlockLevel <= 1) continue;
    out.push({ id: `i:${i.id}`, kind: 'ingredient', name: i.name, level: i.unlockLevel, variant: ingredientVariant(i.id), emoji: '🆕', text: i.form === 'bunSkin' ? 'The new bun of this kitchen.' : 'Grab it for value and recipes.' });
  }
  for (const s of STATIONS_V2) {
    if (s.unlockLevel <= 1) continue;
    out.push({ id: `s:${s.id}`, kind: 'station', name: s.name, level: s.unlockLevel, emoji: STATION_EMOJI[s.id] ?? '⭐', text: s.behavior });
  }
  for (const h of HAZARDS_V2) {
    if (h.unlockLevel <= 1) continue;
    out.push({ id: `h:${h.id}`, kind: 'hazard', name: h.name, level: h.unlockLevel, emoji: HAZARD_EMOJI[h.id] ?? '⚠️', text: h.counterplay });
  }
  for (const u of Object.values(UPGRADES_V2)) {
    const lv = u.unlock.level;
    if (lv === undefined || lv <= 1) continue;
    out.push({ id: `u:${u.id}`, kind: 'upgrade', name: u.name, level: lv, emoji: UPGRADE_EMOJI[u.id] ?? '⬆️', text: u.visible });
  }
  const order: Record<UnlockKind, number> = { kitchen: 0, business: 1, ingredient: 2, station: 3, hazard: 4, upgrade: 5 };
  out.sort((a, b) => a.level - b.level || order[a.kind] - order[b.kind]);
  cache = out;
  return out;
}

/**
 * Once per save: marks everything below the current maxLevelReached as seen, so a save that already
 * had progress before unlock popups existed does not get a flood. A fresh save (level 1) marks nothing.
 * Returns true if it wrote.
 */
export function seedSeenUnlocks(save: Save): boolean {
  const seen = save.data.seenUnlocks;
  if (seen.includes(UNLOCK_SEED_ID)) return false;
  const max = save.data.maxLevelReached;
  for (const u of allUnlocks()) if (u.level < max && !seen.includes(u.id)) seen.push(u.id);
  seen.push(UNLOCK_SEED_ID);
  save.write();
  return true;
}

/** Unlocks the player has reached (level <= maxLevelReached) but not been shown yet. */
export function pendingUnlocks(save: Save): UnlockEntry[] {
  const max = save.data.maxLevelReached;
  const seen = save.data.seenUnlocks;
  return allUnlocks().filter((u) => u.level <= max && !seen.includes(u.id));
}

/** Marks the entries as shown (one write). */
export function markUnlocksSeen(save: Save, list: readonly UnlockEntry[]): void {
  let changed = false;
  for (const u of list) if (!save.data.seenUnlocks.includes(u.id)) { save.data.seenUnlocks.push(u.id); changed = true; }
  if (changed) save.write();
}
