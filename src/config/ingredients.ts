// Ingredient definitions. All numbers here are gameplay/visual data, not logic.

export type Kind =
  | 'bunBottom'
  | 'bunTop'
  | 'patty'
  | 'cheese'
  | 'lettuce'
  | 'tomato'
  | 'bacon'
  | 'pickle';

/** Visual variants rendered through one InstancedMesh each. */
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

export type CookState = 0 | 1 | 2; // raw, cooked, burnt

export interface IngredientDef {
  kind: Kind;
  label: string;
  /** Layer thickness in world units (measured from the procedural model). */
  height: number;
  /** Base sale value in $. For patties this is per cook state. */
  value: number | [number, number, number];
  /** Can be cooked by grills. */
  cookable: boolean;
  /** Can receive melted cheese from the cheese station. */
  meltable: boolean;
}

export const INGREDIENTS: Record<Kind, IngredientDef> = {
  bunBottom: { kind: 'bunBottom', label: 'Bun', height: 0.34, value: 2, cookable: false, meltable: false },
  bunTop: { kind: 'bunTop', label: 'Top Bun', height: 0.62, value: 4, cookable: false, meltable: false },
  patty: { kind: 'patty', label: 'Patty', height: 0.25, value: [2, 7, 1], cookable: true, meltable: true },
  cheese: { kind: 'cheese', label: 'Cheese', height: 0.06, value: 3, cookable: false, meltable: false },
  lettuce: { kind: 'lettuce', label: 'Lettuce', height: 0.1, value: 2, cookable: false, meltable: false },
  tomato: { kind: 'tomato', label: 'Tomato', height: 0.11, value: 2, cookable: false, meltable: false },
  bacon: { kind: 'bacon', label: 'Bacon', height: 0.1, value: 5, cookable: false, meltable: false },
  pickle: { kind: 'pickle', label: 'Pickles', height: 0.07, value: 2, cookable: false, meltable: false },
};

/** Extra layer thickness added by decorations. */
export const MELT_HEIGHT = 0.035;
export const SAUCE_HEIGHT = 0.025;
/** Value added by decorations, per layer. */
export const MELT_VALUE = 4;
export const SAUCE_VALUE = 2;

/** Shared radius of the burger (bun). Patties overhang slightly. */
export const BURGER_RADIUS = 0.78;

export function variantFor(kind: Kind, cook: CookState): Variant {
  if (kind === 'patty') return cook === 0 ? 'pattyRaw' : cook === 1 ? 'pattyCooked' : 'pattyBurnt';
  return kind as Variant;
}
