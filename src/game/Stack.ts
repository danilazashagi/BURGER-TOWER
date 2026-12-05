// The burger tower: layer data, fly-in animation, procedural sway/squash,
// losing layers as debris, cooking transforms, value & recipe evaluation.
//
// Gameplay state (kind/cook/melt/sauce/spoiled/charred, y/h, height) changes instantly.
// Everything under "visual" (shown* states, fx/spread timers, ripple, flyer paths, debris)
// only drives rendering and particles and never feeds back into gameplay.
//
// Display list: tall towers draw only a stable sample of the real layers (FEEL.tower), each at full
// thickness and in its real state. The bottom zone (real y < bottomZoneY) and the top zone are always
// drawn, the bottom zone at its real y, so knife/laser cuts happen at the blade. `height` is the real
// height (gameplay); `visualHeight` is the drawn height (camera, props, box, sway).

import * as THREE from 'three';
import { BALANCE, KITCHEN_STATIONS } from '../config/balance';
import { FEEL, KIND_FX_COLOR } from '../config/feel';
import { TALL } from '../config/towerMode';
import {
  BBQ_HEIGHT, BBQ_VALUE, INGREDIENTS, MELT_HEIGHT, MELT_VALUE, SAUCE_HEIGHT, SAUCE_VALUE, isEndBun, isTopBun, variantFor,
  type AnyVariant, type CookState, type Kind,
} from '../config/ingredients';
import { RECIPES, type RecipeDef } from '../config/recipes';
import type { IngredientRenderer } from '../render/IngredientRenderer';
import type { Particles } from '../render/Particles';
import { PLATE_TOP } from '../render/IngredientModels';
import { drawVariant } from './drawVariant';
import { S, SUPPLY_CLASSES, solveRecipes } from './RecipeSolver';

/** Visual transformation kinds (reveal effects). */
const Fx = { None: 0, Cook: 1, Burn: 2, Spoil: 3, Quality: 4 } as const;
type FxKind = (typeof Fx)[keyof typeof Fx];

export type DebrisStyle = 'pop' | 'slice' | 'crush' | 'pull';

export interface Layer {
  kind: Kind;
  cook: CookState;
  melt: boolean;
  sauce: boolean;
  /** BBQ coating (v0.2 BBQ Smoker). */
  bbq: boolean;
  spoiled: boolean;
  charred: boolean;
  rotY: number;
  /** Stack-space bottom y (before squash), recomputed on change. */
  y: number;
  h: number;
  /** Seconds since landing (for punch/flash animations). */
  age: number;
  /** Flash timer for cook/melt transitions. */
  flash: number;
  flashColor: THREE.Color;
  // ---- visual only
  shownCook: CookState;
  shownSpoiled: boolean;
  shownCharred: boolean;
  /** Time since the last transformation was revealed (negative = waiting in the sweep). */
  fxT: number;
  fxKind: FxKind;
  /** Spread timers for melted cheese / sauce (negative = waiting in the sweep). */
  meltT: number;
  sauceT: number;
  bbqT: number;
  // ---- display list (visual only)
  /** Drawn: part of the display list. */
  shown: boolean;
  /** Visual bottom y (stack space) in the display layout; a hidden layer gets the junction it sits in. */
  vy: number;
  /** Index in the display list (hidden layer: the shown layer below it). */
  di: number;
  /** Extra space under this shown layer after the shown layer below it was hidden; eases to 0. */
  gap: number;
  gapV: number;
}

/** Display list update events: how much the selection may change at once. */
const Sel = { Land: 0, Loss: 1, Change: 2, Rebuild: 3, Settle: 4 } as const;
type SelEvent = (typeof Sel)[keyof typeof Sel];
/** Fills only happen while the shown stack stays this far under the height ceiling (no hide/reveal churn). */
const FILL_MARGIN = 0.5;

interface Flyer {
  kind: Kind; cook: CookState;
  from: THREE.Vector3;
  /** Last rendered world position (for trails). */
  pos: THREE.Vector3;
  t: number; dur: number; delay: number;
  rotY: number; spin: number;
  drop: boolean;
  /** Launched while the tower was at the layer cap: it lands on the drawn top and is absorbed (value only, no layer). */
  absorb: boolean;
}

interface Debris {
  variant: AnyVariant;
  pos: THREE.Vector3; vel: THREE.Vector3;
  rot: THREE.Euler; rotVel: THREE.Vector3;
  life: number; tint: THREE.Color; bounces: number; crumb: string;
}

/** TALL mode: a rigid block of consecutive drawn layers knocked off a tall tower that topples outward (visual only). */
interface Chunk {
  n: number;
  variant: AnyVariant[]; ly: Float32Array; ry: Float32Array; tint: THREE.Color[];
  pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Euler; rotVel: THREE.Vector3; life: number; crumb: string; landed: boolean;
}
const CHUNK_ENTRIES = 24;

export interface RecipeResult { counts: Record<string, number>; bonus: number }

const tmpM = new THREE.Matrix4();
const tmpM2 = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
const SPOILED_TINT = new THREE.Color(0.62, 0.95, 0.45);
const CHAR_TINT = new THREE.Color(0.28, 0.24, 0.22);
const TRAIL = new THREE.Color('#fff3c4');
/** Kind-tinted trail colours (TRAIL lerped toward KIND_FX_COLOR), built once per kind. */
const trailColors = new Map<Kind, THREE.Color>();
function trailColor(kind: Kind): THREE.Color {
  let c = trailColors.get(kind);
  if (!c) { c = TRAIL.clone().lerp(new THREE.Color(KIND_FX_COLOR[kind]), FEEL.juice.trailTint); trailColors.set(kind, c); }
  return c;
}
const TOAST_TINT = new THREE.Color('#e9b27a');
const SUPPLY_COOKED: Partial<Record<Kind, number>> = { patty: S.beef, chicken: S.chicken, wagyu: S.wagyu, plant: S.plant };
const SUPPLY_PLAIN: Partial<Record<Kind, number>> = {
  cheese: S.cheddar, swiss: S.swiss, lettuce: S.lettuce, tomato: S.tomato, pickle: S.pickle, bacon: S.bacon,
  onion: S.onion, egg: S.egg, jalapeno: S.jalapeno, mushroom: S.mushroom, clubBun: S.clubBun,
};
const isToastable = (k: Kind) => isEndBun(k) || k === 'clubBun';
const isCookable = (k: Kind) => INGREDIENTS[k].cookable;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Dev fill pattern: ~30% patty, ~27% cheese, ~25% veg, ~18% extra (the chunk slot mix). */
const FILL_MIX: Kind[] = ['patty', 'cheese', 'lettuce', 'patty', 'bacon', 'cheese', 'tomato', 'patty', 'cheese', 'pickle', 'onion', 'patty', 'cheese', 'lettuce', 'bacon', 'patty', 'cheese', 'tomato', 'patty', 'egg'];
const easeOutBack = (k: number) => { const c = 1.9; const u = k - 1; return 1 + (c + 1) * u * u * u + c * u * u; };

export class Stack {
  layers: Layer[] = [];
  private landedBuf: Layer[] = [];
  private flyers: Flyer[] = [];
  private flyerPool: Flyer[] = [];
  private debris: Debris[] = [];
  private debrisPool: Debris[] = [];
  /** TALL mode: toppling chunks (pooled). */
  private chunks: Chunk[] = [];
  private chunkPool: Chunk[] = [];
  private pool: Layer[] = [];
  /** Base position of the plate (world). */
  readonly base = new THREE.Vector3();
  /** Sway state: lateral displacement of the top per unit height. */
  private sway = 0;
  private swayVel = 0;
  /** Lagging upper-tower sway (heavier, underdamped). */
  private sway2 = 0;
  private sway2Vel = 0;
  private squash = 0;
  private squashVel = 0;
  private time = 0;
  /** Landing ripple: time since the last landing and its strength. */
  private landT = 10;
  private landAmp = 0;
  /** Visual top of the tower (stack space, with squash/ripple), from the last render. */
  visTop = 0;
  /** Display list: the real layers that are drawn, bottom to top (rebuilt on layer changes, never per frame). */
  readonly disp: Layer[] = [];
  /** Height of the display list (stack space, no squash/ripple): camera, props, box, sway and FX read this. */
  visualHeight = 0;
  /** Zone bounds from the last selection: [zLo, zHi) is the sampled middle (bottom zone below, top zone above). */
  private zLo = 1;
  private zHi = 1;
  /** Height landed while over budget and not yet paid back by hides (Land events; see select). */
  /** Highest height of the always-shown zones (bottom zone + top zone) since the last loss: the ceiling never
   *  drops below it while collecting, so a thinner top zone later never makes the drawn tower shrink. */
  private floorHold = 0;
  /** Seconds since the last landing, and until the next convergence step of the display list. */
  private sinceLand = 0;
  private settleT = 0;
  /** Particle density for the current transformation sweep (fewer per layer on huge towers). */
  private fxDensity = 1;
  /** Real height (stack space): gameplay truth. */
  height = 0;
  /** Items that arrived while the tower was at the layer cap (absorbed: no layer) and their summed base value,
   *  which counts in baseValue() like a layer's (run multipliers apply; recipes, height and cooked bonus don't). */
  overflow = 0;
  overflowValue = 0;
  /** Flyers that will become layers (absorbing flyers excluded): the cap check counts these. */
  private realFlyers = 0;
  /** Visual growth curve (FEEL.tower): the shown count reaches the plateau at kFull real layers, ease-out power p. */
  private kFull = 0;

  constructor() {
    this.setGrowthTarget(FEEL.tower.defaultExpected);
  }
  /** Visual height plus items in flight (camera framing). */
  pendingHeight = 0;
  valueMultiplier = 0; // from gates (additive %)
  /** Ketchup passes (v0.1 "sauce"); shares the max-passes cap with BBQ passes. */
  saucePasses = 0;
  bbqPasses = 0;
  /** Toaster used this run (+value, once per run). */
  toasted = false;
  /** Start/finish bun kinds of the current kitchen. */
  bunBottom: Kind = 'bunBottom';
  bunTop: Kind = 'bunTop';
  /** Recipes that count this run (kitchen featured list). */
  recipeList: RecipeDef[] = RECIPES.slice(0, 3);
  private supply = new Int32Array(SUPPLY_CLASSES);
  onLand: ((layer: Layer, index: number) => void) | null = null;
  /** An item arrived at the capped tower and was absorbed (value credited, no layer). */
  onAbsorb: ((kind: Kind) => void) | null = null;
  /** Optional particle sink for visual effects (set by Game). */
  fx: Particles | null = null;
  /** True while the finish sequence holds the stack still. */
  frozen = false;
  /** Finish split: only the first `drawLimit` display entries (from the bottom) are drawn (visual only). */
  drawLimit = Infinity;

  reset(bottom: Kind = this.bunBottom): void {
    this.bunBottom = bottom;
    for (const l of this.layers) this.pool.push(l);
    this.layers.length = 0;
    for (const f of this.flyers) this.flyerPool.push(f);
    this.flyers.length = 0;
    this.realFlyers = 0;
    this.floorHold = 0;
    this.overflow = 0;
    this.overflowValue = 0;
    for (const d of this.debris) this.debrisPool.push(d);
    this.debris.length = 0;
    for (const c of this.chunks) this.chunkPool.push(c);
    this.chunks.length = 0;
    this.sway = this.swayVel = this.squash = this.squashVel = 0;
    this.sway2 = this.sway2Vel = 0;
    this.landT = 10; this.landAmp = 0;
    this.valueMultiplier = 0;
    this.saucePasses = 0;
    this.bbqPasses = 0;
    this.toasted = false;
    this.frozen = false;
    this.drawLimit = Infinity;
    this.addLayer(bottom, 0);
    this.visTop = this.height;
  }

  private makeLayer(kind: Kind, cook: CookState): Layer {
    const l = this.pool.pop() ?? ({ flashColor: new THREE.Color() } as Layer);
    l.kind = kind; l.cook = cook; l.melt = false; l.sauce = false; l.bbq = false; l.spoiled = false; l.charred = false;
    l.rotY = isEndBun(kind) ? 0 : Math.random() * Math.PI * 2;
    l.age = 10; l.flash = 0; l.y = 0; l.h = INGREDIENTS[kind].height;
    l.shownCook = cook; l.shownSpoiled = false; l.shownCharred = false;
    l.fxT = 10; l.fxKind = Fx.None; l.meltT = 10; l.sauceT = 10; l.bbqT = 10;
    l.shown = true; l.vy = 0; l.di = 0; l.gap = 0; l.gapV = 0;
    return l;
  }

  /** `closing` = the finish top bun: it ignores the gameplay cap so a capped burger still gets closed. */
  addLayer(kind: Kind, cook: CookState = 0, closing = false): Layer | null {
    if (!closing && this.layers.length >= BALANCE.stack.maxLayers) return null;
    const l = this.makeLayer(kind, cook);
    l.age = 0;
    this.layers.push(l);
    this.relayout(Sel.Land);
    return l;
  }

  get canAdd(): boolean {
    return this.layers.length + this.realFlyers < BALANCE.stack.maxLayers;
  }

  /**
   * Launches an ingredient from a world position toward the top of the stack. `drop` = straight fall (finish bun).
   * At the layer cap the item still flies (same arc, sounds and FX at the caller) but is absorbed into the drawn
   * top on arrival: no layer, its value goes to `overflowValue`. Returns false only for a finish drop that can't go.
   */
  fly(kind: Kind, cook: CookState, from: THREE.Vector3, delay = 0, drop = false): boolean {
    const absorb = !drop && !this.canAdd;
    if (drop && !this.canAdd && this.flyers.length > 0) return false;
    const f = this.flyerPool.pop() ?? ({ from: new THREE.Vector3(), pos: new THREE.Vector3() } as Flyer);
    f.kind = kind; f.cook = cook; f.from.copy(from); f.pos.copy(from);
    f.t = 0; f.dur = BALANCE.stack.flyDuration; f.delay = delay; f.drop = drop; f.absorb = absorb;
    if (!absorb) this.realFlyers++;
    f.rotY = drop ? 0 : Math.random() * Math.PI * 2;
    f.spin = drop ? 0 : (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 4);
    this.flyers.push(f);
    return true;
  }

  /** Real layout (heights, y, height), then the display list. `ev` = what changed (Rebuild = sample afresh). */
  relayout(ev: SelEvent = Sel.Change): void {
    let y = 0;
    for (const l of this.layers) {
      l.h = INGREDIENTS[l.kind].height + (l.melt ? MELT_HEIGHT : 0) + (l.sauce ? SAUCE_HEIGHT : 0) + (l.bbq ? BBQ_HEIGHT : 0);
      l.y = y;
      y += l.h;
    }
    this.height = y;
    this.select(ev);
  }

  /** Re-samples the display list from scratch (even middle sample). */
  rebuildDisplay(): void { this.relayout(Sel.Rebuild); }

  // ------------------------------------------------------------ display list (visual only)
  /**
   * Sets the visual growth curve for this run from the expected real layer count of a good run (bot proxy,
   * estimated at level start) and the start items. The curve progress f(k) eases out from 0 at the knee to 1 at
   * kFull; kFull is placed so the height ceiling passes reachShare of maxVisualHeight once the good run has made
   * reachAt of its growth (start + reachAt * (expected - start)): the drawn tower tops out near the end of the track.
   */
  setGrowthTarget(expected: number, start = 0): void {
    const T = FEEL.tower;
    const kReach = Math.max(T.knee + T.minSpan, start + T.reachAt * (expected - start));
    const fR = clamp01((T.reachShare * T.maxVisualHeight - T.ceilingKnee) / (T.maxVisualHeight - T.ceilingKnee));
    const xR = 1 - Math.pow(1 - fR, 1 / T.easePower);
    this.kFull = T.knee + (kReach - T.knee) / Math.max(0.05, xR);
  }

  /** Growth curve progress for k real layers: 0 up to the knee, then 1 - (1 - x)^p, x = (k - knee) / (kFull - knee). */
  private growth(k: number): number {
    const T = FEEL.tower;
    if (k <= T.knee) return 0;
    return 1 - Math.pow(1 - Math.min(1, (k - T.knee) / (this.kFull - T.knee)), T.easePower);
  }

  /** Shown layers above the bottom bun for k real ones: k up to the knee, then knee + D * f(k), never more than k. */
  private shownTarget(k: number): number {
    const T = FEEL.tower;
    return k <= T.knee ? k : Math.min(k, T.knee + T.plateauExtra * this.growth(k));
  }

  /**
   * Height ceiling of the shown stack (plus the top bun once it sits on top). It follows the curve, from
   * ceilingKnee at the knee to maxVisualHeight at kFull, and is what normally stops the drawn tower (the count
   * target only binds for very thin layers), so thick and thin towers top out at the same point of the run.
   */
  private ceiling(): number {
    const L = this.layers, T = FEEL.tower, n = L.length;
    const top = L[n - 1];
    const kn = L[Math.min(n - 1, T.knee)];
    // start: the real height at the knee (everything up to it is shown), at least ceilingKnee
    const h0 = Math.min(T.maxVisualHeight, Math.max(T.ceilingKnee, kn.y + kn.h));
    const c = Math.max(h0 + (T.maxVisualHeight - h0) * this.growth(n - 1), Math.min(T.maxVisualHeight, this.floorHold));
    return c + (n > 1 && isTopBun(top.kind) ? top.h : 0);
  }

  /** Shows the bun, the bottom zone and the top zone; sets zLo/zHi (the sampled middle in between). */
  private forceZones(): void {
    const L = this.layers, n = L.length, T = FEEL.tower;
    let i = 1;
    for (; i < n && L[i].y < T.bottomZoneY; i++) this.show(L[i]);
    this.zLo = i;
    this.zHi = Math.max(i, n - T.topZone);
    for (let j = this.zHi; j < n; j++) this.show(L[j]);
    this.show(L[0]);
  }

  private show(l: Layer): void {
    if (!l.shown) { l.shown = true; l.gap = 0; l.gapV = 0; }
  }

  /** Visual effects still playing on the layer: it must not disappear now. */
  private busy(l: Layer): boolean {
    const F = FEEL.fx;
    return l.age < FEEL.tower.protectAge || l.flash > 0 || (l.fxKind !== Fx.None && l.fxT < F.revealTime)
      || l.meltT < F.spreadTime || l.sauceT < F.spreadTime || l.bbqT < F.spreadTime;
  }

  /**
   * Updates which real layers are drawn. Sticky; changes only on events:
   * - Land: hides only while over target (count + hysteresis, or the height ceiling), at most landHidesMax, and
   *   never below min(drawn height before the landing, ceiling): a landing takes back at most its own height, or
   *   the overshoot above the ceiling (a thin landing that can't pay for a thick layer leaves < 1 layer over).
   * - Loss: converges at once (hit-stop and debris mask it).
   * - Change (melt, sauce, slicer): hides (non-busy layers) only what the change pushed above max(ceiling, the
   *   drawn height before it), so it is never trimmed back later.
   * - Settle (from update: nothing in flight, no recent landing, or far over the ceiling): trims only height above
   *   the ceiling (never the count), so collecting never makes the drawn tower shorter; fills toward the curve.
   */
  private select(ev: SelEvent): void {
    const L = this.layers, n = L.length, T = FEEL.tower;
    const k = n - 1;
    if (k <= T.knee) {
      for (const l of L) this.show(l);
      this.zLo = this.zHi = n;
      this.layoutVisual();
      return;
    }
    if (ev === Sel.Rebuild) { this.floorHold = 0; this.sampleEven(); this.layoutVisual(); return; }
    this.forceZones();
    let shown = 0, vh = 0, floor = 0;
    for (let i = 0; i < n; i++) if (L[i].shown) { if (i > 0) shown++; vh += L[i].h; }
    for (let i = 0; i < n; i++) if ((i < this.zLo || i >= this.zHi) && !(i > 0 && isTopBun(L[i].kind))) floor += L[i].h;
    this.floorHold = ev === Sel.Loss ? floor : Math.max(this.floorHold, floor);
    const target = Math.min(k, Math.max(this.shownTarget(k), this.zLo - 1 + T.topZone));
    const ceil = this.ceiling();
    const over = () => shown > target + T.hysteresis || vh > ceil + 1e-6;
    let hides = 0;
    if (ev === Sel.Land) {
      // never below where the tower was before this landing, nor below the ceiling: a landing can only take back
      // its own height, or an overshoot above the ceiling
      const lb = Math.min(this.visualHeight, ceil);
      while (hides < T.landHidesMax && over()) {
        const room = vh - lb + 1e-6;
        let h = this.hideOne(room, false);
        // over the height ceiling with every fitting layer busy (a station sweep): a deep sweeping layer goes
        if (h < 0 && vh > ceil + 1e-6) h = this.hideOne(room, true, true);
        // a dense burst far over it (start items, dispensers): even a young layer under the top zone goes
        if (h < 0 && vh > ceil + T.overSlack) h = this.hideOne(room, true, true, 0);
        if (h < 0) break;
        shown--; vh -= h; hides++;
      }
    } else if (ev === Sel.Loss) {
      while (over()) {
        const h = this.hideOne(Infinity, true);
        if (h < 0) break;
        shown--; vh -= h; hides++;
      }
    } else if (ev === Sel.Change) {
      // melt / sauce / slicer add height in place: the drawn tower may grow up to the ceiling, but never past it
      // nor past where it already was (it is not trimmed later, so it never shrinks after the sweep)
      const cap = Math.max(ceil, this.visualHeight);
      while (hides < 8 && vh > cap + 1e-6) { // (what no layer fits stays: < 1 layer, Settle takes it if > settleSlack)
        let h = this.hideOne(vh - cap + T.settleUnder, true);
        if (h < 0) h = this.hideOne(vh - cap + T.settleUnder, true, true);
        if (h < 0) break;
        shown--; vh -= h; hides++;
      }
    } else if (ev === Sel.Settle) {
      // only trims height above the ceiling (overshoot a burst left), never the count: while collecting the
      // drawn tower does not get shorter; it stops at most settleUnder below the ceiling
      const max = 1 + Math.floor(Math.max(0, vh - ceil) / 0.6);
      while (hides < max && vh > ceil + T.settleSlack) {
        let h = this.hideOne(vh - ceil + 1e-6, true);
        if (h < 0) h = this.hideOne(vh - ceil + T.settleUnder, true);
        if (h < 0 && vh > ceil + T.overSlack) h = this.hideOne(Infinity, true);
        if (h < 0 && vh > ceil + T.overSlack) h = this.hideOne(Infinity, true, true);
        if (h < 0) break;
        shown--; vh -= h; hides++;
      }
    }
    if (hides === 0 && ev !== Sel.Change) {
      for (let f = 0; shown < target - T.hysteresis && (ev === Sel.Loss || f < 1); f++) {
        const h = this.revealOne(ceil - FILL_MARGIN - vh);
        if (h < 0) break;
        shown++; vh += h;
      }
    }
    this.layoutVisual();
  }

  /**
   * Hides the lowest shown middle layer no taller than `maxH` that is not busy (the oldest sampled layer, right
   * above the bottom zone, well below where the player looks). The `recentKeep` layers under the top zone are only
   * taken by Settle/Loss when nothing else fits (never on a landing). The middle therefore keeps the most recent layers, in order (no reshuffling).
   * The layers above it keep their place and ease down. Returns its height or -1.
   */
  private hideOne(maxH: number, allowRecent: boolean, force = false, minAge: number = FEEL.tower.protectAge): number {
    const L = this.layers, T = FEEL.tower, lo = this.zLo, hi = this.zHi;
    const keepFrom = Math.max(lo, hi - T.recentKeep);
    let best = -1, bestNext = -1;
    for (let pass = 0; pass < (allowRecent ? 2 : 1) && best < 0; pass++) {
      const end = pass === 0 ? keepFrom : hi;
      for (let i = lo; i < end; i++) {
        const c = L[i];
        if (c.shown && c.h <= maxH && !(force ? c.age < minAge : this.busy(c))) { best = i; break; }
      }
    }
    if (best < 0) return -1;
    for (let i = best + 1; i < L.length; i++) if (L[i].shown) { bestNext = i; break; }
    if (best < 0) return -1;
    const l = L[best];
    l.shown = false;
    // the layers above keep their place and close the space with a critically damped ease (no jump)
    L[bestNext].gap += l.h + l.gap;
    L[bestNext].gapV += l.gapV;
    l.gap = 0; l.gapV = 0;
    return l.h;
  }

  /** Reveals the centre of the largest hidden middle run if it fits in `room`. Returns its height or -1. */
  private revealOne(room: number): number {
    const L = this.layers;
    let bestLen = 0, bestMid = -1, run = 0;
    for (let i = this.zLo; i <= this.zHi; i++) {
      if (i < this.zHi && !L[i].shown) { run++; continue; }
      if (run > bestLen) { bestLen = run; bestMid = i - 1 - (run >> 1); }
      run = 0;
    }
    if (bestMid < 0 || L[bestMid].h > room) return -1;
    this.show(L[bestMid]);
    return L[bestMid].h;
  }

  /** Fresh even sample of the middle (dev fills, resets); shrinks the sample to fit the height ceiling. */
  private sampleEven(): void {
    const L = this.layers, n = L.length;
    for (const l of L) { l.shown = false; l.gap = 0; l.gapV = 0; }
    this.forceZones();
    const lo = this.zLo, len = this.zHi - lo;
    let forced = 0, fh = 0;
    for (let i = 0; i < n; i++) if (L[i].shown) { if (i > 0) forced++; fh += L[i].h; }
    const ceil = this.ceiling();
    let m = Math.max(0, Math.min(len, Math.round(this.shownTarget(n - 1) - forced)));
    for (let pass = 0; pass < 6 && m > 0; pass++) {
      let sh = 0;
      for (let j = 0; j < m; j++) sh += L[lo + Math.floor(((j + 0.5) * len) / m)].h;
      if (fh + sh <= ceil) break;
      m = Math.max(0, Math.min(m - 1, Math.floor((m * (ceil - fh)) / sh)));
    }
    for (let j = 0; j < m; j++) L[lo + Math.floor(((j + 0.5) * len) / m)].shown = true;
  }

  /** Display list + visual y of every layer (hidden ones get the junction they sit in). */
  private layoutVisual(): void {
    const D = this.disp;
    D.length = 0;
    let y = 0;
    for (const l of this.layers) {
      l.vy = y;
      if (l.shown) { l.di = D.length; D.push(l); y += l.h; }
      else l.di = Math.max(0, D.length - 1);
    }
    this.visualHeight = y;
  }

  /**
   * Dev/testing only: resets to the current bottom bun and fills to exactly `n` layers (bypasses the gameplay
   * layer cap) with a run-like mix: cooked patties (the lower 60% sauced), cheese (every other one melted),
   * veg, bacon, onion, egg. Never used by gameplay.
   */
  debugFill(n: number): void {
    this.reset(this.bunBottom);
    const total = Math.max(1, Math.floor(n));
    let cheese = 0;
    for (let i = 1; i < total; i++) {
      const kind = FILL_MIX[(i - 1) % FILL_MIX.length];
      const l = this.makeLayer(kind, INGREDIENTS[kind].cookable ? 1 : 0);
      if (INGREDIENTS[kind].meltable && (cheese++ & 1) === 0) l.melt = true;
      if (INGREDIENTS[kind].cookable && i < total * 0.6) l.sauce = true;
      this.layers.push(l);
    }
    if (total > 2) this.saucePasses = 1;
    this.floorHold = 0;
    this.relayout(Sel.Rebuild);
    this.visTop = this.visualHeight;
  }

  // ------------------------------------------------------------ mutations
  /** Removes the top n layers (never the bottom bun). Returns removed count.
   *  Debris: only drawn layers fly off, at most FEEL.tower.debrisMaxPerHit pieces, picked evenly. */
  loseTop(n: number, burst = 6, style: DebrisStyle = 'pop', side = 0): number {
    const L = this.layers;
    const count = Math.max(0, Math.min(n, L.length - 1));
    let ns = 0;
    for (let i = L.length - count; i < L.length; i++) if (L[i].shown) ns++;
    // TALL: a big loss on a tall drawn tower also knocks off a few rigid chunks of consecutive drawn layers (j counts
    // the removed drawn layers from the top; chunk c covers [chunkLo + c * chunkStep, + chunkLayers))
    const TL = FEEL.tall;
    let nCh = 0, chunkStep = 0, chunkLo = 0;
    if (TALL && ns >= TL.chunkFrom) {
      nCh = Math.min(TL.chunkMax, Math.floor(ns / (TL.chunkLayers * 3)) + 1);
      chunkStep = Math.floor(ns / nCh);
      chunkLo = Math.max(0, Math.floor((chunkStep - TL.chunkLayers) / 2));
    }
    const inChunk = (j: number) => {
      if (nCh === 0) return -1;
      const c = Math.floor((j - chunkLo) / chunkStep);
      return c >= 0 && c < nCh && j - chunkLo - c * chunkStep < TL.chunkLayers ? c : -1;
    };
    const nsPieces = ns - nCh * Math.min(TL.chunkLayers, chunkStep);
    const cap = FEEL.tower.debrisMaxPerHit;
    const picks = Math.min(nsPieces, cap);
    let removed = 0, j = 0, jp = 0, picked = 0, pieces = 0;
    let ch: Chunk | null = null, chIdx = -1, chTop = 0;
    while (removed < count) {
      const l = L[L.length - 1];
      if (l.shown) {
        const c = inChunk(j);
        if (c >= 0) {
          if (c !== chIdx) { ch = this.startChunk(); chIdx = c; chTop = l.vy; }
          if (ch && ch.n < CHUNK_ENTRIES) {
            // entries are stored top-down with their drawn y; finishChunk() re-bases them on the lowest one
            ch.variant[ch.n] = variantFor(l.kind, l.shownCook); ch.ly[ch.n] = l.vy; ch.ry[ch.n] = l.rotY;
            ch.tint[ch.n].copy(l.shownSpoiled ? SPOILED_TINT : l.shownCharred ? CHAR_TINT : WHITE); ch.n++;
            if (l.melt && ch.n < CHUNK_ENTRIES) {
              ch.variant[ch.n] = 'melt'; ch.ly[ch.n] = l.vy + INGREDIENTS[l.kind].height; ch.ry[ch.n] = l.rotY;
              ch.tint[ch.n].copy(WHITE); ch.n++;
            }
          }
          if (ch && (inChunk(j + 1) !== c || j + 1 >= ns)) { this.finishChunk(ch, L.length - 1, chTop, style, side, c); ch = null; }
        } else {
          // evenly spaced picks over the shown removed layers (all of them when there are <= cap)
          if (Math.floor(((jp + 1) * picks) / nsPieces) > Math.floor((jp * picks) / nsPieces)) {
            pieces += this.spawnDebris(l, L.length - 1, burst, style, side, picked, cap - pieces - (picks - picked - 1));
            picked++;
          }
          jp++;
        }
        j++;
      }
      L.pop();
      this.pool.push(l);
      removed++;
    }
    if (removed) this.relayout(Sel.Loss);
    return removed;
  }

  private startChunk(): Chunk | null {
    if (this.chunks.length >= FEEL.tall.chunkMax * 2) return null;
    let c = this.chunkPool.pop();
    if (!c) {
      c = {
        n: 0, variant: new Array<AnyVariant>(CHUNK_ENTRIES).fill('pattyRaw'), ly: new Float32Array(CHUNK_ENTRIES), ry: new Float32Array(CHUNK_ENTRIES),
        tint: Array.from({ length: CHUNK_ENTRIES }, () => new THREE.Color()), pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        rot: new THREE.Euler(), rotVel: new THREE.Vector3(), life: 0, crumb: '#fff', landed: false,
      };
    }
    c.n = 0;
    return c;
  }

  /** The chunk's lowest layer (`index`, still in the stack) is its pivot; it topples outward, away from `sideIn`. */
  private finishChunk(c: Chunk, index: number, top: number, style: DebrisStyle, sideIn: number, order: number): void {
    const l = this.layers[index];
    const base = l.vy;
    for (let i = 0; i < c.n; i++) c.ly[i] -= base;
    this.layerWorldPos(index, c.pos);
    const r = Math.random;
    // alternate sides for a centred loss; a knife / spatula pushes every chunk the same way
    const side = sideIn !== 0 ? Math.sign(sideIn) : order % 2 === 0 ? (r() < 0.5 ? -1 : 1) : -Math.sign(c.pos.x - this.base.x || 1);
    const k = 1 + order * 0.25 + Math.min(1, (top - base) / 2) * 0.1;
    const push = style === 'pull' ? 1.6 : style === 'crush' ? 1.2 : 1;
    c.vel.set(side * (1.6 + r() * 1.4) * k * push, 0.8 + r() * 1.4 + (style === 'pull' ? 2.5 : 0), (r() - 0.3) * 1.6);
    c.rot.set(0, 0, 0);
    c.rotVel.set((r() - 0.5) * 1.6, (r() - 0.5) * 1.2, -side * (1.8 + r() * 1.4));
    c.life = FEEL.tall.chunkLife;
    c.crumb = KIND_FX_COLOR[l.kind];
    c.landed = false;
    this.chunks.push(c);
    this.fx?.crumbs(c.pos.x, c.pos.y, c.pos.z, c.crumb, 6, 2.4, 0.05);
  }

  /** Number of layers cutAbove(y, minCut) would remove (0 if nothing reaches y). */
  cutCount(y: number, minCut: number): number {
    let count = 0;
    for (let i = this.layers.length - 1; i > 0; i--) {
      if (this.layers[i].y + this.layers[i].h * 0.5 > y) count++;
      else break;
    }
    if (count === 0) return 0;
    return Math.max(count, Math.min(minCut, this.layers.length - 1));
  }

  /** Removes every layer whose middle is above `y` (stack space), at least minCut.
   *  `limit` maps the count to the layers actually lost (Obstacle Protection). */
  cutAbove(y: number, minCut: number, style: DebrisStyle = 'pop', side = 0, limit: ((n: number) => number) | null = null): number {
    const n = this.cutCount(y, minCut);
    if (n === 0) return 0;
    return this.loseTop(limit ? limit(n) : n, 9, style, side);
  }

  private takeDebris(): Debris {
    return this.debrisPool.pop() ?? {
      variant: 'pattyRaw', pos: new THREE.Vector3(), vel: new THREE.Vector3(),
      rot: new THREE.Euler(), rotVel: new THREE.Vector3(), life: 0, tint: new THREE.Color(), bounces: 0, crumb: '#fff',
    };
  }

  /** Spawns the debris of one removed layer (plus its melted cheese if `budget` allows). Returns pieces spawned. */
  private spawnDebris(l: Layer, index: number, strength: number, style: DebrisStyle, sideIn: number, order: number, budget: number): number {
    const p = this.layerWorldPos(index, tmpP);
    const side = sideIn !== 0 ? Math.sign(sideIn) : Math.random() < 0.5 ? -1 : 1;
    const r = Math.random;
    const d = this.takeDebris();
    d.variant = variantFor(l.kind, l.shownCook);
    d.pos.copy(p);
    d.rot.set(0, l.rotY, 0);
    d.life = FEEL.debris.life;
    d.bounces = 0;
    d.crumb = KIND_FX_COLOR[l.kind];
    d.tint.copy(l.shownSpoiled ? SPOILED_TINT : l.shownCharred ? CHAR_TINT : WHITE);
    const k = 1 + Math.min(6, order) * 0.08; // upper layers fly a bit further
    switch (style) {
      case 'slice': // knife: slides off sideways, spinning flat, then tumbles
        d.vel.set(side * (3.2 + r() * 2.2) * k, 1.6 + r() * 1.8, (r() - 0.5) * 2.2);
        d.rotVel.set((r() - 0.5) * 3, side * (7 + r() * 7), -side * (3 + r() * 4));
        break;
      case 'crush': { // press: squirts out radially
        const a = r() * Math.PI * 2;
        const sp = (3.5 + r() * 3) * k;
        d.vel.set(Math.cos(a) * sp, 2.2 + r() * 2.5, Math.sin(a) * sp * 0.3 - 1.2); // biased away from the camera
        d.rotVel.set((r() - 0.5) * 16, (r() - 0.5) * 8, (r() - 0.5) * 16);
        break;
      }
      case 'pull': // bad gate: yanked up and away, spinning
        d.vel.set(side * (1.4 + r() * 2.2), (6 + r() * 3) * k, -1.2 - r() * 2.2);
        d.rotVel.set((r() - 0.5) * 18, (r() - 0.5) * 10, (r() - 0.5) * 18);
        break;
      default:
        d.vel.set(side * (2 + r() * strength * 0.5), 3 + r() * 3, 2 + r() * 3);
        d.rotVel.set((r() - 0.5) * 12, (r() - 0.5) * 6, (r() - 0.5) * 12);
    }
    this.debris.push(d);
    this.fx?.crumbs(p.x, p.y + l.h * 0.5, p.z, KIND_FX_COLOR[l.kind], 4, 2.6, 0.05);
    if (l.melt && budget > 1) {
      const m = this.takeDebris();
      m.variant = 'melt';
      m.pos.copy(p); m.pos.y += INGREDIENTS[l.kind].height;
      m.vel.copy(d.vel).multiplyScalar(1.1); m.vel.y += 0.6;
      m.rot.set(0, l.rotY, 0);
      m.rotVel.set(5, 1, 5);
      m.life = FEEL.debris.life; m.bounces = 0; m.crumb = '#ffd23f';
      m.tint.copy(WHITE);
      this.debris.push(m);
      return 2;
    }
    return 1;
  }

  /** Sweep delay so transformations ripple through the drawn tower (bottom -> top by default). */
  private sweepDelay(index: number, fromTop = false): number {
    const n = this.disp.length;
    const total = Math.min(FEEL.fx.sweepMax, n * FEEL.fx.sweepPerLayer);
    const f = n > 1 ? Math.min(1, this.layers[index].di / (n - 1)) : 0;
    return (fromTop ? 1 - f : f) * total;
  }

  private startFx(l: Layer, kind: FxKind, color: string, delay: number): void {
    l.fxT = -delay;
    l.fxKind = kind;
    l.flashColor.set(color);
  }

  private setDensity(count: number): void {
    this.fxDensity = Math.max(0.3, Math.min(1, 14 / Math.max(1, Math.min(count, this.disp.length))));
  }

  cookAll(hot: boolean): { cooked: number; burnt: number; indices: number[] } {
    let cooked = 0, burnt = 0;
    const indices: number[] = [];
    this.layers.forEach((l, i) => {
      if (!isCookable(l.kind) || l.spoiled) return;
      if (l.cook === 0) { l.cook = 1; cooked++; indices.push(i); this.startFx(l, Fx.Cook, '#ffb35a', this.sweepDelay(i)); }
      else if (l.cook === 1 && hot) { l.cook = 2; burnt++; indices.push(i); this.startFx(l, Fx.Burn, '#ff4010', this.sweepDelay(i)); }
    });
    this.setDensity(indices.length);
    return { cooked, burnt, indices };
  }

  /** Layers burnLayers() could still affect (for protection math). */
  countBurnable(): number {
    let n = 0;
    for (const l of this.layers) {
      if (isEndBun(l.kind)) continue;
      if (isCookable(l.kind) ? l.cook !== 2 : !l.charred) n++;
    }
    return n;
  }

  /** Layers spoilTop() could still affect (never the bottom bun). */
  countSpoilable(): number {
    let n = 0;
    for (let i = 1; i < this.layers.length; i++) if (!this.layers[i].spoiled) n++;
    return n;
  }

  burnLayers(n: number, fromTop: boolean): number {
    let done = 0;
    const order = fromTop ? [...this.layers.keys()].reverse() : [...this.layers.keys()];
    for (const i of order) {
      if (done >= n) break;
      const l = this.layers[i];
      if (isEndBun(l.kind)) continue;
      if (isCookable(l.kind)) {
        if (l.cook === 2) continue;
        l.cook = 2;
      } else {
        if (l.charred) continue;
        l.charred = true;
      }
      this.startFx(l, Fx.Burn, '#ff3a10', done * 0.06);
      done++;
    }
    this.setDensity(done);
    return done;
  }

  burnFraction(f: number): number {
    const patties = this.layers.filter((l) => isCookable(l.kind) && l.cook !== 2);
    const n = Math.ceil(patties.length * f);
    let done = 0;
    for (let i = this.layers.length - 1; i >= 0 && done < n; i--) {
      const l = this.layers[i];
      if (isCookable(l.kind) && l.cook !== 2) { l.cook = 2; this.startFx(l, Fx.Burn, '#ff3a10', this.sweepDelay(i, true)); done++; }
    }
    this.setDensity(done);
    return done;
  }

  spoilTop(n: number): number {
    let done = 0;
    for (let i = this.layers.length - 1; i > 0 && done < n; i--) {
      const l = this.layers[i];
      if (l.spoiled) continue;
      l.spoiled = true;
      this.startFx(l, Fx.Spoil, '#8cff3a', done * 0.07);
      done++;
    }
    this.setDensity(done);
    return done;
  }

  /** Quality gate: cooks raw patties, cleans spoiled/charred items. */
  improveQuality(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      let changed = false;
      if (isCookable(l.kind) && l.cook !== 1) { l.cook = 1; changed = true; }
      if (l.spoiled || l.charred) { l.spoiled = false; l.charred = false; changed = true; }
      if (changed) { n++; this.startFx(l, Fx.Quality, '#fff6a0', this.sweepDelay(i)); }
    });
    this.setDensity(n);
    return n;
  }

  meltCheese(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      if (INGREDIENTS[l.kind].meltable && !l.melt && !l.spoiled) {
        l.melt = true; n++;
        l.meltT = -this.sweepDelay(i);
        l.flashColor.set('#ffe066');
      }
    });
    this.setDensity(n);
    if (n) this.relayout();
    return n;
  }

  addSauce(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      if (isCookable(l.kind) && !l.sauce) {
        l.sauce = true; n++;
        l.sauceT = -this.sweepDelay(i, true);
        l.flashColor.set('#ff6a5a');
      }
    });
    if (this.saucePasses + this.bbqPasses < BALANCE.stations.maxSaucePasses) this.saucePasses++;
    this.setDensity(n);
    if (n) this.relayout();
    return n;
  }

  /** BBQ Smoker: BBQ coating on every patty-family layer; shares the sauce pass cap. Returns coated count. */
  addBbq(): number {
    let n = 0;
    this.layers.forEach((l, i) => {
      if (isCookable(l.kind) && !l.bbq && !l.spoiled) {
        l.bbq = true; n++;
        l.bbqT = -this.sweepDelay(i, true);
        l.flashColor.set('#b0522a');
      }
    });
    if (this.saucePasses + this.bbqPasses < BALANCE.stations.maxSaucePasses) this.bbqPasses++;
    this.setDensity(n);
    if (n) this.relayout();
    return n;
  }

  /** Toaster: toasts every bun (bottom, club, finish top) for +value; once per run. Returns toasted layer count. */
  toast(): number {
    if (this.toasted) return 0;
    this.toasted = true;
    let n = 0;
    this.layers.forEach((l, i) => {
      if (!isToastable(l.kind)) return;
      n++;
      this.startFx(l, Fx.Quality, '#ffcf7a', this.sweepDelay(i));
    });
    this.setDensity(n);
    return n;
  }

  /** Auto Slicer: every vegetable layer (top first) becomes two, up to the configured max. Returns added layers. */
  slice(): number {
    const K = KITCHEN_STATIONS;
    let added = 0;
    for (let i = this.layers.length - 1; i > 0 && added < K.slicerMaxExtra; i--) {
      const l = this.layers[i];
      if (INGREDIENTS[l.kind].family !== 'veg' || l.spoiled || l.charred) continue;
      for (let e = 0; e < K.slicerExtraPerVeg && added < K.slicerMaxExtra; e++) {
        if (!this.canAdd) break;
        const c = this.makeLayer(l.kind, l.cook);
        c.age = 0;
        c.rotY = l.rotY + 0.6;
        this.startFx(c, Fx.Quality, '#b8ff8a', added * 0.05);
        this.layers.splice(i + 1, 0, c);
        added++;
      }
    }
    if (added) { this.relayout(); this.setDensity(added); }
    return added;
  }

  count(pred: (l: Layer) => boolean): number {
    let n = 0;
    for (const l of this.layers) if (pred(l)) n++;
    return n;
  }

  // ------------------------------------------------------------ economy
  layerValue(l: Layer): number {
    if (l.spoiled || l.charred) return 0;
    const v = INGREDIENTS[l.kind].value;
    let val = Array.isArray(v) ? v[l.cook] : v;
    if (l.melt) val += MELT_VALUE;
    if (l.sauce) val += SAUCE_VALUE;
    if (l.bbq) val += BBQ_VALUE;
    return val;
  }

  /** Layer values plus the value of items absorbed at the cap (overflowValue). */
  baseValue(): number {
    let s = this.overflowValue;
    for (const l of this.layers) s += this.layerValue(l);
    return s;
  }

  multiplier(): number {
    const St = BALANCE.stations;
    return Math.max(0.2, 1 + this.valueMultiplier + this.saucePasses * St.sauceMultiplier
      + this.bbqPasses * KITCHEN_STATIONS.bbqMultiplier + (this.toasted ? KITCHEN_STATIONS.toasterValue : 0));
  }

  /** Cheese tokens (cheddar + swiss layers + melted toppings), as counted by the x2 cheese gate. */
  cheeseCount(): number {
    let n = 0;
    for (const l of this.layers) {
      if (l.spoiled || l.charred) continue;
      if (l.kind === 'cheese' || l.kind === 'swiss') n++;
      if (l.melt) n++;
    }
    return n;
  }

  /** Fills the recipe supply classes (one class per layer, coatings add their own). */
  private fillSupply(): Int32Array {
    const t = this.supply;
    t.fill(0);
    for (const l of this.layers) {
      if (l.spoiled || l.charred) continue;
      const ck = SUPPLY_COOKED[l.kind];
      if (ck !== undefined) { if (l.cook === 1) t[ck]++; }
      else { const p = SUPPLY_PLAIN[l.kind]; if (p !== undefined) t[p]++; }
      if (l.melt) t[S.cheddar]++;
      if (l.bbq) t[S.bbq]++;
    }
    return t;
  }

  /** Best non-overlapping assignment of the active recipes (each ingredient used once). */
  recipes(): RecipeResult {
    return solveRecipes(this.recipeList, this.fillSupply());
  }

  // ------------------------------------------------------------ simulation
  /** lateralVel: player x velocity (units/s). */
  update(dt: number, lateralVel: number): Layer[] {
    this.time += dt;
    const S = BALANCE.stack;
    const landed = this.landedBuf; // reused (valid until the next update)
    landed.length = 0;
    // flyers
    let trail = FEEL.flight.trailBudget;
    const maxL = BALANCE.stack.maxLayers;
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      // an item launched at the cap becomes a real layer as soon as there is room again (a loss opened it)
      if (f.absorb && !f.drop && this.layers.length + this.realFlyers < maxL) { f.absorb = false; this.realFlyers++; }
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.t += dt;
      const ft = f.t / f.dur;
      if (this.fx && trail > 0 && ft > 0.12 && ft < 0.9 && Math.random() < dt * FEEL.flight.trailRate) {
        trail--;
        this.fx.glow.emitRaw(f.pos.x, f.pos.y + 0.1, f.pos.z, (Math.random() - 0.5) * 0.6, 0.3, (Math.random() - 0.5) * 0.6, 0.045, trailColor(f.kind), 0.26, 0, 2);
      }
      // land in order of arrival (an item that arrived never waits behind a slower one: no landing bursts)
      if (f.t >= f.dur) {
        const F = this.flyers;
        for (let j = i; j < F.length - 1; j++) F[j] = F[j + 1];
        F.length--;
        this.flyerPool.push(f);
        i--;
        if (!f.absorb) this.realFlyers--;
        const l = f.absorb ? null : this.addLayer(f.kind, f.cook, f.drop);
        if (!l) { this.absorbItem(f.kind, f.cook); continue; }
        l.rotY = f.rotY + f.spin * f.dur;
        this.squashVel -= S.squashImpulse * (1 + Math.min(1, this.visualHeight / 8)) * FEEL.juice.landImpulse;
        const amp = f.drop ? FEEL.land.finishAmp : FEEL.land.rippleAmp * (0.6 + l.h * 2.5);
        // a new landing restarts the ripple; keep the stronger of the two if one is still ringing
        this.landAmp = this.landT < 0.15 ? Math.max(this.landAmp, amp) : amp;
        this.landT = 0;
        this.sinceLand = 0;
        landed.push(l);
        this.onLand?.(l, this.layers.length - 1);
      }
    }
    this.landT += dt;
    // sway: base lean spring + a softer, underdamped upper section that lags behind (weight)
    if (!this.frozen) {
      const target = -lateralVel * S.swayFromVelocity;
      this.swayVel += ((target - this.sway) * S.swayStiffness - this.swayVel * S.swayDamping) * dt;
      this.sway += this.swayVel * dt;
      const lim = S.swayMaxPerUnit;
      if (this.sway > lim) { this.sway = lim; this.swayVel *= -0.3; }
      if (this.sway < -lim) { this.sway = -lim; this.swayVel *= -0.3; }
      const W = FEEL.sway;
      const soft = Math.max(W.lagMinSoft, Math.min(1, W.lagRefHeight / Math.max(1, this.visualHeight)));
      this.sway2Vel += ((this.sway - this.sway2) * S.swayStiffness * W.lagStiffness * soft - this.sway2Vel * W.lagDamping * Math.sqrt(soft)) * dt;
      this.sway2 += this.sway2Vel * dt;
      const d2 = this.sway2 - this.sway;
      if (d2 > lim) { this.sway2 = this.sway + lim; this.sway2Vel *= 0.5; }
      if (d2 < -lim) { this.sway2 = this.sway - lim; this.sway2Vel *= 0.5; }
    } else {
      const k = Math.exp(-4 * dt);
      this.sway *= k; this.sway2 *= k; this.sway2Vel *= k;
    }
    // squash spring
    this.squashVel += (-this.squash * FEEL.juice.springK - this.squashVel * FEEL.juice.springDamp) * dt;
    this.squash += this.squashVel * dt;
    this.squash = Math.max(-0.12, Math.min(0.1, this.squash));
    // per-layer timers, transformation reveals, lingering steam/smoke
    let budget = FEEL.fx.steamBudget;
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i];
      l.age += dt;
      if (l.flash > 0) l.flash = Math.max(0, l.flash - dt);
      if (l.fxT < 10) {
        const prev = l.fxT;
        l.fxT += dt;
        if (prev < 0 && l.fxT >= 0) this.reveal(l, i);
        else if (l.fxT > 0 && this.fx && budget > 0 && l.shown) {
          if (l.fxKind === Fx.Cook && l.fxT < FEEL.fx.steamTime && Math.random() < dt * 5 * this.fxDensity) {
            budget--;
            const p = this.layerWorldPos(i, tmpP);
            this.fx.steam(p.x, p.y + l.h, p.z, 1, 0.14, 0.75);
          } else if (l.fxKind === Fx.Burn && l.fxT < FEEL.fx.smokeTime && Math.random() < dt * 4 * this.fxDensity) {
            budget--;
            const p = this.layerWorldPos(i, tmpP);
            this.fx.darkSmoke(p.x, p.y + l.h, p.z, 1, 0.16, 0.7);
          }
        }
      }
      if (l.fxT >= 0) { l.shownCook = l.cook; l.shownSpoiled = l.spoiled; l.shownCharred = l.charred; }
      if (l.meltT < 10) {
        const prev = l.meltT;
        l.meltT += dt;
        if (prev < 0 && l.meltT >= 0) this.revealSpread(l, i, '#ffc21f', '#ffe066');
      }
      if (l.sauceT < 10) {
        const prev = l.sauceT;
        l.sauceT += dt;
        if (prev < 0 && l.sauceT >= 0) this.revealSpread(l, i, '#d9261a', '#ff6a5a');
      }
      if (l.bbqT < 10) {
        const prev = l.bbqT;
        l.bbqT += dt;
        if (prev < 0 && l.bbqT >= 0) this.revealSpread(l, i, '#5a2412', '#c0683a');
      }
    }
    // display list: the tower above a just-hidden layer sinks into place (gentle, no snap)
    const T = FEEL.tower;
    // a fast stream of landings (each one hiding a layer) must not stack up open gaps: the drawn top stays
    // within gapMax of the shown height (the gaps shrink together, so the slide still reads)
    let gaps = 0;
    for (const l of this.disp) gaps += l.gap;
    if (gaps > T.gapMax) { const s = T.gapMax / gaps; for (const l of this.disp) { l.gap *= s; l.gapV *= s; } }
    for (const l of this.disp) {
      if (l.gap === 0 && l.gapV === 0) continue;
      const w = 1 / T.slideTime; // critically damped: starts at rest, ~95% closed after 4.7·slideTime
      l.gapV += (-l.gap * w * w - 2 * w * l.gapV) * dt;
      l.gap += l.gapV * dt;
      if (l.gap < 1e-4) { l.gap = 0; l.gapV = 0; }
    }
    // display list convergence: once nothing is in flight and no landing happened for a moment
    this.sinceLand += dt;
    this.settleT -= dt;
    if (this.settleT <= 0) {
      this.settleT = T.settleInterval;
      // quiet (no landing for settleDelay, nothing in flight), or far over the ceiling in continuous play (a burst
      // of busy layers that landings alone can't pay back): one convergence step, deep (FIFO) hides only
      if (!this.frozen && this.layers.length - 1 > T.knee
        && ((this.flyers.length === 0 && this.sinceLand >= T.settleDelay) || this.visualHeight > this.ceiling() + T.overSlack)) this.select(Sel.Settle);
    }
    // debris
    const B = FEEL.debris.bounce;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) {
        this.debrisPool.push(d);
        this.debris[i] = this.debris[this.debris.length - 1];
        this.debris.pop();
        continue;
      }
      d.vel.y -= 22 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.1 && d.vel.y < 0 && Math.abs(d.pos.x) < 3.6) {
        d.pos.y = 0.1;
        if (d.bounces < 1 && d.vel.y < -3) this.fx?.crumbs(d.pos.x, 0.12, d.pos.z, d.crumb, 3, 1.8, 0.045);
        d.bounces++;
        d.vel.y = d.vel.y < -1.2 ? d.vel.y * -B : 0;
        d.vel.x *= 0.7; d.vel.z *= 0.7;
        d.rotVel.multiplyScalar(0.6);
      }
      d.rot.x += d.rotVel.x * dt; d.rot.y += d.rotVel.y * dt; d.rot.z += d.rotVel.z * dt;
    }
    for (let i = this.chunks.length - 1; i >= 0; i--) {
      const c = this.chunks[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.chunkPool.push(c);
        this.chunks[i] = this.chunks[this.chunks.length - 1];
        this.chunks.pop();
        continue;
      }
      c.vel.y -= 22 * dt;
      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < 0.1 && c.vel.y < 0) {
        c.pos.y = 0.1;
        if (!c.landed) { c.landed = true; this.fx?.crumbs(c.pos.x, 0.12, c.pos.z, c.crumb, 6, 2.2, 0.05); }
        c.vel.y = c.vel.y < -1.5 ? c.vel.y * -0.25 : 0;
        c.vel.x *= 0.6; c.vel.z *= 0.6;
        c.rotVel.multiplyScalar(0.7);
      }
      c.rot.x += c.rotVel.x * dt; c.rot.y += c.rotVel.y * dt; c.rot.z += c.rotVel.z * dt;
    }
    let pend = this.visualHeight;
    for (const f of this.flyers) if (!f.absorb) pend += INGREDIENTS[f.kind].height;
    this.pendingHeight = pend;
    return landed;
  }

  /** An item reached a full tower: credit its value, a light squash + ripple on the drawn top, no new layer. */
  private absorbItem(kind: Kind, cook: CookState): void {
    const v = INGREDIENTS[kind].value;
    this.overflow++;
    this.overflowValue += Array.isArray(v) ? v[cook] : v;
    this.squashVel -= BALANCE.stack.squashImpulse * 4.5;
    const amp = FEEL.land.rippleAmp * 0.6;
    this.landAmp = this.landT < 0.15 ? Math.max(this.landAmp, amp) : amp;
    this.landT = 0;
    this.onAbsorb?.(kind);
  }

  /** A layer's transformation becomes visible: switch look, flash, sizzle particles. */
  private reveal(l: Layer, i: number): void {
    l.flash = 0.45;
    const fx = this.fx;
    if (!fx || !l.shown) return;
    const p = this.layerWorldPos(i, tmpP);
    const y = p.y + l.h * 0.6;
    const dens = this.fxDensity;
    switch (l.fxKind) {
      case Fx.Cook:
        if (Math.random() < dens) fx.steam(p.x, y, p.z, 2, 0.15, 0.8);
        if (Math.random() < dens) fx.grease(p.x, y, p.z, '#ffc25a', 4, 2.6, 0.75);
        break;
      case Fx.Burn:
        if (Math.random() < dens) fx.darkSmoke(p.x, y, p.z, 2, 0.2, 0.7);
        if (Math.random() < dens) fx.grease(p.x, y, p.z, '#ff5a1a', 5, 3, 0.75);
        break;
      case Fx.Spoil:
        fx.puff(p.x, y, p.z, '#9ccc3a', 1, 0.22);
        fx.crumbs(p.x, y, p.z, '#8fbf3a', 3, 1.6, 0.05);
        break;
      case Fx.Quality:
        if (Math.random() < dens) fx.sparkle(p.x, y, p.z, '#fff6a0', 4, 2.2);
        break;
    }
  }

  private revealSpread(l: Layer, i: number, drip: string, glint: string): void {
    l.flash = Math.max(l.flash, 0.3);
    const fx = this.fx;
    if (!fx || !l.shown || Math.random() > this.fxDensity) return;
    const p = this.layerWorldPos(i, tmpP);
    fx.drips(p.x, p.y + l.h, p.z, drip, 3, 0.78, 0.05);
    fx.sparkle(p.x, p.y + l.h + 0.05, p.z, glint, 2, 1.5);
  }

  /** Horizontal offset and tilt of the tower at stack-space height y. */
  private bend(y: number, out: { x: number; tilt: number }): void {
    const H = Math.max(1.5, this.visualHeight);
    const W = FEEL.sway;
    const hk = Math.min(1, H / 6);
    const idle = (Math.sin(this.time * 2.1) + Math.sin(this.time * 1.27 + 1.3) * 0.6) * W.idleAmp * hk;
    const s = this.sway + idle;
    const lag = (this.sway2 - this.sway) * W.lagWeight * clamp01((H - 2) / (W.lagFullHeight - 2));
    let k = Math.min(1.6, H / 5);
    // TALL: the lean limit grows slower above leanRef (no rubbery 12 u tower): top displacement at full sway
    // = swayMaxPerUnit * min(H, ref) + leanAbove * (H - ref), the classic amplitude A(ref) scaled by that ratio
    if (TALL && H > FEEL.tall.leanRef) {
      const ref = FEEL.tall.leanRef, m = BALANCE.stack.swayMaxPerUnit;
      k = (Math.min(1.6, ref / 5) * ref * (m * ref + FEEL.tall.leanAbove * (H - ref))) / (m * ref * H);
    }
    const n = y / H;
    out.x = H * k * (s * n * n + lag * n * n * n);
    out.tilt = -Math.atan(k * (2 * s * n + 3 * lag * n * n));
  }

  private bendOut = { x: 0, tilt: 0 };

  /** World position of a layer's drawn bottom (a hidden layer: the shown junction it sits in). */
  layerWorldPos(index: number, out: THREE.Vector3): THREE.Vector3 {
    const l = this.layers[index];
    this.bend(l.vy, this.bendOut);
    const sq = 1 - this.squash;
    return out.set(this.base.x + this.bendOut.x, this.base.y + PLATE_TOP + l.vy * sq, this.base.z);
  }

  /** World position of the drawn top of the tower. */
  topWorld(out: THREE.Vector3): THREE.Vector3 {
    this.bend(this.visualHeight, this.bendOut);
    return out.set(this.base.x + this.bendOut.x, this.base.y + PLATE_TOP + this.visualHeight * (1 - this.squash), this.base.z);
  }

  // ------------------------------------------------------------ rendering
  render(r: IngredientRenderer): void {
    const sq = 1 - this.squash;
    const sxzG = 1 + this.squash * 0.6;
    const baseY = this.base.y + PLATE_TOP;
    const L = FEEL.land;
    const fxT = FEEL.fx;
    const D = this.disp;
    const n = Math.min(D.length, this.drawLimit);
    const H = this.visualHeight;
    let yv = 0; // visual (accumulated) bottom of the current layer
    for (let i = 0; i < n; i++) {
      const l = D[i];
      const baseH = INGREDIENTS[l.kind].height;
      yv += l.gap * sq; // sliding into place after a layer below was hidden
      // landing ripple travelling down from the top
      const depth = Math.max(0, H - l.vy - l.h);
      const rt = this.landT - depth * L.rippleDelayPerUnit;
      let w = 0;
      if (rt > 0 && rt < 0.6) w = this.landAmp * Math.exp(-rt * L.rippleDecay - depth * L.rippleFalloff) * Math.sin(rt * L.rippleFreq);
      // squash & stretch of the freshly landed layer
      if (l.age < 0.45) w += L.squash * Math.exp(-l.age * L.squashDecay) * Math.cos(l.age * L.squashFreq);
      // reveal shiver / pulse
      let jitter = 0, pulse = 0;
      if (l.fxT >= 0 && l.fxT < fxT.revealTime && l.fxKind !== Fx.None) {
        const e = 1 - l.fxT / fxT.revealTime;
        pulse = 0.13 * e * e;
        jitter = Math.sin(l.fxT * 95 + i) * 0.035 * e * e;
      }
      const sy = sq * (1 - w) * (1 + pulse * 0.35);
      const sxz = sxzG * (1 + w * 0.55) * (1 + pulse);
      this.bend(yv, this.bendOut);
      tmpP.set(this.base.x + this.bendOut.x + jitter, baseY + yv, this.base.z);
      tmpQ.setFromEuler(tmpE.set(0, l.rotY, this.bendOut.tilt, 'ZYX'));
      tmpS.set(sxz, sy, sxz);
      tmpM.compose(tmpP, tmpQ, tmpS);
      const tint = l.shownSpoiled ? SPOILED_TINT : l.shownCharred ? CHAR_TINT : WHITE;
      tmpC.copy(tint);
      if (this.toasted && l.fxT >= 0 && isToastable(l.kind)) tmpC.multiply(TOAST_TINT);
      if (l.flash > 0) tmpC.lerp(l.flashColor, Math.min(1, l.flash / 0.25) * 0.8).multiplyScalar(1 + l.flash);
      if (l.age < 0.12) tmpC.multiplyScalar(1 + (0.12 - l.age) * 5);
      drawVariant(r, variantFor(l.kind, l.shownCook), tmpM, tmpC);
      let top = baseH;
      if (l.melt && l.meltT >= 0) {
        const k = clamp01(l.meltT / fxT.spreadTime);
        const spread = 0.25 + 0.75 * easeOutBack(k);
        tmpP.y = baseY + yv + top * sy;
        tmpS.set(sxz * spread, sy * (0.4 + 0.6 * k), sxz * spread);
        tmpM.compose(tmpP, tmpQ, tmpS);
        r.push('melt', tmpM, l.shownSpoiled ? SPOILED_TINT : WHITE);
        top += MELT_HEIGHT * k;
      }
      if (l.sauce && l.sauceT >= 0) {
        const k = clamp01(l.sauceT / fxT.spreadTime);
        const spread = 0.2 + 0.8 * easeOutBack(k);
        tmpP.y = baseY + yv + top * sy;
        tmpQ.setFromEuler(tmpE.set(0, l.rotY * 1.7 + (1 - k) * 1.2, this.bendOut.tilt, 'ZYX'));
        tmpS.set(sxz * spread, sy * (0.5 + 0.5 * k), sxz * spread);
        tmpM.compose(tmpP, tmpQ, tmpS);
        r.push('sauce', tmpM, WHITE);
        top += SAUCE_HEIGHT * k;
      }
      if (l.bbq && l.bbqT >= 0) {
        const k = clamp01(l.bbqT / fxT.spreadTime);
        const spread = 0.2 + 0.8 * easeOutBack(k);
        tmpP.y = baseY + yv + top * sy;
        tmpQ.setFromEuler(tmpE.set(0, l.rotY * 2.3 + (1 - k) * 1.2, this.bendOut.tilt, 'ZYX'));
        tmpS.set(sxz * spread, sy * (0.5 + 0.5 * k), sxz * spread);
        tmpM.compose(tmpP, tmpQ, tmpS);
        drawVariant(r, 'bbq', tmpM, WHITE);
        top += BBQ_HEIGHT * k;
      }
      yv += top * sy;
    }
    this.visTop = yv;
    // flyers: launch pop, arc onto the (moving) top, spin settling flat before landing
    const F = FEEL.flight;
    let extra = 0;
    for (let i = 0; i < this.flyers.length; i++) {
      const f = this.flyers[i];
      // absorbing flyers (tower at the cap) aim at the drawn top itself and take no room in the queue
      const ty = this.visTop + (f.absorb ? 0 : extra);
      if (!f.absorb) extra += INGREDIENTS[f.kind].height;
      if (f.delay > 0) continue;
      const t = Math.min(1, f.t / f.dur);
      this.bend(ty, this.bendOut);
      const tx = this.base.x + this.bendOut.x;
      const tz = this.base.z;
      const y1 = baseY + ty;
      let sy = 1, sxz = 1;
      if (f.drop) {
        const a = Math.min(1, t * 4);
        tmpP.set(f.from.x + (tx - f.from.x) * a, f.from.y + (y1 - f.from.y) * t * t, f.from.z + (tz - f.from.z) * a);
        tmpQ.identity();
        sy = 1 + 0.16 * t; sxz = 1 - 0.05 * t;
      } else {
        const u = 1 - t;
        const eh = 1 - u * u * Math.sqrt(u); // fast out, gentle in
        const y0 = f.from.y;
        const yc = Math.max(y0, y1) + BALANCE.stack.flyArc * F.arcBoost;
        tmpP.set(
          f.from.x + (tx - f.from.x) * eh,
          u * u * y0 + 2 * t * u * yc + t * t * y1,
          f.from.z + (tz - f.from.z) * eh,
        );
        const a = Math.sin(Math.PI * Math.min(1, t / F.settleAt)) * F.tumble;
        const yaw = f.rotY + f.spin * f.dur * (1 - u * u);
        tmpQ.setFromEuler(tmpE.set(a, yaw, a * 0.45 * Math.sin(t * 7 + f.rotY)));
        if (t < F.popTime) { const p = t / F.popTime; sy = 0.7 + 0.5 * p; sxz = 1.18 - 0.22 * p; }
        else { const p = (t - F.popTime) / (1 - F.popTime); const st = 0.2 * (1 - p) * (1 - p); sy = 1 + st; sxz = 1 - st * 0.4; }
        let grow = 0.62 + 0.38 * easeOutBack(Math.min(1, t / 0.4));
        if (f.absorb && t > 0.7) { const q = (t - 0.7) / 0.3; grow *= 1 - 0.7 * q * q; } // sinks into the top
        sy *= grow; sxz *= grow;
      }
      f.pos.copy(tmpP);
      tmpS.set(sxz, sy, sxz);
      tmpM.compose(tmpP, tmpQ, tmpS);
      if (this.toasted && f.drop && isToastable(f.kind)) drawVariant(r, variantFor(f.kind, f.cook), tmpM, TOAST_TINT);
      else drawVariant(r, variantFor(f.kind, f.cook), tmpM);
    }
    for (const d of this.debris) {
      const s = Math.min(1, d.life * 2.5);
      tmpQ.setFromEuler(d.rot);
      tmpS.set(s, s, s);
      tmpM.compose(d.pos, tmpQ, tmpS);
      drawVariant(r, d.variant, tmpM, d.tint);
    }
    for (const c of this.chunks) {
      const s = Math.min(1, c.life * 2.5);
      tmpQ.setFromEuler(c.rot);
      tmpS.set(s, s, s);
      tmpM.compose(c.pos, tmpQ, tmpS);
      for (let i = 0; i < c.n; i++) {
        tmpM2.makeRotationY(c.ry[i]).setPosition(0, c.ly[i], 0).premultiply(tmpM);
        drawVariant(r, c.variant[i], tmpM2, c.tint[i]);
      }
    }
  }

  get flyerCount(): number { return this.flyers.length; }

  /** Drawn height left after the finish split hid the display entries from `drawLimit` up. */
  get drawnHeight(): number {
    const D = this.disp;
    return this.drawLimit < D.length ? D[Math.max(0, this.drawLimit)].vy : this.visualHeight;
  }

  /** Lands everything in flight right now (skip): same layers, same order, same callbacks as a normal landing. */
  /** Finish: a squash impulse on the whole drawn tower (anticipation before the split; visual only). */
  squashKick(v: number): void { this.squashVel -= v; }

  landAllNow(): void {
    for (const f of this.flyers) { f.delay = 0; f.t = f.dur; }
    if (this.flyers.length) this.update(0, 0);
  }
}
