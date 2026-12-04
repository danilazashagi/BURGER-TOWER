// v0.2 content data: ingredients, recipes, stations, obstacles, kitchens.
// DATA ONLY, not wired yet. For v0.1 items (v01: true) the live values still come from
// ingredients.ts / recipes.ts / balance.ts; the numbers here mirror them and must stay in sync.
// Levels are 1-based everywhere in this file.

export type KitchenId = 'classic' | 'diner' | 'premium' | 'factory' | 'future';

export const KITCHEN_ORDER: readonly KitchenId[] = ['classic', 'diner', 'premium', 'factory', 'future'];

// ---------------------------------------------------------------- ingredients

export type IngredientId =
  | 'bun' | 'patty' | 'cheese' | 'lettuce' | 'tomato' | 'pickle' | 'bacon' | 'ketchup' | 'onion'
  | 'chicken' | 'egg' | 'swiss' | 'jalapeno'
  | 'brioche' | 'wagyu' | 'mushroom'
  | 'bbq' | 'clubBun'
  | 'plant' | 'charcoalBun';

export type IngredientCategory = 'bun' | 'patty' | 'cheese' | 'veg' | 'protein' | 'sauce';

/**
 * pickup  = collected on the belt (one layer).
 * bunSkin = replaces the start bottom bun and the finish top bun in its kitchen (not a pickup).
 * coating = thin layer applied by a sauce-type station (like v0.1 sauce).
 */
export type IngredientForm = 'pickup' | 'bunSkin' | 'coating';

/** Tokens recipes count. Patty-family layers only count when cooked. */
export type RecipeToken =
  | 'cookedPatty' | 'cookedChicken' | 'cookedWagyu' | 'cookedPlant'
  | 'cheese' | 'swiss' | 'lettuce' | 'tomato' | 'pickle' | 'bacon' | 'onion'
  | 'egg' | 'jalapeno' | 'mushroom' | 'clubBun' | 'bbq';

export interface IngredientSpec {
  id: IngredientId;
  name: string;
  category: IngredientCategory;
  form: IngredientForm;
  kitchen: KitchenId;
  unlockLevel: number;
  /** Layer height in world units (pickup/coating). bunSkin: bottom bun height. */
  height: number;
  /** bunSkin only: top bun height. */
  topHeight?: number;
  /** Base value in $ before multipliers. Patty family: cooked value (see cookValues). bunSkin: bottom bun. */
  value: number;
  /** Patty family only: [raw, cooked, burnt]. */
  cookValues?: readonly [number, number, number];
  /** bunSkin only: top bun value. */
  topValue?: number;
  /** Grills cook it (raw/cooked/burnt like the v0.1 patty). */
  cookable: boolean;
  /** Recipe tokens this layer can satisfy (one token per layer per burger). */
  tokens: readonly RecipeToken[];
  /** Existing v0.1 Kind / decoration name, if this mirrors a v0.1 item. */
  v01Kind?: string;
  /** The only special rule, if any. Keep empty when the item is a plain pickup. */
  rule: string;
  /** Art hint: silhouette, colors, state reads. */
  visual: string;
}

export const INGREDIENTS_V2: readonly IngredientSpec[] = [
  // ---- Classic Burger Kitchen (v0.1 base + onion)
  { id: 'bun', name: 'Sesame Bun', category: 'bun', form: 'bunSkin', kitchen: 'classic', unlockLevel: 1, height: 0.34, topHeight: 0.62, value: 2, topValue: 4, cookable: false, tokens: [], v01Kind: 'bunBottom/bunTop', rule: 'Start/finish bun (v0.1). Default skin in Classic, Diner, Factory.', visual: 'v0.1 golden sesame bun.' },
  { id: 'patty', name: 'Beef Patty', category: 'patty', form: 'pickup', kitchen: 'classic', unlockLevel: 1, height: 0.25, value: 7, cookValues: [2, 7, 1], cookable: true, tokens: ['cookedPatty'], v01Kind: 'patty', rule: 'v0.1 raw/cooked/burnt.', visual: 'v0.1: pink raw, brown + grill marks, near-black burnt.' },
  { id: 'cheese', name: 'Cheddar', category: 'cheese', form: 'pickup', kitchen: 'classic', unlockLevel: 1, height: 0.06, value: 3, cookable: false, tokens: ['cheese'], v01Kind: 'cheese', rule: 'Cheese station melts it (v0.1).', visual: 'v0.1 orange slice, drapes when melted.' },
  { id: 'lettuce', name: 'Lettuce', category: 'veg', form: 'pickup', kitchen: 'classic', unlockLevel: 1, height: 0.1, value: 2, cookable: false, tokens: ['lettuce'], v01Kind: 'lettuce', rule: '', visual: 'v0.1.' },
  { id: 'tomato', name: 'Tomato', category: 'veg', form: 'pickup', kitchen: 'classic', unlockLevel: 1, height: 0.11, value: 2, cookable: false, tokens: ['tomato'], v01Kind: 'tomato', rule: '', visual: 'v0.1.' },
  { id: 'pickle', name: 'Pickles', category: 'veg', form: 'pickup', kitchen: 'classic', unlockLevel: 1, height: 0.07, value: 2, cookable: false, tokens: ['pickle'], v01Kind: 'pickle', rule: '', visual: 'v0.1.' },
  { id: 'ketchup', name: 'Ketchup', category: 'sauce', form: 'coating', kitchen: 'classic', unlockLevel: 3, height: 0.025, value: 2, cookable: false, tokens: [], v01Kind: 'sauce', rule: 'Applied by the Sauce station (v0.1).', visual: 'v0.1 glossy red layer.' },
  { id: 'bacon', name: 'Bacon', category: 'protein', form: 'pickup', kitchen: 'classic', unlockLevel: 4, height: 0.1, value: 5, cookable: false, tokens: ['bacon'], v01Kind: 'bacon', rule: '', visual: 'v0.1.' },
  { id: 'onion', name: 'Onion Rings', category: 'veg', form: 'pickup', kitchen: 'classic', unlockLevel: 7, height: 0.09, value: 3, cookable: false, tokens: ['onion'], rule: '', visual: 'Two stacked golden battered rings, crumb texture; reads as a ring from above.' },
  // ---- American Diner
  { id: 'chicken', name: 'Crispy Chicken', category: 'patty', form: 'pickup', kitchen: 'diner', unlockLevel: 21, height: 0.24, value: 8, cookValues: [2, 8, 1], cookable: true, tokens: ['cookedPatty', 'cookedChicken'], rule: 'Patty family: grills, Quality and x2 patties treat it like a patty.', visual: 'Wavy breaded fillet, wider than a patty. Raw pale beige, cooked golden crumb, burnt dark brown.' },
  { id: 'egg', name: 'Fried Egg', category: 'protein', form: 'pickup', kitchen: 'diner', unlockLevel: 25, height: 0.08, value: 4, cookable: false, tokens: ['egg'], rule: '', visual: 'Irregular white disc with a glossy yellow yolk dome.' },
  { id: 'swiss', name: 'Swiss Cheese', category: 'cheese', form: 'pickup', kitchen: 'diner', unlockLevel: 29, height: 0.06, value: 4, cookable: false, tokens: ['cheese', 'swiss'], rule: 'Counts as cheese; the cheese station melts it.', visual: 'Pale yellow square with holes; distinct from orange cheddar.' },
  { id: 'jalapeno', name: 'Jalapenos', category: 'veg', form: 'pickup', kitchen: 'diner', unlockLevel: 33, height: 0.06, value: 3, cookable: false, tokens: ['jalapeno'], rule: '', visual: 'Scatter of bright green rings with pale seeds.' },
  // ---- Premium Restaurant
  { id: 'brioche', name: 'Brioche Bun', category: 'bun', form: 'bunSkin', kitchen: 'premium', unlockLevel: 41, height: 0.36, topHeight: 0.66, value: 3, topValue: 6, cookable: false, tokens: [], rule: 'Start/finish bun in Premium.', visual: 'Glossy deep-amber dome, no seeds, egg-wash shine.' },
  { id: 'wagyu', name: 'Wagyu Patty', category: 'patty', form: 'pickup', kitchen: 'premium', unlockLevel: 45, height: 0.27, value: 14, cookValues: [4, 14, 1], cookable: true, tokens: ['cookedPatty', 'cookedWagyu'], rule: 'Patty family. High value, so burning it hurts more.', visual: 'Thicker patty with white marbling; cooked deep brown with gloss; gold flecks optional.' },
  { id: 'mushroom', name: 'Mushrooms', category: 'veg', form: 'pickup', kitchen: 'premium', unlockLevel: 48, height: 0.09, value: 4, cookable: false, tokens: ['mushroom'], rule: '', visual: 'Sauteed brown slices with a light sheen.' },
  // ---- Burger Factory
  { id: 'bbq', name: 'BBQ Sauce', category: 'sauce', form: 'coating', kitchen: 'factory', unlockLevel: 61, height: 0.03, value: 3, cookable: false, tokens: ['bbq'], rule: 'Applied by the BBQ Smoker; shares the 3-pass sauce cap.', visual: 'Dark glossy brown-red drizzle, thicker than ketchup.' },
  { id: 'clubBun', name: 'Club Bun', category: 'bun', form: 'pickup', kitchen: 'factory', unlockLevel: 66, height: 0.22, value: 3, cookable: false, tokens: ['clubBun'], rule: 'Middle bun layer. The toaster toasts it.', visual: 'Flat bun slice, toasted faces on both sides.' },
  // ---- Future Kitchen
  { id: 'plant', name: 'Plant Patty', category: 'patty', form: 'pickup', kitchen: 'future', unlockLevel: 81, height: 0.25, value: 11, cookValues: [3, 11, 1], cookable: true, tokens: ['cookedPatty', 'cookedPlant'], rule: 'Patty family.', visual: 'Raw green-tinted, cooked brown with lime-neon grill marks, burnt black.' },
  { id: 'charcoalBun', name: 'Charcoal Bun', category: 'bun', form: 'bunSkin', kitchen: 'future', unlockLevel: 81, height: 0.34, topHeight: 0.62, value: 4, topValue: 8, cookable: false, tokens: [], rule: 'Start/finish bun in Future.', visual: 'Matte black bun with white sesame; must stay readable on the dark floor (rim light).' },
];

// ---------------------------------------------------------------- recipes

export interface RecipeSpec {
  id: string;
  name: string;
  /** $ bonus before multipliers (same scale as v0.1). */
  bonus: number;
  needs: Readonly<Partial<Record<RecipeToken, number>>>;
  unlockLevel: number;
  kitchen: KitchenId;
  color: string;
  v01: boolean;
}

export const RECIPES_V2: readonly RecipeSpec[] = [
  { id: 'double', name: 'Double Cheeseburger', bonus: 18, needs: { cookedPatty: 2, cheese: 2 }, unlockLevel: 1, kitchen: 'classic', color: '#ffb300', v01: true },
  { id: 'bacon', name: 'Bacon Burger', bonus: 16, needs: { cookedPatty: 1, cheese: 1, bacon: 1 }, unlockLevel: 1, kitchen: 'classic', color: '#e0533a', v01: true },
  { id: 'classic', name: 'Classic Burger', bonus: 12, needs: { cookedPatty: 1, cheese: 1, lettuce: 1, tomato: 1 }, unlockLevel: 1, kitchen: 'classic', color: '#4caf50', v01: true },
  { id: 'onionCrunch', name: 'Onion Crunch', bonus: 15, needs: { cookedPatty: 1, onion: 2, pickle: 1 }, unlockLevel: 9, kitchen: 'classic', color: '#e8a33d', v01: false },
  { id: 'crispyChicken', name: 'Crispy Chicken', bonus: 18, needs: { cookedChicken: 1, lettuce: 1, pickle: 1 }, unlockLevel: 22, kitchen: 'diner', color: '#f2c14e', v01: false },
  { id: 'breakfast', name: 'Diner Breakfast', bonus: 22, needs: { cookedPatty: 1, egg: 1, bacon: 1 }, unlockLevel: 26, kitchen: 'diner', color: '#ffd54f', v01: false },
  { id: 'spicyChicken', name: 'Spicy Chicken', bonus: 22, needs: { cookedChicken: 1, jalapeno: 2, cheese: 1 }, unlockLevel: 35, kitchen: 'diner', color: '#43a047', v01: false },
  { id: 'wagyuDeluxe', name: 'Wagyu Deluxe', bonus: 30, needs: { cookedWagyu: 1, cheese: 2, lettuce: 1 }, unlockLevel: 46, kitchen: 'premium', color: '#c9a227', v01: false },
  { id: 'mushroomSwiss', name: 'Mushroom Swiss', bonus: 26, needs: { cookedPatty: 1, swiss: 1, mushroom: 2 }, unlockLevel: 49, kitchen: 'premium', color: '#8d6e63', v01: false },
  { id: 'bbqSmokehouse', name: 'BBQ Smokehouse', bonus: 30, needs: { cookedPatty: 1, bacon: 1, onion: 1, bbq: 1 }, unlockLevel: 62, kitchen: 'factory', color: '#6d2f1e', v01: false },
  { id: 'bigStack', name: 'Big Stack', bonus: 34, needs: { cookedPatty: 2, clubBun: 1, cheese: 1, lettuce: 1 }, unlockLevel: 67, kitchen: 'factory', color: '#ff7043', v01: false },
  { id: 'greenFuture', name: 'Green Future', bonus: 32, needs: { cookedPlant: 1, lettuce: 1, tomato: 1, onion: 1 }, unlockLevel: 82, kitchen: 'future', color: '#76ff03', v01: false },
];

// ---------------------------------------------------------------- gates (v0.1, unchanged)

export type GateId = 'add5' | 'x2patty' | 'x2cheese' | 'quality' | 'valueUp' | 'lose' | 'valueDown' | 'burn';

// ---------------------------------------------------------------- stations

export type StationId =
  | 'grill' | 'hotgrill' | 'cheese' | 'sauce'
  | 'dispenser' | 'doubleGrill' | 'toaster' | 'slicer' | 'bbq' | 'megaDispenser' | 'recipeDispenser';

export interface StationSpec {
  id: StationId;
  name: string;
  kitchen: KitchenId;
  unlockLevel: number;
  v01: boolean;
  /** One-line rule shown in the tutorial tip. */
  behavior: string;
  params: Readonly<Record<string, number | boolean | string>>;
  sign: { icon: string; word: string; color: string };
  visual: string;
}

export const STATIONS_V2: readonly StationSpec[] = [
  { id: 'grill', name: 'Grill', kitchen: 'classic', unlockLevel: 1, v01: true, behavior: 'Cooks raw patties.', params: { cookRaw: true }, sign: { icon: '🔥', word: 'GRILL', color: '#ff7a1a' }, visual: 'v0.1.' },
  { id: 'hotgrill', name: 'Hot Grill', kitchen: 'classic', unlockLevel: 3, v01: true, behavior: 'Cooks raw patties, but burns cooked ones.', params: { cookRaw: true, burnCooked: true }, sign: { icon: '🔥', word: 'HOT!', color: '#e53935' }, visual: 'v0.1.' },
  { id: 'sauce', name: 'Ketchup Station', kitchen: 'classic', unlockLevel: 3, v01: true, behavior: '+12% burger value per pass, max 3 passes.', params: { multPerPass: 0.12, maxPasses: 3, coating: 'ketchup' }, sign: { icon: '🍅', word: 'SAUCE', color: '#d32f2f' }, visual: 'v0.1.' },
  { id: 'cheese', name: 'Cheese Melter', kitchen: 'classic', unlockLevel: 4, v01: true, behavior: 'Melts all cheese; with no cheese it drops 2 slices.', params: { fallbackSlices: 2 }, sign: { icon: '🧀', word: 'MELT', color: '#ffb300' }, visual: 'v0.1.' },
  { id: 'dispenser', name: 'Dispenser', kitchen: 'classic', unlockLevel: 6, v01: false, behavior: 'Drops 4 of the shown food onto your burger as you pass under it.', params: { count: 4, maxCount: 6, staggerSec: 0.06, defaultWidth: 3.4 }, sign: { icon: '(kind icon)', word: 'x4', color: '#2e7d32' }, visual: 'Overhead hopper with a big ingredient icon and a clear chute; green trim (always positive). Lifts for tall towers like gates.' },
  { id: 'doubleGrill', name: 'Double Grill', kitchen: 'classic', unlockLevel: 11, v01: false, behavior: 'Cooks raw patties and adds 1 extra cooked patty per patty it cooked (max +4).', params: { cookRaw: true, bonusPerCooked: 1, maxBonus: 4 }, sign: { icon: '🔥', word: 'x2 GRILL', color: '#ff9800' }, visual: 'Clamshell grill: lower plate + hinged upper plate that closes as you pass; two-tone orange sign.' },
  { id: 'toaster', name: 'Toaster', kitchen: 'diner', unlockLevel: 23, v01: false, behavior: 'Toasts all buns (bottom, club, finish top): +15% value, once per run.', params: { valueMult: 0.15, oncePerRun: true }, sign: { icon: '🍞', word: 'TOAST', color: '#f9a825' }, visual: 'Chrome diner conveyor toaster with glowing red coils; buns turn golden-brown.' },
  { id: 'slicer', name: 'Auto Slicer', kitchen: 'premium', unlockLevel: 42, v01: false, behavior: 'Slices every vegetable layer in two (max +6 layers).', params: { extraPerVeg: 1, maxExtra: 6, vegCategory: 'veg' }, sign: { icon: '🥬', word: 'SLICE x2', color: '#2e7d32' }, visual: 'Enclosed steel machine with a glass window showing a spinning disc; GREEN sign and no exposed blade, so it never reads as the red knife hazard.' },
  { id: 'bbq', name: 'BBQ Smoker', kitchen: 'factory', unlockLevel: 61, v01: false, behavior: 'Like the sauce station, but BBQ: +12% per pass, shares the 3-pass cap.', params: { multPerPass: 0.12, sharesSauceCap: true, coating: 'bbq' }, sign: { icon: '🍖', word: 'BBQ', color: '#6d2f1e' }, visual: 'Black smoker drum with chimney smoke puffs and a brown nozzle.' },
  { id: 'megaDispenser', name: 'Mega Dispenser', kitchen: 'factory', unlockLevel: 69, v01: false, behavior: 'Full-width: drops 8 of the shown food onto your burger.', params: { count: 8, staggerSec: 0.05, defaultWidth: 7.2 }, sign: { icon: '(kind icon)', word: 'x8', color: '#1e88e5' }, visual: 'Full-width industrial hopper on rails, blue with yellow stripes.' },
  { id: 'recipeDispenser', name: 'Recipe Printer', kitchen: 'future', unlockLevel: 85, v01: false, behavior: 'Drops a ready kit of one featured recipe (cooked, max 5 items).', params: { maxItems: 5, cooked: true }, sign: { icon: '(recipe chip)', word: 'KIT', color: '#00e5ff' }, visual: 'Holographic arch that "prints" the kit with a cyan scan line.' },
];

// ---------------------------------------------------------------- obstacles

export type HazardId = 'knife' | 'spoiled' | 'hotplate' | 'press' | 'spatula' | 'hands' | 'flambe' | 'claw' | 'laser';

/**
 * removeTop  = top N layers fall off.
 * cutAbove   = every layer above `height` (from the plate) is cut, at least `minLayers`.
 * charBottom = N layers become charred from the bottom up (v0.1 hot plate).
 * charTop    = N top layers become charred.
 * spoilTop   = N top layers become spoiled.
 */
export type DamageType = 'removeTop' | 'cutAbove' | 'charBottom' | 'charTop' | 'spoilTop';

export interface HazardSpec {
  id: HazardId;
  name: string;
  kitchen: KitchenId;
  unlockLevel: number;
  v01: boolean;
  damage: { type: DamageType; layers: number; height?: number; minLayers?: number };
  /** Periodic hazards. activeSec = dangerous part of the cycle; telegraphSec = warning before it. */
  timing?: { periodSec: number; activeSec?: number; telegraphSec?: number };
  /** Moving hazards: lateral motion description + numbers. rail: halfWidth = lateral half range;
   *  barrier: a side arm, halfWidth = how far its tip reaches past the belt centre line. */
  motion?: { kind: 'rail' | 'barrier'; halfWidth: number; speed?: number };
  /** Obstacle Protection reduces the layer count (never below 1). */
  protectable: boolean;
  behavior: string;
  counterplay: string;
  visual: string;
}

export const HAZARDS_V2: readonly HazardSpec[] = [
  { id: 'knife', name: 'Knife', kitchen: 'classic', unlockLevel: 2, v01: true, damage: { type: 'cutAbove', layers: 0, height: 2.6, minLayers: 2 }, protectable: true, behavior: 'Cuts every layer above its blade height (at least 2).', counterplay: 'Steer around it; a short tower loses little.', visual: 'v0.1: big steel blade, hazard stripes.' },
  { id: 'spoiled', name: 'Spoiled Food', kitchen: 'classic', unlockLevel: 2, v01: true, damage: { type: 'spoilTop', layers: 3 }, protectable: true, behavior: 'Spoils the top 3 layers.', counterplay: 'Recognise the green stink and avoid it; Quality gate repairs.', visual: 'v0.1: green-grey food with stink cloud.' },
  { id: 'hotplate', name: 'Hot Plate', kitchen: 'classic', unlockLevel: 3, v01: true, damage: { type: 'charBottom', layers: 4 }, protectable: true, behavior: 'Chars 4 layers.', counterplay: 'Take the other lane.', visual: 'v0.1: glowing red plate, heat shimmer.' },
  { id: 'press', name: 'Press', kitchen: 'classic', unlockLevel: 4, v01: true, damage: { type: 'removeTop', layers: 5 }, timing: { periodSec: 2.4 }, protectable: true, behavior: 'Slams down periodically, crushes 5 top layers.', counterplay: 'Time the pass or take the free lane.', visual: 'v0.1: heavy ram with stripes.' },
  { id: 'spatula', name: 'Swinging Spatula', kitchen: 'classic', unlockLevel: 13, v01: false, damage: { type: 'removeTop', layers: 3 }, timing: { periodSec: 2.4, activeSec: 0.62, telegraphSec: 0.45 }, motion: { kind: 'barrier', halfWidth: 0.2 }, protectable: true, behavior: 'A long spatula on a post beside the belt slams down like a barrier on its side and flips off the top 3 layers.', counterplay: 'Take the other side, or pass while it is up.', visual: 'Long red-handled kitchen spatula hinged on a hazard-striped post outside one belt edge (counterweight behind the hinge); it winds up and shivers, slams flat over its half of the belt with a bounce, then rises. Never covers the full width.' },
  { id: 'hands', name: 'Hungry Hands', kitchen: 'diner', unlockLevel: 27, v01: false, damage: { type: 'removeTop', layers: 3 }, timing: { periodSec: 2.4, activeSec: 1.0, telegraphSec: 0.4 }, protectable: true, behavior: 'Customers reach in from the counter at the belt edges and grab the top 3 layers.', counterplay: 'Stay in the centre while hands are out; edges are safe when they pull back.', visual: 'Cartoon gloved hands on stretchy sleeves from the diner counter; they wiggle (telegraph) before reaching. Covers |x| >= 1.0 on its side.' },
  { id: 'flambe', name: 'Flambe Burner', kitchen: 'premium', unlockLevel: 43, v01: false, damage: { type: 'charTop', layers: 3 }, timing: { periodSec: 2.2, activeSec: 0.8, telegraphSec: 0.5 }, protectable: true, behavior: 'A lane burner bursts into a tall flame on a rhythm and chars the top 3 layers.', counterplay: 'Pass between bursts or take the other lane.', visual: 'Copper ring burner with a small blue pilot flame (telegraph flicker), then a tall orange-blue column.' },
  { id: 'claw', name: 'Robot Claw', kitchen: 'factory', unlockLevel: 63, v01: false, damage: { type: 'removeTop', layers: 4 }, motion: { kind: 'rail', halfWidth: 2.4, speed: 3.0 }, protectable: true, behavior: 'An overhead claw slides along a rail and snatches the top 4 layers.', counterplay: 'Watch the claw head on its rail; be where it is not.', visual: 'Orange industrial arm with a 3-finger claw on a yellow/black rail; its real shadow on the belt.' },
  { id: 'laser', name: 'Laser Gate', kitchen: 'future', unlockLevel: 83, v01: false, damage: { type: 'cutAbove', layers: 0, height: 2.0, minLayers: 2 }, timing: { periodSec: 2.0, activeSec: 1.0, telegraphSec: 0.4 }, protectable: true, behavior: 'A horizontal beam blinks on and off; while on it cuts everything above the beam.', counterplay: 'Cross while it is off (dotted preview beam = about to fire).', visual: 'Two chrome posts with a magenta beam; dotted beam as telegraph; never red/green to avoid gate confusion.' },
];

// ---------------------------------------------------------------- kitchens

export type PoolEntry = readonly [IngredientId, number];

export interface KitchenSpec {
  id: KitchenId;
  name: string;
  /** Inclusive level range (1-based). */
  levels: readonly [number, number];
  /** bunSkin ingredient used for start/finish buns. */
  bun: IngredientId;
  /** First-appearance list (must match unlockLevel fields above). */
  unlocks: {
    ingredients: readonly IngredientId[];
    stations: readonly StationId[];
    hazards: readonly HazardId[];
    recipes: readonly string[];
    business: string;
  };
  /** HUD shows at most 4 recipe chips: these, filtered to unlocked. */
  featuredRecipes: readonly string[];
  /** Weighted pools that resolve chunk slots (@patty/@cheese/@veg/@extra). Locked items are skipped. */
  pools: { patty: readonly PoolEntry[]; cheese: readonly PoolEntry[]; veg: readonly PoolEntry[]; extra: readonly PoolEntry[] };
  /** Art direction hints. Hazards stay red/striped and good gates green in every kitchen. */
  palette: { floor: string; walls: string; accents: string; light: string; props: string; mood: string };
}

export const KITCHENS: readonly KitchenSpec[] = [
  {
    id: 'classic', name: 'Classic Burger Kitchen', levels: [1, 20], bun: 'bun',
    unlocks: { ingredients: ['bun', 'patty', 'cheese', 'lettuce', 'tomato', 'pickle', 'ketchup', 'bacon', 'onion'], stations: ['grill', 'hotgrill', 'sauce', 'cheese', 'dispenser', 'doubleGrill'], hazards: ['knife', 'spoiled', 'hotplate', 'press', 'spatula'], recipes: ['double', 'bacon', 'classic', 'onionCrunch'], business: 'stand, truck' },
    featuredRecipes: ['double', 'bacon', 'classic', 'onionCrunch'],
    pools: { patty: [['patty', 1]], cheese: [['cheese', 1]], veg: [['lettuce', 3], ['tomato', 3], ['pickle', 2], ['onion', 2]], extra: [['bacon', 2], ['onion', 1]] },
    palette: { floor: 'cream/terracotta tiles (v0.1)', walls: 'white subway tiles, red trim', accents: '#e53935 ketchup red, #ffb300 mustard yellow', light: 'warm daylight', props: 'v0.1 kitchen: counters, shelves, lamps, pipes', mood: 'friendly home-style burger joint (the approved v0.1 look)' },
  },
  {
    id: 'diner', name: 'American Diner', levels: [21, 40], bun: 'bun',
    unlocks: { ingredients: ['chicken', 'egg', 'swiss', 'jalapeno'], stations: ['toaster'], hazards: ['hands'], recipes: ['crispyChicken', 'breakfast', 'spicyChicken'], business: 'fastFood, driveThru' },
    featuredRecipes: ['crispyChicken', 'breakfast', 'spicyChicken', 'double'],
    pools: { patty: [['patty', 3], ['chicken', 2]], cheese: [['cheese', 2], ['swiss', 1]], veg: [['lettuce', 2], ['tomato', 2], ['pickle', 2], ['onion', 1], ['jalapeno', 2]], extra: [['bacon', 2], ['egg', 2]] },
    palette: { floor: 'black/white checkerboard', walls: 'mint/teal panels with chrome strips', accents: '#00bfa5 teal, #ff1744 cherry red, chrome', light: 'warm pendants + pink/teal neon', props: 'jukebox, milkshake mixers, red vinyl stools, neon OPEN sign, coffee pots, order-ticket rail, counter (Hungry Hands come from it)', mood: '1950s roadside diner' },
  },
  {
    id: 'premium', name: 'Premium Restaurant', levels: [41, 60], bun: 'brioche',
    unlocks: { ingredients: ['brioche', 'wagyu', 'mushroom'], stations: ['slicer'], hazards: ['flambe'], recipes: ['wagyuDeluxe', 'mushroomSwiss'], business: 'premiumHouse' },
    featuredRecipes: ['wagyuDeluxe', 'mushroomSwiss', 'bacon', 'classic'],
    pools: { patty: [['patty', 2], ['wagyu', 2], ['chicken', 1]], cheese: [['cheese', 1], ['swiss', 2]], veg: [['lettuce', 2], ['tomato', 2], ['mushroom', 3], ['onion', 1]], extra: [['bacon', 2], ['egg', 1], ['mushroom', 1]] },
    palette: { floor: 'dark walnut herringbone', walls: 'black marble with gold veins, exposed brick', accents: '#c9a227 brass/gold, #5d4037 walnut, #1b1b1b charcoal', light: 'dim warm spotlights; keep the belt brightly lit for readability', props: 'copper pans, wine racks, chef pass with heat lamps, herb pots', mood: 'upscale open kitchen' },
  },
  {
    id: 'factory', name: 'Burger Factory', levels: [61, 80], bun: 'bun',
    unlocks: { ingredients: ['bbq', 'clubBun'], stations: ['bbq', 'megaDispenser'], hazards: ['claw'], recipes: ['bbqSmokehouse', 'bigStack'], business: 'factory' },
    featuredRecipes: ['bbqSmokehouse', 'bigStack', 'double', 'breakfast'],
    pools: { patty: [['patty', 3], ['chicken', 1], ['wagyu', 1]], cheese: [['cheese', 2], ['swiss', 1]], veg: [['lettuce', 2], ['tomato', 2], ['onion', 2], ['pickle', 1], ['jalapeno', 1]], extra: [['bacon', 3], ['clubBun', 2], ['egg', 1]] },
    palette: { floor: 'grey steel plates, yellow/black safety stripes at belt edges', walls: 'blue-grey corrugated metal', accents: '#ffc400 safety yellow, #1e88e5 machine blue, #ff6d00 robot orange', light: 'cool white industrial + orange warning beacons', props: 'overhead rails, pipes, hoppers, gauges, crates, idle robot arms (decor stays outside the track)', mood: 'mass-production line' },
  },
  {
    id: 'future', name: 'Future Kitchen', levels: [81, 100], bun: 'charcoalBun',
    unlocks: { ingredients: ['plant', 'charcoalBun'], stations: ['recipeDispenser'], hazards: ['laser'], recipes: ['greenFuture'], business: 'franchise' },
    featuredRecipes: ['greenFuture', 'bigStack', 'wagyuDeluxe', 'bbqSmokehouse'],
    pools: { patty: [['plant', 3], ['patty', 2], ['wagyu', 1], ['chicken', 1]], cheese: [['cheese', 1], ['swiss', 1]], veg: [['lettuce', 2], ['tomato', 2], ['onion', 1], ['mushroom', 1], ['jalapeno', 1]], extra: [['bacon', 1], ['clubBun', 2], ['egg', 1]] },
    palette: { floor: 'dark navy gloss with cyan light strips', walls: 'white glossy panels, holo screens', accents: '#00e5ff cyan, #d500f9 magenta, #76ff03 lime', light: 'cool white + coloured neon rims', props: 'hologram menus, parked drones, floating shelves, chrome capsules', mood: 'clean sci-fi kitchen' },
  },
];

// ---------------------------------------------------------------- helpers (pure)

export function kitchenForLevel(level: number): KitchenSpec {
  for (const k of KITCHENS) if (level >= k.levels[0] && level <= k.levels[1]) return k;
  return KITCHENS[KITCHENS.length - 1];
}

/** Content first available at exactly this level (for tips / "NEW!" banners / next-goal UI). */
export function unlocksAtLevel(level: number): { ingredients: IngredientId[]; stations: StationId[]; hazards: HazardId[]; recipes: string[] } {
  return {
    ingredients: INGREDIENTS_V2.filter((i) => i.unlockLevel === level).map((i) => i.id),
    stations: STATIONS_V2.filter((s) => s.unlockLevel === level).map((s) => s.id),
    hazards: HAZARDS_V2.filter((h) => h.unlockLevel === level).map((h) => h.id),
    recipes: RECIPES_V2.filter((r) => r.unlockLevel === level).map((r) => r.id),
  };
}
