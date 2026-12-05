// Best non-overlapping recipe assignment over N recipes (order-free, each layer used once).
//
// Supply = one class per layer (cooked beef / chicken / wagyu / plant, cheddar(+melt), swiss,
// lettuce, ... ketchup coating). Recipe tokens are either specific (cookedChicken, swiss, lettuce...)
// or generic (cookedPatty = any cooked patty-family layer, cheese = any cheese). Feasibility of a
// recipe-count vector is a laminar set of linear constraints:
//   specific demand <= own supply, and generic + specific demand of a family <= family supply,
// which is exact for this structure (specific first, leftovers serve the generic token).
// Search: depth-first over recipes (ascending counts) with branch & bound; the last recipe takes
// its max count. Same visiting order and strict-improvement rule as the v0.1 triple loop, so the
// v0.1 recipes give identical counts. Allocation-free except the result object.

import type { RecipeDef, RecipeToken } from '../config/recipes';

/** Supply classes. */
export const S = {
  beef: 0, chicken: 1, wagyu: 2, plant: 3, cheddar: 4, swiss: 5,
  lettuce: 6, tomato: 7, pickle: 8, bacon: 9, onion: 10, egg: 11, jalapeno: 12, mushroom: 13, clubBun: 14, ketchup: 15,
} as const;
export const SUPPLY_CLASSES = 16;

const NC = 16; // constraints
// constraint index -> supply classes summed into its cap
const CAP_CLASSES: number[][] = [
  [S.lettuce], [S.tomato], [S.pickle], [S.bacon], [S.onion], [S.egg], [S.jalapeno], [S.mushroom], [S.clubBun], [S.ketchup],
  [S.chicken], [S.wagyu], [S.plant], [S.beef, S.chicken, S.wagyu, S.plant],
  [S.swiss], [S.cheddar, S.swiss],
];
// demand token -> constraints it uses
const TOKEN_CONSTRAINTS: Record<RecipeToken, number[]> = {
  lettuce: [0], tomato: [1], pickle: [2], bacon: [3], onion: [4], egg: [5], jalapeno: [6], mushroom: [7], clubBun: [8], ketchup: [9],
  cookedChicken: [10, 13], cookedWagyu: [11, 13], cookedPlant: [12, 13], cookedPatty: [13],
  swiss: [14, 15], cheese: [15],
};

const usageCache = new WeakMap<RecipeDef, Int32Array>();
function usage(r: RecipeDef): Int32Array {
  let u = usageCache.get(r);
  if (!u) {
    u = new Int32Array(NC);
    for (const key in r.needs) {
      const n = r.needs[key as RecipeToken] ?? 0;
      for (const c of TOKEN_CONSTRAINTS[key as RecipeToken]) u[c] += n;
    }
    usageCache.set(r, u);
  }
  return u;
}

const MAX_RECIPES = 12;
const slack: Int32Array[] = Array.from({ length: MAX_RECIPES + 1 }, () => new Int32Array(NC));
const cur = new Int32Array(MAX_RECIPES);
const best = new Int32Array(MAX_RECIPES);
let bestBonus = 0;
let list: RecipeDef[] = [];
let n = 0;

function maxCount(u: Int32Array, s: Int32Array): number {
  let k = Infinity;
  for (let c = 0; c < NC; c++) {
    if (u[c] > 0) { const q = Math.floor(s[c] / u[c]); if (q < k) k = q; }
  }
  return k === Infinity ? 0 : Math.max(0, k);
}

function dfs(depth: number, bonus: number): void {
  const s = slack[depth];
  const r = list[depth];
  const u = usage(r);
  const kmax = maxCount(u, s);
  if (depth === n - 1) {
    const total = bonus + kmax * r.bonus;
    if (total > bestBonus) {
      bestBonus = total;
      for (let i = 0; i < depth; i++) best[i] = cur[i];
      best[depth] = kmax;
    }
    return;
  }
  const next = slack[depth + 1];
  for (let k = 0; k <= kmax; k++) {
    // upper bound: every remaining recipe at its own max on the remaining slack
    for (let c = 0; c < NC; c++) next[c] = s[c] - k * u[c];
    let ub = bonus + k * r.bonus;
    for (let j = depth + 1; j < n; j++) ub += maxCount(usage(list[j]), next) * list[j].bonus;
    if (ub <= bestBonus) continue;
    cur[depth] = k;
    dfs(depth + 1, bonus + k * r.bonus);
    // dfs may overwrite deeper slack rows only; restore ours for the next k
  }
}

/** supply: Int32Array(SUPPLY_CLASSES). Returns counts per recipe id and the total bonus. */
export function solveRecipes(recipes: RecipeDef[], supply: Int32Array): { counts: Record<string, number>; bonus: number } {
  list = recipes.length > MAX_RECIPES ? recipes.slice(0, MAX_RECIPES) : recipes;
  n = list.length;
  const counts: Record<string, number> = {};
  for (const r of list) counts[r.id] = 0;
  if (n === 0) return { counts, bonus: 0 };
  const s0 = slack[0];
  for (let c = 0; c < NC; c++) {
    let cap = 0;
    for (const k of CAP_CLASSES[c]) cap += supply[k];
    s0[c] = cap;
  }
  bestBonus = 0;
  best.fill(0);
  cur.fill(0);
  dfs(0, 0);
  for (let i = 0; i < n; i++) counts[list[i].id] = best[i];
  return { counts, bonus: bestBonus };
}
