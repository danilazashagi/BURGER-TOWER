// Recipe definitions. Requirements are counted from the burger composition (order-free).
// Single source of truth: RECIPES_V2 in content.ts (v0.1 recipes are its first three entries).
// Which recipes count in a run = the kitchen's featured list filtered to unlocked (max 4),
// see activeRecipes(); for levels 1-5 that is exactly the v0.1 trio.

import { KITCHENS, RECIPES_V2, type KitchenId, type RecipeToken } from './content';

export type { RecipeToken };

export interface RecipeDef {
  id: string;
  name: string;
  bonus: number;
  needs: Partial<Record<RecipeToken, number>>;
  color: string;
  unlockLevel: number;
}

export const RECIPES: RecipeDef[] = RECIPES_V2.map((r) => ({
  id: r.id, name: r.name, bonus: r.bonus, needs: { ...r.needs }, color: r.color, unlockLevel: r.unlockLevel,
}));

const byId = new Map(RECIPES.map((r) => [r.id, r]));
const cache = new Map<string, RecipeDef[]>();

/** Featured recipes of a kitchen that are unlocked at `level` (1-based), in featured order. */
export function activeRecipes(kitchen: KitchenId, level: number): RecipeDef[] {
  const k = KITCHENS.find((x) => x.id === kitchen) ?? KITCHENS[0];
  const key = `${kitchen}:${Math.min(level, 101)}`;
  let list = cache.get(key);
  if (!list) {
    list = k.featuredRecipes.map((id) => byId.get(id)!).filter((r) => r && r.unlockLevel <= level).slice(0, 4);
    cache.set(key, list);
  }
  return list;
}
