// Ingredient definitions. All numbers here are gameplay/visual data, not logic.
// v0.1 kinds are literal (approved values). v0.2 kinds are derived from content.ts
// (INGREDIENTS_V2) so there is a single source of truth for their numbers.

import { INGREDIENTS_V2, type IngredientCategory, type IngredientId } from './content';

export type Kind =
  | 'bunBottom'
  | 'bunTop'
  | 'patty'
  | 'cheese'
  | 'lettuce'
  | 'tomato'
  | 'bacon'
  | 'pickle'
  // ---- v0.2 pickups
  | 'onion'
  | 'chicken'
  | 'egg'
  | 'swiss'
  | 'jalapeno'
  | 'wagyu'
  | 'mushroom'
  | 'clubBun'
  | 'plant'
  // ---- v0.2 kitchen bun skins (start / finish buns)
  | 'briocheBottom'
  | 'briocheTop'
  | 'charcoalBottom'
  | 'charcoalTop';

/** Visual variants the IngredientRenderer builds (one InstancedMesh each). */
export type Variant =
  | 'bunBottom'
  | 'bunTop'
  | 'pattyRaw'
  | 'pattyCooked'
  | 'pattyBurnt'
  | 'cheese'
  | 'melt'
  | 'lettuce'
  | 'tomato'
  | 'bacon'
  | 'pickle'
  | 'sauce'
  | 'spoiled';

export const VARIANTS: Variant[] = [
  'bunBottom', 'bunTop', 'pattyRaw', 'pattyCooked', 'pattyBurnt', 'cheese', 'melt',
  'lettuce', 'tomato', 'bacon', 'pickle', 'sauce', 'spoiled',
];

/**
 * v0.2 variants that may not have a model yet. Until the renderer has a mesh with this name
 * (r.meshes[name]), `drawVariant` draws FALLBACK_VARIANT[name] (existing model + tint + height scale).
 */
export type ExtVariant =
  | 'onion'
  | 'chickenRaw' | 'chickenCooked' | 'chickenBurnt'
  | 'egg'
  | 'swiss'
  | 'jalapeno'
  | 'briocheBottom' | 'briocheTop'
  | 'wagyuRaw' | 'wagyuCooked' | 'wagyuBurnt'
  | 'mushroom'
  | 'bbq'
  | 'clubBun'
  | 'plantRaw' | 'plantCooked' | 'plantBurnt'
  | 'charcoalBottom' | 'charcoalTop';

export type AnyVariant = Variant | ExtVariant;

export const EXT_VARIANTS: ExtVariant[] = [
  'onion', 'chickenRaw', 'chickenCooked', 'chickenBurnt', 'egg', 'swiss', 'jalapeno',
  'briocheBottom', 'briocheTop', 'wagyuRaw', 'wagyuCooked', 'wagyuBurnt', 'mushroom', 'bbq', 'clubBun',
  'plantRaw', 'plantCooked', 'plantBurnt', 'charcoalBottom', 'charcoalTop',
];

export type CookState = 0 | 1 | 2; // raw, cooked, burnt

export type IngredientFamily = IngredientCategory;

export interface IngredientDef {
  kind: Kind;
  label: string;
  /** Layer thickness in world units (measured from the procedural model). */
  height: number;
  /** Base sale value in $. For patties this is per cook state. */
  value: number | [number, number, number];
  /** Can be cooked by grills (patty family). */
  cookable: boolean;
  /** Can receive melted cheese from the cheese station (patty family). */
  meltable: boolean;
  family: IngredientFamily;
}

const V01: Record<'bunBottom' | 'bunTop' | 'patty' | 'cheese' | 'lettuce' | 'tomato' | 'bacon' | 'pickle', IngredientDef> = {
  bunBottom: { kind: 'bunBottom', label: 'Bun', height: 0.34, value: 2, cookable: false, meltable: false, family: 'bun' },
  bunTop: { kind: 'bunTop', label: 'Top Bun', height: 0.62, value: 4, cookable: false, meltable: false, family: 'bun' },
  patty: { kind: 'patty', label: 'Patty', height: 0.25, value: [2, 7, 1], cookable: true, meltable: true, family: 'patty' },
  cheese: { kind: 'cheese', label: 'Cheese', height: 0.06, value: 3, cookable: false, meltable: false, family: 'cheese' },
  lettuce: { kind: 'lettuce', label: 'Lettuce', height: 0.1, value: 2, cookable: false, meltable: false, family: 'veg' },
  tomato: { kind: 'tomato', label: 'Tomato', height: 0.11, value: 2, cookable: false, meltable: false, family: 'veg' },
  bacon: { kind: 'bacon', label: 'Bacon', height: 0.1, value: 5, cookable: false, meltable: false, family: 'protein' },
  pickle: { kind: 'pickle', label: 'Pickles', height: 0.07, value: 2, cookable: false, meltable: false, family: 'veg' },
};

const spec = (id: IngredientId) => {
  const s = INGREDIENTS_V2.find((i) => i.id === id);
  if (!s) throw new Error(`content.ts: missing ingredient ${id}`);
  return s;
};

function pickupDef(kind: Kind, id: IngredientId): IngredientDef {
  const s = spec(id);
  return {
    kind, label: s.name, height: s.height,
    value: s.cookValues ? [s.cookValues[0], s.cookValues[1], s.cookValues[2]] : s.value,
    cookable: s.cookable, meltable: s.cookable, family: s.category,
  };
}

function bunDefs(bottom: Kind, top: Kind, id: IngredientId): [IngredientDef, IngredientDef] {
  const s = spec(id);
  return [
    { kind: bottom, label: s.name, height: s.height, value: s.value, cookable: false, meltable: false, family: 'bun' },
    { kind: top, label: s.name, height: s.topHeight ?? s.height, value: s.topValue ?? s.value, cookable: false, meltable: false, family: 'bun' },
  ];
}

const [briocheBottom, briocheTop] = bunDefs('briocheBottom', 'briocheTop', 'brioche');
const [charcoalBottom, charcoalTop] = bunDefs('charcoalBottom', 'charcoalTop', 'charcoalBun');

export const INGREDIENTS: Record<Kind, IngredientDef> = {
  ...V01,
  onion: pickupDef('onion', 'onion'),
  chicken: pickupDef('chicken', 'chicken'),
  egg: pickupDef('egg', 'egg'),
  swiss: pickupDef('swiss', 'swiss'),
  jalapeno: pickupDef('jalapeno', 'jalapeno'),
  wagyu: pickupDef('wagyu', 'wagyu'),
  mushroom: pickupDef('mushroom', 'mushroom'),
  clubBun: pickupDef('clubBun', 'clubBun'),
  plant: pickupDef('plant', 'plant'),
  briocheBottom, briocheTop, charcoalBottom, charcoalTop,
};

/** Kinds by the content.ts id used in chunk slots / kitchen pools (pickups only). */
export const KIND_BY_ID: Readonly<Partial<Record<IngredientId, Kind>>> = {
  patty: 'patty', cheese: 'cheese', lettuce: 'lettuce', tomato: 'tomato', pickle: 'pickle', bacon: 'bacon',
  onion: 'onion', chicken: 'chicken', egg: 'egg', swiss: 'swiss', jalapeno: 'jalapeno', wagyu: 'wagyu',
  mushroom: 'mushroom', clubBun: 'clubBun', plant: 'plant',
};

/** Start/finish bun kinds per bun skin id (content.ts KitchenSpec.bun). */
export const BUN_SKINS: Readonly<Partial<Record<IngredientId, { bottom: Kind; top: Kind }>>> = {
  bun: { bottom: 'bunBottom', top: 'bunTop' },
  brioche: { bottom: 'briocheBottom', top: 'briocheTop' },
  charcoalBun: { bottom: 'charcoalBottom', top: 'charcoalTop' },
};

export function isEndBun(kind: Kind): boolean {
  return kind === 'bunBottom' || kind === 'bunTop' || kind === 'briocheBottom' || kind === 'briocheTop'
    || kind === 'charcoalBottom' || kind === 'charcoalTop';
}
export function isTopBun(kind: Kind): boolean {
  return kind === 'bunTop' || kind === 'briocheTop' || kind === 'charcoalTop';
}

/** Extra layer thickness added by decorations. */
export const MELT_HEIGHT = 0.035;
export const SAUCE_HEIGHT = 0.025;
export const BBQ_HEIGHT = spec('bbq').height;
/** Value added by decorations, per layer. */
export const MELT_VALUE = 4;
export const SAUCE_VALUE = 2;
export const BBQ_VALUE = spec('bbq').value;

/** Shared radius of the burger (bun). Patties overhang slightly. */
export const BURGER_RADIUS = 0.78;

const COOK3: Record<'chicken' | 'wagyu' | 'plant', [ExtVariant, ExtVariant, ExtVariant]> = {
  chicken: ['chickenRaw', 'chickenCooked', 'chickenBurnt'],
  wagyu: ['wagyuRaw', 'wagyuCooked', 'wagyuBurnt'],
  plant: ['plantRaw', 'plantCooked', 'plantBurnt'],
};

export function variantFor(kind: Kind, cook: CookState): AnyVariant {
  if (kind === 'patty') return cook === 0 ? 'pattyRaw' : cook === 1 ? 'pattyCooked' : 'pattyBurnt';
  if (kind === 'chicken' || kind === 'wagyu' || kind === 'plant') return COOK3[kind][cook];
  return kind as AnyVariant;
}

/**
 * Placeholder look for v0.2 variants without a model: an existing model, tinted (multiplied)
 * and scaled in Y so its top still equals the configured layer height (model contract).
 */
export interface FallbackLook { base: Variant; tint: string; scaleY: number; scaleXZ?: number }

const fb = (base: Variant, tint: string, height: number, baseHeight: number, scaleXZ = 1): FallbackLook =>
  ({ base, tint, scaleY: height / baseHeight, scaleXZ });
const H = (k: Kind) => INGREDIENTS[k].height;

export const FALLBACK_VARIANT: Readonly<Record<ExtVariant, FallbackLook>> = {
  onion: fb('pickle', '#ffd27a', H('onion'), H('pickle'), 1.02),
  chickenRaw: fb('pattyRaw', '#fff0c8', H('chicken'), H('patty'), 1.08),
  chickenCooked: fb('pattyCooked', '#ffd27a', H('chicken'), H('patty'), 1.08),
  chickenBurnt: fb('pattyBurnt', '#c8a070', H('chicken'), H('patty'), 1.08),
  egg: fb('cheese', '#fff8e0', H('egg'), H('cheese'), 0.95),
  swiss: fb('cheese', '#fff1a0', H('swiss'), H('cheese')),
  jalapeno: fb('pickle', '#7dff5a', H('jalapeno'), H('pickle'), 0.92),
  briocheBottom: fb('bunBottom', '#ffb070', H('briocheBottom'), H('bunBottom'), 1.02),
  briocheTop: fb('bunTop', '#ffb070', H('briocheTop'), H('bunTop'), 1.02),
  wagyuRaw: fb('pattyRaw', '#ffd0d8', H('wagyu'), H('patty'), 1.04),
  wagyuCooked: fb('pattyCooked', '#c88a6a', H('wagyu'), H('patty'), 1.04),
  wagyuBurnt: fb('pattyBurnt', '#ffffff', H('wagyu'), H('patty'), 1.04),
  mushroom: fb('bacon', '#c9a07a', H('mushroom'), H('bacon'), 0.9),
  bbq: fb('sauce', '#7a3a22', BBQ_HEIGHT, SAUCE_HEIGHT),
  clubBun: fb('bunBottom', '#ffe0a8', H('clubBun'), H('bunBottom'), 0.98),
  plantRaw: fb('pattyRaw', '#b8ff9a', H('plant'), H('patty')),
  plantCooked: fb('pattyCooked', '#c8ffb0', H('plant'), H('patty')),
  plantBurnt: fb('pattyBurnt', '#ffffff', H('plant'), H('patty')),
  charcoalBottom: fb('bunBottom', '#5a5a62', H('charcoalBottom'), H('bunBottom')),
  charcoalTop: fb('bunTop', '#5a5a62', H('charcoalTop'), H('bunTop')),
};
